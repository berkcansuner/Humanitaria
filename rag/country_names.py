"""Country names as a report's language writes them.

The index holds ReliefWeb's English names ("Syrian Arab Republic"), and that is the
value reports are filtered and stored by. A Turkish report's PDF names its country
in Turkish; English keeps ReliefWeb's name but for the ones written out below.
The Turkish names are the interface's own (frontend/src/locales/countries.tr.json);
a test keeps the two files the same.
"""
import json
from pathlib import Path

_NAMES = {
    "tr": json.loads((Path(__file__).parent / "country_names.tr.json").read_text(encoding="utf-8")),
    "en": {"occupied Palestinian territory": "Palestine"},
}


def country_label(name: str, language: str) -> str:
    """*name* in *language*; a name the language has no entry for is returned as it is."""
    return _NAMES.get(language, {}).get(name, name)
