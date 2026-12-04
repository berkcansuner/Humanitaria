"""Tests for the shared ingest runner (ingestion/runner.py)."""
from unittest.mock import MagicMock, patch

from ingestion import runner
from ingestion import scheduler as sched
from ingestion.pipeline import IngestionStats


def test_run_ingest_once_skips_when_locked():
    """A second run while the lock is held returns False and never calls the pipeline."""
    assert runner._lock.acquire(blocking=False)
    try:
        with patch("ingestion.scheduler.run_pipeline") as mock_pipeline:
            assert runner.run_ingest_once("manual") is False
            mock_pipeline.assert_not_called()
    finally:
        runner._lock.release()


def test_run_ingest_once_runs_and_writes_watermark(tmp_path):
    stats = {"reports": IngestionStats(endpoint="reports", total=5, succeeded=4, failed=0, skipped=1)}
    with patch("ingestion.scheduler.run_pipeline", return_value=stats) as mock_pipeline, \
         patch("ingestion.analytics.apply_retention") as mock_rebuild:
        assert runner.run_ingest_once("manual") is True
        mock_pipeline.assert_called_once()
        mock_rebuild.assert_called_once()   # a successful ingest refreshes the reports list
        assert sched._load_watermark() is not None
    state = runner.get_state()
    assert state["running"] is False
    assert state["source"] == "manual"
    assert state["last_error"] is None
    assert state["last_stats"]["reports"]["succeeded"] == 4


def test_run_ingest_once_touches_database(tmp_path):
    """Each run touches the app DB (watermark read/write = keep-alive for
    free-tier Postgres); a DB failure must not fail the ingest."""
    stats = {"reports": IngestionStats(endpoint="reports", total=1, succeeded=1, failed=0, skipped=0)}
    with patch("ingestion.scheduler.run_pipeline", return_value=stats), \
         patch("ingestion.analytics.apply_retention"), \
         patch("rag.db.get_engine", side_effect=RuntimeError("db down")) as mock_engine:
        assert runner.run_ingest_once("cron") is True
        assert mock_engine.called
    assert runner.get_state()["last_error"] is None   # ping failure ≠ ingest failure


def test_run_ingest_once_records_error_and_skips_watermark(tmp_path):
    with patch("ingestion.scheduler.run_pipeline", side_effect=RuntimeError("boom")):
        # The pipeline error is handled (lock released), so the call still returns True;
        # the watermark is NOT advanced.
        assert runner.run_ingest_once("manual") is True
        assert sched._load_watermark() is None
    state = runner.get_state()
    assert state["running"] is False
    assert "boom" in state["last_error"]


def test_run_ingest_once_passes_endpoints_from_settings(tmp_path):
    """INGEST_ENDPOINTS (comma-separated) is the single connection point for all
    three automatic/admin trigger paths (scheduled job, admin trigger, cron) —
    they all call run_ingest_once, which resolves endpoints from settings."""
    stats = {
        "reports": IngestionStats(endpoint="reports"),
        "disasters": IngestionStats(endpoint="disasters"),
    }
    settings = MagicMock(DB_QUOTA_MB=500, INGEST_STOP_DB_MB=460)
    settings.INGEST_ENDPOINTS = "reports, disasters"   # tolerate whitespace
    with patch("ingestion.scheduler.run_pipeline", return_value=stats) as mock_pipeline, \
         patch("ingestion.analytics.apply_retention"), \
         patch("ingestion.runner.get_settings", return_value=settings):
        assert runner.run_ingest_once("manual") is True
        _, kwargs = mock_pipeline.call_args
        assert kwargs.get("endpoints") == ["reports", "disasters"]
        # A watermark run goes oldest-first so a limit cut leaves a resume point.
        assert kwargs.get("oldest_first") is bool(kwargs.get("date_from"))


# --- database size guard ------------------------------------------------------

def _sized(size_mb, stop=460, quota=500):
    """Settings with the guard set, and a database of the given size."""
    settings = MagicMock(DB_QUOTA_MB=quota, INGEST_STOP_DB_MB=stop, INGEST_ENDPOINTS="reports")
    size = patch("rag.db.database_size_mb", side_effect=size_mb) if isinstance(size_mb, Exception)         else patch("rag.db.database_size_mb", return_value=size_mb)
    return patch("ingestion.runner.get_settings", return_value=settings), size


def test_database_size_is_reported_beside_quota_and_stop():
    settings, size = _sized(396.24)
    with settings, size:
        assert runner.database_size() == {"size_mb": 396.2, "quota_mb": 500, "ingest_stop_mb": 460}
        assert runner.size_block() is None


def test_ingest_does_not_start_once_the_database_reaches_the_stop_size(tmp_path):
    settings, size = _sized(460.0)
    with settings, size, patch("ingestion.scheduler.run_pipeline") as mock_pipeline,          patch("ingestion.analytics.apply_retention") as mock_retention:
        assert runner.run_ingest_once("cron") is True
        mock_pipeline.assert_not_called()
        mock_retention.assert_not_called()
        assert sched._load_watermark() is None     # the next run starts where this one would have
    state = runner.get_state()
    assert state["running"] is False and state["finished_at"] is not None
    assert "460 MB" in state["last_error"] and "500 MB" in state["last_error"]
    assert "RETENTION_PER_COUNTRY_CAP" in state["last_error"]


def test_ingest_runs_just_under_the_stop_size(tmp_path):
    stats = {"reports": IngestionStats(endpoint="reports", total=1, succeeded=1, failed=0, skipped=0)}
    settings, size = _sized(459.9)
    with settings, size, patch("ingestion.scheduler.run_pipeline", return_value=stats) as mock_pipeline,          patch("ingestion.analytics.apply_retention"):
        assert runner.run_ingest_once("cron") is True
        mock_pipeline.assert_called_once()
    assert runner.get_state()["last_error"] is None


def test_no_guard_without_a_measurable_size_or_with_the_stop_off():
    # SQLite has no size to measure, and a size that cannot be read must not stop ingest.
    for size_mb in (None, RuntimeError("db down")):
        settings, size = _sized(size_mb)
        with settings, size:
            assert runner.database_size()["size_mb"] is None
            assert runner.size_block() is None
    settings, size = _sized(499.0, stop=0)
    with settings, size:
        assert runner.size_block() is None


def test_database_size_is_none_on_sqlite():
    from rag.db import database_size_mb
    assert database_size_mb() is None
