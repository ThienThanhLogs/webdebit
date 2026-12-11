"""Báo sai → bản nháp câu chấm (ZALO-BOT-01 "Chấm theo chuẩn ngành", 12/12/2026).

Người thử bấm "Báo sai" trên web hay trả lời "sai, …" trong nhóm Zalo: bộ não ghi một dòng `outcome: "flagged"` (xem
`xem_nhom.py`). Lệnh này đọc các dòng đó và thêm một mục nháp mỗi câu bị chê vào file `--cau-them` của bộ chấm, để câu bot từng
trả lời sai thành câu chấm (đọc lỗi thật, biến lỗi thành ca thử), người điền `dap_an` sau:

    python -B -m zalo_bot.bao_sai_nhap --cau-them FILE [--tu YYYY-MM-DD] [--den YYYY-MM-DD] [--thu]

Chạy trên hao dưới user của bộ não (cùng cách chạy bộ chấm, xem runbook), để file ghi ra đọc lại được. File có tên khách, số tiền thật,
nên chỉ ở thư mục trạng thái của bộ não (0600), không vào repo; màn hình chỉ in số đếm.

Mục nháp (khóa `nhap` làm bộ chấm bỏ qua cho tới khi người điền đáp án và xóa khóa đó):

    {"cau": "…", "nhom": "bao_sai", "kho": true, "nhap": true, "dap_an": [], "nguon": "web"|"zalo", "luc": "YYYY-MM-DD",
     "ghi_chu": "<người báo viết gì>", "tra_loi_bi_che": "<bot đã trả lời gì>"}

Nguồn: web (dòng `flagged` kèm `ref`, câu hỏi ở dòng `answered` cùng `ref`, chữ bot trả lời ở cuộc hỏi `cuoc/`) và nhóm Zalo
(`xem_nhom.collect`: câu hỏi, chữ bot trả lời, ghi chú báo sai). Chat riêng Zalo chưa gom, như `xem_nhom`. Câu đã có trong file
(không phân biệt hoa thường, dấu, dấu câu, khoảng trắng) không thêm lần nữa; file chưa có thì tạo mới.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
import time
from dataclasses import dataclass
from pathlib import Path

from . import cham_hai_bo, config, cuoc, state, tools, xem_nhom
from .state import VN

DEFAULT_DAYS = 30
BACK_MS = 7 * 86_400_000     # câu trả lời bị chê có thể ghi trước ngày báo: đọc nhật ký lùi thêm chừng này để tìm câu hỏi
MAX_QUESTION = cham_hai_bo.MAX_TEXT_IN
MAX_ANSWER = 1500
GROUP = "bao_sai"


@dataclass(frozen=True)
class Flagged:
    source: str          # "web" | "zalo"
    ms: int
    question: str
    answer: str
    note: str


def _day(ms: int) -> str:
    return dt.datetime.fromtimestamp(ms / 1000, VN).strftime("%Y-%m-%d")


def zalo_items(cfg: config.Config, since: int, until: int) -> tuple[list[Flagged], int]:
    """(các câu nhóm Zalo bị báo sai, số báo sai không gắn được câu hỏi)."""
    data = xem_nhom.collect(cfg, since, until, None, True)
    items, lost = [], 0
    for group in data["nhom"]:
        lost += len(group["bao_sai_roi"])
        for turn in group["luot"]:
            if not turn["bao_sai"]:
                continue
            if not turn["cau_hoi"]:
                lost += len(turn["bao_sai"])
                continue
            note = " | ".join(flag["ghi_chu"] for flag in turn["bao_sai"] if flag.get("ghi_chu"))
            items.append(Flagged("zalo", turn["bao_sai"][0]["luc"], turn["cau_hoi"], "\n".join(turn["bot_tra_loi"]), note))
    return items, lost


def _web_answer(chats: cuoc.Store, login: str, ref: str, now_ms: int) -> str:
    """Chữ bot đã trả lời cho lượt `ref` của login, trong các cuộc còn giữ; không thấy thì rỗng."""
    try:
        for brief in chats.listing(login, now_ms):
            for item in chats.get(login, brief["id"], now_ms)["luot"]:
                if item["ref"] == ref:
                    return item["tra_loi"]
    except cuoc.ChatError:
        pass
    return ""


def web_items(cfg: config.Config, since: int, until: int) -> tuple[list[Flagged], int]:
    """(các câu trên web bị báo sai, số báo sai không tìm thấy câu hỏi trong nhật ký)."""
    log = xem_nhom.read_log(cfg.log_dir, since - BACK_MS, until)
    asked = {(row["login"], row["ref"]): row for row in log
             if row.get("kenh") == "web" and row["outcome"] == "answered" and row.get("ref") and row.get("login")}
    chats = cuoc.Store(cfg.state_dir / cuoc.DIR_NAME)
    items, lost, seen = [], 0, set()
    for row in log:
        if row.get("kenh") != "web" or row["outcome"] != "flagged" or not since <= row["ms"] < until:
            continue
        key = (row.get("login"), row.get("ref"))
        if key in seen:
            continue
        seen.add(key)
        question = (asked.get(key) or {}).get("question")
        if not isinstance(question, str) or not question.strip():
            lost += 1
            continue
        items.append(Flagged("web", row["ms"], question, _web_answer(chats, str(key[0]), str(key[1]), until), ""))
    return items, lost


def key(question: str) -> str:
    """Khóa so câu trùng: chữ thường, bỏ dấu tiếng Việt, bỏ dấu câu, gộp khoảng trắng."""
    return " ".join("".join(ch if ch.isalnum() else " " for ch in tools.fold(question)).split())


def existing_keys(items: list) -> set[str]:
    return {key(item if isinstance(item, str) else str(item.get("cau", ""))) for item in items if isinstance(item, (str, dict))}


def draft(item: Flagged) -> dict:
    return {"cau": item.question.strip(), "nhom": GROUP, "kho": True, "nhap": True, "dap_an": [], "nguon": item.source,
            "luc": _day(item.ms), "ghi_chu": item.note[:500], "tra_loi_bi_che": item.answer[:MAX_ANSWER]}


def merge(items: list, found: list[Flagged]) -> tuple[list, dict]:
    """Thêm nháp của `found` vào cuối `items` (mục có sẵn giữ nguyên): bỏ câu quá dài hay trùng. Trả (danh sách mới, số đếm)."""
    taken = existing_keys(items)
    out, counts = list(items), {"them": 0, "trung": 0, "qua_dai": 0}
    for item in sorted(found, key=lambda row: row.ms):
        text = item.question.strip()
        if len(text) > MAX_QUESTION:
            counts["qua_dai"] += 1
        elif key(text) in taken:
            counts["trung"] += 1
        else:
            taken.add(key(text))
            out.append(draft(item))
            counts["them"] += 1
    return out, counts


def run(cfg: config.Config, target: Path, since: int, until: int, dry: bool = False) -> dict:
    """Đọc báo sai, thêm nháp vào `target` (ghi nguyên tử 0600 khi có mục mới và không `dry`). File có sẵn sai khuôn: `ValueError`."""
    try:
        items = json.loads(target.read_text(encoding="utf-8")) if target.exists() else []
    except (OSError, ValueError) as error:
        raise ValueError("file_sai") from error
    if not isinstance(items, list):
        raise ValueError("file_sai")
    zalo, zalo_lost = zalo_items(cfg, since, until)
    web, web_lost = web_items(cfg, since, until)
    merged, counts = merge(items, web + zalo)
    if counts["them"] and not dry:
        state.write_atomic(target, json.dumps(merged, ensure_ascii=False, indent=1).encode("utf-8"), 0o600)
    return {"web": len(web), "zalo": len(zalo), "khong_gan_duoc": web_lost + zalo_lost, **counts, "tong_muc": len(merged),
            "nhap_chua_dien": sum(1 for item in merged if isinstance(item, dict) and item.get("nhap"))}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="bao_sai_nhap", description="Thêm câu bị báo sai vào file câu thật của bộ chấm (bản nháp).")
    parser.add_argument("--cau-them", type=Path, required=True, help="file JSON của `v7_zalo_bot_eval.py --cau-them` (tạo nếu chưa có)")
    parser.add_argument("--tu", help=f"ngày bắt đầu YYYY-MM-DD (giờ VN); mặc định {DEFAULT_DAYS} ngày trước")
    parser.add_argument("--den", help="ngày cuối YYYY-MM-DD, tính cả ngày đó; mặc định tới giờ")
    parser.add_argument("--thu", action="store_true", help="chỉ đếm, không ghi file")
    args = parser.parse_args(argv)
    now_ms = int(time.time() * 1000)
    try:
        since = xem_nhom.parse_day(args.tu) if args.tu else now_ms - DEFAULT_DAYS * 86_400_000
        until = xem_nhom.parse_day(args.den, end=True) if args.den else now_ms + 1
        got = run(config.from_env(), args.cau_them, since, until, args.thu)
    except (ValueError, OSError, config.ConfigError) as error:
        print(f"bao_sai_nhap: {type(error).__name__}: {error}", file=sys.stderr)
        return 1
    print(f"bao_sai_nhap: báo sai web {got['web']}, nhóm Zalo {got['zalo']}; không gắn được câu {got['khong_gan_duoc']}; "
          f"trùng câu đã có {got['trung']}; quá dài {got['qua_dai']}; {'sẽ thêm' if args.thu else 'đã thêm'} {got['them']} nháp; "
          f"file có {got['tong_muc']} mục, {got['nhap_chua_dien']} nháp chưa điền đáp án")
    return 0


if __name__ == "__main__":
    sys.exit(main())
