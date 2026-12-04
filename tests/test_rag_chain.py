from unittest.mock import patch, MagicMock
from langchain_openai import ChatOpenAI
from rag.chain import build_chain


class TestChain:
    def setup_method(self):
        import rag.chain
        rag.chain._chain = None

    @patch("rag.chain.ChatOpenAI")
    def test_build_chain_returns_runnable(self, MockLLM):
        mock_llm = MagicMock(spec=ChatOpenAI)
        MockLLM.return_value = mock_llm
        chain = build_chain()
        assert chain is not None

    @patch("rag.chain.ChatOpenAI")
    def test_build_chain_singleton(self, MockLLM):
        mock_llm = MagicMock(spec=ChatOpenAI)
        MockLLM.return_value = mock_llm
        chain1 = build_chain()
        chain2 = build_chain()
        assert chain1 is chain2

    @patch("rag.chain.ChatOpenAI")
    def test_build_chain_passes_api_key(self, MockLLM):
        mock_llm = MagicMock(spec=ChatOpenAI)
        MockLLM.return_value = mock_llm
        build_chain()
        _, kwargs = MockLLM.call_args
        assert "api_key" in kwargs

    @patch("rag.chain.ChatOpenAI")
    def test_build_chain_streaming_enabled(self, MockLLM):
        mock_llm = MagicMock(spec=ChatOpenAI)
        MockLLM.return_value = mock_llm
        build_chain()
        _, kwargs = MockLLM.call_args
        assert kwargs.get("streaming") is True

    @patch("rag.chain.ChatOpenAI")
    def test_build_chain_no_runnablewithmessagehistory(self, MockLLM):
        """Chain is a plain LCEL runnable, not wrapped in RunnableWithMessageHistory."""
        from langchain_core.runnables.history import RunnableWithMessageHistory
        mock_llm = MagicMock(spec=ChatOpenAI)
        MockLLM.return_value = mock_llm
        chain = build_chain()
        assert not isinstance(chain, RunnableWithMessageHistory)


def _settings():
    s = MagicMock()
    s.GEMINI_LLM_MODEL = "gemini-2.5-flash"
    s.GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"
    s.GEMINI_API_KEY = "gemini-key"
    return s


class TestChainProvider:
    def setup_method(self):
        import rag.chain
        rag.chain._chain = None

    @patch("rag.chain.get_settings")
    @patch("rag.chain.ChatOpenAI")
    def test_gemini_provider_uses_gemini_config(self, MockLLM, mock_settings):
        mock_settings.return_value = _settings()
        MockLLM.return_value = MagicMock(spec=ChatOpenAI)
        build_chain()
        _, kwargs = MockLLM.call_args
        assert kwargs["model"] == "gemini-2.5-flash"
        assert kwargs["base_url"] == "https://generativelanguage.googleapis.com/v1beta/openai/"
        assert kwargs["api_key"] == "gemini-key"
        assert kwargs["streaming"] is True


def test_system_prompt_has_date_awareness_rule():
    from rag.chain import _SYSTEM_PROMPT
    low = _SYSTEM_PROMPT.lower()
    # Pin rule 10 specifically: "date"/"most recent" alone also occur in earlier
    # rules, so assert the rule-10 phrasing to guard against its accidental removal.
    assert "prioritize the most recent" in low
    assert "(yyyy-mm-dd)" in low


def test_system_prompt_constrains_citation_numbers_to_context():
    from rag.chain import _SYSTEM_PROMPT
    low = _SYSTEM_PROMPT.lower()
    # Pin rule 7's range constraint: citing a number not present in the Context
    # produces a dead [n] marker, so the prompt must forbid out-of-range citations.
    assert "never write a citation number that is not shown in the context" in low


class TestReportChain:
    def setup_method(self):
        import rag.chain
        rag.chain._report_chains = {}

    @patch("rag.chain.ChatOpenAI")
    def test_build_report_chain_returns_runnable(self, MockLLM):
        from rag.chain import build_report_chain
        mock_llm = MagicMock(spec=ChatOpenAI)
        MockLLM.return_value = mock_llm
        chain = build_report_chain()
        assert chain is not None

    @patch("rag.chain.ChatOpenAI")
    def test_build_report_chain_caches_per_type(self, MockLLM):
        from rag.chain import build_report_chain
        mock_llm = MagicMock(spec=ChatOpenAI)
        MockLLM.return_value = mock_llm
        situation1 = build_report_chain("situation")
        situation2 = build_report_chain("situation")
        indicator = build_report_chain("indicator_monitoring")
        assert situation1 is situation2
        assert situation1 is not indicator

    @patch("rag.chain.ChatOpenAI")
    def test_build_report_chain_defaults_to_situation(self, MockLLM):
        from rag.chain import build_report_chain
        mock_llm = MagicMock(spec=ChatOpenAI)
        MockLLM.return_value = mock_llm
        assert build_report_chain() is build_report_chain("situation")

    @patch("rag.chain.ChatOpenAI")
    def test_build_report_chain_unknown_type_falls_back_to_situation_prompt(self, MockLLM):
        # A future caller passing an unrecognised type must not crash — it falls
        # back to the situation prompt (the safe, well-tested default).
        from rag.chain import build_report_chain
        mock_llm = MagicMock(spec=ChatOpenAI)
        MockLLM.return_value = mock_llm
        chain = build_report_chain("some_future_type")
        assert chain is not None


def test_indicator_prompt_requires_indicator_table_section():
    from rag.chain import _INDICATOR_SYSTEM_PROMPT
    low = _INDICATOR_SYSTEM_PROMPT.lower()
    assert "indicator table" in low
    assert "data gaps" in low
    assert "recent developments" in low
    assert "never invent" in low


def test_indicator_table_has_no_source_column():
    # The indicator table is citation-free: no 'Source' column, a 3-column separator,
    # and an explicit instruction not to put [n] markers in table cells. Sources are
    # listed once at the bottom of the report (the prose sections still carry [n]).
    from rag.chain import _INDICATOR_SYSTEM_PROMPT
    p = _INDICATOR_SYSTEM_PROMPT
    assert "'Indicator', 'Latest value', 'As of'" in p
    assert "| --- | --- | --- |" in p
    assert "| --- | --- | --- | --- |" not in p          # no 4-column separator
    assert "do not add a 'source' column" in p.lower()


def test_needs_assessment_prompt_requires_sections():
    from rag.chain import _NEEDS_ASSESSMENT_SYSTEM_PROMPT
    low = _NEEDS_ASSESSMENT_SYSTEM_PROMPT.lower()
    assert "priority needs by sector" in low
    assert "affected groups" in low
    assert "gaps & constraints" in low
    assert "recommendations" in low


def test_all_report_prompts_require_precision():
    # Figures verbatim (unit + qualifier, no rounding/vague quantifiers), dates at the
    # source's precision (day when given, never rounded to a bare year), and every value
    # traceable to a single Context document (no cross-document combining/estimating).
    from rag.chain import _REPORT_PROMPTS
    for report_type, prompt in _REPORT_PROMPTS.items():
        low = prompt.lower()
        assert "precision:" in low, report_type
        assert "exactly as the source states it" in low, report_type
        assert "precision the source gives" in low, report_type
        assert "single context document" in low, report_type


def test_all_report_prompts_scope_to_report_country():
    # Country-scoping guard: figures measuring another country's own internal
    # situation (e.g. an Iran report picking up Afghanistan's country-wide caseload
    # mentioned as background) must be excluded, while refugees the country hosts stay.
    from rag.chain import _REPORT_PROMPTS
    for report_type, prompt in _REPORT_PROMPTS.items():
        low = prompt.lower()
        assert "scoped to the country named in" in low, report_type
        assert "the refugees it hosts" in low, report_type
        # the restriction is on FIGURES only; qualitative causal context stays allowed
        assert "qualitative causal context" in low, report_type


def test_situation_prompt_unchanged():
    """Regression guard: the existing situation-report prompt text must not
    change when new report-type prompts are added alongside it."""
    from rag.chain import _REPORT_SYSTEM_PROMPT
    assert "Executive Summary" in _REPORT_SYSTEM_PROMPT
    assert "Key Findings" in _REPORT_SYSTEM_PROMPT
    assert "Outlook" in _REPORT_SYSTEM_PROMPT


def test_all_report_prompts_forbid_corroboration_piling():
    from rag.chain import _REPORT_PROMPTS
    for report_type, prompt in _REPORT_PROMPTS.items():
        assert "CORROBORATION IS NOT MULTI-FACT" in prompt, report_type


def test_indicator_table_values_come_from_the_originator_with_their_own_date():
    # Yemen 2026-11-16: "Acutely food insecure 18.3 million" came from a HALO Trust news
    # item and "As of" was that article's publication date.
    from rag.chain import _REPORT_PROMPTS
    p = _REPORT_PROMPTS["indicator_monitoring"]
    assert "the organisation that produced it" in p
    assert "not the publication date" in p and "(published)" in p


def test_needs_assessment_citation_rule_has_the_examples():
    # Yemen 2026-11-16: the needs brief cited single facts twice ("[10][8]"); the
    # situation prompt, which has the WRONG/RIGHT examples, almost never did.
    from rag.chain import _REPORT_PROMPTS
    p = _REPORT_PROMPTS["needs_assessment"]
    assert "WRONG:" in p and "RIGHT:" in p
    assert "right after the fact it supports" in p


def test_indicator_table_rows_cite_their_source_in_the_value_cell():
    # Round 2 (owner): "it would be good if the other reports had sources too".
    from rag.chain import _INDICATOR_SYSTEM_PROMPT
    p = _INDICATOR_SYSTEM_PROMPT
    assert "citation-free" not in p
    assert "End each row's 'Latest value' cell with the [n] marker" in p
    assert "'| People in need | 21.9 million [3] | 1 January 2026 |'" in p
    assert "no marker in the 'Indicator' or 'As of' cells" in p


def test_indicator_prompt_cites_every_factual_paragraph():
    # Round 3: a live Health report's second Overview paragraph (Kandahar, Helmand, eastern
    # and northern provinces) carried no citation.
    from rag.chain import _INDICATOR_SYSTEM_PROMPT
    assert ("Every paragraph that states facts carries at least one [n] citation, the Overview "
            "included") in _INDICATOR_SYSTEM_PROMPT


# --- report evaluation of 2026-12-04 (18 reports judged claim by claim) -----------------

def test_all_report_prompts_carry_the_faithfulness_rules():
    # What the judged reports got wrong: a February-May national projection written as the
    # present for three regions, a growing cumulative count called a rising rate, 'threatens'
    # turned into 'has paralysed', one agency's reach read as the sector total, refugees'
    # conditions in Bangladesh written into Myanmar, French-formatted values in an English table.
    from rag.chain import _REPORT_PROMPTS
    for report_type, prompt in _REPORT_PROMPTS.items():
        low = prompt.lower()
        assert "faithfulness" in low, report_type
        assert "scope, period and owner" in low, report_type
        assert "cumulative count" in low, report_type
        assert "strength of wording" in low, report_type
        assert "conventions of the report's language" in low, report_type
        assert "no prediction of your own" in low, report_type
        assert "title" in low, report_type


def test_the_outlook_reports_only_what_the_documents_project():
    # Four of six situation reports closed with uncited predictions of the model's own.
    from rag.chain import _REPORT_SYSTEM_PROMPT
    low = _REPORT_SYSTEM_PROMPT.lower()
    assert "likely scenarios" not in low
    assert "instead of predicting" in low
    assert "the executive summary and the outlook included" in low


def test_a_single_sector_situation_report_keeps_the_framing_figures():
    # A Yemen Health situation report left out the 382,306 displaced since August, and a
    # Haiti Protection one the October displacement, though both were in its context.
    from rag.chain import _REPORT_SYSTEM_PROMPT
    low = _REPORT_SYSTEM_PROMPT.lower()
    assert "a single-sector report still states" in low
    assert "the total displaced and new displacement in the period" in low


def test_needs_recommendations_cite_the_gap_they_answer():
    # One needs assessment gave four recommendations without a single citation.
    from rag.chain import _NEEDS_ASSESSMENT_SYSTEM_PROMPT
    low = _NEEDS_ASSESSMENT_SYSTEM_PROMPT.lower()
    assert "the recommendations included" in low
    assert "calls and asks the context documents themselves make" in low
    assert "shares or rankings" in low


def test_the_indicator_table_goes_through_the_core_indicator_groups():
    # Tables held 9 to 18 rows; a Sudan table left out plan funding and WFP's total reach
    # although both were in the context.
    from rag.chain import _INDICATOR_SYSTEM_PROMPT
    low = _INDICATOR_SYSTEM_PROMPT.lower()
    assert "go through every context document" in low
    for group in ("people in need", "funding", "displacement", "nutrition", "outbreak", "people reached"):
        assert group in low, group
    assert "may be in the document's title" in low


def test_a_sector_report_keeps_the_indicator_table_to_its_sector():
    # With the groups alone a Yemen Health table grew to 68 rows, school closures and
    # food assistance among them; the same packet in Turkish gave 34.
    from rag.chain import _INDICATOR_SYSTEM_PROMPT
    low = _INDICATOR_SYSTEM_PROMPT.lower()
    assert "keep the table to that sector's indicators" in low
    assert "leave other sectors' figures out" in low
    assert "an all-sectors report covers every group" in low


def test_every_report_prompt_carries_the_second_round_of_faithfulness_rules():
    # Left over after the second judged round (2026-12-04): "food assistance partners
    # reached 349,000" for WFP's own figure, a weekly share written as the share of a
    # whole period, "no fuel reaches the city" where fuel had arrived, a total the
    # model added up itself, a regional note's general remarks written as one country's.
    from rag.chain import _REPORT_PROMPTS
    for report_type, prompt in _REPORT_PROMPTS.items():
        low = prompt.lower()
        assert "make the organisation that reports a figure its subject" in low, report_type
        assert "keeps the base and the window it was measured over" in low, report_type
        assert "carries its start and its cut-off date" in low, report_type
        assert "the date of the event a figure describes" in low, report_type
        assert "says exactly that about exactly that item" in low, report_type
        assert "do no arithmetic of your own" in low, report_type
        assert "regional or multi-country document's general statements" in low, report_type
        # The first check of these rules: a Burkina report still wrote an eight-country
        # review's remarks without saying so, and tables copied '8034', '22 800', '4M'.
        assert "say what it covers" in low, report_type
        assert "their grouping and unit words follow the report's language" in low, report_type


def test_the_indicator_table_has_a_ceiling_and_says_what_stays():
    # With every group and no ceiling the tables ran to 34-68 rows and one report took
    # 136 s of a 240 s limit.
    from rag.chain import _INDICATOR_SYSTEM_PROMPT
    low = _INDICATOR_SYSTEM_PROMPT.lower()
    assert "in at most 30 rows" in low
    assert "widest scope" in low and "latest reference date" in low
    assert "is incomplete" not in low
    assert "a cumulative value is dated by its span" in low
    assert "followed by '(published)'" in low
    assert "a press release's dateline is a publication date" in low
