"""Gom các câu bot trả lời hỏng ở mọi cổng (Zalo, WeChat, trang Hỏi đáp) để sửa bot mà không chờ người dùng phát hiện
(ZALO-BOT-01 "Câu cần xem", specs/bot-zalo-trang.md).

Nhật ký chỉ ghi `not_sure`, `error`… khi bot tự thấy hỏng; phần lớn câu hỏng là câu bot trả lời trơn tru "chưa tra được", kể thiếu, hay
sai ý rồi người hỏi phải nhắn lại. Mỗi lượt được xét theo các dấu hiệu `REASONS`, chỉ bằng luật chữ, không gọi model. Câu sai mà trơn
tru và không ai chê thì không dấu hiệu nào bắt được: danh sách là phần thấy được, không phải mọi câu sai.

Nguồn, chỉ đọc: nhật ký `log/`, hộp thư `hop-thu/`, cuộc hỏi web `cuoc/` của bộ não Zalo và của bộ não WeChat (thư mục trạng thái cạnh
nhau). Tính lại mỗi lần xem, không có file danh sách. Lượt đã xử lý ghi ở `cau-hong.json` (0600): mã lượt, giờ, ghi chú; không có chữ.

Trang Bot Zalo, tab "Cần xem" (chỉ quản lý), một dòng trên socket kênh web:

    {"v":1,"type":"zalo_cau_hong","login":"…"} → {"cau": [{"id","luc","cong","loai","ai","hoi","dap","ly_do","sau","xong"}], "so_chua", "tu"}

Câu hỏi trên trang Hỏi đáp chỉ trả cho chính người hỏi (HOI-MAN-01: mỗi người chỉ thấy cuộc của mình). Lệnh dưới đây thấy đủ mọi người.

    python -B -m zalo_bot.cau_hong [--tu YYYY-MM-DD] [--den YYYY-MM-DD] [--ca-xong]      xem (có tên khách: không chép ra ngoài)
    python -B -m zalo_bot.cau_hong --xong MÃ [MÃ …] --ghi-chu "#1040"                    đánh dấu đã xử lý
"""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import hashlib
import json
import re
import sys
import time
from dataclasses import dataclass
from pathlib import Path

from . import config, cuoc, hop_thu, protocol, xem_nhom
from .state import write_atomic
from .tools import fold

FILE_NAME = "cau-hong.json"
DEFAULT_DAYS = 7
NEXT_MS = 600_000            # tin sau của người hỏi còn tính là nói về câu vừa rồi: 10 phút
MAX_MARKS = 2000
PAGE_DAYS = 14
PAGE_ITEMS = 100
PAGE_BYTES = 280_000         # dưới trần một dòng trả lời của API (v7_hoi.MAX_REPLY_BYTES)
CUT = {"hoi": 600, "dap": 1500, "sau": 600, "ai": 100}
# Mã lý do → chữ hiện trên trang, xếp từ chắc tới đoán.
REASONS = {"bao_sai": "Người hỏi báo sai", "chua_chac": "Bot báo chưa chắc số", "loi": "Bot lỗi hoặc quá lâu", "che": "Người hỏi chê",
           "nhan_sai": "Bot nhận đã trả lời sai", "chiu": "Bot nói chưa tra được hoặc chưa kể đủ", "hoi_lai": "Phải hỏi lại câu đó"}
OUTCOMES = {"not_sure": "chua_chac", "refused": "chua_chac", "error": "loi", "too_slow": "loi", "over_budget": "loi", "late_queued": "loi",
            "rate_limited": "loi", "busy": "loi"}
# Các mẫu so trên chữ đã bỏ dấu, viết thường (`tools.fold`), vì người hỏi hay gõ không dấu.
_CANNOT = re.compile(
    r"\b(?:chua|khong) (?:tra|xem|lay|liet ke|ke|quet|tim|dem|dung|ve|tinh|xuat|hien)(?: [\w/]+){0,3}? duoc\b"
    r"|\b(?:chua|khong) (?:tim )?thay (?:cong cu|so nao)"
    r"|\bcong cu (?:cung )?(?:khong|chua|chi)\b"
    r"|\bchi (?:xem|tra|ke|liet ke)(?: [\w/]+){0,2}? duoc\b(?! so\b)"     # "chỉ xem được sổ": bot không ghi sổ, cố ý
    r"|\bduoc mot phan\b|\bmoi thay \d|\bkhong len (?:duoc )?man\b")
_PARTIAL = re.compile(r"\bcon \d[\d.]* [^.\n]{0,60}?\b(?:chua|khong) (?:ke|hien|len man|co ten)\b|\bchua hien\b")
_TOP = re.compile(r"\btop\b|\bnhat\b|\bmay (?:khach|so) dau\b")
_COMPLAINT = re.compile(
    r"\bsai\b(?! gon)|\bnham\b|\bky (?:vay|qua|the)\b|\bsao (?:lai |ma )?(?:ko|k|khong|hong|chua|thieu|chi|moi co)\b"
    r"|\b(?:khong|ko|k|chua|hong) (?:dung|hieu|phai|du|chinh xac)\b|\b(?:bi|search|ke|tim) thieu\b|\b(?:kiem tra|dem|tinh) lai\b"
    r"|\b(?:co|chac) dung\b|\bluon ma\b")
# Câu bot viết luôn có dấu: so nguyên dấu, để "ảnh nội dung" không thành "anh nói đúng".
_ADMITS = re.compile(r"\b(?:bạn|anh/chị|anh|chị) nói đúng\b|\b(?:mình|em|bot|(?:câu|số|lần) trước) (?:\w+ )?(?:sai|nhầm|thiếu)\b")
_STOP = frozenset(re.findall(r"\w+", "a ah ak anh ban bot chi cho co cua di do duoc e em gi giup ha hay ho k khong ko la lai luon minh nao ne nha "
                             "nhe oi the thi toi tui u va vay voi"))


@dataclass(frozen=True)
class View:
    login: str


EVENTS = (View,)


def parse(kind: object, data: dict, login: str) -> View | None:
    return View(login) if kind == "zalo_cau_hong" and set(data) == {"v", "type", "login"} else None


def sources(cfg: config.Config) -> list[tuple[str, Path]]:
    """(cổng, thư mục trạng thái của bộ não). Bộ não WeChat là tiến trình riêng, cùng user, thư mục cạnh bộ não Zalo."""
    return [("zalo", cfg.state_dir), ("wechat", cfg.state_dir.parent / "wechat-bot")]


def _words(text: str) -> frozenset[str]:
    return frozenset(re.findall(r"\w+", fold(text))) - _STOP


def asked_again(first: str, after: str) -> bool:
    """Câu sau hỏi lại câu trước: cùng các chữ chính, hay thêm bớt chữ ("cụ thể" → "cụ thể 32 khách"). Đổi tên, đổi tháng là câu khác."""
    one, two = _words(first), _words(after)
    small, big = sorted((one, two), key=len)
    return bool(small) and small <= big and len(big) <= 3 * len(small) + 2


def reasons(outcome: str, question: str, answer: str, after: list[tuple[str, str]], flagged: bool) -> list[str]:
    """Lý do một lượt cần xem, theo thứ tự `REASONS`. `after`: các tin (chữ, câu bot đáp) người hỏi nhắn ngay sau đó."""
    found = {OUTCOMES[outcome]} if outcome in OUTCOMES else set()
    if flagged:
        found.add("bao_sai")
    plain = fold(answer)
    if _CANNOT.search(plain) or (_PARTIAL.search(plain) and not _TOP.search(fold(question))):
        found.add("chiu")
    if answer or found:
        if any(_COMPLAINT.search(fold(text)) for text, _reply in after):
            found.add("che")
        if any(_ADMITS.search(reply.lower()) for _text, reply in after[:1]):
            found.add("nhan_sai")
        if after and not answer.rstrip().endswith("?") and asked_again(question, after[0][0]):     # bot hỏi "Sổ X?" thì gõ lại tên là trả lời
            found.add("hoi_lai")
    return [name for name in REASONS if name in found]


def _item(gate: str, turn: dict, after: list[dict]) -> dict | None:
    near = []
    for item in after:          # lời chê nói về câu bot vừa trả lời: dừng ở tin kế được bot trả lời
        if not 0 <= item["luc"] - turn["xong_luc"] <= NEXT_MS:
            break
        near.append((item["hoi"], item["dap"]))
        if item["dap"]:
            break
    why = reasons(turn["ket_qua"], turn["hoi"], turn["dap"], near, turn["bao_sai"])
    if not why:
        return None
    code = hashlib.sha256(f"{gate}|{turn['luc']}|{turn['hoi']}".encode()).hexdigest()[:16]
    return {"id": code, "luc": turn["luc"], "cong": gate, "loai": turn["loai"], "ai": turn["ai"], "hoi": turn["hoi"], "dap": turn["dap"], "ly_do": why,
            "sau": near[0][0] if near else None}


def _chat_turns(rows: list[dict], records: list[dict], kind: str) -> list[dict]:
    """Lượt hỏi của một cuộc nhắn tin, cũ trước; kể cả tin bot không trả lời (người khác chê trong nhóm)."""
    out = []
    for turn in xem_nhom.build_group("0", records, rows)["luot"]:
        answer = "\n".join(turn["bot_tra_loi"]) if turn["nhom_ket_qua"] != "bo_loc" else ""
        out.append({"luc": turn["luc"], "xong_luc": turn["ket_thuc"], "ket_qua": turn["ket_qua"], "loai": kind, "ai": turn["nguoi"], "hoi": turn["cau_hoi"] or "",
                    "dap": answer, "bao_sai": bool(turn["bao_sai"])})
        out += [{"luc": row["luc"], "xong_luc": row["luc"], "ket_qua": "bo_qua", "loai": kind, "ai": row["nguoi"], "hoi": row["chu"] or "", "dap": "", "bao_sai": False}
                for row in turn["sau"]]
    return sorted(out, key=lambda item: item["luc"])


def _inbox(gate: str, folder: Path, log: list[dict], since: int, until: int) -> list[dict]:
    """Câu cần xem trong hộp thư Zalo hay WeChat. Nhật ký chat riêng không ghi mã cuộc: nối theo đúng chữ câu hỏi và giờ."""
    boxes = folder / hop_thu.DIR_NAME
    store, out = hop_thu.Store(boxes), []
    mine = [r for r in log if r.get("msg_id") and not r.get("kenh")]
    owner = {r["msg_id"]: r["group_id"] for r in mine if r.get("group_id")}
    private = [r for r in mine if r["msg_id"] not in owner]
    for path in sorted(boxes.glob("[gu]-*")) if boxes.is_dir() else []:
        if not hop_thu.KEY.fullmatch(path.name):
            continue
        rows = [row for row in store.read(path.name, until, hop_thu.MAX_ROWS) if since - xem_nhom.BACK_MS <= row["luc"] < until]
        group = path.name[0] == "g"
        if group:
            records = [r for r in mine if owner.get(r["msg_id"]) == path.name[2:]]
        else:
            asked = [(row["chu"], row["luc"]) for row in rows if row["chieu"] == "vao" and row["chu"]]
            ids = {r["msg_id"] for r in private if any(text == r.get("question") and 0 <= r["ms"] + xem_nhom.SLACK_MS - luc <= xem_nhom.BACK_MS
                                                       for text, luc in asked)}
            records = [r for r in private if r["msg_id"] in ids]
        turns = _chat_turns(rows, records, "nhom" if group else "rieng")
        out += [item for i, turn in enumerate(turns) if turn["ket_qua"] not in xem_nhom.FILTER and (item := _item(gate, turn, turns[i + 1:]))]
    return out


def _web(folder: Path, log: list[dict], until: int, only: str | None) -> list[dict]:
    """Câu cần xem trên trang Hỏi đáp; `only`: chỉ của login này. Cuộc đã xóa hay quá cũ chỉ còn câu hỏi và kết quả trong nhật ký."""
    chats, said = cuoc.Store(folder / cuoc.DIR_NAME), {}
    rows = [r for r in log if r.get("kenh") == "web" and r.get("ref") and r.get("login") and only in (None, r["login"])]
    for login in sorted({r["login"] for r in rows}):
        with contextlib.suppress(cuoc.ChatError):       # file cuộc hỏng, hay cuộc vừa bị xóa: còn câu hỏi trong nhật ký
            for brief in chats.listing(login, until):
                for turn in chats.get(login, brief["id"], until)["luot"]:
                    said[(login, turn["ref"])] = (turn["tra_loi"], brief["id"])
    flagged = {(r["login"], r["ref"]) for r in rows if r["outcome"] == "flagged"}
    turns = []
    for r in rows:
        if r["outcome"] in ("flagged", "reset", "loi_dan"):
            continue
        key = (r["login"], r["ref"])
        answer, chat = said.get(key, ("", None))
        turns.append({"luc": r["ms"], "xong_luc": r["ms"], "ket_qua": r["outcome"], "loai": "web", "ai": r["login"].split("@")[0], "hoi": r.get("question") or "", "dap": answer,
                      "bao_sai": key in flagged, "cuoc": chat or r["login"]})
    return [item for i, turn in enumerate(turns)
            if (item := _item("web", turn, [later for later in turns[i + 1:] if later["cuoc"] == turn["cuoc"]]))]


def load_marks(path: Path) -> dict[str, dict]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    rows = data.get("xong") if isinstance(data, dict) else None
    return {key: row for key, row in rows.items() if isinstance(row, dict) and isinstance(row.get("luc"), int)} if isinstance(rows, dict) else {}


def mark(cfg: config.Config, ids: list[str], note: str, now_ms: int) -> int:
    """Đánh dấu đã xử lý; giữ `MAX_MARKS` dấu mới nhất. Trả số dấu mới thêm."""
    path = cfg.state_dir / FILE_NAME
    marks = load_marks(path)
    fresh = {code: {"luc": now_ms, "ghi_chu": note[:200]} for code in ids}
    added = len(set(fresh) - set(marks))
    kept = sorted({**marks, **fresh}.items(), key=lambda item: -item[1]["luc"])[:MAX_MARKS]
    write_atomic(path, json.dumps({"xong": dict(kept)}, ensure_ascii=False, sort_keys=True).encode("utf-8"), 0o600)
    return added


def collect(cfg: config.Config, since: int, until: int, web_login: str | None = None) -> list[dict]:
    """Câu cần xem trong khoảng, mới trước; `xong` là dấu đã xử lý hay None. `web_login`: câu trên trang Hỏi đáp chỉ lấy của người này."""
    marks, out = load_marks(cfg.state_dir / FILE_NAME), []
    for gate, folder in sources(cfg):
        log = xem_nhom.read_log(folder / "log", since, until)
        out += _inbox(gate, folder, log, since, until)
        if gate == "zalo":
            out += _web(folder, log, until, web_login)
    return [{**item, "xong": marks.get(item["id"])} for item in sorted(out, key=lambda item: -item["luc"])]


def _cut(text: str | None, limit: int) -> str | None:
    return text if text is None or len(text) <= limit else text[:limit - 1] + "…"


def _line(payload: dict) -> bytes:
    return (json.dumps({"v": protocol.VERSION, **payload}, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def page(cfg: config.Config, login: str, now_ms: int) -> bytes:
    """Dòng trả cho trang: câu chưa xử lý trước, rồi câu đã xử lý, mỗi nhóm mới trước; quá trần thì bỏ từ cuối."""
    since = now_ms - PAGE_DAYS * 86_400_000
    items = collect(cfg, since, now_ms + 1, login)
    waiting = [item for item in items if not item["xong"]]
    rows = [{**item, **{name: _cut(item[name], limit) for name, limit in CUT.items()}}
            for item in (waiting + [item for item in items if item["xong"]])[:PAGE_ITEMS]]
    while len(line := _line({"type": "zalo_cau_hong", "ok": True, "loi": None, "cau": rows, "so_chua": len(waiting), "tu": since})) > PAGE_BYTES:
        rows.pop()
    return line


async def handle(web, event: View) -> bytes:
    """Đọc file ở luồng riêng: bộ não vẫn nhận tin trong lúc gom."""
    service = web.service
    try:
        return await asyncio.to_thread(page, service.cfg, event.login, int(service.clock() * 1000))
    except (OSError, ValueError):
        return _line({"type": "zalo_cau_hong", "ok": False, "loi": "doc"})


def render(items: list[dict]) -> str:
    out = []
    for item in items:
        done = item["xong"]
        out += [f"[{xem_nhom._at(item['luc'])}] {item['id']} {item['cong']}/{item['loai']} · {', '.join(REASONS[name] for name in item['ly_do'])}"
                + (f" · ĐÃ XỬ LÝ {done.get('ghi_chu') or ''}" if done else ""),
                f"  Hỏi: {item['hoi'] or '(không có chữ)'}", f"  Bot: {item['dap'] or '(không còn chữ trả lời)'}"]
        if item["sau"]:
            out.append(f"  Sau đó: {item['sau']}")
    return "\n".join([*out, f"--- {len(items)} câu cần xem"])


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="cau_hong", description="Các câu bot trả lời hỏng ở mọi cổng (chỉ đọc, trừ --xong).")
    parser.add_argument("--tu")
    parser.add_argument("--den")
    parser.add_argument("--ca-xong", action="store_true", help="hiện cả câu đã xử lý")
    parser.add_argument("--xong", nargs="+", metavar="MÃ")
    parser.add_argument("--ghi-chu", default="")
    args = parser.parse_args(argv)
    now_ms = int(time.time() * 1000)
    try:
        cfg = config.from_env()
        if args.xong:
            if not all(hop_thu.CHAT_ID.fullmatch(code) for code in args.xong):
                raise ValueError("mã lượt là 16 ký tự hex ở đầu mỗi câu")
            print(f"đã đánh dấu {mark(cfg, args.xong, args.ghi_chu, now_ms)} câu")
            return 0
        since = xem_nhom.parse_day(args.tu) if args.tu else now_ms - DEFAULT_DAYS * 86_400_000
        until = xem_nhom.parse_day(args.den, end=True) if args.den else now_ms + 1
        items = collect(cfg, since, until)
    except (OSError, ValueError) as error:
        print(f"cau_hong: {type(error).__name__}: {error}", file=sys.stderr)
        return 2
    print(render([item for item in items if args.ca_xong or not item["xong"]]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
