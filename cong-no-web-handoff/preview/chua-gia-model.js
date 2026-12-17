/* Phần tính của trang Chưa giá (CHUA-GIA-01, specs/chua-gia-01.md): gom chuyến chưa giá của một sổ thành hàng, đọc ô giá, cộng nợ
 * trước → sau, dựng lệnh ghi. Không đụng DOM, không gọi mạng.
 * Một hàng là các chuyến cùng tuyến, cùng shipper VÀ cùng giá booking, nên cả hàng chỉ có một số gợi ý. Gợi ý: giá booking của chính
 * chuyến đó (GIA-BOOKING-01), không có thì đơn giá chuyến web gần nhất cùng tuyến (GIA-TUYEN-01). Booking có chữ mà máy không đọc chắc
 * được thì không gợi ý gì: chữ đó hiện nguyên cho người đọc. Gợi ý không bao giờ tự ghi. */
globalThis.ChuaGiaModel = (() => {
  'use strict';
  const M = SoKhachV7Model, T = globalThis.InboxTable;
  const HELP = 'Gõ giá bằng triệu, ví dụ 45 hoặc 45+1,5';
  const LIMIT = 1000000000000n;   // SOAT-TIEN-01 (1)

  // Một số trong ô. Triệu là mặc định ("45", "45,5", "45tr"); số viết đủ đồng ("45.000.000", "45000000") không lẫn với triệu nên nhận luôn.
  function readPart(text) {
    const clean = text.trim().replace(/\s*tr$/i, '');
    const full = /^\d{1,3}(?:\.\d{3}){2,}$/.test(clean) || /^\d{7,}$/.test(clean);
    const value = full ? BigInt(clean.replaceAll('.', '')) : BigInt(T.parseMillions(clean));
    if (value <= 0n || value > LIMIT) throw Error(HELP);
    return value;
  }
  /** "45" → đơn giá; "45+1,5" → đơn giá và phụ phí, như cách ghi của file booking. `fee` null: không đụng phụ phí của chuyến. */
  function readPrice(text) {
    const parts = String(text).split('+');
    try {
      const unit = readPart(parts[0]);
      const fee = parts.length > 1 ? parts.slice(1).map(readPart).reduce((sum, value) => sum + value, 0n) : null;
      return { unit: unit.toString(), fee: fee === null ? null : fee.toString() };
    } catch { throw Error(HELP); }
  }
  const priceText = price => (price ? T.millionInput(price.unit) + (price.fee == null ? '' : `+${T.millionInput(price.fee)}`) : '');
  const samePrice = (a, b) => (a?.unit ?? null) === (b?.unit ?? null) && (a?.fee ?? null) === (b?.fee ?? null);
  /** Giá ngoài khoảng thường gặp (GIA-DON-VI-01): chỉ hỏi, không chặn. */
  const doubt = price => M.priceDoubt(price.unit) ?? (price.fee == null ? null : M.feeDoubt(price.fee));
  const total = price => BigInt(price.unit) + BigInt(price.fee ?? 0);

  function tripAmount(trip, price) {
    return M.tripAmount({ unitPriceVnd: price.unit, otherFeeVnd: price.fee ?? trip.other_fee_vnd ?? null, container: trip.container, status: 'confirmed' }).amountVnd;
  }

  /** Hàng của một sổ, hàng nhiều chuyến đứng trước như Việc cần làm; chuyến thiếu nơi đi hay nơi đến thì mỗi chuyến một hàng, đứng cuối. */
  function rows(ledger) {
    const routes = T.priceGroups(ledger), routed = new Set(routes.flatMap(route => route.trips.map(trip => trip.id)));
    const alone = (ledger?.trips ?? []).filter(trip => T.isMissing(trip) && trip.editable === true && !routed.has(trip.id))
      .map(trip => ({ key: `le:${trip.id}`, label: trip.origin || trip.destination ? `${trip.origin || '—'} → ${trip.destination || '—'}` : '—', trips: [trip], last: null }));
    const out = [];
    for (const route of [...routes, ...alone]) {
      const split = new Map();
      for (const trip of route.trips) {
        const hint = T.bookingHint(ledger, trip);
        const price = hint?.unit ? { unit: hint.unit, fee: hint.fee } : null;
        const booking = price ? priceText(price) : hint?.text ?? '';
        if (!split.has(booking)) {
          const last = route.last ? { unit: route.last.price, fee: route.last.fee ?? null, date: route.last.date } : null;
          split.set(booking, { key: `${route.key}|${booking}`, label: route.label, booking, last, trips: [],
            suggest: price ?? (hint || !last ? null : { unit: last.unit, fee: null }) });
        }
        split.get(booking).trips.push(trip);
      }
      out.push(...split.values());
    }
    return out;
  }
  /** Chuyến chưa giá của sổ mà trang không cho gõ (tháng khóa với login máy): chỉ để đếm. */
  const lockedCount = ledger => (ledger?.trips ?? []).filter(trip => T.isMissing(trip) && trip.editable !== true).length;

  /** Giá booking khác chuyến trước cùng tuyến (so cả phụ phí: "45+1" và "46" là cùng số tiền). */
  const differsFromLast = row => Boolean(row.booking && row.suggest && row.last && total(row.suggest) !== total(row.last));

  /** "02/12", "02/12 – 14/12"; ngày khác năm đang xem thì ghi cả năm. */
  function dayRange(trips, year) {
    const days = trips.map(trip => trip.event_date).filter(Boolean).sort();
    if (!days.length) return '—';
    const text = day => `${day.slice(8, 10)}/${day.slice(5, 7)}${day.slice(0, 4) === String(year) ? '' : `/${day.slice(0, 4)}`}`;
    const first = text(days[0]), last = text(days.at(-1));
    return first === last ? first : `${first} – ${last}`;
  }

  /** Nợ của sổ trước → sau khi ghi các giá đã tích. `vat`: sổ có VAT, máy chủ cộng VAT khi ghi nên số sau còn thiếu phần đó. */
  function bookPlan(ledger, picks) {
    const before = ledger.total_outstanding_vnd == null ? null : BigInt(ledger.total_outstanding_vnd);   // chưa có số nợ thì không coi là 0
    const added = picks.reduce((sum, { trip, price }) => sum + (tripAmount(trip, price) ?? 0n), 0n);
    return { count: picks.length, added: added.toString(), before: before?.toString() ?? null, after: before === null ? null : (before + added).toString(), vat: M.hasVat(ledger.vat) };
  }
  const sum = values => values.reduce((all, value) => all + BigInt(value), 0n).toString();

  const command = (ledger, trip, price, key) => ({ customer_id: ledger.customer_id, expected_version: ledger.version, idempotency_key: key,
    trip_id: trip.id, unit_price_vnd: price.unit, other_fee_vnd: price.fee ?? trip.other_fee_vnd ?? null });

  return { HELP, readPrice, priceText, samePrice, doubt, rows, lockedCount, differsFromLast, dayRange, tripAmount, bookPlan, sum, command };
})();
