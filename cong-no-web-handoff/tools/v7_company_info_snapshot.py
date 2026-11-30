#!/usr/bin/env python3
"""THONG-TIN-CTY-01: đọc Sheet "thông tin khách hàng" thành bản chụp cho tab Thông tin cty và hộp debit note
(specs/v7-thong-tin-cty.md).

Usage: --spreadsheet-id ID --credentials SERVICE_ACCOUNT.json --output /var/lib/webdebit-sheet-sync/company-info.json

Đọc Sheet cầu, chỉ đọc (`spreadsheets.readonly`, cùng tài khoản dịch vụ với sheet_sync_runner.py). Ba tab `WEB …` do Apps Script
`scripts/thong-tin-cty/Code.gs` ghi: bản của Sheet gốc đã bỏ chữ gạch ngang (chữ gạch là không dùng nữa) và giờ đồng bộ.
Bản đồng bộ cũ hơn 2 giờ thì thoát mã 1 như sai cấu trúc.
- `WEB THÔNG TIN CTY`: dòng tiêu đề có ô `SHIPPER`; mỗi khách là một khối nhiều dòng (xem parse_customers), ba cột shipper,
  thông tin xuất hóa đơn (tiêu đề có "HOA DON") và ngân hàng của khách (tiêu đề có "NGAN HANG").
- `WEB TÀI KHOẢN USD`: mỗi tài khoản là một khối; cột B (gộp dọc) là tên khối, cột C nhãn song ngữ, cột D giá trị.
Sai cấu trúc (không thấy tiêu đề, không có tài khoản nào có số tài khoản) thì thoát mã 1 và giữ nguyên file cũ.
File đầu ra có tên khách và số tài khoản: ngoài Git, mode 600. Stdout chỉ có số đếm.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import sys
import unicodedata
import urllib.parse
import urllib.request
from collections.abc import Callable
from typing import Any

import sheet_sync_runner as runner

API = "https://sheets.googleapis.com/v4/spreadsheets/"
DEFAULT_OUTPUT = "/var/lib/webdebit-sheet-sync/company-info.json"
CUSTOMERS_TAB = "WEB THÔNG TIN CTY"
ACCOUNTS_TAB = "WEB TÀI KHOẢN USD"
STAMP_TAB = "WEB ĐỒNG BỘ"
MAX_COPY_AGE = dt.timedelta(hours=2)   # Apps Script chạy 15 phút một lần; quá 2 giờ là lịch đã hỏng hoặc mất quyền đọc Sheet gốc
TITLE_COL, LABEL_COL, VALUE_COL = 1, 2, 3   # B, C, D của tab tài khoản
MAX_TEXT = 2000
# Nhãn nhận theo chữ Anh của ô nhãn; thứ tự quan trọng: "BANK ADDRESS" trước "ADDRESS", "BANK NAME" trước "ACC NAME".
FIELDS = (("BANK ADDRESS", "bank_address"), ("BANK NAME", "bank"), ("ACCOUNT NUMBER", "account"), ("ACCOUNT NO", "account"),
          ("ACC NO", "account"), ("SWIFT", "swift"), ("ACC NAME", "beneficiary"), ("ACCOUNT NAME", "beneficiary"),
          ("BENEFICIARY", "beneficiary"), ("ADDRESS", "address"))
KEYS = ("beneficiary", "address", "bank", "bank_address", "account", "swift")
CURRENCY = re.compile(r"\b(USD|VND|CNY|RMB|EUR)\b")
CJK = re.compile(r"[㐀-鿿]")


class SheetShapeError(ValueError):
    """Sheet không đúng cấu trúc đã biết; thông báo không chứa dữ liệu ô."""


def fold(text: Any) -> str:
    """Bỏ dấu, chữ hoa, gộp khoảng trắng: so tiêu đề và nhãn mà không lệ thuộc NFC/NFD hay xuống dòng."""
    plain = unicodedata.normalize("NFD", str(text or "")).replace("đ", "d").replace("Đ", "D")
    plain = "".join(ch for ch in plain if not unicodedata.combining(ch))
    return " ".join(plain.upper().split())


def clean(value: Any) -> str:
    """Chữ trong ô: giữ xuống dòng, bỏ ký tự điều khiển khác, bỏ dòng trống thừa, cắt ở MAX_TEXT."""
    text = unicodedata.normalize("NFC", str(value if value is not None else "")).replace("\r\n", "\n").replace("\r", "\n")
    text = "".join(ch for ch in text if ch == "\n" or ord(ch) >= 32)
    lines = [line.strip() for line in text.split("\n")]
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
    return text[:MAX_TEXT]


def one_line(value: Any) -> str:
    return " ".join(clean(value).split())


def _cell(row: list[Any], index: int | None) -> str:
    return clean(row[index]) if index is not None and index < len(row) else ""


# Tab khách là các khối nhiều dòng, mỗi dòng một trường; ba cột C/D/E là ba bản của cùng trường (shipper, xuất hóa đơn,
# ngân hàng). Phần đầu tab có tên ngắn ở cột A và nhãn ở cột B (COMPANY:, ADD, TAX CODE…); phần sau không có nhãn:
# dòng tên công ty, địa chỉ, dòng thuế, rồi các dòng DIRECTOR/TEL/EMAIL… và nhiều dòng ngân hàng ở cột E.
TAX_LINE = re.compile(r"^(TAX|MST|MA SO THUE|MA SO DN|MA SO DOANH NGHIEP)\b")
FOLLOW_LINE = re.compile(r"^(TEL|TELL|TELEPHONE|PHONE|SDT|FAX|DIRECTOR|GIAM DOC|EMAIL|E-MAIL|MAIL|REPRESENT|POSITION|CHUC VU|"
                         r"GACC|MA SO CVNM|MA CVNM|HEAD OFFICE|UPDATE|CONTACT|ATTN|NGUOI DAI DIEN)")
UNLABELED = {"COMPANY", "COMPANY:"}   # nhãn cột B không in lại (tên công ty là dòng đầu khối)
# Nhãn "chữ: giá trị" ở đầu dòng, chữ Anh hoặc Việt có dấu; không chứa chữ số nên giờ, số nhà không thành nhãn.
LABELED = re.compile(r"^\s*((?:[^\W\d_]|[ ./'’-]){2,22}?)\s*[:：]\s*(.*)$")
ADDRESS_LABEL = re.compile(r"ADD|DIA CHI|TRU SO|^D/?C\b")   # so trên nhãn đã fold
FACTORY = re.compile(r"^(FACTORY|NHA MAY|DIA CHI NHA MAY)")   # địa chỉ nhà máy không thay địa chỉ đăng ký
PLAIN_ADDRESS = {"ADD", "NEW ADD", "ADDRESS", "DIA CHI", "D/C", "DC"}
COMPANY_NAME = re.compile(r"\b(COMPANY|CORPORATION|LIMITED|LTD|JSC|JOINT STOCK|COOPERATIVE|CONG TY|CTY|TNHH|HOP TAC XA|HO KINH DOANH)\b")
ADDRESS_WORDS = re.compile(r"\b(WARD|PROVINCE|DISTRICT|COMMUNE|STREET|HAMLET)\b")
# Tên bản tiếng Việt phải đứng đầu ô: dòng chức danh ("… - Chủ tịch công ty") cũng chứa "công ty".
VN_COMPANY = re.compile(r"^(CONG TY|CTY|CHI NHANH|DOANH NGHIEP|HOP TAC XA|HTX|HO KINH DOANH)\b")


def line_label(text: str) -> str:
    """Nhãn (đã fold) ở dòng đầu của ô; không có thì chuỗi rỗng."""
    match = LABELED.match(text.split("\n", 1)[0])
    return fold(match.group(1)) if match else ""


def follows(text: str) -> bool:
    """Ô ghi một trường của khách đang đọc (thuế, liên hệ, địa chỉ có nhãn, người đại diện)."""
    head, label = fold(text.split("\n", 1)[0]), line_label(text)
    return bool(TAX_LINE.match(head) or FOLLOW_LINE.match(head) or ADDRESS_LABEL.search(label) or label.startswith("LEGAL REPRESENT"))


def field_line(text: str) -> bool:
    """Dòng có nhãn của một trường ("Address: …", "TAX: …"): không dùng làm tên công ty."""
    return bool(line_label(text)) and follows(text)


def company_line(text: str, pattern: re.Pattern = COMPANY_NAME) -> bool:
    """Dòng không nhãn ghi tên công ty (không phải dòng địa chỉ có chữ "company")."""
    head = fold(text.split("\n", 1)[0])
    return not line_label(text) and bool(pattern.search(head)) and not ADDRESS_WORDS.search(head)


def labeled_line(slot: str, text: str) -> str:
    """Dòng hiện của một ô shipper hoặc xuất hóa đơn. Cột B (slot) chỉ là nhãn của hàng: ô tự ghi nhãn ("MST: …", "PHONE: …")
    thì nhãn trong ô thay nhãn cột B, kể cả khi hai bên là hai trường khác nhau. Riêng hàng NEW ADD mà ô ghi địa chỉ: giữ
    NEW ADD để đầu trang debit note vẫn lấy địa chỉ mới."""
    if not slot:
        return text
    own = LABELED.match(text.split("\n", 1)[0])
    if own is None:
        return f"{slot}: {text}"
    inner = fold(own.group(1))
    if fold(slot).startswith("NEW ADD") and ADDRESS_LABEL.search(inner):
        return f"{slot}: {text[own.start(2):].lstrip() if inner in PLAIN_ADDRESS else text}"
    return text


def parse_customers(rows: list[list[Any]]) -> tuple[list[dict], int]:
    """(khách, số khối bỏ vì không có tên: cột C và D không có chữ nào ngoài số). Một khối kết thúc khi:
    - gặp dòng trống ở cả năm cột A–E (dòng sau đó không phải tên công ty mà vẫn có chữ thì còn thuộc khối trước);
    - gặp dòng có tên ở cột A hoặc nhãn COMPANY ở cột B;
    - ở phần không nhãn: gặp dòng tên công ty (cột C; cột C trống thì cột D tiếng Việt) khi khối đã có nội dung sau tên.
    Mọi dòng khác (địa chỉ, thuế, giám đốc, mã CVNM, ghi chú) thuộc khách đang đọc, kể cả khi cột E của dòng đó là ngân hàng."""
    at = next((index for index, row in enumerate(rows[:6]) if "SHIPPER" in [fold(cell) for cell in row]), None)
    if at is None:
        raise SheetShapeError(f"{CUSTOMERS_TAB}: không thấy dòng tiêu đề có SHIPPER trong 6 dòng đầu")
    heads = [fold(cell) for cell in rows[at]]
    shipper = heads.index("SHIPPER")
    invoice = next((i for i, head in enumerate(heads) if "HOA DON" in head), None)
    bank = next((i for i, head in enumerate(heads) if "NGAN HANG" in head), None)
    if invoice is None:
        raise SheetShapeError(f"{CUSTOMERS_TAB}: không thấy cột thông tin xuất hóa đơn")
    name_col, label_col = (shipper - 2, shipper - 1) if shipper >= 2 else (None, None)
    blocks: list[dict] = []
    current: dict | None = None
    for number, row in enumerate(rows[at + 1:], start=at + 2):
        short, label = one_line(_cell(row, name_col)), one_line(_cell(row, label_col))
        texts = {"shipper": _cell(row, shipper), "invoice": _cell(row, invoice), "bank": _cell(row, bank)}
        if not (short or label or any(texts.values())):
            if current is not None and current.get("bank_lines") and current["bank_lines"][-1]:
                current["bank_lines"].append("")
            current = None
            continue
        ship, inv = texts["shipper"], texts["invoice"]
        named = company_line(ship) if ship else company_line(inv, VN_COMPANY)
        words = any(char.isalpha() for char in ship + inv)
        if current is None and blocks and not (short or label or named) and (words or not (ship or inv)):
            current = blocks[-1]   # dòng ngân hàng, mã CVNM… của khách trước, nằm sau một dòng trống
        starts = current is None or bool(short) or fold(label) in UNLABELED
        if not starts and not current["labeled"]:
            starts = named and current["body"]
        if starts:
            current = {"row": number, "short": short, "labeled": bool(short or label), "body": False,
                       "lines": {"shipper": [], "invoice": [], "bank": []}}
            blocks.append(current)
        if (ship or inv) and not named:
            current["body"] = True   # tên viết hai dòng liền nhau chưa đủ để tách khối
        slot = "" if fold(label) in UNLABELED else label.rstrip(":： ")
        for key, text in texts.items():
            if text:
                current["lines"][key].append(labeled_line(slot, text) if key != "bank" else text)
        # Dòng ngân hàng giữ cả chỗ hở (dòng không có chữ ở cột E) để tách tài khoản: "" là một chỗ hở.
        bank_lines = current.setdefault("bank_lines", [])
        if texts["bank"]:
            bank_lines.extend(texts["bank"].split("\n"))
        elif bank_lines and bank_lines[-1]:
            bank_lines.append("")
        current["end"] = number
    customers, skipped = [], 0
    for block in blocks:
        lines = block["lines"]
        heads = [lines[key][0] for key in ("shipper", "invoice") if lines[key]]
        # Tên là dòng đầu bản shipper; dòng đầu đó là một trường ("Address: …") thì lấy bản xuất hóa đơn.
        first = one_line(next((head for head in heads if not field_line(head)), heads[0] if heads else ""))
        if not any(char.isalpha() for char in first):
            skipped += 1
            continue
        name = block["short"] or first
        texts = {key: clean("\n".join(lines[key])) for key in lines}
        source = texts["shipper"] or texts["invoice"]
        header = header_fields(f"{first}\n{source}" if field_line(source) else source)
        if texts["shipper"] and texts["invoice"]:   # trường bản shipper không ghi thì lấy ở bản xuất hóa đơn
            other = header_fields(texts["invoice"])
            header |= {key: header[key] or other[key] for key in ("address", "tax_id", "tel")}
        customers.append({"name": name, "company": first, "rows": [block["row"], block["end"]], **texts, "header": header,
                          "accounts": parse_bank_column(block.get("bank_lines", []), header["name"] or first)})
    return customers, skipped


# TAI-KHOAN-COT-E-01: cột E (THONG TIN NGAN HANG) của một khối là các tài khoản nhận tiền của chính công ty đó, viết tay:
# nhãn nằm trong ô và nhiều kiểu ("NAME OF BANK", "BANK'S ADDRESS", "BENEFICIARY’S BANK", "Bank account (USD)：",
# "ACOUNT NUMBER (USD)", "BEN’S NAME"), có dòng gạch đầu "-", địa chỉ xuống dòng, dòng "RMB ACCOUNT" ở cuối, ngân hàng đại lý.
# Đọc theo thứ tự dòng: ADD/ADDRESS trước ngân hàng là địa chỉ người nhận, sau ngân hàng là địa chỉ ngân hàng. Tài khoản mới
# bắt đầu khi một trường đã có lại xuất hiện với giá trị khác, hoặc sau chỗ hở / dòng không nhãn khi tài khoản đang đọc đã
# có số. Hai số tài khoản liền dưới cùng một ngân hàng (USD, VND, CNY) là hai tài khoản chung ngân hàng, người nhận, SWIFT.
BANK_LABEL = re.compile(r"^([^:：]{2,70}?)\s*[:：]\s*(.*)$")
CURRENCY_ONLY = re.compile(r"^(USD|VND|CNY|RMB|EUR)\s+(ACCOUNT|ACC)$")
SKIP_LINE = re.compile(r"^(NEW UPDATE|UPDATE|CAP NHAT)\b")
BANK_CUT = re.compile(r"\b(COMMERCIAL|JOINT STOCK|JOINT|STOCK|FOR|AND|OF)$")   # tên ngân hàng bỏ dở, dòng dưới là phần còn lại
SWIFT_VALUE = re.compile(r"[A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?")
SPLIT_KEYS = ("beneficiary", "bank", "account", "swift")
COMPANY_WORDS = re.compile(r"\b(COMPANY|CO|CORP|CORPORATION|LTD|LIMITED|JSC|JOINT STOCK|CONG TY|CTY|TNHH|HTX|DNTN|HKD|GROUP|ENTERPRISE)\b")
SHARED_KEYS = ("beneficiary", "address", "bank", "bank_address", "swift")


def _bank_key(label: str, has_bank: bool) -> str | None:
    """Trường của một nhãn (đã fold) trong ô cột E. None: dòng không dùng (TEL, TAX, mã chi nhánh…) hoặc ghi chú;
    "agent": ngân hàng đại lý (bỏ cả dòng SWIFT ngay sau); "soft_beneficiary": tên công ty, chỉ dùng khi chưa có người nhận;
    "own_address": địa chỉ người nhận dù đứng sau ngân hàng."""
    if re.match(r"^(TEL|TELL|PHONE|FAX|MOBILE|E-?MAIL|TAX|MST|MA SO)", label):
        return None
    if re.search(r"\b(TELEPHONE|PHONE|FAX)\b", label) and not re.search(r"\bADD", label):
        return None   # "Bank telephone number" không phải số tài khoản
    if "BRANCH" in label and "NAME" not in label:   # "Branch code" không phải ngân hàng; "Bank Branch" có khi ghi tên ngân hàng
        return "branch" if label == "BANK BRANCH" else None
    if re.search(r"CORRESPONDENT|INTERMEDIARY|DAI LY", label):
        return "agent"
    if "SWIFT" in label:
        return "swift"
    if "CURRENCY" in label or "LOAI TIEN" in label:
        return "currency"
    if re.search(r"WITH BANK|BANK NAME|NAME OF BANK", label):   # "ACC WITH BANK: <ngân hàng>"
        return "bank"
    if re.search(r"\b(ACC|ACCOUNT|ACOUNT|A/C)\b|\bSTK\b|SO TK|SO TAI KHOAN", label) and not re.search(r"NAME|HOLDER|\bADD", label):
        return "account"
    if re.search(r"^(THE )?(BENEFICIARY|BEN.?S|COMPANY|SELLER|ACCOUNT HOLDER|ACC HOLDER)\b.*\bADD", label):
        return "own_address"
    if "BANK" in label or "NGAN HANG" in label:
        if re.search(r"\bADD|DIA CHI", label):
            return "bank_address"
        if "CODE" in label:
            return "swift_or_none"   # "Bank Code": SWIFT nếu giống SWIFT, không thì bỏ
        return "swift_or_bank" if "NUMBER" in label else "bank"
    if re.search(r"\b(ACC|ACCOUNT|ACOUNT)\s*(NAME|HOLDER)\b|^(THE )?BENEFICIARY( NAME)?$|^BEN.?S NAME|^NAME( OF (THE )?(CUSTOMER|BENEFICIARY))?$"
                 r"|TEN NGUOI (HUONG|THU HUONG)|TEN TAI KHOAN|CHU TAI KHOAN", label):
        return "beneficiary"
    if re.match(r"^(COMPANY )?NAME$|^COMPANY$", label):
        return "soft_beneficiary"
    if re.match(r"^(NEW )?(ADD|ADDRESS|DIA CHI|DC)\b", label):
        return "bank_address" if has_bank else "address"
    return None


def _currency(text: str) -> str | None:
    match = CURRENCY.search(fold(text))
    return None if match is None else ("CNY" if match.group(1) == "RMB" else match.group(1))


def parse_bank_column(lines: list[str], company: str) -> list[dict]:
    """Tài khoản trong cột E của một khối; chỉ giữ tài khoản có số. Người nhận trống thì lấy tên công ty của khối."""
    accounts: list[dict] = []
    current: dict | None = None
    gap = agent = False
    last = None

    def start(inherit: dict | None = None) -> dict:
        item = dict.fromkeys(KEYS) | {"currency": None, "lines": [], "inherited": set()}
        if inherit:   # số thứ hai dưới cùng ngân hàng: dùng chung các trường, ghi đè được mà không tách
            item |= {key: inherit[key] for key in SHARED_KEYS}
            item["inherited"] = {key for key in SHARED_KEYS if inherit[key] is not None}
        accounts.append(item)
        return item

    for raw in lines:
        line = one_line(raw).lstrip("-•*+ ").strip()
        if not line:
            gap = True
            continue
        folded = fold(line)
        if SKIP_LINE.match(folded):
            continue
        if current is not None and current["account"] and gap:
            current = None
        gap = False
        match = BANK_LABEL.match(line)
        key = _bank_key(fold(match.group(1)), bool(current and current["bank"])) if match else None
        value = match.group(2).strip() if match else line
        if key == "agent" or (agent and key == "swift"):   # ngân hàng đại lý và SWIFT của nó không phải tài khoản nhận
            agent = True
            continue
        agent = False
        if key == "branch":
            if not re.search(r"BANK|NGAN HANG", fold(value)) or (current is not None and current["bank"]):
                continue
            key = "bank"
        if match is None and CURRENCY_ONLY.match(folded):
            if current is not None:
                current["currency"] = current["currency"] or _currency(folded)
                current["lines"].append(line)
            continue
        if match is None and EMAIL.search(line):   # dòng email không phải trường tài khoản
            continue
        if match is not None and not value:   # nhãn để trống ("BENEFICIARY BANK:") hoặc dòng ghi chú kết thúc bằng ":"
            continue
        if match is None:
            # Dòng không nhãn: tên công ty (người nhận), tên ngân hàng, địa chỉ ngay sau người nhận, địa chỉ xuống dòng;
            # còn lại là ghi chú ("DTC TK MỚI", "SẦU ĐÔNG") và bỏ qua, không mở tài khoản mới.
            company_like = bool(COMPANY_WORDS.search(folded))
            bank_like = not company_like and bool(re.search(r"BANK|NGAN HANG", folded))
            if (current is not None and last == "bank" and BANK_CUT.search(fold(current["bank"]))
                    and (not company_like or "BANK" in folded)):
                current["bank"] = f"{current['bank']} {line}"   # tên ngân hàng xuống dòng
                current["lines"].append(line)
                continue
            if (current is not None and last in ("address", "bank_address") and not current["account"]
                    and not company_like and not bank_like):
                current[last] = f"{current[last]} {line}"   # địa chỉ xuống dòng
                current["lines"].append(line)
                continue
            if bank_like and current is not None and current["account"] and current["bank"] is None:
                current["bank"], last = value, "bank"   # tên ngân hàng viết dưới số tài khoản
                current["lines"].append(line)
                continue
            if company_like or bank_like:
                if current is None or current["account"]:
                    current, last = start(), None
                key = "beneficiary" if company_like else "bank"
                if current[key] is not None:
                    continue   # bản tên thứ hai (tiếng Anh/Việt) của cùng người nhận, ngân hàng
                # Không nhãn là giá trị yếu: dòng có nhãn sau đó ghi đè được mà không mở tài khoản mới ("VIETTINBANK" rồi
                # "Beneficiary’s bank: …"). Nhãn không có dấu hai chấm ("Name of customer CT TNHH …") thì bỏ phần nhãn.
                value = re.sub(r"^(name of (the )?(customer|beneficiary)|acc(ount)? name|beneficiary( name)?)\s+", "", value, flags=re.I)
                current[key] = value
                current["inherited"].add(key)
                current["lines"].append(line)
                last = key
                continue
            elif current is not None and last == "beneficiary" and current["address"] is None and current["bank"] is None:
                key = "address"
            else:
                continue
        if key == "swift_or_none":   # "Bank Code: <mã>": chỉ nhận khi giống SWIFT
            if not SWIFT_VALUE.fullmatch(value.replace(" ", "").upper()):
                continue
            key = "swift"
        if key == "swift_or_bank":   # "Bank number: SGTTVNVX" là SWIFT; có chữ số thì là số tài khoản
            key = "swift" if SWIFT_VALUE.fullmatch(value.replace(" ", "").upper()) else "account"
        if key == "account" and value and not re.search(r"\d", value) and SWIFT_VALUE.fullmatch(value.replace(" ", "").upper()):
            key = "swift"
        if current is None:
            current = start()
        same = key in SPLIT_KEYS and current[key] is not None and fold(current[key]) == fold(value)
        if (key in SPLIT_KEYS and current[key] is not None and key not in current["inherited"]
                and (not same or (current["account"] and key not in ("swift", "account")))):   # trường đã có: tài khoản mới; số hay SWIFT ghi lại y hệt thì không
            current = start(current if key == "account" and current["bank"] else None)
        if key in ("address", "bank_address", "own_address"):
            field = "address" if key == "own_address" else key
            label = fold(match.group(1)) if match else ""
            if value and (current[field] is None or field in current["inherited"] or label.startswith("NEW ADD")):
                current[field] = value   # NEW ADD thay địa chỉ cũ
                current["inherited"].discard(field)
            current["lines"].append(line)
            last = field
            continue
        if key == "soft_beneficiary":
            if not current["beneficiary"] and value:   # tên công ty: dòng người nhận sau đó ghi đè, không mở tài khoản mới
                current["beneficiary"] = value
                current["inherited"].add("beneficiary")
        elif key == "currency":
            current["currency"] = _currency(value) or current["currency"]
        elif key == "account":
            current["currency"] = _currency(f"{match.group(1)} {value}" if match else value) or current["currency"]
            number = re.sub(r"^\(?\s*(USD|VND|CNY|RMB|EUR)\b\s*\)?\s*[:：-]?\s*", "", value, flags=re.I)   # "(USD) 9082…": chỉ giữ số
            current["account"] = re.sub(r"\s*\((USD|VND|CNY|RMB|EUR)\)\s*$", "", number, flags=re.I).strip() or None
        elif key in KEYS and value:
            current[key] = value
            current["inherited"].discard(key)
        current["lines"].append(line)
        last = key
    out = []
    for item in accounts:
        item.pop("inherited")
        if not item["account"] or not re.search(r"\d", item["account"]):
            continue
        item["beneficiary"] = item["beneficiary"] or company
        digits = re.sub(r"\D", "", item["account"])
        item["id"] = "e" + hashlib.sha256(f"{fold(item['bank'])}|{digits}".encode()).hexdigest()[:12]
        out.append(item)
    return out


# Đầu trang debit note (tên, địa chỉ, MST, điện thoại, email) tách từ bản shipper (tiếng Anh). Nhãn có thể là cột B đã ghép
# ("NEW ADD: …") hoặc nằm sẵn trong ô ("TAX CODE: …"); địa chỉ ưu tiên NEW ADD, rồi ADD/ADDRESS, không có nhãn thì dòng thứ hai.
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
MAIL_TAIL = re.compile(r"[\s/,;|-]*(E-?MAIL|MAIL)\s*[:：].*$", re.I)   # "PHONE: … / EMAIL: …": phần email không thuộc số điện thoại
PHONE_LABEL = re.compile(r"^(TEL|TELL|TELEPHONE|PHONE|SDT|MOBILE|HOTLINE|DT\b|DIEN THOAI|SO DIEN THOAI)")


def _address(value: str) -> str:
    """Giá trị địa chỉ bỏ nhãn địa chỉ còn nằm trong ô ("NEW ADD: FACTORY ADDRESS: …")."""
    match = LABELED.match(value)
    return match.group(2).strip() if match and ADDRESS_LABEL.search(fold(match.group(1))) else value


def _phone(value: str) -> str | None:
    phone = EMAIL.sub("", MAIL_TAIL.sub("", value)).strip(" /,;")
    usable = len(re.sub(r"\D", "", phone)) >= 6 and not fold(phone).startswith(("UPDATE", "CAP NHAT"))
    return phone if usable else None


def _joined(lines: list[str]) -> list[str]:
    """Địa chỉ ngắt đôi (dòng trên kết thúc bằng dấu phẩy, dòng dưới có khi nằm ở hàng NEW ADD) ghép lại một dòng."""
    out: list[str] = []
    for line in lines:
        label = line_label(line)
        if len(out) > 1 and out[-1].endswith(",") and (not label or ADDRESS_LABEL.search(label)):
            out[-1] = f"{out[-1]} {_address(line)}"
        else:
            out.append(line)
    return out


def header_fields(text: str) -> dict:
    lines = _joined([line.strip() for line in text.split("\n") if line.strip()])
    out: dict[str, str | None] = dict.fromkeys(("name", "address", "tax_id", "tel", "email"))
    addresses: dict[int, str] = {}
    for index, line in enumerate(lines):
        match = LABELED.match(line)
        label, value = (fold(match.group(1)), match.group(2).strip()) if match else ("", line)
        if index == 0:
            out["name"] = value if label in {"COMPANY", "COMPANY NAME", "NAME"} else line
            continue
        if not label:
            if index == 1 and re.search(r"[,\d]", line) and not TAX_LINE.match(fold(line)):
                addresses.setdefault(3, line)
            continue
        address_label = bool(ADDRESS_LABEL.search(label))
        if label.startswith("NEW ADD") or (address_label and label.endswith(" MOI")):
            addresses.setdefault(3 if FACTORY.match(fold(value)) else 0, _address(value))
        elif label.startswith("OLD ADD") or (address_label and label.endswith(" CU")):
            addresses.setdefault(2, _address(value))
        elif label in {"ADD", "ADDRESS", "DIA CHI", "D/C", "DC", "HEAD OFFICE"} or label.startswith("ADDRESS"):
            addresses.setdefault(1, _address(value))
        elif TAX_LINE.match(label):
            out["tax_id"] = out["tax_id"] or value or None
        elif PHONE_LABEL.match(label):
            out["tel"] = out["tel"] or _phone(value)
        elif index == 1 and ADDRESS_LABEL.search(label):
            addresses.setdefault(3, value)
    out["address"] = addresses[min(addresses)] if addresses else None
    email = EMAIL.search(text)
    out["email"] = email.group(0) if email else None
    return {key: one_line(value) if value else None for key, value in out.items()}


def field_key(label: str) -> str | None:
    folded = fold(label)
    return next((key for needle, key in FIELDS if needle in folded), None)


def account_number(value: str) -> str:
    """Ô số định dạng có dấu phẩy nghìn (1,044,009,194) trả về chuỗi số trơn; chữ khác giữ nguyên."""
    text = one_line(value)
    return text.replace(",", "") if re.fullmatch(r"\d{1,3}(,\d{3})+", text) else text


def short_title(title: str) -> str:
    """Phần dễ đọc của tên khối: bỏ dòng chữ Hán, dòng "ACCOUNT NUMBER INFORMATION" và dòng chỉ là (VND)."""
    keep = [line.strip() for line in title.split("\n")
            if line.strip() and not CJK.search(line) and "INFORMATION" not in fold(line) and not re.fullmatch(r"\(\s*\w{3}\s*\)", line.strip())]
    return " ".join(keep)


def parse_accounts(rows: list[list[Any]]) -> tuple[list[dict], int]:
    """(tài khoản, số khối bỏ vì không có số tài khoản)."""
    blocks: list[dict] = []
    for row in rows:
        title, label, value = _cell(row, TITLE_COL), _cell(row, LABEL_COL), _cell(row, VALUE_COL)
        if title:
            blocks.append({"title": title, "lines": []})
        if blocks and value:
            lines = blocks[-1]["lines"]
            if label:
                lines.append({"label": label, "value": value})
            elif lines and not title and field_key(lines[-1]["label"]) is None:
                lines[-1]["value"] += f"\n{value}"
    accounts, skipped, seen = [], 0, set()
    for block in blocks:
        fields: dict[str, str | None] = dict.fromkeys(KEYS)
        for line in block["lines"]:
            key = field_key(line["label"])
            if key and fields[key] is None:
                fields[key] = account_number(line["value"]) if key == "account" else line["value"]
        if not fields["account"]:
            skipped += 1
            continue
        match = CURRENCY.search(fold(block["title"]))
        currency = None if match is None else ("CNY" if match.group(1) == "RMB" else match.group(1))
        name = short_title(block["title"]) or one_line(fields["bank"] or "")
        base = "a" + hashlib.sha256(f"{fold(fields['bank'])}|{fields['account']}".encode()).hexdigest()[:12]
        ident, number = base, 2
        while ident in seen:
            ident, number = f"{base}-{number}", number + 1
        seen.add(ident)
        accounts.append({"id": ident, "title": block["title"], "label": " · ".join(part for part in (currency, name) if part),
                         "currency": currency, **fields, "lines": block["lines"]})
    if not accounts:
        raise SheetShapeError(f"{ACCOUNTS_TAB}: không có khối nào có số tài khoản")
    return accounts, skipped


def build(customer_rows: list[list[Any]], account_rows: list[list[Any]]) -> dict:
    customers, skipped_customers = parse_customers(customer_rows)
    accounts, skipped_accounts = parse_accounts(account_rows)
    return {"accounts": accounts, "customers": customers,
            "counts": {"accounts": len(accounts), "customers": len(customers),
                       "skipped_accounts": skipped_accounts, "skipped_customers": skipped_customers},
            "runner": {"created_at": dt.datetime.now(dt.UTC).isoformat(), "mode": "read-only"}}


def fetch(spreadsheet_id: str, token: str, tabs: tuple[str, ...],
          opener: Callable[..., Any] = urllib.request.urlopen) -> list[list[list[Any]]]:
    """Giá trị của các tab, tìm tab theo tên đã bỏ dấu (tên tab trên Sheet có lúc ở dạng NFD)."""
    if not re.fullmatch(r"[A-Za-z0-9_-]{20,100}", spreadsheet_id):
        raise ValueError("invalid spreadsheet ID")

    def get(url: str) -> dict:
        request = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"})
        with opener(request, timeout=60) as response:
            return json.loads(response.read().decode("utf-8"))

    base = API + urllib.parse.quote(spreadsheet_id)
    titles = [sheet["properties"]["title"] for sheet in get(base + "?fields=" + urllib.parse.quote("sheets.properties.title")).get("sheets", [])]
    chosen = []
    for wanted in tabs:
        found = [title for title in titles if fold(title) == fold(wanted)]
        if len(found) != 1:
            raise SheetShapeError(f"không thấy đúng một tab {wanted}")
        chosen.append(found[0])
    query = [("ranges", "'" + title.replace("'", "''") + "'") for title in chosen] + [
        ("valueRenderOption", "FORMATTED_VALUE"), ("majorDimension", "ROWS")]
    ranges = get(base + "/values:batchGet?" + urllib.parse.urlencode(query)).get("valueRanges", [])
    if len(ranges) != len(chosen):
        raise ValueError("Sheets API returned a different number of tabs")
    out = []
    for value_range in ranges:
        start = re.search(r"!\$?[A-Z]+\$?(\d+)", value_range.get("range", ""))
        rows = value_range.get("values", [])
        out.append([[]] * (int(start.group(1)) - 1 if start else 0) + rows)
    return out


def copied_at(rows: list[list[Any]], now: dt.datetime) -> dt.datetime:
    """Giờ Apps Script chép Sheet gốc (ô A1 tab mốc). Thiếu hoặc quá cũ thì không dùng bản này: web giữ bản cũ và giờ cũ."""
    try:
        at = dt.datetime.fromisoformat(one_line(rows[0][0]) if rows and rows[0] else "")
    except ValueError:
        raise SheetShapeError(f"{STAMP_TAB}: ô A1 không có giờ đồng bộ") from None
    if at.tzinfo is None or now - at > MAX_COPY_AGE:
        raise SheetShapeError(f"{STAMP_TAB}: bản đồng bộ đã quá 2 giờ; kiểm lịch chạy Apps Script của Sheet cầu")
    return at


def run_once(credentials_path: str, spreadsheet_id: str, output_path: str, tabs: tuple[str, str] = (CUSTOMERS_TAB, ACCOUNTS_TAB),
             token_exchange: Callable[[dict[str, str]], str] = runner.exchange_token, opener: Callable[..., Any] | None = None) -> dict:
    credentials = runner.load_credentials(credentials_path)

    def read() -> list[list[list[Any]]]:
        token = token_exchange(credentials)
        return fetch(spreadsheet_id, token, (*tabs, STAMP_TAB), **({"opener": opener} if opener else {}))

    customer_rows, account_rows, stamp_rows = runner.with_timeout_retry(read)
    at = copied_at(stamp_rows, dt.datetime.now(dt.UTC))
    snapshot = build(customer_rows, account_rows)   # sai cấu trúc thì ném lỗi trước khi ghi: file cũ còn nguyên
    snapshot["runner"]["created_at"] = at.isoformat()   # "Theo Sheet lúc" trên trang là giờ chép Sheet gốc, không phải giờ job chạy
    runner.write_snapshot(snapshot, output_path)
    return snapshot


def main() -> int:
    parser = argparse.ArgumentParser(description="Read the company-info Sheet into the snapshot the V7 API serves")
    parser.add_argument("--credentials", default=os.getenv("WEBDEBIT_GOOGLE_CREDENTIALS"))
    parser.add_argument("--spreadsheet-id", default=os.getenv("WEBDEBIT_COMPANY_SHEET_ID"))
    parser.add_argument("--output", default=os.getenv("WEBDEBIT_COMPANY_INFO_PATH", DEFAULT_OUTPUT))
    parser.add_argument("--customers-tab", default=CUSTOMERS_TAB)
    parser.add_argument("--accounts-tab", default=ACCOUNTS_TAB)
    args = parser.parse_args()
    if not args.credentials or not args.spreadsheet_id:
        parser.error("set --credentials/WEBDEBIT_GOOGLE_CREDENTIALS and --spreadsheet-id/WEBDEBIT_COMPANY_SHEET_ID")
    try:
        snapshot = run_once(args.credentials, args.spreadsheet_id, args.output, (args.customers_tab, args.accounts_tab))
    except SheetShapeError as exc:
        print(f"company-info: Sheet sai cấu trúc, giữ bản cũ: {exc}", file=sys.stderr, flush=True)
        return 1
    print(json.dumps({"output": args.output, **snapshot["counts"]}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
