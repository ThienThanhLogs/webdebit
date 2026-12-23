# Dự án: bối cảnh

- **Mục tiêu:** web quản lý công nợ phải thu vượt trội so với làm trên Google Sheet; định hướng giai đoạn hiện tại ở [product/strategy.md](../product/strategy.md).
- **Giai đoạn (28/11/2026):** web là sổ chính thức từ 25/11, là nơi nhập duy nhất từ 1/12 (`WEB-CHINH-01`). Việc hiện tại ở
  `PLAN.md`, mốc ở `docs/roadmap.md`, máy chạy ở `docs/van-hanh.md`.
- **Người dùng:** 2–3 người (chủ dự án và 2 người ít rành công nghệ), dùng laptop. Màn thực tế 1280×720 CSS, tuổi trên 40: chữ thân ≥ 16px, vùng bấm ≥ 40px, không thông tin thừa (`docs/ux-guidelines.md`).
- **Đầu ra và tiêu chí xong:** chính xác là ưu tiên số một; web chạy đúng logic nợ và giữ đúng mối liên hệ giữa toàn bộ dữ liệu công nợ; thao tác dễ, gọn, hiệu quả. Nghiệm thu chi tiết ở `SPEC.md`.
- **Công nghệ:** Node 24 (test, Playwright); Python 3.14 trên `hao`, CI chạy 3.12–3.14; PostgreSQL 18 trên máy `hao`. Backend
  dùng `http.server` của thư viện chuẩn Python, gọi hàm SQL qua `psql`; luật tiền nằm trong hàm PL/pgSQL của schema `sokhach`
  (đọc ở `cong-no-web-handoff/schema/v7_schema_current.pgsql`). Frontend JS thuần, không framework.
- **Kiểm tra chính:** `npm run check` (ruff, luật nghiệp vụ, eslint, unittest, test JS và trình duyệt). CI gọi đúng lệnh này.
- **Cách AI làm việc:** [Product Operating Model](../product/README.md) dùng chung cho AI được giao việc; hướng dẫn dành cho Claude ở `CLAUDE.md`, quyết định lịch sử `CLAUDE-ALL-01` giải thích việc bỏ quy trình Penpot bắt buộc.
- **Luồng frontend:** spec có luồng người dùng + đối chiếu dữ liệu, code, kiểm trình duyệt, người dùng nghiệm thu trên bản thử; không bắt buộc mockup Penpot (`docs/development.md#quy-trình-frontend`).
