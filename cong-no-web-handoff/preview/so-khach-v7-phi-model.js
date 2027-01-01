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
    // Dòng sổ gốc để đơn giá đang tính ở `current` (CUOC-TAU-TRA-HO-01).
    const domestic = big(row?.domestic_vnd), price = big(row?.unit_price_vnd ?? row?.current?.unit_price_vnd);
    return { domestic, customs: price === null || ocean === null || domestic === null ? null : price + ocean - domestic };
  }
  // Dòng Cộng: tổng hai cột tách giá của các chuyến đã tính tiền; chỉ cộng chuyến có số (null khi cả tháng chưa có).
  function pricePartTotals(trips, oceanId) {
    const parts = trips.map(trip => priceParts(trip, oceanId));
    return { customs: total(parts.map(part => part.customs)), domestic: total(parts.map(part => part.domestic)) };
  }
  /** Chuyến đã có giá mà chưa có cước tàu: nợ đang tính cả phần khách tự trả, cao hơn thật. @param {any} row @param {number | null} oceanId */
  const oceanMissing = (row, oceanId) => Boolean(oceanId) && row?.unit_price_vnd != null && M.feeCells(row.fee_lines, [oceanId]).own[0] === null;
  // CONG-THUC-O-01: công thức của một ô máy tính ('customs', 'vat', 'amount') như thanh công thức của Excel: các số cộng ra ô đó, mỗi số
  // mang `key` của ô cùng hàng mà nó lấy từ đó ('price', mã loại, 'customs', 'domestic', 'other', 'vat'). Chỉ trả khi cộng lại đúng bằng
  // số máy chủ trả; khác (dòng sổ gốc ghi số riêng, thiếu số) thì null, không bịa phép tính. Phép nhân VAT ở đây chỉ để đối chiếu,
  // không hiện ra: VAT trên màn luôn là vat_vnd của máy chủ (VAT-SO-02).
  const sumOf = terms => terms.reduce((sum, term) => sum + term.vnd, 0n);
  const vatOf = (value, rate) => (value < 0n ? -1n : 1n) * (((value < 0n ? -value : value) * BigInt(rate) + 50n) / 100n);
  const paidOcean = type => !type?.system_key && String(type?.name ?? '').trim().toLowerCase() === 'cước tàu trả hộ';
  // Phần trước VAT của Thành tiền, theo đúng các ô đang vẽ: đủ số tách giá thì DV hải quan + Nội địa như Excel, không thì Đơn giá và Cước tàu.
  function preTaxTerms(info, view, whole = true) {
    const { own, otherVnd } = M.feeCells(info.lines, view.shownFeeIds);
    const parts = view.shownCols.includes('customs') ? priceParts(info.row, view.oceanId) : { customs: null, domestic: null };
    const split = whole && parts.customs !== null;
    const fees = view.shownCols.filter(id => view.shownFeeIds.includes(id) && !(split && id === view.oceanId));
    return [...(split ? [{ key: 'customs', vnd: parts.customs }, { key: 'domestic', vnd: parts.domestic }] : [{ key: 'price', vnd: big(info.unitPrice) }]),
      ...fees.map(id => ({ key: id, vnd: own[view.shownFeeIds.indexOf(id)] })), { key: 'other', vnd: otherVnd }].filter(term => term.vnd !== null);
  }
  /**
   * @param {string} cell @param {any} info chuyến hay dòng sổ gốc theo ctx.feeTarget: row, unitPrice, amount, lines
   * @param {{ shownFeeIds: number[], shownCols: any[], oceanId: number | null, vat: any }} view vat: bộ khoản chịu VAT của tháng (vatAt)
   * @returns {{ terms: { key: any, vnd: bigint }[], rate: number | null } | null}
   */
  function cellFormula(cell, info, view) {
    const vat = big(info.row.vat_vnd);
    if (cell === 'customs') {
      const { customs, domestic } = priceParts(info.row, view.oceanId);
      const price = big(info.unitPrice);
      if (customs === null || domestic === null || price === null) return null;
      return { terms: [{ key: 'price', vnd: price }, { key: view.oceanId, vnd: customs + domestic - price }, { key: 'domestic', vnd: -domestic }], rate: null };
    }
    const pre = preTaxTerms(info, view);
    if (cell === 'amount') {
      const terms = vat ? [...pre, { key: 'vat', vnd: vat }] : pre;
      return terms.length && sumOf(terms) === big(info.amount) ? { terms, rate: null } : null;
    }
    // VAT chỉ cộng các khoản đã tích (VAT-SO-03). DV hải quan + Nội địa là Giá trọn gói trừ Cước tàu, nên chỉ dùng khi cả hai khoản đó chịu VAT.
    const taxed = item => M.vatTaxes(view.vat, item);
    const whole = !view.oceanId || (taxed('price') && taxed(view.oceanId));
    // Cột "Khác" gộp nhiều loại: loại không chịu VAT trong đó trừ ra; không loại nào chịu thì bỏ cả ô.
    const hidden = keep => M.feeCells(info.lines.filter(line => taxed(line.fee_type_id) === keep), view.shownFeeIds).otherVnd;
    const out = hidden(false), terms = preTaxTerms(info, view, whole).filter(term => (term.key === 'other' ? hidden(true) !== null
      : ['customs', 'domestic'].includes(term.key) || taxed(term.key)));
    if (out && terms.some(term => term.key === 'other')) terms.push({ key: 'other', vnd: -out });
    return terms.length && vatOf(sumOf(terms), view.vat.rate) === vat ? { terms, rate: view.vat.rate } : null;
  }
  // Dấu khi gõ số: Cước tàu gõ số dương như trong Excel, máy ghi thành khoản trừ.
  const feeSign = type => (type?.system_key === 'ocean' ? 'subtract' : type?.sign);
  // Loại chọn được cho một khoản: loại đang dùng, trừ "Phụ phí ban đầu" (chỉ migration tạo) và Cước tàu khi sổ không có cột đó hay khi đổi
  // loại một khoản có sẵn (COT-CUOC-TAU-01). keep: loại khoản đó đang có, luôn giữ được.
  const pickableTypes = (types, oceanId, keep) => types.filter(type => (type.active && type.system_key !== 'initial'
    && (type.system_key !== 'ocean' || keep === undefined && Number(type.id) === oceanId)) || Number(type.id) === Number(keep));

  /**
   * Cột phí của tháng đang xem. `rows` là chuyến và dòng sổ gốc của tháng; `open` là tháng hiện tại; `showAll` lựa chọn vừa bấm (null: mặc định).
   * Tháng hiện tại hiện đủ cột riêng, tháng cũ ẩn cột trống. Sổ có cột Cước tàu nhiều cột tiền nên tháng hiện tại cũng ẩn cột chung còn trống,
   * chỉ giữ cột riêng của sổ, trừ cột Cước tàu trả hộ (`feeTypes` để nhận ra loại đó): chỉ vài cont có, còn trống thì ẩn. shownCols: cột vẽ ra theo thứ tự. Sổ có cột Cước tàu: Cước tàu đứng ngay sau Đơn giá, rồi 'customs', 'domestic' và
   * các cột phí, để từ DV hải quan trở đi cộng ngang với VAT ra Thành tiền như file Excel của người lập sổ.
   * `keep`: cột người dùng vừa thêm, còn trống vẫn hiện (COT-PHI-CANH-KHAC-01), không tính là cột trống đang ẩn.
   * `waitingFees`: phụ phí chưa ghi ở ô (PHI-ROI-O-01); cột có số chờ coi như có tiền, ẩn đi là mất số người dùng vừa gõ.
   * @param {any[]} columns @param {any[]} rows @param {boolean} open @param {boolean | null} showAll @param {any[]} [feeTypes] @param {Set<number>} [keep]
   * @param {any[]} [pending] @param {{ type: string }[]} [waitingFees]
   */
  function feeView(columns, rows, open, showAll, feeTypes = [], keep = new Set(), pending = [], waitingFees = []) {
    const ids = columns.map(column => Number(column.fee_type_id));
    const bookFeeIds = columns.filter(column => column.book === true).map(column => Number(column.fee_type_id));
    const oceanId = Number(columns.find(column => column.ocean === true)?.fee_type_id ?? 0) || null;
    const usedTypes = new Set([...rows.flatMap(row => row.fee_lines ?? []).map(line => Number(line.fee_type_id)), ...waitingFees.map(item => Number(item.type))]);
    if (oceanId && (open || rows.some(row => row.domestic_vnd != null))) usedTypes.add(oceanId);
    // Giữ cột chờ duyệt trong tháng cũ, không đổi cấu hình sổ hoặc cộng tiền.
    const extra = new Set();
    for (const ask of pending) {
      for (const part of [...(ask.pending_fees ?? []), ...(ask.comparison ?? []).filter(p => p.delta !== "0")]) {
        const id = Number(part.fee_type_id);
        if (!id || part.name === 'Khác') continue;
        usedTypes.add(id);
        if (!ids.includes(id)) extra.add(id);
      }
    }
    const rare = feeTypes.filter(paidOcean).map(type => Number(type.id));
    const used = ids.filter(id => usedTypes.has(id) || keep.has(id) || (oceanId && open && bookFeeIds.includes(id) && !rare.includes(id)));
    const feeShowAll = showAll ?? (open && !oceanId);
    const shownFeeIds = [...(feeShowAll ? ids : used), ...extra];
    return { feeColumnIds: ids, bookFeeIds, oceanId, usedTypes, feeEmpty: ids.length - used.length, feeShowAll, shownFeeIds,
      shownCols: oceanId && shownFeeIds.includes(oceanId) ? [oceanId, 'customs', 'domestic', ...shownFeeIds.filter(id => id !== oceanId)] : shownFeeIds };
  }

  /**
   * Số dài nhất mỗi cột tiền của tháng có thể hiện, để chia bề ngang cột vừa chữ (so-khach-v7-chia-cot.js). Cộng trị tuyệt đối mọi dòng nên
   * không ngắn hơn số của dòng nào hay số ở dòng tổng; cột có số trừ thì thêm dấu trừ. Chỉ để đo chữ, không hiện ra.
   * @param {any[]} rows chuyến và dòng sổ gốc của tháng
   * @param {{ shownCols: any[], shownFeeIds: number[], oceanId: number | null, chargesVnd?: string | null, waiting?: string[], waitingFees?: { type: string, amount: bigint }[] }} view chargesVnd: phát sinh của tháng (dòng tổng); waiting: giá lạ đang chờ ở ô, waitingFees: phụ phí chưa ghi ở ô, hiện kèm dấu hỏi
   */
  function widestAmounts(rows, view) {
    const size = value => (value < 0n ? -value : value);
    const whole = value => (/^-?\d+$/.test(String(value ?? '')) ? BigInt(String(value)) : null);
    const text = values => { const known = values.filter(value => value !== null);
      return (known.some(value => value < 0n) ? '−' : '') + M.formatVnd(known.reduce((sum, value) => sum + size(value), 0n)); };
    const cells = rows.map(row => M.feeCells(row.fee_lines, view.shownFeeIds));
    const parts = view.oceanId ? rows.map(row => priceParts(row, view.oceanId)) : [];
    const vat = rows.map(row => whole(row.vat_vnd));
    const amount = text([...rows.map(row => whole(row.amount_vnd ?? row.current?.counted_vnd ?? row.source_total_vnd)), ...vat]), charges = text([whole(view.chargesVnd)]);
    const longest = list => list.reduce((long, one) => (one.length > long.length ? one : long));
    const held = col => (view.waitingFees ?? []).filter(item => item.type === String(col)).map(item => `${M.formatVnd(item.amount)} ?`);
    const price = [text(rows.map(row => whole(row.unit_price_vnd ?? row.current?.unit_price_vnd ?? row.display?.unit_price))), ...(view.waiting ?? []).map(value => `${M.formatVnd(BigInt(value))} ?`)];
    return { price: longest(price),
      fees: view.shownCols.map(col => longest([text(col === 'customs' || col === 'domestic' ? parts.map(part => part[col]) : cells.map(cell => cell.own[view.shownFeeIds.indexOf(col)] ?? null)), ...held(col)])),
      other: text(cells.map(cell => cell.otherVnd)), vat: text(vat), amount: charges.length > amount.length ? charges : amount };
  }

  // Dòng sổ gốc có Thành tiền khác đơn giá + phụ phí (counted_differs): lần sửa phí đầu tiên tính lại
  // Thành tiền = đơn giá + tổng khoản sau lệnh. change: {set:{typeId, amountVnd|null}} | {add} | {replace:{lineId,…}} | {void:{lineId hoặc lineIds}}.
  function feeTotalAfter(unitPriceVnd, lines, change) {
    let next = /** @type {{ id?: number, type: number, amount: bigint }[]} */ ((Array.isArray(lines) ? lines : []).map(line => ({ id: Number(line.id), type: Number(line.fee_type_id), amount: BigInt(String(line.amount_vnd)) })));
    if (change.set) {
      next = next.filter(line => line.type !== Number(change.set.typeId));
      if (change.set.amountVnd !== null) next.push({ type: Number(change.set.typeId), amount: change.set.amountVnd });
    }
    if (change.add) next.push({ type: Number(change.add.typeId), amount: change.add.amountVnd });
    if (change.replace) next = next.map(line => line.id === Number(change.replace.lineId) ? { ...line, amount: change.replace.amountVnd } : line);
    if (change.void) next = next.filter(line => !(change.void.lineIds ?? [change.void.lineId]).map(Number).includes(line.id));
    return BigInt(String(unitPriceVnd)) + next.reduce((sum, line) => sum + line.amount, 0n);
  }
  // Hộp hỏi lại: Thành tiền trước → sau và phần chênh, khi lần sửa phí đầu tiên tính lại dòng sổ gốc.
  function recountPreview(countedVnd, unitPriceVnd, lines, change) {
    const beforeVnd = BigInt(String(countedVnd));
    const afterVnd = feeTotalAfter(unitPriceVnd, lines, change);
    return { beforeVnd, afterVnd, deltaVnd: afterVnd - beforeVnd };
  }
  // PHI-ROI-O-01 (3), câu hỏi tại ô: như recountPreview cho "đặt loại = số", kèm chênh có sẵn của dòng sổ gốc (gapVnd = đơn giá + phụ phí − Thành tiền).
  // lines: khoản sổ đang hiện; ahead: thêm các khoản đợi gửi. saving: dòng còn lệnh tiền chưa xong. Khi đó khoản đang lưu đã nằm trong lines hay ahead mà
  // Thành tiền thì chưa tính lại, không tách được chênh của sổ với khoản đang lưu: gapVnd là 0n (không nêu). Thành tiền trước, sau không đổi theo việc này.
  function feeSetPreview(countedVnd, unitPriceVnd, lines, ahead, set, saving = false) {
    const preview = recountPreview(countedVnd, unitPriceVnd, ahead, { set });
    const oldVnd = lines.filter(line => Number(line.fee_type_id) === Number(set.typeId)).reduce((sum, line) => sum + BigInt(String(line.amount_vnd)), 0n);
    return { ...preview, oldVnd, gapVnd: saving ? 0n : recountPreview(countedVnd, unitPriceVnd, lines, {}).deltaVnd };
  }

  // VAT-MOT-CHUYEN-01: bản sổ hiện ngay sau khi bấm bỏ hay tính lại VAT của một chuyến. Chỉ vá dấu và "đang lưu"; VAT, Thành tiền chờ số của
  // máy chủ. Không thấy dòng thì null.
  function patchRowVat(ledger, { target, skip }) {
    const list = target.trip_id != null ? 'trips' : 'legacy_rows', id = String(target.trip_id ?? target.legacy_row_id);
    if (!ledger?.[list]?.some(row => String(row.id) === id)) return null;
    return { ...ledger, [list]: ledger[list].map(row => (String(row.id) === id ? { ...row, vat_skip: skip, saving: true } : row)) };
  }

  return { patchRowVat, PART_NAMES, PART_TITLES, PACKAGE_PRICE, priceParts, pricePartTotals, oceanMissing, cellFormula, feeSign, pickableTypes, feeView, widestAmounts, feeTotalAfter, recountPreview, feeSetPreview };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7PhiModel;
