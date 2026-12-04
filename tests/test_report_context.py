"""The report model sees each document's title; the chat model's context is unchanged.

Eval 2026-12-04: a Haiti indicator table dated July-September figures '30 November 2026
(published)'. The period was in the title ('... Situation Report No. 3 - July-September
2026'), which the context did not carry."""
from unittest.mock import AsyncMock, MagicMock, patch

from langchain_core.documents import Document

from rag.rag_context import _build_context_and_sources


def _doc(title="UNICEF Haiti Humanitarian Situation Report No. 3 - July-September 2026"):
    return Document(page_content="781,000 children are displaced.", metadata={
        "title": title, "url": "https://reliefweb.int/report/haiti/x", "date": "2026-11-30",
        "source": "UN Children's Fund"})


def test_a_report_context_entry_carries_the_title():
    context, sources = _build_context_and_sources([_doc()], titles=True)
    assert context == ("[1] (2026-11-30) Source: UN Children's Fund\n"
                       "Title: UNICEF Haiti Humanitarian Situation Report No. 3 - July-September 2026\n"
                       "781,000 children are displaced.")
    assert sources[0]["index"] == 1


def test_the_chat_context_has_no_title_line():
    context, _ = _build_context_and_sources([_doc()])
    assert context == "[1] (2026-11-30) Source: UN Children's Fund\n781,000 children are displaced."


def test_the_report_route_hands_the_model_the_titles():
    from api.main import app
    from fastapi.testclient import TestClient
    seen = {}

    async def astream(inputs, *args, **kwargs):
        seen.update(inputs)
        yield "## Executive Summary\nChildren are displaced [1]."

    with patch("api.routes.reports.retrieve_for_report", new=AsyncMock(return_value=[_doc()])), \
         patch("api.routes.reports.build_report_chain", return_value=MagicMock(astream=astream)):
        resp = TestClient(app).post("/reports/stream", json={
            "country": "Haiti", "date_from": "2026-09-04", "date_to": "2026-12-04", "language": "en"})
    assert resp.status_code == 200
    assert "Title: UNICEF Haiti Humanitarian Situation Report No. 3 - July-September 2026" in seen["context"]
