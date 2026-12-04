"""Citation normalisation for generated reports.

Server-side port of the frontend renumberCitations (frontend/src/utils/
renumberCitations.js): expand grouped citations, keep only the cited + displayable
sources, and renumber the inline [n] markers and the source list to a contiguous
1..N sequence by first appearance. Produces clean, self-consistent data for both
the stored report (PDF render) and the on-screen view, so the Sources section can
never go out of sync with the cited markers.
"""
import re

# A grouped citation like "[1, 3, 4]" (two or more numbers).
_GROUP_RE = re.compile(r"\[(\d+(?:\s*,\s*\d+)+)\]")
# A single citation "[n]" with an optional leading space (so a dropped marker takes
# its space with it instead of leaving a double space).
_SINGLE_RE = re.compile(r"( ?)\[(\d+)\]")

# Run of consecutive citations "[a][b][c]...". Used to cap a pile of citations down
# to the most relevant few, since RAG models tend to over-cite (one statement can
# arrive carrying 5-7 markers, which reads as clutter in a prose report).
_RUN_RE = re.compile(r"(?:\[\d+\]){2,}")
# Backstop for the prompt's one-source-per-fact rule: a single spot keeps at most 2
# consecutive markers. The prompt forbids citing the corroborating documents that echo
# one claim; this trims any 3+ pile (e.g. [1][4][9][10] / [2][3][4]) the model still
# emits. Genuine multi-fact synthesis cites each fact separately (markers split by text,
# not consecutive), so it stays intact.
_MAX_CITES_PER_SPOT = 2


def expand_citation_groups(text: str) -> str:
    """'deteriorated [1, 3, 4]' -> 'deteriorated [1][3][4]' so the single-[n] logic
    below reaches every cited number."""
    if not text:
        return text
    return _GROUP_RE.sub(
        lambda m: "".join(f"[{n.strip()}]" for n in m.group(1).split(",")), text
    )


def cited_indices(text: str) -> set:
    """All citation numbers in *text*, handling both single [n] and grouped [n, m]."""
    out = set()
    for grp in _GROUP_RE.findall(text):
        out.update(int(n.strip()) for n in grp.split(","))
    for n in re.findall(r"\[(\d+)\]", text):
        out.add(int(n))
    return out


def _is_valid_source(s: dict) -> bool:
    """A source that can render as a listed reference: has url + title and is not a
    country-index artefact (mirrors rag.rag_context._is_displayable_source for dicts)."""
    if not s.get("url") or not s.get("title"):
        return False
    if s.get("doctype") == "country" and s.get("title") == s.get("country"):
        return False
    return True


def _cap_citation_runs(text: str) -> str:
    """Trim any run of consecutive citations to the first _MAX_CITES_PER_SPOT, so a
    statement carrying a pile of markers ('[1][2][3][4][5]') reads cleanly. Markers
    dropped here that appear nowhere else fall out of the source list downstream."""
    def _trim(m):
        markers = re.findall(r"\[\d+\]", m.group(0))
        return "".join(markers[:_MAX_CITES_PER_SPOT])
    return _RUN_RE.sub(_trim, text)


# Markers side by side or one space apart: the interface shows both as adjacent chips.
_SPACED_RUN_RE = re.compile(r"\[\d+\](?: ?\[\d+\])+")


def sort_citation_runs(text: str) -> str:
    """Each run of markers that touch or stand one space apart in ascending order,
    duplicates in the run dropped ('[5][2]' -> '[2][5]', '[5] [2]' -> '[2] [5]',
    '[3][1][3]' -> '[1][3]'). The gaps between markers keep their places; the numbers
    themselves and everything else are left as they are."""
    if not text:
        return text

    def _sort(m):
        numbers = sorted({int(n) for n in re.findall(r"\d+", m.group(0))})
        gaps = re.findall(r"\]( ?)\[", m.group(0))
        return f"[{numbers[0]}]" + "".join(f"{gap}[{n}]" for gap, n in zip(gaps, numbers[1:]))

    return _SPACED_RUN_RE.sub(_sort, text)


def _looks_like_delimiter(line: str) -> bool:
    """True if *line* is a GFM table delimiter row: only pipes, dashes, colons and
    whitespace, with at least one dash. A bare '---' thematic break also matches, but
    the caller only rewrites it when the previous line is a table header (has a pipe)."""
    s = line.strip()
    if "-" not in s:
        return False
    return bool(re.fullmatch(r"[\s:|-]+", s))


def normalize_table_delimiters(text: str) -> str:
    """Repair GFM table delimiter rows so the frontend Markdown renderer (marked) parses
    the table. Report LLMs sometimes 'align' a table by padding the separator row with
    tens of thousands of dashes, which also drops the interior pipes — the row collapses
    to one giant cell whose column count no longer matches the header, and marked then
    renders the whole table as a <br>-joined paragraph (the Python PDF renderer is more
    tolerant, so only the web view breaks). This also trims the multi-KB bloat that such
    a row adds to the stored content.

    For each detected delimiter row whose preceding line is a table header: if the cell
    count already matches the header, collapse each cell to a compact '---' (preserving
    ':' alignment); otherwise rebuild the row as '| --- | ... |' with the header's column
    count. Non-table dashes (a '---' with no header above) are left untouched.
    """
    if not text or "|" not in text:
        return text
    lines = text.split("\n")
    for i in range(1, len(lines)):
        if not _looks_like_delimiter(lines[i]):
            continue
        header = lines[i - 1]
        if not header.strip() or "|" not in header:
            continue
        hcols = len(header.strip().strip("|").split("|"))
        cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
        if len(cells) == hcols:
            fixed = [
                (":" if c.startswith(":") else "") + "---" + (":" if c.endswith(":") else "")
                for c in cells
            ]
            lines[i] = "| " + " | ".join(fixed) + " |"
        else:
            lines[i] = "| " + " | ".join(["---"] * hcols) + " |"
    return "\n".join(lines)


# "4M", "10.1M": a number, at most two decimals, and a capital M that ends the word.
_MILLIONS_RE = re.compile(r"(?<![\w.,])(\d+)(?:[.,](\d{1,2}))?M\b")
_MILLION_WORD = {"tr": "milyon", "en": "million"}


def spell_out_millions(text: str, language: str) -> str:
    """Write a source's abbreviated millions ('Over 4M people', '10.1M') in the report's
    language: '4 million', '10.1 million', '10,1 milyon'. The digits are kept. The
    report prompts ask for this and the model still copied the abbreviation, so the
    notation is settled here."""
    word = _MILLION_WORD.get(language, "million")
    mark = "," if language == "tr" else "."

    def _spell(m: "re.Match") -> str:
        whole, decimals = m.group(1), m.group(2)
        return f"{whole}{mark + decimals if decimals else ''} {word}"

    return _MILLIONS_RE.sub(_spell, text)


def normalize_citations(content: str, sources, keep_uncited: bool = False):
    """Expand grouped citations, keep only cited + valid sources, and renumber the [n]
    markers and the source list to a contiguous 1..N by first appearance.

    keep_uncited: also list the valid sources nobody cited, after the cited ones (an
    indicator report: a table row the model leaves without its [n] marker keeps the
    document its value comes from in the list).

    Returns ``(content, sources)``. A marker with no valid/cited source is dropped
    (with its leading space) so the reader never sees a dead [n]. Safe on already-clean
    or empty input.
    """
    if not content or not sources:
        return content, sources

    content = _cap_citation_runs(expand_citation_groups(content))
    valid = {
        s["index"]: s
        for s in sources
        if s.get("index") is not None and _is_valid_source(s)
    }

    # Cited indices in order of first appearance in the (expanded) text.
    order = []
    for m in _SINGLE_RE.finditer(content):
        idx = int(m.group(2))
        if idx in valid and idx not in order:
            order.append(idx)

    remap = {old: i + 1 for i, old in enumerate(order)}

    new_content = _SINGLE_RE.sub(
        lambda m: (f"{m.group(1)}[{remap[int(m.group(2))]}]"
                   if int(m.group(2)) in remap else ""),
        content,
    )
    new_content = sort_citation_runs(new_content)
    new_sources = [{**valid[old], "index": remap[old]} for old in order]
    if keep_uncited:
        rest = [s for idx, s in valid.items() if idx not in remap]
        new_sources += [{**s, "index": len(order) + i + 1} for i, s in enumerate(rest)]
    return new_content, new_sources
