"""Content identities for reviewed Sheet tasks. Snapshot timestamps/row positions are not identities."""
from __future__ import annotations

import hashlib
import json


def fingerprint(value: dict) -> str:
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True,
                                     separators=(",", ":")).encode()).hexdigest()


def web_value(row: dict) -> dict:
    """Phần web của việc "chuyến không còn trên Sheet" (`removed`). Việc giá (`price`) gỡ ở đợt 3 của specs/go-ma-theo-sheet-so-no.md."""
    return {field: row.get(field) for field in ("container", "event_date", "status", "booking")}


def dropped_rows(sync: dict) -> list[dict]:
    """Mọi chuyến booking đã bỏ, cùng câu hỏi Xóa hay Giữ: dòng bị xóa hẳn rồi dòng bị gạch ngang (BOOKING-GACH-01)."""
    return [*(sync.get("removed_items") or []), *(sync.get("cancelled_items") or [])]


def machine_rows(sync: dict) -> list[dict]:
    """Phần của `dropped_rows` máy được tự xóa (`machine_deletes` của `v7_sheet_queue.gone_trips`): chưa có tiền, chưa ai từng Giữ."""
    return [row for row in dropped_rows(sync) if row.get("machine_deletes") is True]


def lost_count(sync: dict) -> int:
    """Số chuyến cho trần nghi lỗi nguồn (`v7_inbox.REMOVE_MAX_PER_ROUND`): mọi dòng bị xóa hẳn, kể cả chuyến có tiền mà máy không xóa.
    Dòng bị gạch ngang là người gạch từng dòng, không phải lỗi nguồn, nên chỉ đếm chuyến máy sẽ xóa."""
    return len(sync.get("removed_items") or []) + sum(row.get("machine_deletes") is True for row in sync.get("cancelled_items") or [])


def kept(ledger: dict, kind: str, target_kind: str, target_id: int, source: str, current: dict) -> bool:
    latest = None
    for event in sorted(ledger.get("events", []), key=lambda row: row.get("id", 0)):
        after = event.get("after") or {}
        if (event.get("kind") == "sheet_conflict_resolved" and after.get("field") == "task_" + kind
                and after.get("target") == {"kind": target_kind, "id": target_id}):
            latest = after
    return bool(latest and latest.get("sheet_value") == source and latest.get("target_value") == current)


def ever_kept(ledger: dict, trip_id: int) -> bool:
    """Người đã từng bấm Giữ cho chuyến này, dù dòng nguồn hay chuyến đổi sau đó nên câu hỏi hiện lại: Giữ thắng máy."""
    return any(event.get("kind") == "sheet_conflict_resolved" and (event.get("after") or {}).get("field") == "task_removed"
               and (event.get("after") or {}).get("target") == {"kind": "trip", "id": trip_id} for event in ledger.get("events", []))


SOURCE_SCOPES = ("ps", "trip")


def source_kept(ledger: dict, scope: str, source: str) -> bool:
    """K3: dòng Sheet (theo dấu vân nội dung) đã được người bấm "Đã xem, hết báo". Chỉ cần dấu vân khớp: không có chuyến đích, không
    có phần web để so; dòng Sheet đổi thì dấu vân đổi nên không còn khớp và việc hiện lại."""
    for event in ledger.get("events", []):
        after = event.get("after") or {}
        if (event.get("kind") == "sheet_conflict_resolved" and after.get("field") == "task_source" and after.get("sheet_value") == source
                and (after.get("target") or {}).get("scope") == scope):
            return True
    return False


def ps_identity(row: dict) -> str:
    """Nội dung một dòng PS (PS-HOI-01): ô phí, cờ, lỗi nguồn. Ô PS đổi thì dòng đã giữ hỏi lại."""
    return fingerprint({key: row.get(key) for key in (
        "container", "date", "fees", "combined_vnd", "health", "kd", "source_error", "problems", "ps_match_count")})


def ps_web_value(ledger: dict, target_kind: str, target_id) -> dict | None:
    """Đơn giá và phụ phí đang tính của chuyến đích, cùng dạng `keep_sheet_task` đọc trong DB; web đổi thì hỏi lại."""
    if target_kind == "trip":
        row = next((t for t in ledger.get("trips", []) if t.get("id") == target_id and not t.get("deleted")), None)
    else:
        row = next(((r.get("current") or {}) for r in ledger.get("legacy_rows", []) if r.get("id") == target_id), None)
    if row is None:
        return None
    return {field: None if row.get(field) is None else str(row.get(field)) for field in ("unit_price_vnd", "other_fee_vnd")}


def trip_identity(row: dict) -> str:
    return fingerprint({key: row.get(key) for key in ("container", "carrier", "shipper", "event_date", "origin",
                       "destination", "booking", "customer_name", "commodity", "durian_type", "source_date")})


def removed_identity(queue: dict, ledger: dict, trip: dict) -> str:
    # Same container, including rows reassigned to another book, is related; unrelated Sheet edits are not. A crossed-out row
    # (BOOKING-GACH-01) counts as gone: deleting it later must not reopen a trip someone kept, or the machine would delete it.
    def normalize(value):
        return "".join(str(value or "").upper().split())
    related = [{k: v for k, v in row.items() if k not in ("source_row", "source_tab", "review_status", "sync_state")}
               for row in queue["items"] if normalize(row.get("container")) == normalize(trip.get("container"))
               and row.get("status") != "CANCELLED"]
    related.sort(key=lambda value: json.dumps(value, sort_keys=True, ensure_ascii=False))
    return fingerprint({"customer_id": ledger["customer_id"], "container": normalize(trip["container"]), "rows": related})
