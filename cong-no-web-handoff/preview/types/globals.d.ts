// Chỉ cho `tsc` và trình soạn thảo (bước `lint:ts`), không file nào được trang nạp hay vào gói release.
// File trong preview/ chạy bằng thẻ <script> (model là biến toàn cục) và chạy trong Node (`module.exports`/`require`).

declare var module: { exports: any } | undefined;
declare function require(id: string): any;

declare const CongNoFormat: typeof import("../cong-no-format.js");
declare const DebitNoteV4: typeof import("../debit-note-v4.js");
declare const DebitNoteNhieuThang: typeof import("../debit-note-nhieu-thang.js");
declare const DebitNoteV4Chu: typeof import("../debit-note-v4-chu.js");
declare const DebitNoteChiaTrang: typeof import("../debit-note-chia-trang.js");
declare const SoKhachV7ThuTu: typeof import("../so-khach-v7-thu-tu.js");
declare const SoKhachV7GiaLa: typeof import("../so-khach-v7-gia-la.js");
declare const SoKhachV7ConTro: typeof import("../so-khach-v7-con-tro.js");
declare const SoKhachV7Model: typeof import("../so-khach-v7-model.js");
declare const DashboardModel: typeof import("../dashboard-v7-model.js");
// `var`: model đội xe đọc nhau qua `root.DoiXeModel`.
declare var DoiXeModel: typeof import("../doi-xe-model.js");
