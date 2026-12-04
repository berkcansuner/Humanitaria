"""A report reads each of its documents whole, not only the chunk the search matched.

Eval 2026-12-04 (5 packets, 18 reports): with one chunk per document the report model
saw 35-45% of the indexed text of the documents it cited. The Sudan MSNA's key
findings sat in three chunks the report never read, and the indicator report's own
"Data gaps" section listed figures that were in the index."""
from unittest.mock import AsyncMock, MagicMock, patch

import anyio
from langchain_core.documents import Document

from rag import report_service
from rag.report_service import _join_chunks, _with_document_text


def _doc(doc_id, content, **md):
    return Document(page_content=content, metadata={"doc_id": doc_id, "title": f"T{doc_id}", **md})


def test_chunks_are_joined_in_document_order():
    assert _join_chunks(["Highlights.", "Key findings.", "Funding."], "Key findings.", 1000) == \
        "Highlights.\n\nKey findings.\n\nFunding."


def test_the_overlap_between_neighbouring_chunks_is_written_once():
    first = "WFP reached 3.4 million people. Funding stands at 41 percent."
    second = "Funding stands at 41 percent. Fuel shortages delayed convoys."
    assert _join_chunks([first, second], first, 1000) == \
        "WFP reached 3.4 million people. Funding stands at 41 percent. Fuel shortages delayed convoys."


def test_a_long_document_keeps_its_opening_and_the_matched_chunk_within_the_limit():
    chunks = ["a" * 40, "b" * 40, "c" * 40, "d" * 40]
    out = _join_chunks(chunks, "d" * 40, 100)
    # The opening and the chunk the search matched; what is left out is marked.
    assert out == "a" * 40 + "\n\n[...]\n\n" + "d" * 40


def test_a_matched_chunk_longer_than_the_limit_is_still_kept_whole():
    assert _join_chunks(["a" * 40, "b" * 300], "b" * 300, 100) == "b" * 300


def test_documents_are_rewritten_with_their_full_text_and_keep_their_metadata():
    docs = [_doc("1", "second part", source="OCHA", _relevance_score=0.9), _doc("2", "only part")]
    with patch("rag.report_service.fetch_document_chunks",
               return_value={"1": ["first part", "second part"], "2": ["only part"]}) as fetch:
        out = _with_document_text(docs)
    assert fetch.call_args.args[0] == ["1", "2"]
    assert [d.page_content for d in out] == ["first part\n\nsecond part", "only part"]
    assert out[0].metadata == docs[0].metadata


def test_a_document_missing_from_the_fetch_keeps_its_matched_chunk():
    docs = [_doc("1", "matched")]
    with patch("rag.report_service.fetch_document_chunks", return_value={}):
        assert _with_document_text(docs)[0].page_content == "matched"


def test_a_failed_fetch_leaves_the_matched_chunks():
    docs = [_doc("1", "matched")]
    with patch("rag.report_service.fetch_document_chunks", side_effect=RuntimeError("db down")):
        assert _with_document_text(docs) == docs


def test_only_the_documents_that_reach_the_report_are_expanded():
    pool = [_doc(str(i), f"chunk {i}", source=f"Org {i}", date="2026-11-01") for i in range(1, 21)]
    retriever = MagicMock(ainvoke=AsyncMock(return_value=pool))
    fetched = {}

    def fake_fetch(doc_ids):
        fetched["ids"] = list(doc_ids)
        return {i: [f"opening {i}", f"chunk {i}"] for i in doc_ids}

    with patch("rag.report_service.build_retriever", return_value=retriever), \
         patch("rag.report_service._collapse_near_duplicates", side_effect=lambda d: d), \
         patch("rag.report_service.rerank_by_relevance", side_effect=lambda q, d, n: d[:n]), \
         patch("rag.report_service.fetch_document_chunks", side_effect=fake_fetch):
        docs = anyio.run(report_service.retrieve_for_report, "Sudan", None, None, None, 3)
    assert len(docs) == 3 and len(fetched["ids"]) == 3
    assert all(d.page_content.startswith("opening ") for d in docs)
