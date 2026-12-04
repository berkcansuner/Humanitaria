"""Unit tests for rag.citations — citation normalisation for generated reports."""
from rag.citations import (
    expand_citation_groups,
    cited_indices,
    _is_valid_source,
    _cap_citation_runs,
    normalize_citations,
    normalize_table_delimiters,
    spell_out_millions,
)


class TestExpandCitationGroups:
    def test_expands_grouped_to_singles(self):
        assert expand_citation_groups("deteriorated [1, 3, 4].") == "deteriorated [1][3][4]."

    def test_leaves_single_and_plain_text_untouched(self):
        assert expand_citation_groups("clashes [2] intensified.") == "clashes [2] intensified."

    def test_empty_is_safe(self):
        assert expand_citation_groups("") == ""


class TestCitedIndices:
    def test_collects_single_and_grouped(self):
        assert cited_indices("a [1] b [3, 4] c [1]") == {1, 3, 4}

    def test_empty_when_none(self):
        assert cited_indices("no citations here") == set()


class TestIsValidSource:
    def test_valid_with_url_and_title(self):
        assert _is_valid_source({"url": "http://x", "title": "T"}) is True

    def test_invalid_missing_url_or_title(self):
        assert _is_valid_source({"title": "T"}) is False
        assert _is_valid_source({"url": "http://x"}) is False

    def test_invalid_country_index_artefact(self):
        assert _is_valid_source(
            {"url": "http://x", "title": "Sudan", "doctype": "country", "country": "Sudan"}
        ) is False


class TestCapCitationRuns:
    def test_trims_run_to_two(self):
        assert _cap_citation_runs("access constrained [1][4][9][10].") == "access constrained [1][4]."

    def test_leaves_short_runs(self):
        assert _cap_citation_runs("a [1][2] b [3].") == "a [1][2] b [3]."


class TestNormalizeCitations:
    def _sources(self):
        return [
            {"index": 1, "url": "http://a", "title": "A"},
            {"index": 2, "url": "http://b", "title": "B"},
            {"index": 3, "url": "http://c", "title": "C"},
        ]

    def test_renumbers_contiguously_by_first_appearance(self):
        # Only sources 3 and 1 are cited (in that order) → remapped to 1, 2.
        content, sources = normalize_citations("First [3]. Then [1].", self._sources())
        assert content == "First [1]. Then [2]."
        assert [s["index"] for s in sources] == [1, 2]
        assert [s["title"] for s in sources] == ["C", "A"]

    def test_keep_uncited_appends_the_rest_after_the_cited(self):
        # Indicator reports: the table carries no [n], so the documents it draws on are
        # never cited; they stay in the list, after the cited ones (Yemen 2026-11-16).
        content, sources = normalize_citations("Only [3].", self._sources(), keep_uncited=True)
        assert content == "Only [1]."
        assert [s["title"] for s in sources] == ["C", "A", "B"]
        assert [s["index"] for s in sources] == [1, 2, 3]

    def test_expands_group_then_renumbers(self):
        content, sources = normalize_citations("Both [1, 3] matter.", self._sources())
        assert content == "Both [1][2] matter."
        assert [s["title"] for s in sources] == ["A", "C"]

    def test_drops_marker_without_valid_source(self):
        # Source 2 is a country artefact → its [2] marker is dropped (with its space).
        sources = [
            {"index": 1, "url": "http://a", "title": "A"},
            {"index": 2, "url": "http://b", "title": "Sudan", "doctype": "country", "country": "Sudan"},
        ]
        content, out = normalize_citations("Valid [1] then dead [2].", sources)
        assert content == "Valid [1] then dead."
        assert [s["index"] for s in out] == [1]

    def test_empty_content_or_sources_is_safe(self):
        assert normalize_citations("", self._sources()) == ("", self._sources())
        assert normalize_citations("text [1]", []) == ("text [1]", [])


class TestNormalizeTableDelimiters:
    def test_repairs_collapsed_overpadded_delimiter(self):
        # An LLM padded the separator into one giant cell (interior pipes lost) → the
        # column count no longer matches the 4-column header, so marked would reject it.
        content = (
            "## Indicator Table\n\n"
            "| Indicator | Latest value | As of | Source |\n"
            "| :" + "-" * 5000 + " |\n"
            "| IPC Phase | Phase 4 | 2026-05 | [1] |\n"
        )
        out = normalize_table_delimiters(content)
        assert "| --- | --- | --- | --- |" in out
        assert "-" * 5000 not in out  # bloat trimmed

    def test_wellformed_delimiter_collapsed_but_alignment_kept(self):
        content = (
            "| A | B |\n"
            "| :------------ | ------------: |\n"
            "| 1 | 2 |\n"
        )
        out = normalize_table_delimiters(content)
        assert "| :--- | ---: |" in out

    def test_leaves_thematic_break_untouched(self):
        # A bare '---' with no table header above it is a horizontal rule, not a delimiter.
        content = "Some prose paragraph.\n\n---\n\nMore prose."
        assert normalize_table_delimiters(content) == content

    def test_noop_without_pipes_or_empty(self):
        assert normalize_table_delimiters("") == ""
        assert normalize_table_delimiters("no tables here") == "no tables here"

    def test_wellformed_plain_delimiter_unchanged(self):
        content = "| A | B |\n| --- | --- |\n| 1 | 2 |"
        assert normalize_table_delimiters(content) == content


class TestSortCitationRuns:
    """2026-11-18: an indicator report read "lean season [5][2]"; a run of adjacent
    markers reads in ascending order, without changing the numbering."""

    def test_sorts_a_run_ascending(self):
        from rag.citations import sort_citation_runs
        assert sort_citation_runs("lean season [5][2].") == "lean season [2][5]."
        assert sort_citation_runs("assistance [3][1] and [10][9][2]") == "assistance [1][3] and [2][9][10]"

    def test_drops_duplicates_within_a_run(self):
        from rag.citations import sort_citation_runs
        assert sort_citation_runs("a [3][1][3] b") == "a [1][3] b"

    def test_leaves_everything_else_alone(self):
        from rag.citations import sort_citation_runs
        for text in ("a [5] b [2]", "a [5]  [2]", "a [5], [2]", "a [5]\n[2]", "a [2][5]",
                     "a [2] [5]", "no markers", "", "[1, 3]"):
            assert sort_citation_runs(text) == text

    def test_saved_reports_store_runs_in_order(self):
        sources = [{"index": i, "url": f"http://{i}", "title": str(i)} for i in (1, 2, 5)]
        content, _ = normalize_citations("A [2]. B [5][2].", sources)
        assert content == "A [1]. B [1][2]."


    def test_markers_one_space_apart_are_one_run(self):
        # Review 2026-11-18: chips render "[5] [2]" side by side, so it is one run too.
        from rag.citations import sort_citation_runs
        assert sort_citation_runs("lean season [5] [2].") == "lean season [2] [5]."
        assert sort_citation_runs("a [5][3] [2] b") == "a [2][3] [5] b"
        assert sort_citation_runs("a [3] [1] [3] b") == "a [1] [3] b"


class TestSpellOutMillions:
    # A Myanmar table kept a source's "Over 4M people" and "At least 10.1M people" in two
    # runs, the second with a prompt rule that named '4M' as its example.
    def test_english_report(self):
        row = "| Internally displaced persons | Over 4M people [4] | 26 October 2026 |"
        assert spell_out_millions(row, "en") == (
            "| Internally displaced persons | Over 4 million people [4] | 26 October 2026 |")
        assert spell_out_millions("At least 10.1M people", "en") == "At least 10.1 million people"

    def test_turkish_report_takes_the_turkish_decimal_comma(self):
        assert spell_out_millions("En az 10.1M kişi", "tr") == "En az 10,1 milyon kişi"
        assert spell_out_millions("US$ 2,7M", "en") == "US$ 2.7 million"

    def test_leaves_everything_else_alone(self):
        for text in ("M23 fighters", "4 MT of supplies", "1,200MT", "COVID-19", "H5N1",
                     "4.5 million people [3]", "a 5 Mw earthquake", "1,200M"):
            assert spell_out_millions(text, "en") == text
