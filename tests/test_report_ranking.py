"""Report retrieval ranking (rag.report_service._rank_for_report).

Eval 2026-11-16 (6 countries × situation/indicator, May–Nov 2026): the latest
document of each originator organisation (OCHA, IOM, UNHCR, WFP, UNICEF, WHO,
IPC, FAO, clusters...) reached the report context 9% of the time; Yemen's indicator
table missed IOM's 340,000 update. Relevance 0.6 + recency in the window 0.2 +
originator 0.2, at most 2 documents per organisation: 27%, originator share
54% -> 79%, mean relevance 0.833 -> 0.844."""
from langchain_core.documents import Document

from rag.report_service import ORIGINATORS, _cap_keeping_newest_originators, _rank_for_report

OCHA = "UN Office for the Coordination of Humanitarian Affairs"


def _d(i, source, date, rel):
    return Document(page_content=f"c{i}", metadata={"doc_id": str(i), "source": source,
                                                    "date": date, "_relevance_score": rel})


def _ids(docs):
    return [d.metadata["doc_id"] for d in docs]


def test_recent_originator_beats_an_older_equally_relevant_news_item():
    docs = [_d(1, "Some NGO", "2026-06-01", 0.80), _d(2, OCHA, "2026-11-10", 0.80)]
    assert _ids(_rank_for_report(docs, "2026-05-01", "2026-11-16", 1)) == ["2"]


def test_relevance_still_dominates():
    docs = [_d(1, OCHA, "2026-11-15", 0.10), _d(2, "Some NGO", "2026-11-01", 0.95)]
    assert _ids(_rank_for_report(docs, "2026-05-01", "2026-11-16", 1)) == ["2"]


def test_at_most_two_per_organisation_while_others_remain():
    docs = [_d(i, OCHA, "2026-11-10", 0.9) for i in range(1, 4)] + [_d(4, "Some NGO", "2026-07-01", 0.5)]
    out = _ids(_rank_for_report(docs, "2026-05-01", "2026-11-16", 3))
    assert out[:2] == ["1", "2"] and "4" in out and "3" not in out


def test_the_cap_never_leaves_slots_empty():
    docs = [_d(i, OCHA, "2026-11-10", 0.9) for i in range(1, 4)]
    assert len(_rank_for_report(docs, "2026-05-01", "2026-11-16", 3)) == 3


def test_no_window_and_no_scores_still_rank():
    # No dates chosen, and a failed rerank (no scores): recency and origin still order.
    docs = [Document(page_content="a", metadata={"doc_id": "1", "source": "Some NGO", "date": "2026-01-01"}),
            Document(page_content="b", metadata={"doc_id": "2", "source": OCHA, "date": "2026-11-01"})]
    assert _ids(_rank_for_report(docs, None, None, 2)) == ["2", "1"]


IOM = "International Organization for Migration"


def test_cap_keeps_an_originators_newest_document_below_the_cut():
    # Yemen 2026-11-17: IOM's 340,000 update sat at dense rank 101 of a 100-document cap.
    docs = [_d(1, "Some NGO", "2026-11-01", 0), _d(2, IOM, "2026-10-01", 0),
            _d(3, "Other NGO", "2026-11-02", 0), _d(4, IOM, "2026-11-13", 0)]
    assert _ids(_cap_keeping_newest_originators(docs, 3)) == ["1", "2", "4"]


def test_cap_reserves_nothing_for_non_originators_or_when_the_pool_fits():
    docs = [_d(1, OCHA, "2026-11-01", 0), _d(2, "Some NGO", "2026-11-15", 0),
            _d(3, "Other NGO", "2026-11-16", 0)]
    assert _ids(_cap_keeping_newest_originators(docs, 2)) == ["1", "2"]
    assert _ids(_cap_keeping_newest_originators(docs, 5)) == ["1", "2", "3"]


def test_without_rerank_scores_the_dense_order_still_counts_as_relevance():
    # Pinecone quota spent (2026-11-27): no document carries a rerank score. Relevance
    # used to read 0 for all, so recency and origin alone chose the context and the
    # dense search's best match fell behind every recent originator document.
    best = Document(page_content="best", metadata={"doc_id": "1", "source": "Some NGO",
                                                   "date": "2026-08-01"})
    orgs = sorted(ORIGINATORS)
    rest = [Document(page_content=f"c{i}", metadata={"doc_id": str(i), "source": orgs[i],
                                                     "date": "2026-11-10"})
            for i in range(2, 11)]
    out = _ids(_rank_for_report([best, *rest], "2026-05-01", "2026-11-16", 3))
    assert "1" in out


def test_partial_scores_fall_back_to_the_dense_order_for_all():
    docs = [_d(1, "Some NGO", "2026-08-01", None), _d(2, "Other NGO", "2026-11-10", 0.4)]
    docs[0].metadata.pop("_relevance_score")
    assert _ids(_rank_for_report(docs, "2026-05-01", "2026-11-16", 1)) == ["1"]


# --- sector reports: more from the sector's lead agencies, two issues of a series ------
# Eval 2026-12-04: with two documents per organisation a Yemen Health report held two WHO
# news items and left out WHO's funding-gap release (relevance rank 24 of 96, final rank
# 52); Haiti Protection left out OCHA's response dashboard (rank 19 of 71, final 35). A
# plain cap of three filled the third slot with an older issue of the same sitrep.

WHO = "World Health Organization"
CLUSTER = "Health Cluster"


def _t(i, source, title, rel=0.9, date="2026-11-10"):
    return Document(page_content=f"c{i}", metadata={
        "doc_id": str(i), "source": source, "title": title, "date": date, "_relevance_score": rel})


def test_a_wider_cap_lets_four_documents_of_one_organisation_in():
    docs = [_t(1, WHO, "WHO sounds alarm on critical funding gap"),
            _t(2, WHO, "Cholera cases surge as conflict displaces 200 000 people"),
            _t(3, WHO, "Fuel and medical supply shortages threaten health services"),
            _t(4, WHO, "Already under severe strain, the health system faces renewed conflict"),
            _t(5, WHO, "Public Health Situation Analysis"),
            _t(6, "Some NGO", "An NGO statement", rel=0.2, date="2026-06-01")]
    assert _ids(_rank_for_report(docs, "2026-05-01", "2026-11-16", 5, per_source=4)) == ["1", "2", "3", "4", "6"]
    assert _ids(_rank_for_report(docs, "2026-05-01", "2026-11-16", 3)) == ["1", "2", "6"]


def test_a_series_gives_two_issues_whatever_the_cap_per_organisation():
    docs = [_t(1, CLUSTER, "Conflict Escalation in Yemen - Situation Report #14 (25 November – 1 December 2026)", 0.90),
            _t(2, CLUSTER, "Conflict Escalation in Yemen - Situation Report #13 (18 – 24 November 2026)", 0.89),
            _t(3, CLUSTER, "Conflict Escalation in Yemen - Situation Report #12 (11 – 17 November 2026)", 0.88),
            _t(4, CLUSTER, "Yemen Health Cluster Bulletin, October 2026", 0.50)]
    assert _ids(_rank_for_report(docs, "2026-05-01", "2026-11-16", 3, per_source=4)) == ["1", "2", "4"]


def test_issues_of_a_series_share_a_key_and_other_titles_do_not():
    from rag.report_service import _series
    assert _series(_t(1, "WFP", "WFP Sudan Country Brief - November 2026")) == \
        _series(_t(2, "WFP", "WFP Sudan Country Brief - October 2026"))
    assert _series(_t(1, "UNICEF", "UNICEF Sudan Humanitarian Situation Report No. 47, 1-30 September 2026")) == \
        _series(_t(2, "UNICEF", "UNICEF Sudan Humanitarian Situation Report No. 46, 1 to 31 August 2026"))
    assert _series(_t(1, "CCCM Cluster", "Haïti - ETT 114 : Suivi des réponses humanitaires à Arcahaie")) == \
        _series(_t(2, "CCCM Cluster", "Haiti - ETT 112.1 : Suivi des réponses humanitaires à Verrettes"))
    assert _series(_t(1, WHO, "WHO sounds alarm on critical funding gap")) != \
        _series(_t(2, WHO, "WHO and partners sustain lifesaving surgical care"))
    # The same title from another organisation is another series; no title is no series.
    assert _series(_t(1, "WFP", "Country Brief")) != _series(_t(2, "FAO", "Country Brief"))
    assert _series(_t(1, WHO, "")) is None


def test_untitled_documents_are_held_only_by_the_cap_per_organisation():
    docs = [_d(i, OCHA, "2026-11-10", 0.9) for i in range(1, 5)] + [_d(5, "Some NGO", "2026-07-01", 0.5)]
    assert _ids(_rank_for_report(docs, "2026-05-01", "2026-11-16", 5, per_source=4)) == ["1", "2", "3", "4", "5"]


def _retrieve(theme):
    from unittest.mock import AsyncMock, MagicMock, patch

    import anyio

    from rag import report_service
    pool = [_t(i, WHO, f"Distinct WHO release number {w}") for i, w in
            enumerate(["alpha", "bravo", "charlie", "delta", "echo"], 1)]
    pool += [_t(i, f"Org {i}", f"Statement {i}", rel=0.1, date="2026-06-01") for i in range(6, 12)]
    retriever = MagicMock(ainvoke=AsyncMock(return_value=pool))
    with patch("rag.report_service.build_retriever", return_value=retriever), \
         patch("rag.report_service._collapse_near_duplicates", side_effect=lambda d: d), \
         patch("rag.report_service.rerank_by_relevance", side_effect=lambda q, d, n: d[:n]), \
         patch("rag.report_service.fetch_document_chunks", return_value={}):
        docs = anyio.run(report_service.retrieve_for_report, "Yemen", theme, "2026-05-01", "2026-11-16", 6)
    return sum(d.metadata["source"] == WHO for d in docs)


def test_a_sector_report_takes_four_per_organisation_and_an_all_sector_report_two():
    assert _retrieve("Health") == 4
    assert _retrieve(None) == 2
