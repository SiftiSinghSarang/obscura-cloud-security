from __future__ import annotations

from collections.abc import Iterable
from typing import Any

_FORMULA_PREFIXES = ("=", "+", "@", "\t", "\r")


def _is_plain_number(text: str) -> bool:
    try:
        float(text)
        return True
    except ValueError:
        return False


def sanitize_csv_cell(value: Any) -> Any:
    """
    Neutralize CSV / Spreadsheet Formula Injection (OWASP CSV Injection).
    Preserves pure numeric values (int/float or plain negative numbers like '-4.5'),
    while prefixing potentially executable formula triggers (=, +, -, @, tab, CR) with `'`.
    """
    if value is None or isinstance(value, bool | int | float):
        return value
    text = str(value)
    if not text:
        return text
    stripped = text.lstrip(" ")
    if text[0] in _FORMULA_PREFIXES or (stripped and stripped[0] in _FORMULA_PREFIXES):
        return f"'{text}"
    if (text[0] == "-" or (stripped and stripped[0] == "-")) and not _is_plain_number(
        stripped
    ):
        return f"'{text}"
    return text


def sanitize_csv_row(row: Iterable[Any]) -> list[Any]:
    """Sanitize every cell in an outgoing CSV row."""
    return [sanitize_csv_cell(cell) for cell in row]
