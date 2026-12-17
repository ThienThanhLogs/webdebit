// @ts-check
/* Phép tính cho các cột phí của Sổ khách, ngoài model chung: cột nào vẽ ra (COT-PHU-PHI-02/03, SO-GON-07), tách giá trọn gói ở sổ có
   cột Cước tàu (COT-CUOC-TAU-01), Thành tiền trước → sau khi tính lại dòng sổ gốc (PHU-PHI-01). Hàm thuần, tiền là BigInt. */
const SoKhachV7PhiModel = (() => {
  'use strict';
  const M = typeof SoKhachV7Model !== 'undefined' ? SoKhachV7Model : require('./so-khach-v7-model.js');
  const big = value => (value == null ? null : BigInt(String(value)));
  const total = values => { const known = values.filter(value => value !== null); return known.length ? known.reduce((sum, value) => sum + value, 0n) : null; };

  // Sổ có cột Cước tàu (khách tự trả hãng tàu, luôn trừ) thì tách Đơn giá trọn gói như file Excel của người lập sổ. Cước tàu là
  // khoản phụ phí âm; Nội địa (domestic_vnd của chuyến) chỉ để tách, không cộng vào nợ; DV hải quan là phần còn lại = Đơn giá −
  // Cước tàu − Nội địa. Thiếu một trong ba số thì chưa tính được (null), không coi là 0.
  const PART_NAMES = { customs: 'DV hải quan', domestic: 'Nội địa' };
  const PART_TITLES = { customs: 'Giá trọn gói − Cước tàu − Nội địa, máy tính', domestic: 'Phần nội địa trong Giá trọn gói; sửa số này không đổi Thành tiền' };
  // Tên cột Đơn giá khi tháng đang xem có cột Cước tàu: giá đã gồm cước tàu, không phải khoản cộng vào nợ.
  const PACKAGE_PRICE = 'Giá trọn gói';
  function priceParts(row, oceanId) {
    const ocean = M.feeCells(row?.fee_lines, [oceanId]).own[0];
    const domestic = big(row?.domestic_vnd), price = big(row?.unit_price_vnd);
    return { domestic, customs: price === null || ocean === null || domestic === null ? null : price + ocean - domestic };
  }
  // Dòng Cộng: tổng hai cột tách giá của các chuyến đã tính tiền; chỉ cộng chuyến có số (null khi cả tháng chưa có).
  function pricePartTotals(trips, oceanId) {
    const parts = trips.map(trip => priceParts(trip, oceanId));
    return { customs: total(parts.map(part => part.customs)), domestic: total(parts.map(part => part.domestic)) };
  }
  /** Chuyến đã có giá mà chưa có cước tàu: nợ đang tính cả phần khách tự trả, cao hơn thật. @param {any} row @param {number | null} oceanId */
  const oceanMissing = (row, oceanId) => Boolean(oceanId) && row?.unit_price_vnd != null && M.feeCells(row.fee_lines, [oceanId]).own[0] === null;
  // Dấu khi gõ số: Cước tàu gõ số dương như trong Excel, máy ghi thành khoản trừ.
  const feeSign = type => (type?.system_key === 'ocean' ? 'subtract' : type?.sign);

  /**
   * Cột phí của tháng đang xem. `rows` là chuyến và dòng sổ gốc của tháng; `open` là tháng hiện tại; `showAll` lựa chọn vừa bấm (null: mặc định).
   * Tháng hiện tại hiện đủ cột riêng, tháng cũ ẩn cột trống. Sổ có cột Cước tàu nhiều cột tiền nên tháng hiện tại cũng ẩn cột chung còn trống,
   * chỉ giữ cột riêng của sổ. shownCols: cột vẽ ra theo thứ tự. Sổ có cột Cước tàu: Cước tàu đứng ngay sau Đơn giá, rồi 'customs', 'domestic' và
   * các cột phí, để từ DV hải quan trở đi cộng ngang với VAT ra Thành tiền như file Excel của người lập sổ.
   * @param {any[]} columns @param {any[]} rows @param {boolean} open @param {boolean | null} showAll
   */
  function feeView(columns, rows, open, showAll) {
    const ids = columns.map(column => Number(column.fee_type_id));
    const bookFeeIds = columns.filter(column => column.book === true).map(column => Number(column.fee_type_id));
    const oceanId = Number(columns.find(column => column.ocean === true)?.fee_type_id ?? 0) || null;
    const usedTypes = new Set(rows.flatMap(row => row.fee_lines ?? []).map(line => Number(line.fee_type_id)));
    if (oceanId && (open || rows.some(row => row.domestic_vnd != null))) usedTypes.add(oceanId);
    const used = ids.filter(id => usedTypes.has(id) || (oceanId && open && bookFeeIds.includes(id)));
    const feeShowAll = showAll ?? (open && !oceanId);
    const shownFeeIds = feeShowAll ? ids : used;
    return { feeColumnIds: ids, bookFeeIds, oceanId, usedTypes, feeEmpty: ids.length - used.length, feeShowAll, shownFeeIds,
      shownCols: oceanId && shownFeeIds.includes(oceanId) ? [oceanId, 'customs', 'domestic', ...shownFeeIds.filter(id => id !== oceanId)] : shownFeeIds };
  }

  // Dòng sổ gốc có Thành tiền khác đơn giá + phụ phí (counted_differs): lần sửa phí đầu tiên tính lại
  // Thành tiền = đơn giá + tổng khoản sau lệnh. change: {set:{typeId, amountVnd|null}} | {add} | {replace:{lineId,…}} | {void:{lineId}}.
  function feeTotalAfter(unitPriceVnd, lines, change) {
    let next = /** @type {{ id?: number, type: number, amount: bigint }[]} */ ((Array.isArray(lines) ? lines : []).map(line => ({ id: Number(line.id), type: Number(line.fee_type_id), amount: BigInt(String(line.amount_vnd)) })));
    if (change.set) {
      next = next.filter(line => line.type !== Number(change.set.typeId));
      if (change.set.amountVnd !== null) next.push({ type: Number(change.set.typeId), amount: change.set.amountVnd });
    }
    if (change.add) next.push({ type: Number(change.add.typeId), amount: change.add.amountVnd });
    if (change.replace) next = next.map(line => line.id === Number(change.replace.lineId) ? { ...line, amount: change.replace.amountVnd } : line);
    if (change.void) next = next.filter(line => line.id !== Number(change.void.lineId));
    return BigInt(String(unitPriceVnd)) + next.reduce((sum, line) => sum + line.amount, 0n);
  }
  // Hộp hỏi lại: Thành tiền trước → sau và phần chênh, khi lần sửa phí đầu tiên tính lại dòng sổ gốc.
  function recountPreview(countedVnd, unitPriceVnd, lines, change) {
    const beforeVnd = BigInt(String(countedVnd));
    const afterVnd = feeTotalAfter(unitPriceVnd, lines, change);
    return { beforeVnd, afterVnd, deltaVnd: afterVnd - beforeVnd };
  }

  return { PART_NAMES, PART_TITLES, PACKAGE_PRICE, priceParts, pricePartTotals, oceanMissing, feeSign, feeView, feeTotalAfter, recountPreview };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7PhiModel;
