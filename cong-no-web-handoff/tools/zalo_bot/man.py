"""Màn của bot trên trang Hỏi đáp (HOI-MAN-01 mục 4, specs/hoi-web.md): model gọi công cụ `dung_man` để kèm câu trả lời một màn
ở ngăn bên phải. Chỉ kênh web có công cụ này.

Model chỉ chọn loại khối, chỗ dữ liệu (`tN.<đường>`) và nhãn trong kết quả công cụ của chính câu hỏi đó; giá trị lấy thẳng từ
kết quả, không qua tay model (`man_khoi.py` dựng từng khối). Một màn là một khối (bang, cot, the_so, chong, thac) hoặc
`nhieu`: 2-4 khối xếp dọc trong một lần gọi, như màn "rủi ro công nợ" của bản thử (thẻ số, thanh tuổi nợ, bảng khách). `nhieu`
có `canh` là so sánh cạnh nhau, như màn "so sánh khách A và B" của bản thử: nửa đầu các khối là bên trái, nửa sau bên phải, hai
nửa cùng loại khối theo thứ tự (thẻ số khách A | thẻ số khách B, cột nợ khách A | cột nợ khách B).

Màn là dữ liệu có khuôn, không HTML; web tự vẽ bằng textContent. API kiểm lại khuôn ở `v7_hoi_man.clean_man`.

    {"loai": "nhieu", "tieu_de": "…", "khoi": [khối, …], "nguon": <của khối đầu>, "mo": <của khối đầu>[, "canh": true]}
"""

from __future__ import annotations

import json

from .man_khoi import BUILDERS, MAX_ROWS, MAX_SOURCES, MAX_TITLE, ManError, label

__all__ = ["MAX_ROWS", "NAME", "TOOL", "build"]

NAME = "dung_man"
MAX_BLOCKS = 4
MAX_BYTES = 100_000   # màn đã dựng, JSON: dòng trả lời của bộ não có trần 256 KiB (v7_hoi.MAX_REPLY_BYTES)
TIP = "Màn đã hiện bên phải câu trả lời. Câu trả lời chữ vẫn tự đủ ý (số chính, kết luận), ngắn hơn, không chép lại cả màn."

_ITEM = {"type": "object", "properties": {
    "cho": {"type": "string", "description": "Chỗ một trường, dạng tN.duong.toi.truong (ví dụ t2.no_vnd, t1.theo_han.3.receivable_vnd)."},
    "nhan": {"type": "string"},
    "phu": {"type": "array", "maxItems": 2, "description": "the_so: dòng phụ dưới số, mỗi phần là số rồi nhãn (\"36,1% tổng nợ\").",
            "items": {"type": "object", "properties": {"cho": {"type": "string"}, "nhan": {"type": "string"}},
                      "required": ["cho", "nhan"], "additionalProperties": False}},
    "muc": {"type": "string", "enum": ["thuong", "xau"], "description": "the_so: xau tô đỏ thẻ (quá hạn, trễ lâu)."},
    "vai": {"type": "string", "enum": ["dau", "tang", "giam", "cuoi"], "description": "thac: vai của ô."}},
    "required": ["cho", "nhan"], "additionalProperties": False}
_BLOCK = {
    "loai": {"type": "string", "enum": list(BUILDERS)},
    "tieu_de": {"type": "string", "description": "Tên ngắn, ví dụ \"Khách nợ nhiều nhất\"."},
    "nguon": {"anyOf": [{"type": "string"}, {"type": "array", "items": {"type": "string"}, "maxItems": MAX_SOURCES}],
              "description": "bang, cot: danh sách trong kết quả (tN.duong.toi.danh_sach), hoặc danh sách chỗ ghép dòng từ "
                             "nhiều kết quả (mỗi chỗ một danh sách hay một mục, ví dụ [\"t1\", \"t2\"])."},
    "kieu_ve": {"type": "string", "enum": ["ngang", "doc", "duong"],
                 "description": "Chỉ cot: đổi cách vẽ, giữ nguyên nguon/cot/loc/xep và các dòng của màn trước."},
    "cot": {"type": "array", "description": "bang (1-8 cột), cot (đúng 2 cột): trường của mỗi dòng và nhãn cột.",
            "items": {"type": "object", "properties": {"truong": {"type": "string"}, "nhan": {"type": "string"}},
                      "required": ["truong", "nhan"], "additionalProperties": False}},
    "o": {"type": "array", "description": "the_so 1-4 thẻ, chong 2-6 phần, thac 3-8 dòng: mỗi ô một trường.", "items": _ITEM},
    "loc": {"type": "object", "description": "bang, cot: chỉ giữ dòng hợp điều kiện trên một trường của dòng. phep: co (có số khác 0 "
                                             "hay có chữ), trong (trống hay 0), duong, am (tiền, số đếm), la (tên chứa `chu`, hay "
                                             "ngày bắt đầu bằng `chu` như \"2026-11\"). Không có phép so với số gõ tay.",
            "properties": {"truong": {"type": "string"}, "phep": {"type": "string", "enum": ["co", "trong", "duong", "am", "la"]},
                           "chu": {"type": "string"}}, "required": ["truong", "phep"], "additionalProperties": False},
    "xep": {"type": "object", "description": "bang, cot: xếp dòng theo một trường, tang hay giam; ô trống luôn cuối.",
            "properties": {"truong": {"type": "string"}, "chieu": {"type": "string", "enum": ["tang", "giam"]}},
            "required": ["truong", "chieu"], "additionalProperties": False},
}
TOOL = {
    "name": NAME,
    "description": (
        "Chỉ trên trang Hỏi đáp của web: kèm câu trả lời một màn xem bên phải, dựng từ kết quả công cụ đã có của câu hỏi này. "
        "Dùng khi có danh sách từ 3 dòng (khách, tháng, phiếu thu, chuyến) hay vài con số nên xem cạnh nhau; câu một số thì "
        "không cần. Bot lấy giá trị theo chỗ bạn chỉ, bạn không gõ số. Chỉ trường tiền (_vnd), tên, ngày, số đếm, tỉ lệ "
        "(ti_le_phan_tram của `tinh`) lên được màn. loai: bang (bảng từ danh sách `nguon`, mỗi cột một trường của từng dòng; "
        "dòng ở nhiều lần tra thì `nguon` là [\"t1\", \"t2\", …], mỗi chỗ một danh sách hay một mục); cot (cột, đúng 2 cột: "
        "nhãn là tên hay ngày, giá trị là tiền hay số đếm; nhãn là tháng thì vẽ cột đứng theo thời gian); the_so (1-4 thẻ, "
        "`o` mỗi thẻ một chỗ, có thể thêm `phu` và `muc`); chong (một thanh chia phần như tuổi nợ, `o` 2-6 phần cùng kiểu, "
        "theo thứ tự nhẹ tới nặng); thac (nợ tăng giảm: `o` theo thứ tự vai dau, các tang/giam, cuoi; bot kiểm đầu + tăng − "
        "giảm = cuối); nhieu (2-4 khối trong `khoi`, xếp dọc, ví dụ thẻ số + tuổi nợ + bảng; `canh` true là so sánh hai bên "
        "cạnh nhau: [thẻ số khách A, cột khách A, thẻ số khách B, cột khách B]). bang, cot lọc dòng bằng `loc`, "
        "xếp bằng `xep`. Mỗi câu trả lời một màn; gọi lại thì màn sau thay màn trước. Câu hỏi tiếp muốn sửa màn câu trước (bỏ "
        "cột, lọc, xếp, đổi loại) thì gọi lại với tham số sửa từ màn trước."),
    "input_schema": {
        "type": "object",
        "properties": {
            **_BLOCK,
            "loai": {"type": "string", "enum": [*BUILDERS, "nhieu"]},
            "khoi": {"type": "array", "minItems": 2, "maxItems": MAX_BLOCKS, "description": "nhieu: các khối, mỗi khối như một màn.",
                     "items": {"type": "object", "properties": _BLOCK, "required": ["loai", "tieu_de"], "additionalProperties": False}},
            "canh": {"type": "boolean", "description": "nhieu: so sánh hai bên cạnh nhau (hai khách, hai tháng). 2 hay 4 khối: nửa "
                                                       "đầu là bên trái, nửa sau bên phải, hai nửa cùng loại khối theo thứ tự; "
                                                       "khối đầu mỗi bên đặt tên bên đó (tên khách)."},
        },
        "required": ["loai", "tieu_de"],
        "additionalProperties": False,
    },
}


def _one(args: object, results: list[dict]) -> dict:
    if not isinstance(args, dict):
        raise ManError("tham_so_sai")
    builder = BUILDERS.get(args.get("loai"))
    if builder is None:
        raise ManError(f"loai_sai «{args.get('loai')}»")
    return builder(args, results)


def _many(args: dict, results: list[dict]) -> dict:
    blocks = args.get("khoi")
    if not isinstance(blocks, list) or not 2 <= len(blocks) <= MAX_BLOCKS:
        raise ManError(f"so_khoi_sai (2-{MAX_BLOCKS} khối)")
    side = args.get("canh", False)
    if not isinstance(side, bool):
        raise ManError("canh_sai (true hay false)")
    half = len(blocks) // 2
    if side and (len(blocks) % 2 or [b.get("loai") if isinstance(b, dict) else None for b in blocks[:half]]
                 != [b.get("loai") if isinstance(b, dict) else None for b in blocks[half:]]):
        raise ManError("canh_lech (2 hay 4 khối, nửa đầu và nửa sau cùng loại khối theo thứ tự)")
    built = []
    for index, block in enumerate(blocks, 1):
        try:
            built.append(_one(block, results))
        except ManError as error:
            raise ManError(f"khoi_{index}: {error}") from None
    screen = {"loai": "nhieu", "tieu_de": label(args.get("tieu_de"), MAX_TITLE), "khoi": built, "nguon": built[0]["nguon"],
              "mo": built[0]["mo"]}
    if side:
        # Hai bên mở hai trang khác nhau (hai sổ khách) thì không có một nút "Mở trang" chung; dòng nguồn vẫn theo khối đầu.
        screen["canh"] = True
        screen["mo"] = built[0]["mo"] if built[0]["mo"] == built[half]["mo"] else None
    return screen


def _reply(screen: dict) -> dict:
    out = {"da_dung": True, "loai": screen["loai"], "goi_y": TIP}
    if screen["loai"] == "nhieu":
        out["khoi"] = [block["loai"] for block in screen["khoi"]]
        out |= {"canh": True} if screen.get("canh") else {}
    elif "dong" in screen:
        out |= {"so_dong": len(screen["dong"]), "con": screen["con"]}
    else:
        out["so_o"] = len(screen["o"])
    return out


def build(args: object, results: list[dict]) -> tuple[dict | None, dict]:
    """Tham số `dung_man` của model → (màn, câu trả về model). Sai thì màn None và câu trả về có `loi`, `goi_y`."""
    try:
        screen = _many(args, results) if isinstance(args, dict) and args.get("loai") == "nhieu" else _one(args, results)
        if len(json.dumps(screen, ensure_ascii=False).encode("utf-8")) > MAX_BYTES:
            raise ManError("man_qua_lon (bớt dòng hay bớt khối)")
        return screen, _reply(screen)
    except ManError as error:
        return None, {"loi": str(error), "goi_y": "sửa tham số rồi gọi lại, hoặc trả lời bằng chữ không cần màn"}
