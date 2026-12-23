"""GHI-CHU-KHACH-01 (specs/ghi-chu-khach.md): giấy nhớ của khách kèm một ảnh. Ảnh theo sổ, dán lại không thêm dòng, sửa tờ thì ảnh ở lại;
không đổi một đồng nào, không đổi version sổ. Chạy qua harness V7 dùng một lần (test_pg_v7_backend.py), ảnh giả."""
import base64

from pg_v7_harness import Pg, actor_sql, call, new_book, reject_call, require, version
from test_pg_v7_backend_zalo_group import mark

PNG, JPEG = b"\x89PNG\r\n\x1a\n" + b"FAKE-ANH-GIAY-NHO", b"\xff\xd8\xff" + b"FAKE-ANH-GIAY-NHO"


def hexa(data: bytes) -> str:
    return "\\x" + data.hex()


def check_anh_giay_nho(pg: Pg) -> None:
    book, other = new_book(pg, ("2026-01-01", 1000)), new_book(pg, ("2026-01-01", 50))
    money = ("SELECT jsonb_agg(to_jsonb(v) ORDER BY customer_id,debt_month) FROM sokhach.v_outstanding_month v "
             f"WHERE customer_id IN ({book},{other})")
    before, versions = pg.value(money), (version(pg, book), version(pg, other))
    count = f"SELECT count(*) FROM sokhach.mark_image WHERE customer_id={book}"

    # Lưu và đọc lại đúng từng byte; gửi lại (mạng rớt) thì cùng mã, không thêm dòng; sổ khác giữ bản riêng.
    image = call(pg, "add_mark_image", book, "image/png", hexa(PNG))["image_id"]
    require(call(pg, "add_mark_image", book, "image/png", hexa(PNG), actor="other")["image_id"] == image and pg.value(count) == "1", "same picture stored twice")
    held = call(pg, "get_mark_image", book, image)
    require((held["content_type"], base64.b64decode(held["data_base64"])) == ("image/png", PNG), f"picture changed: {held}")
    elsewhere = call(pg, "add_mark_image", other, "image/png", hexa(PNG))["image_id"]
    require(elsewhere != image, "two books share one picture row")
    reject_call(pg, "get_mark_image", other, image, error="IMAGE_NOT_FOUND")
    for kind, data, error in (("image/png", b"%PDF fake", "IMAGE_INVALID"), ("image/jpeg", PNG, "IMAGE_INVALID"), ("image/svg+xml", PNG, "IMAGE_INVALID"), (None, PNG, "IMAGE_INVALID")):
        reject_call(pg, "add_mark_image", book, kind, hexa(data), error=error)
    reject_call(pg, "add_mark_image", 999999999, "image/png", hexa(PNG), error="CUSTOMER_NOT_FOUND")
    # Quá 2 MB: dựng byte trong DB, không gửi 4 triệu ký tự qua dòng lệnh.
    pg.rejects(actor_sql(f"SELECT sokhach.add_mark_image({book},'image/png','\\x89504e470d0a1a0a'::bytea||convert_to(repeat('0',2097152),'UTF8'))", "harness"),
               message="IMAGE_TOO_LARGE")

    # Tờ chỉ có ảnh, tờ có cả hai; gửi lại cùng khóa trả tờ cũ, đổi ảnh dưới khóa cũ thì từ chối.
    only = call(pg, "record_mark", mark(book, "note", "agn-only", image_id=image))
    require((only["note"], only["image_id"]) == (None, image), f"picture-only note: {only}")
    require(call(pg, "record_mark", mark(book, "note", "agn-only", image_id=image))["replayed"] is True, "retry added a note")
    second = call(pg, "add_mark_image", book, "image/jpeg", hexa(JPEG))["image_id"]
    reject_call(pg, "record_mark", mark(book, "note", "agn-only", image_id=second), error="IDEMPOTENCY_CONFLICT")
    reject_call(pg, "record_mark", mark(book, "note", "agn-only"), error="IDEMPOTENCY_CONFLICT")
    # Sửa chữ là ghi tờ mới trỏ cùng ảnh rồi gỡ tờ cũ: ảnh vẫn đọc được.
    both = call(pg, "record_mark", mark(book, "note", "agn-both", note="Bill gốc", image_id=image))
    call(pg, "cancel_mark", only["id"], "Sửa ở Sổ khách")
    alive = [(row["id"], row["image_id"]) for row in call(pg, "get_marks", book, None)["marks"] if row["cancelled_at"] is None]
    require(alive == [(both["id"], image)] and call(pg, "get_mark_image", book, image)["id"] == image, f"edited note lost its picture: {alive}")
    text = call(pg, "record_mark", mark(book, "note", "agn-text", note="Chỉ chữ"))
    require(text["image_id"] is None, f"text note got a picture: {text}")

    today = pg.value("SELECT (clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date")
    for key, fields, error in (("agn-x1", {"kind": "note", "image_id": elsewhere}, "IMAGE_NOT_FOUND"), ("agn-x2", {"kind": "note", "image_id": 999999999}, "IMAGE_NOT_FOUND"),
                               ("agn-x3", {"kind": "note", "image_id": "a"}, "INVALID_MARK"), ("agn-x4", {"kind": "note", "note": "  "}, "INVALID_MARK"),
                               ("agn-x5", {"kind": "paid_claim", "amount_vnd": "5", "on_date": today, "image_id": image}, "INVALID_MARK")):
        reject_call(pg, "record_mark", mark(book, fields.pop("kind"), key, **fields), error=error)

    # Ảnh chỉ thêm, không sửa hay xóa; ngoài đường tiền.
    pg.rejects(f"UPDATE sokhach.mark_image SET created_by='x' WHERE id={image}")
    pg.rejects(f"DELETE FROM sokhach.mark_image WHERE id={image}")
    require(pg.value(money) == before and (version(pg, book), version(pg, other)) == versions, "note pictures changed money or book versions")
