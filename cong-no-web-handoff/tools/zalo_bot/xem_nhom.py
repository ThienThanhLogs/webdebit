"""Gom nhật ký nhóm thử của bot Zalo thành từng lượt hỏi đáp để người dùng đọc và cải thiện bot (ZALO-BOT-01, "Báo sai trên Zalo").

Chạy trên hao, chỉ đọc, in ra stdout (không ghi file; dữ liệu có tên khách, số tiền thật nên không vào repo):

    sudo -n /opt/webdebit-zalo-bot/venv/bin/python -B -m zalo_bot.xem_nhom [--tu YYYY-MM-DD] [--den YYYY-MM-DD]
        [--nhom <16 hex chat_id>|--tat-ca] [--json]

Nguồn: nhật ký `log/<YYYY-MM>.jsonl` (kết quả, công cụ, giờ, tiền, bộ lọc, báo sai) và hộp thư `hop-thu/g-<mã nhóm>` (chữ người
nhắn, chữ bot trả lời, tên hiển thị). Hộp thư chưa có mã tin, nên nối theo chữ câu hỏi (dòng `answered` có `question`), không có thì theo
giờ: tin người nhắn gần nhất trước dòng nhật ký, trong 10 phút (`noi`: "ma_tin" | "chu" | "gio" | "khong"). Chữ bot trả lời là các tin
bot gửi từ lúc câu hỏi tới lúc ghi dòng kết quả. Hai lượt hỏi chồng nhau trong cùng nhóm có thể nối lệch: cột `noi` cho biết.
"""

from __future__ import annotations

import argparse
import contextlib
import datetime as dt
import json
import sys
import time
from pathlib import Path

from . import config, hop_thu, nhom_zalo
from .state import VN

DEFAULT_DAYS = 7
BACK_MS = 600_000            # câu hỏi nằm trước dòng nhật ký đầu của lượt tối đa chừng này
SLACK_MS = 2_000
AFTER_MS = 300_000           # tin người nhắn sau câu trả lời: 5 phút
FILTER = ("lien_quan", "bo_qua", "loc_loi")
CATEGORY = {"answered": "tra_loi_duoc", "not_sure": "chua_chac", "error": "loi", "too_slow": "loi", "over_budget": "loi",
            "refused": "loi", "late_queued": "hoi_lai", "busy": "hoi_lai", "rate_limited": "hoi_lai"}


def parse_day(text: str, end: bool = False) -> int:
    """Ngày giờ Việt Nam → mili giây Unix; `end`: cuối ngày đó."""
    day = dt.datetime.strptime(text, "%Y-%m-%d").replace(tzinfo=VN)
    return int((day + dt.timedelta(days=1 if end else 0)).timestamp() * 1000)


def read_log(folder: Path, since_ms: int, until_ms: int) -> list[dict]:
    """Dòng nhật ký trong khoảng, thêm `ms`. Dòng hỏng bỏ qua."""
    out = []
    first = dt.datetime.fromtimestamp(since_ms / 1000, VN).strftime("%Y-%m")
    last = dt.datetime.fromtimestamp(max(until_ms - 1, since_ms) / 1000, VN).strftime("%Y-%m")
    for path in sorted(folder.glob("????-??.jsonl")):
        if not first <= path.stem <= last:
            continue   # chỉ đọc file tháng trong khoảng
        for line in path.read_text(encoding="utf-8", errors="replace").splitlines():   # một byte hỏng không làm dừng lệnh
            try:
                record = json.loads(line)
                ms = int(dt.datetime.fromisoformat(record["at"]).timestamp() * 1000)
            except (ValueError, TypeError, KeyError):
                continue
            if isinstance(record, dict) and since_ms <= ms < until_ms:
                out.append({**record, "ms": ms})
    return sorted(out, key=lambda item: item["ms"])


def group_ids(cfg: config.Config, everything: bool) -> list[str]:
    """Mã nhóm: mục `groups` của cấu hình và nhóm bật trên trang; `everything`: thêm mọi nhóm có hộp thư."""
    found: set[str] = set()
    with contextlib.suppress(config.ConfigError):
        found |= set(config.load_groups(cfg.users_file))
    found |= set(nhom_zalo.Picks(cfg.state_dir / nhom_zalo.FILE_NAME).groups)
    if everything:
        found |= {path.name[2:] for path in (cfg.state_dir / hop_thu.DIR_NAME).glob("g-*") if hop_thu.KEY.fullmatch(path.name)}
    return sorted(found)


def _claim(rows: list[dict], used: set[int], first_ms: int, record: dict) -> tuple[int | None, str]:
    """Chỉ số tin người nhắn là câu hỏi của lượt: theo mã tin nếu hàng hộp thư có `msg_id` (hộp thư hiện chưa lưu mã tin, nên thường
    không có), rồi theo chữ câu hỏi (`question` của dòng answered), rồi theo giờ (tin chữ/ảnh gần nhất trước dòng nhật ký)."""
    near = [i for i, row in enumerate(rows) if row["chieu"] == "vao" and i not in used and first_ms - BACK_MS <= row["luc"] <= first_ms + SLACK_MS]
    for way, match in (("ma_tin", lambda row: row.get("msg_id") == record.get("msg_id")),
                       ("chu", lambda row: bool(record.get("question")) and row["chu"] == record["question"])):
        hit = [i for i in near if match(rows[i])]
        if hit:
            return hit[-1], way
    if not record.get("question") and near:
        wanted = [i for i in near if (rows[i]["loai"] == "image") == (record.get("kind") == "image")]
        if wanted:
            return wanted[-1], "gio"
    return None, "khong"


def _turn(msg_id: str, records: list[dict], rows: list[dict], used: set[int]) -> dict:
    main = sorted((r for r in records if r["outcome"] != "flagged"), key=lambda r: r["ms"])
    flags = [r for r in records if r["outcome"] == "flagged"]
    answer = next((r for r in reversed(main) if r["outcome"] not in FILTER), None)
    gate = next((r for r in main if r["outcome"] in FILTER), None)
    result = answer or main[-1]
    ask, how = _claim(rows, used, main[0]["ms"], next((r for r in main if r.get("question")), main[0]))
    start = rows[ask]["luc"] if ask is not None else main[0]["ms"]
    if ask is not None:
        used.add(ask)
    return {
        "msg_id": msg_id, "luc": start, "noi": how, "nguoi": rows[ask]["ten"] if ask is not None else None,
        "cau_hoi": rows[ask]["chu"] if ask is not None else result.get("question"), "loai": result.get("kind"),
        "ket_qua": result["outcome"], "nhom_ket_qua": CATEGORY.get(result["outcome"], "bo_loc" if result["outcome"] in FILTER else "khac"),
        "bo_loc": {"ket_qua": gate["outcome"], "ly_do": gate.get("ly_do"), "ms": gate.get("latency_ms")} if gate else None,
        "cong_cu": result.get("tools") or [], "buoc": result.get("steps"), "ms": result.get("latency_ms") if answer else None,
        "usd": sum(r.get("cost_nano_usd") or 0 for r in main) / 1e9, "van_de": result.get("problems") or [],
        "anh": result.get("anh"), "ket_thuc": max(r["ms"] for r in main), "bao_sai": [{"luc": r["ms"], "ghi_chu": r.get("ghi_chu")} for r in flags],
    }


def build_group(gid: str, records: list[dict], rows: list[dict]) -> dict:
    by_id: dict[str, list[dict]] = {}
    loose = []
    for record in records:
        if record["outcome"] == "flag_cap":
            continue   # dòng báo "người này báo sai quá nhiều", không phải một lượt hỏi
        if record["outcome"] == "flagged" and not record.get("msg_id"):
            loose.append({"luc": record["ms"], "ghi_chu": record.get("ghi_chu")})
        elif record.get("msg_id"):
            by_id.setdefault(record["msg_id"], []).append(record)
    for msg_id in [key for key, recs in by_id.items() if all(r["outcome"] == "flagged" for r in recs)]:
        # Báo sai của câu ngoài khoảng ngày (không còn dòng kết quả): liệt kê riêng kèm mã tin câu hỏi, không làm rơi.
        loose += [{"luc": r["ms"], "ghi_chu": r.get("ghi_chu"), "msg_id": msg_id} for r in by_id.pop(msg_id)]
    used: set[int] = set()
    turns = [_turn(msg_id, recs, rows, used) for msg_id, recs in sorted(by_id.items(), key=lambda item: min(r["ms"] for r in item[1]))
             if any(r["outcome"] != "flagged" for r in recs)]
    turns.sort(key=lambda turn: turn["luc"])
    taken: set[int] = set()
    for turn in turns:
        end = turn["ket_thuc"] + SLACK_MS
        turn["bot_tra_loi"] = []
        for i, row in enumerate(rows):
            if row["chieu"] == "ra" and i not in taken and turn["luc"] <= row["luc"] <= end:
                taken.add(i)
                turn["bot_tra_loi"].append(row["chu"] or "")
        last = max([turn["ket_thuc"]] + [rows[i]["luc"] for i in taken if turn["luc"] <= rows[i]["luc"] <= end])
        turn["sau"] = [{"luc": row["luc"], "nguoi": row["ten"], "chu": row["chu"]} for i, row in enumerate(rows)
                       if row["chieu"] == "vao" and i not in used and last < row["luc"] <= last + AFTER_MS]
    return {"chat_id": hop_thu.chat_id(f"g-{gid}"), "luot": turns, "bao_sai_roi": loose}


def summary(groups: list[dict]) -> dict:
    turns = [turn for group in groups for turn in group["luot"]]
    counts: dict[str, int] = {}
    skipped: dict[str, int] = {}
    for turn in turns:
        counts[turn["nhom_ket_qua"]] = counts.get(turn["nhom_ket_qua"], 0) + 1
        if turn["ket_qua"] == "bo_qua":
            reason = (turn["bo_loc"] or {}).get("ly_do") or "?"
            skipped[reason] = skipped.get(reason, 0) + 1
    times = [turn["ms"] for turn in turns if turn["ms"] is not None]
    return {"so_luot": len(turns), "theo_ket_qua": dict(sorted(counts.items())), "bo_qua_theo_ly_do": dict(sorted(skipped.items())),
            "bao_sai": sum(len(t["bao_sai"]) for t in turns) + sum(len(g["bao_sai_roi"]) for g in groups),
            "tien_usd": round(sum(turn["usd"] for turn in turns), 4), "gio_trung_binh_ms": round(sum(times) / len(times)) if times else None,
            "gio_cham_nhat_ms": max(times) if times else None}


def collect(cfg: config.Config, since_ms: int, until_ms: int, only: str | None, everything: bool) -> dict:
    ids = group_ids(cfg, everything or only is not None)
    if only is not None:
        ids = [gid for gid in ids if only in (gid, hop_thu.chat_id(f"g-{gid}"))]
    log = read_log(cfg.log_dir, since_ms, until_ms)
    owner = {r["msg_id"]: r["group_id"] for r in log if r.get("group_id") and r.get("msg_id")}
    store = hop_thu.Store(cfg.state_dir / hop_thu.DIR_NAME)
    groups = []
    for gid in ids:
        rows = [row for row in store.read(f"g-{gid}", until_ms, hop_thu.MAX_ROWS) if since_ms - BACK_MS <= row["luc"] < until_ms]
        mine = [r for r in log if r.get("group_id") == gid or (not r.get("group_id") and owner.get(r.get("msg_id")) == gid)]
        group = build_group(gid, mine, rows)
        if group["luot"] or group["bao_sai_roi"]:
            groups.append(group)
    return {"tu": since_ms, "den": until_ms, "nhom": groups, "tong_hop": summary(groups)}


def _at(ms: int) -> str:
    return dt.datetime.fromtimestamp(ms / 1000, VN).strftime("%d/%m %H:%M:%S")


def render(data: dict) -> str:
    out = [f"Nhật ký nhóm thử {_at(data['tu'])} → {_at(data['den'])}"]
    for group in data["nhom"]:
        out += ["", f"=== Nhóm {group['chat_id']}: {len(group['luot'])} lượt ==="]
        for turn in group["luot"]:
            out += [f"[{_at(turn['luc'])}] {turn['nguoi'] or '?'}: {turn['cau_hoi'] or '(không có chữ)'}"
                    + ("  [nối theo giờ]" if turn["noi"] == "gio" else "  [không nối được hộp thư]" if turn["noi"] == "khong" else "")]
            out += [f"  Bot: {text}" for text in turn["bot_tra_loi"]] or ["  Bot: (không có chữ trả lời)"]
            gate = turn["bo_loc"]
            facts = [f"kết quả {turn['ket_qua']}", *([f"lọc {gate['ket_qua']}/{gate['ly_do']}"] if gate else []),
                     *([f"công cụ {', '.join(turn['cong_cu'])}"] if turn["cong_cu"] else []),
                     *([f"{turn['buoc']} bước"] if turn["buoc"] else []), *([f"{turn['ms']} ms"] if turn["ms"] is not None else []),
                     f"{turn['usd']:.4f} USD", *([f"ảnh {turn['anh']}"] if turn["anh"] else []),
                     *([f"vấn đề {', '.join(turn['van_de'])}"] if turn["van_de"] else [])]
            out.append("  " + " | ".join(facts))
            out += [f"  BÁO SAI [{_at(flag['luc'])}]: {flag['ghi_chu']}" for flag in turn["bao_sai"]]
            out += [f"  Sau đó [{_at(item['luc'])}] {item['nguoi'] or '?'}: {item['chu'] or '(không chữ)'}" for item in turn["sau"]]
        out += [f"BÁO SAI không gắn được câu [{_at(flag['luc'])}]: {flag['ghi_chu']}" + (f" (câu {flag['msg_id']})" if flag.get("msg_id") else "")
                for flag in group["bao_sai_roi"]]
    total = data["tong_hop"]
    out += ["", "--- Tổng hợp ---", f"Số lượt: {total['so_luot']}", f"Theo kết quả: {total['theo_ket_qua']}",
            f"Bỏ qua theo lý do: {total['bo_qua_theo_ly_do']}", f"Báo sai: {total['bao_sai']}", f"Tiền: {total['tien_usd']} USD",
            f"Giờ trung bình / chậm nhất: {total['gio_trung_binh_ms']} / {total['gio_cham_nhat_ms']} ms"]
    return "\n".join(out)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="xem_nhom", description="Gom nhật ký nhóm thử của bot Zalo thành từng lượt hỏi đáp (chỉ đọc).")
    parser.add_argument("--tu", help="ngày bắt đầu YYYY-MM-DD (giờ VN); mặc định 7 ngày trước")
    parser.add_argument("--den", help="ngày cuối YYYY-MM-DD, tính cả ngày đó; mặc định tới giờ")
    parser.add_argument("--nhom", help="mã nhóm 16 hex (chat_id) hay mã nhóm Zalo")
    parser.add_argument("--tat-ca", action="store_true", help="mọi nhóm có hộp thư, không chỉ nhóm trong danh sách")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    now_ms = int(time.time() * 1000)
    try:
        since = parse_day(args.tu) if args.tu else now_ms - DEFAULT_DAYS * 86_400_000
        until = parse_day(args.den, end=True) if args.den else now_ms + 1
        data = collect(config.from_env(), since, until, args.nhom, args.tat_ca)
    except (ValueError, OSError, config.ConfigError) as error:
        print(f"xem_nhom: {type(error).__name__}: {error}", file=sys.stderr)
        return 1
    print(json.dumps(data, ensure_ascii=False, indent=1) if args.json else render(data))
    return 0


if __name__ == "__main__":
    sys.exit(main())
