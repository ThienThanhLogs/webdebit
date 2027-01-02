// Lint JavaScript cho workspace công nợ.
//
// Mã preview chạy cả trong trình duyệt (IIFE gán biến toàn cục) lẫn trong Node
// (`module.exports` + `require`), nên một cấu hình dùng chung globals của cả hai.
// Không bật luật định dạng: dòng dài nhất trong preview là 1878 ký tự (bảng
// fixture một dòng một bản ghi), ép xuống dòng sẽ làm hỏng tính dễ đọc của
// fixture mà không bắt được lỗi nào.

const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
  {
    ignores: [
      "node_modules/**",
      ".venv/**",
      ".playwright-browsers/**",
      "test-results/**",
      // Worktree của các phiên Claude song song (đã gitignore) là bản sao cả repo;
      // flat config không tự bỏ qua thư mục chấm nên phải ghi tường minh.
      ".claude/**",
      "storybook-static/**",
      ".storybook-anh/**",
    ],
  },
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "commonjs",
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      // Biến/tham số thừa thường là dấu hiệu refactor bỏ sót; cho phép bỏ qua
      // bằng tiền tố _ khi chữ ký hàm bắt buộc phải có tham số đó.
      "no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      eqeqeq: ["error", "smart"],
      "no-var": "error",
      "prefer-const": "error",
      // Nuốt lỗi im lặng ở đường tính tiền là rủi ro nghiệp vụ, không phải style.
      "no-empty": ["error", { allowEmptyCatch: false }],
    },
  },
  {
    // Các file preview nạp nhau bằng thẻ <script> trong mockup HTML, nên tên
    // model của file này là global đối với file kia. Khai báo readonly để
    // no-undef vẫn bắt được lỗi gõ sai tên thật.
    files: ["cong-no-web-handoff/preview/**/*.js"],
    languageOptions: {
      globals: {
        BangThuModel: "readonly",
        ThuChiModel: "readonly",
        BaoCaoThangModel: "readonly",
        DoanhThuModel: "readonly",
        MayChayModel: "readonly",
        SoKhachV7PhiModel: "readonly",
        SoKhachV7ThuTu: "readonly",   // thứ tự chuyến theo file booking (so-khach-v7-thu-tu.js)
        SoKhachV7GiaLa: "readonly",   // luật đơn giá lạ, chung với Việc cần làm (so-khach-v7-gia-la.js)
        SoKhachV7ConTro: "readonly",   // con trỏ đi đâu khi gõ giá (so-khach-v7-con-tro.js)
        SoKhachV7ChiaCot: "readonly",
        SoKhachV7DatKhoi: "readonly",   // đặt các khối của trang sổ vào chỗ sau khi vẽ (so-khach-v7-dat-khoi.js)
        SoKhachV7SoBangGia: "readonly",   // so tên, so hai bảng giá cho khung Bảng giá (so-khach-v7-so-bang-gia.js)
        CongNoFormat: "readonly",
        CongNoMenu: "readonly",
        CongNoModal: "readonly",
        CongNoNet: "readonly",
        CongNoThanhPhan: "readonly",
        DashboardModel: "readonly",
        DoiXeChung: "readonly",
        DoiXeHop: "readonly",
        DoiXeModel: "readonly",
        DoiXeThuModel: "readonly",
        DebitNoteXlsx: "readonly",
        DebitNotePrint: "readonly",
        DebitNoteV4: "readonly",
        DebitNoteV4Bang: "readonly",
        DebitNoteNhieuThang: "readonly",
        DebitNoteNhieuThangXlsx: "readonly",
        DebitNoteNhieuThangBang: "readonly",
        DebitNoteNhieuThangIn: "readonly",
        DebitNoteV4Chu: "readonly",
        DebitNoteChiaTrang: "readonly",
        DebitNoteV4Xlsx: "readonly",
        CustomerLedgerWorkbench: "readonly",
        LedgerPreview: "readonly",
        LedgerV5Model: "readonly",
        MonthlyLedgerPreview: "readonly",
        SO_KHACH_V7_MAU: "readonly",
        SoKhachV7Ctx: "readonly",
        SoKhachV7ImageZoom: "readonly",   // phóng/kéo/tải ảnh chứng từ (so-khach-v7-image-zoom.js)
        SoKhachV7ImageViewerHtml: "readonly",   // mảnh HTML khung xem ảnh chứng từ (so-khach-v7-image-viewer-html.js)
        SoKhachV7Model: "readonly",
        TheoDoiXem: "readonly",   // THEO-DOI-01 mục 9: hộp xem thẻ việc
        TheoDoiBang: "readonly",  // THEO-DOI-02: số ngày ở cột, màu mảng của bảng cho tab Hôm nay
        TDN: "readonly",          // THEO-DOI-02: các khối của tab Hôm nay (theo-doi-hom-nay-*.js)
        BanThu: "readonly",       // lớp giả của bản bấm thử (ban-thu-shim.js)
      },
    },
  },
  {
    // Storybook (docs/storybook/README.md): module ES; tên dưới đây do JS thật của web gán vào globalThis.
    files: ["stories/**/*.js", ".storybook/**/*.js"],
    ignores: ["stories/fixtures/**"],
    languageOptions: {
      sourceType: "module",
      globals: {
        CongNoFormat: "readonly",
        CongNoMenu: "readonly",
        CongNoModal: "readonly",
        CongNoThanhPhan: "readonly",
        CongNoThongBao: "readonly",
        SoKhachV7ColMenu: "readonly",
      },
    },
  },
  {
    // Script thường chạy trong khung sổ giả của Storybook, cạnh lớp giả của bản bấm thử.
    files: ["stories/fixtures/**/*.js"],
    languageOptions: { sourceType: "script", globals: { BanThu: "readonly" } },
  },
  {
    // Extension Chromium của job giấy bảo hiểm Zalo trên hao: chạy trong trình duyệt, dùng API `chrome.*`.
    files: ["cong-no-web-handoff/tools/insurance-browser/**/*.js"],
    languageOptions: { globals: { ...globals.webextensions } },
  },
];
