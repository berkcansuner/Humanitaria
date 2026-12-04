import sys
import argparse
import logging
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from datetime import date

from dateutil.relativedelta import relativedelta

from ingestion.pipeline import run_pipeline, IngestionStats
from ingestion.client import ENDPOINT_CONFIG
from config import get_settings

logger = logging.getLogger(__name__)


def _resolve_date_from(explicit, lookback_years, today=None):
    """Resolve the ingestion date floor.

    An explicit --date-from always wins. Otherwise, when lookback_years > 0,
    default to (today - N years) so manual ingests don't pull ancient ReliefWeb
    history. lookback_years <= 0 disables the floor (full history).
    """
    if explicit:
        return explicit
    if lookback_years and lookback_years > 0:
        today = today or date.today()
        return (today - relativedelta(years=lookback_years)).strftime("%Y-%m-%d")
    return None


def _print_summary(all_stats: dict[str, IngestionStats]) -> None:
    """Print a summary table of ingestion results."""
    print(f"\n{'Endpoint':<12} {'Total':>6} {'OK':>6} {'Failed':>6} {'Skipped':>6}")
    print("-" * 42)
    grand_total = grand_ok = grand_failed = grand_skipped = 0
    for ep, stats in all_stats.items():
        print(f"{ep:<12} {stats.total:>6} {stats.succeeded:>6} {stats.failed:>6} {stats.skipped:>6}")
        grand_total += stats.total
        grand_ok += stats.succeeded
        grand_failed += stats.failed
        grand_skipped += stats.skipped
    print("-" * 42)
    print(f"{'TOTAL':<12} {grand_total:>6} {grand_ok:>6} {grand_failed:>6} {grand_skipped:>6}")
    # Show last few errors if any
    all_errors = []
    for stats in all_stats.values():
        all_errors.extend(stats.errors)
    if all_errors:
        print(f"\nLast errors ({min(3, len(all_errors))}/{len(all_errors)}):")
        for err in all_errors[-3:]:
            print(f"  - {err.get('url', 'unknown')}: {err.get('error', 'unknown')}")


def main():
    parser = argparse.ArgumentParser(description="Ingest ReliefWeb content into Postgres (pgvector)")
    parser.add_argument("--limit", type=int, default=1000, help="Max documents per endpoint")
    parser.add_argument("--force", action="store_true", help="Force re-ingestion (clear collection first)")
    parser.add_argument("--skip-existing", action="store_true",
                        help="Leave already-indexed documents untouched (no re-embedding); "
                             "use for a backfill after raising RETENTION_PER_COUNTRY_CAP")
    parser.add_argument("--date-from", type=str, default=None, help="Only ingest documents created on or after this date (YYYY-MM-DD)")
    parser.add_argument(
        "--endpoints",
        nargs="+",
        default=["reports"],
        choices=list(ENDPOINT_CONFIG.keys()),
        help="Endpoints to ingest from (default: reports)",
    )
    parser.add_argument(
        "--country",
        nargs="+",
        default=None,
        metavar="ISO3",
        help="Restrict to one or more primary-country ISO3 codes (e.g. SDN SYR). "
             "Runs the pipeline once per country so --limit applies per country.",
    )
    parser.add_argument(
        "--all-countries",
        action="store_true",
        help="Ingest every ReliefWeb country (ISO3 list from /countries), per country "
             "so --limit becomes the per-country cap. Fetch is date.created:desc, so the "
             "cap keeps each country's newest reports.",
    )
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    if args.all_countries:
        from ingestion.client import ReliefWebClient
        args.country = ReliefWebClient().list_country_codes()
        logger.info("--all-countries: resolved %d ISO3 codes from ReliefWeb", len(args.country))
    # The same stop as the nightly run: no ingest into a database at its size limit.
    from ingestion import runner
    blocked = runner.size_block()
    if blocked:
        logger.error(blocked)
        sys.exit(3)
    logger.info("Database size before: %s", runner.database_size())
    date_from = _resolve_date_from(args.date_from, get_settings().INGEST_LOOKBACK_YEARS)
    if date_from and not args.date_from:
        logger.info("No --date-from given; applying freshness floor %s "
                    "(INGEST_LOOKBACK_YEARS=%d). Pass --date-from to override.",
                    date_from, get_settings().INGEST_LOOKBACK_YEARS)
    if args.country:
        # Per-country runs guarantee depth for each country instead of letting
        # high-volume countries dominate a single global date-sorted fetch.
        if args.force:
            from ingestion.store import get_store
            get_store().clear_collection()
        all_stats = {}
        for code in args.country:
            stats = run_pipeline(limit=args.limit, force=False, endpoints=args.endpoints,
                                 date_from=date_from, country=code,
                                 skip_existing=args.skip_existing)
            for ep, st in stats.items():
                all_stats[f"{ep}:{code}"] = st
    else:
        all_stats = run_pipeline(limit=args.limit, force=args.force, endpoints=args.endpoints,
                                 date_from=date_from, skip_existing=args.skip_existing)
    _print_summary(all_stats)
    logger.info("Database size after: %s", runner.database_size())
    total_failed = sum(s.failed for s in all_stats.values())
    total_succeeded = sum(s.succeeded for s in all_stats.values())
    if total_failed > 0 and total_succeeded > 0:
        sys.exit(1)
    elif total_failed > 0:
        sys.exit(2)


if __name__ == "__main__":
    main()