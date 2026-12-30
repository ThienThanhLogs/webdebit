---
id: ranh-gioi-kien-truc
tieu-de: Ba ranh giới kiến trúc máy đang canh
loai: su-that
pham-vi: webdebit
trang-thai: hieu-luc
ngay: 2026-12-29
nguon: webdebit:scripts/business-rules.js
tu-khoa: kiến trúc, psql, database, model, ui, tools, web, ranh giới, import
---

- ARCH-01: chỉ tầng DB gọi `psql` hoặc nạp `psycopg`.
- ARCH-02: tầng web không import `tools/` hay `pilot/`.
- ARCH-03: cộng trừ tiền nằm ở `*-model.js`, không ở `*-ui.js`.

Luật soi theo dòng, không thấy script nhúng trong HTML và ô tiền đặt tên ngoài mẫu `…Vnd`.
