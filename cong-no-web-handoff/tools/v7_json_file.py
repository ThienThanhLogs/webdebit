"""Ghi file JSON nguyên tử cho các máy trên hao: người đọc (API, máy canh) không bao giờ thấy file ghi dở; mode 600 vì kết quả có thể
có tên khách và số tiền.

Tách từ runner giá (`v7_price_snapshot.write`) để lượt so sổ web với booking mỗi giờ không nạp mã đọc Sheet sổ nợ (đợt 1 của
specs/go-ma-theo-sheet-so-no.md).
"""

from __future__ import annotations

import json
import os
import pathlib
import tempfile


def write(data: dict, output: pathlib.Path) -> None:
    output.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=output.parent, prefix=f".{output.name}.", delete=False) as stream:
        temporary = pathlib.Path(stream.name)
        json.dump(data, stream, ensure_ascii=False)
        stream.write("\n")
    try:
        os.chmod(temporary, 0o600)
        os.replace(temporary, output)   # người đọc không bao giờ thấy file ghi dở
    finally:
        temporary.unlink(missing_ok=True)
