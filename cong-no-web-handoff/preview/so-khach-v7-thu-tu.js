// @ts-check
/* Thứ tự chuyến dùng chung cho Sổ khách và debit note (THU-TU-TAU-01): theo số dòng của file booking, máy chủ gửi ở `ship_order` của GET sổ
   (khóa "trip-1", "legacy-5"). Đối tác xếp các dòng cùng tàu liền nhau nên container cùng tàu, cùng lô đứng liền nhau. Hàm thuần. */
const SoKhachV7ThuTu = (() => {
  'use strict';
  /** Số dòng booking của một chuyến; booking không có thì Infinity, tức đứng sau. @param {any} ledger @param {'trip' | 'legacy'} kind @param {number | string} id @returns {number} */
  const bookingRow = (ledger, kind, id) => ledger?.ship_order?.[`${kind}-${id}`] ?? Infinity;
  /** So hai dòng theo số dòng booking, bằng nhau (cả hai không có) thì theo ngày. @param {{ bookingRow: number, day: string }} a @param {{ bookingRow: number, day: string }} b */
  const byShip = (a, b) => (a.bookingRow === b.bookingRow ? a.day.localeCompare(b.day) : a.bookingRow < b.bookingRow ? -1 : 1);
  return { bookingRow, byShip };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7ThuTu;
