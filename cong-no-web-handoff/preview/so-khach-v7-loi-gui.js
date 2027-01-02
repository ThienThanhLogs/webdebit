/* Gửi lệnh của lõi nhập liệu Sổ khách (NHAP-LIEU-01 chặng 3, specs/so-khach-loi-nhap.md mục 7, 9, 10): ý định → thân lệnh, gửi qua đúng kênh của
   so-khach-v7-api.js (cellRun), trả lời → core.on.reply. Không đụng DOM, không hẹn giờ, không sửa số đã thấy (trừ một chỗ đổi cách ghi, ở noiDia). */
const SoKhachV7LoiGui = (() => {
  'use strict';
  const model = () => (typeof SoKhachV7Model !== 'undefined' ? SoKhachV7Model : require('./so-khach-v7-model.js'));
  const phiModel = () => (typeof SoKhachV7PhiModel !== 'undefined' ? SoKhachV7PhiModel : require('./so-khach-v7-phi-model.js'));
  const SAVED_UNREAD ='Đã lưu nhưng không tải lại được sổ. Tải lại trang rồi kiểm tra.';
  const ROW_CHANGED = ['CELL_CHANGED', 'ROW_MOVED', 'TRIP_NOT_FOUND', 'LEGACY_NOT_FOUND'];

  // ---- thân lệnh (hàm thuần, mỗi việc một hàm). customer_id và expected_version do kênh gửi thêm. ----
  const id = y => y.cell.row.id;
  const target = y => (y.cell.row.kind === 'trip' ? { trip_id: id(y) } : { legacy_row_id: id(y) });
  const call = (path, y, fields, saw = y.saw) => ({ path, body: { idempotency_key: y.id, ...fields, saw } });
  // Dòng của lõi ('trip:11') và ô một khoản ở dòng đó.
  const oKhoan = (row, lineId) => ({ row, col: `line:${lineId}` });
  const legacyEdit = (y, field, saw) => call('/api/v7/legacy/edit', y, { legacy_row_id: id(y), field, value: y.value ?? '' }, saw);
  const giaChuyen = y => call('/api/v7/trips/price', y, { trip_id: id(y), unit_price_vnd: y.value });
  const giaDongGoc = y => legacyEdit(y, 'unit_price_vnd');
  const phiLoai = y => call('/api/v7/trips/fees/set', y, { target: target(y), fee_type_id: Number(y.cell.col.slice(4)), amount_vnd: y.value });
  // line: khoản đang có trong sổ. Sửa khoản phải gửi lại loại và ghi chú, không thì máy chủ xóa mất ghi chú.
  const khoanPhi = (y, line) => (y.op === 'void'
    ? call('/api/v7/trips/fees/void', y, { fee_line_id: Number(line.id) })
    : call('/api/v7/trips/fees/replace', y, { fee_line_id: Number(line.id), fee_type_id: Number(line.fee_type_id), amount_vnd: y.value, note: y.note ?? line.note ?? null }));
  const themPhi = y => call('/api/v7/trips/fees/add', y, { targets: [target(y)], fee_type_id: Number(y.type), amount_vnd: y.value, ...(y.note ? { note: y.note } : {}) });
  // Lõi ghi ô nội địa trống là 'missing' (như phụ phí), máy chủ xét nội địa như đơn giá nên chỉ nhận 'null'. Cùng nghĩa "chưa có số".
  function noiDia(y) {
    const saw = y.saw.state === 'missing' ? { ...y.saw, state: 'null' } : y.saw;
    return y.cell.row.kind === 'trip' ? call('/api/v7/trips/domestic', y, { trip_id: id(y), domestic_vnd: y.value }, saw) : legacyEdit(y, 'domestic_vnd', saw);
  }
  // Xóa trắng ngày gửi chuỗi rỗng để máy chủ tự từ chối (INVALID_DATE).
  const ngayChuyen = y => call('/api/v7/trips/info', y, { trip_id: id(y), field: 'event_date', value: y.value ?? '' });
  const ngayDongGoc = y => legacyEdit(y, 'event_date');

  /** Ý định → {path, body}. Thao tác hay ô lạ thì ném lỗi, không đoán đường đi. */
  function lenh(y, line) {
    const { col, row: { kind } } = y.cell, [head, code] = col.split(':');
    const allow = (...ops) => { if (!ops.includes(y.op)) throw Error(`Thao tác lạ: ${y.op} ở ô ${col}.`); };
    if (kind !== 'trip' && kind !== 'legacy') throw Error(`Dòng lạ: ${kind}.`);
    if (col === 'price') { allow('set', 'clear'); return kind === 'trip' ? giaChuyen(y) : giaDongGoc(y); }
    if (col === 'fee:domestic') { allow('set', 'clear'); return noiDia(y); }
    if (head === 'fee' && /^\d+$/.test(code)) { allow('set', 'clear'); return phiLoai(y); }
    if (head === 'line' && /^\d+$/.test(code)) { allow('set', 'void'); return khoanPhi(y, line); }
    if (col === 'other') { allow('add'); return themPhi(y); }
    if (col === 'date') { allow('move', 'clear'); return kind === 'trip' ? ngayChuyen(y) : ngayDongGoc(y); }
    throw Error(`Ô lạ: ${col}.`);
  }

  // ---- Lệnh không phải một số gõ vào một ô (mục 11): không thành ý định của lõi. Tên lệnh chỉ viết ở
  // đây; mỗi cửa trả [tên lệnh, thân] để nơi gọi gửi qua đúng đường nó đang dùng (hàng đợi, khóa gửi lại và câu báo không đổi). Việc của một ô
  // hay một khoản thì ném lỗi: đó là số gõ vào ô, đi đường khác. ----
  const can = (ok, why) => { if (!ok) throw Error(why); };
  // Ô chữ của chuyến hay dòng sổ gốc ({kind, id}). Chỉ đúng năm ô này: ô tiền hay ô ngày viết khác chữ cũng không lọt.
  const O_CHU = ['container', 'carrier', 'shipper', 'origin', 'destination'];
  function chu({ kind, id: rowId }, field, text) {
    can(O_CHU.includes(field), `chu: ${field} không phải ô chữ.`);
    can(kind === 'trip' || kind === 'legacy', `Dòng lạ: ${kind}.`);
    return kind === 'trip' ? ['tripInfo', { trip_id: Number(rowId), field, value: text }] : ['legacyEdit', { legacy_row_id: Number(rowId), field, value: text }];
  }
  // Đổi loại của một khoản đang có, kèm số và ghi chú sau khi đổi.
  function doiLoai(line, typeId, amount, note) {
    can(Number(typeId) !== Number(line.fee_type_id), 'doiLoai: loại không đổi.');
    return ['feeReplace', { fee_line_id: line.id, fee_type_id: typeId, amount_vnd: amount, note }];
  }
  // lines: mọi khoản của một lần xóa; trả lệnh cho phần bắt đầu ở `from`, máy chủ nhận tối đa 500 khoản một lệnh (phần cuối có thể còn một).
  function xoaNhieu(lines, from = 0) {
    can(lines.length > 1, 'xoaNhieu: cần từ hai khoản.');
    return ['feeVoid', { fee_line_ids: lines.slice(from, from + 500).map(line => Number(line.id)) }];
  }
  // targets: {trip_id} hay {legacy_row_id} của từng dòng.
  function themNhieu(targets, typeId, amount, note) {
    can(targets.length > 1, 'themNhieu: cần từ hai dòng.');
    return ['feeAdd', { targets, fee_type_id: typeId, amount_vnd: amount, ...(note ? { note } : {}) }];
  }

  // ---- bản sổ ----
  const rowOf = (data, { kind, id: rowId }) => (kind === 'trip' ? data?.trips : data?.legacy_rows)?.find(row => String(row.id) === String(rowId));
  const total = (lines, type) => {
    const own = lines.filter(line => type === undefined || Number(line.fee_type_id) === Number(type));
    return own.length ? String(own.reduce((sum, line) => sum + BigInt(line.amount_vnd), 0n)) : null;
  };
  // Vá một lệnh của lõi lên bản sổ bằng model.patchLedger. Số đặt là số tuyệt đối, nên vá lên bản đã có lệnh đó vẫn đúng.
  function va(data, c, outbox = [c]) {
    const [kind, code] = c.addr.row.split(':'), rowId = Number(code), { col } = c.addr;
    const patch = (action, fields) => model().patchLedger(data, action, fields);
    const legacy = field => patch('legacyEdit', { legacy_row_id: rowId, field, value: c.value });
    const fee = (type, amount) => patch('feeSet', { target: kind === 'trip' ? { trip_id: rowId } : { legacy_row_id: rowId }, fee_type_id: Number(type), amount_vnd: amount });
    if (col === 'price') {
      return kind === 'trip' ? patch('price', { trip_id: rowId, unit_price_vnd: c.value, other_fee_vnd: rowOf(data, { kind, id: rowId })?.other_fee_vnd ?? null }) : legacy('unit_price_vnd');
    }
    if (col === 'date') return kind === 'trip' ? patch('tripInfo', { trip_id: rowId, field: 'event_date', value: c.value }) : legacy('event_date');
    if (col === 'fee:domestic') return kind === 'trip' ? patch('tripDomestic', { trip_id: rowId, domestic_vnd: c.value }) : legacy('domestic_vnd');
    if (col.startsWith('fee:')) return fee(col.slice(4), c.value);
    if (c.op === 'add') {   // tổng = số đã thấy của khoản thêm đầu còn chờ cộng các khoản thêm tới lệnh này: gõ liền hai khoản vẫn ra đúng
      const same = outbox.filter(item => item.op === 'add' && item.addr.row === c.addr.row && item.loai === c.loai);
      return them(data, c, same.slice(0, same.indexOf(c) + 1).reduce((sum, item) => sum + BigInt(item.value), BigInt(same[0].saw.vnd ?? 0)));
    }
    if (c.op === 'void') return patch('feeVoid', { fee_line_ids: [col.slice(5)] });
    return null;   // sửa một khoản: patchLedger không có phép này, số mới hiện khi sổ đọc lại
  }
  // Khoản thêm còn chờ hiện thành một khoản chưa có mã, đứng cạnh các khoản đang có (khung ô Khác vẫn sửa được chúng). Chỉ thêm khi bản sổ
  // còn thiếu đúng số này: bản đã có khoản đó (mất trả lời mà máy chủ đã ghi) hay đã khác đi thì để nguyên.
  function them(data, c, tong) {
    const [kind, rowId] = c.addr.row.split(':'), list = kind === 'trip' ? 'trips' : 'legacy_rows', row = rowOf(data, { kind, id: rowId });
    if (!row) return null;
    const lines = row.fee_lines ?? [];
    if (tong - BigInt(total(lines, c.loai) ?? 0) !== BigInt(c.value)) return null;
    // them: khung ô Khác không vẽ khoản này như khoản có sẵn, nó đã có dòng "đang lưu" riêng.
    const next = [...lines, { id: null, fee_type_id: Number(c.loai), amount_vnd: c.value, note: c.note ?? null, them: true }];
    const change = kind === 'trip' ? { other_fee_vnd: total(next), saving: true } : { saving: true };
    return { ...data, [list]: data[list].map(item => (item === row ? { ...item, ...change, fee_lines: next } : item)) };
  }
  // Bản đã xác nhận sau khi máy chủ nhận: phụ phí lấy đúng các khoản máy chủ trả (mã khoản thật), lệnh khác vá như trên màn.
  function confirmedWith(data, c, lines) {
    // Đổi ngày sang tháng khác: tháng nợ của dòng do máy chủ tính. Vá ngày mà giữ tháng cũ thì lõi nhớ nhầm tháng và Hoàn tác bị từ chối: đợi sổ đọc lại.
    if (c.addr.col === 'date' && String(c.value).slice(0, 7) !== c.saw.month) return null;
    if (!lines) return va(data, c);
    const [kind, rowId] = c.addr.row.split(':'), list = kind === 'trip' ? 'trips' : 'legacy_rows';
    const change = row => ({ ...row, fee_lines: lines, ...(kind === 'trip' ? { other_fee_vnd: total(lines) } : {}) });
    return data[list] ? { ...data, [list]: data[list].map(row => (String(row.id) === rowId ? change(row) : row)) } : null;
  }

  // ---- câu "Chưa lưu …" (HANG-DOI-GIU-SO-01 (1), (5)) ----
  const TU_BO = ['REPLACED', 'DECLINED', 'GONE'];   // người dùng tự bỏ, hay đã báo bằng câu khác (cột vừa bỏ): không phải số chưa lưu
  const GONE_ROW = ['TRIP_NOT_FOUND', 'LEGACY_NOT_FOUND'];
  // Một lệnh của lõi dưới dạng api hiểu: đường, ô và tên ô như câu của lệnh không qua lõi. Lấy lúc lệnh còn trong hàng đợi, khi dòng chưa mất khỏi sổ.
  function moTa(c, data, tenLoai = type => `Loại #${type}`) {
    const [kind, code] = c.addr.row.split(':'), { col } = c.addr, trip = kind === 'trip', row = rowOf(data, { kind, id: code });
    const what = (trip ? row?.container : row?.current?.container) || 'phí lẻ', dong = `${trip ? 'chuyến' : 'dòng'} ${what}`;
    const ref = trip ? { trip_id: Number(code) } : { legacy_row_id: Number(code) };
    const muc = (path, intent, label) => ({ path: `/api/v7/${path}`, intent, label });
    const oGoc = (field, label) => muc('legacy/edit', { ...ref, field, value: c.value }, label);
    if (col === 'price') return trip ? muc('trips/price', { ...ref, unit_price_vnd: c.value }, `Đơn giá chuyến ${what}`) : oGoc('unit_price_vnd', `ô đơn giá của ${dong}`);
    if (col === 'date') {
      const label = `ô ngày của ${dong}${c.value ? ` (${c.value.split('-').reverse().join('/')})` : ''}`;
      return trip ? muc('trips/info', { ...ref, field: 'event_date', value: c.value }, label) : oGoc('event_date', label);
    }
    if (col === 'fee:domestic') {
      const label = `${phiModel().PART_NAMES.domestic} của ${what}`;
      return trip ? muc('trips/domestic', { ...ref, domestic_vnd: c.value }, label) : oGoc('domestic_vnd', label);
    }
    const fee = (path, type, extra) => muc(`trips/fees/${path}`, { ...extra, fee_type_id: Number(type), amount_vnd: c.value }, `${tenLoai(Number(type))} của ${what}`);
    if (col.startsWith('fee:')) return fee('set', col.slice(4), { target: ref });
    if (c.op === 'add') return fee('add', c.loai, { targets: [ref], lenh: c.id });
    const lineId = col.slice(5), line = row?.fee_lines?.find(item => String(item.id) === lineId);
    const name = line ? tenLoai(Number(line.fee_type_id)) : 'khoản phụ phí';
    if (c.op === 'void') return muc('trips/fees/void', { fee_line_id: Number(lineId) }, `lệnh xóa ${name} của ${what}`);
    return { ...fee('replace', line?.fee_type_id ?? 0, { fee_line_id: Number(lineId) }), label: `${name} của ${what}` };
  }

  /** core: SoKhachV7LoiNhap.tao(…). api: SoKhachV7Api.create(…). changed(): gọi sau mỗi lần trạng thái lõi đổi vì câu trả lời. */
  function tao({ core, api, changed = () => {} }) {
    let running = null, drawn = '', held = null;   // held: lệnh đang đi {c, line, before}, giữ qua Thử lại
    let stale = false, wrote = false, refusedAny = false, unread = false;
    const newIds = new Map();   // sửa một khoản thì máy chủ đổi mã khoản: mã cũ → mã mới cho lệnh gõ sau ở cùng khoản
    const messages = new Map();   // id lệnh → câu từ chối của máy chủ
    const replies = new Map();    // id lệnh đổi ngày → trả lời của máy chủ (chuyến có thành CHỜ KIỂM không)

    const patch = data => data && core.s.outbox.reduce((acc, c) => {
      if (c.state === 'ask') return acc;
      try { return va(acc, c, core.s.outbox) ?? acc; } catch { return acc; }   // số không đọc được thì không vá, sổ đọc lại sẽ đúng
    }, data);
    const redraw = api.overlayCells(patch, thuLai);
    const nghe = new Set();   // khung ô Khác, nút Hoàn tác: xem lại việc của mình sau mỗi lần trạng thái lõi đổi
    const bao = () => { soat(); changed(); for (const xem of [...nghe]) xem(); };

    // Lượt dán (GIA-O-01 B): mỗi số một lệnh, bên gọi chờ một kết quả chung. 'cho': còn lệnh đứng lại (chưa rõ, tháng khóa, mất quyền).
    // Bên gọi chỉ được trả lời sau khi lượt gửi đã xong, đã đọc lại sổ: tới lúc đó bảng xem lại còn "Đang ghi…" và lệnh khác còn bị chặn.
    const luot = new Set();   // { ids, noun, xong: trả lời bên gọi; dang: còn đang ghi }
    const conLai = x => core.s.outbox.filter(c => x.ids.includes(c.id));
    // Lượt đã tới chỗ không đi tiếp được (đủ kết quả, hay lệnh còn lại đứng hết): hết "đang ghi"; bên gọi được trả lời sau khi lượt
    // gửi xong hẳn, lúc đó đầu sổ đã có nút Thử lại.
    function ketLuot(sau = Promise.resolve()) {
      const { outbox, chan } = core.s, chuaRo = outbox.some(c => c.state === 'unsure');
      for (const x of luot) {
        const con = conLai(x);
        if (!x.dang || !con.every(c => chuaRo || chan.has('tat') || chan.has(c.saw.month))) continue;
        x.dang = false;
        const tra = () => x.xong(con.length ? 'cho' : 'xong');
        sau.then(tra, tra);
      }
    }
    // Lượt đang ghi, cho dòng "Đang ghi giá đã dán: k/n" và để lệnh gửi thẳng biết còn chuỗi giá đang chạy.
    function dangDan() {
      const x = [...luot].find(x => x.dang), con = x && conLai(x).length;
      return x && { done: x.ids.length - con, total: x.ids.length, running: con > 0 };
    }
    // Câu tổng của các lượt đã có đủ kết quả; lệnh nào không vào sổ thì câu "Chưa lưu …" đi kèm nêu tên. Không lượt nào xong: ''.
    function cauLuot() {
      const cau = [];
      for (const x of luot) {
        if (conLai(x).length) continue;
        luot.delete(x);
        const xong = x.ids.filter(id => ['saved', 'same'].includes(core.s.results.get(id)?.result)).length;
        cau.push(xong < x.ids.length ? `Ghi được ${xong}/${x.ids.length} ${x.noun}.`
          : unread ? `Đã ghi ${xong} ${x.noun} nhưng không tải lại được sổ. Tải lại trang rồi kiểm tra.` : `Đã ghi ${xong} ${x.noun}.`);
      }
      return cau.join(' ');
    }

    // Lệnh của lõi và danh sách "Chưa lưu …". cau: mã câu ở ô hay ở khay đang nêu số đó; có khi lệnh đã vào danh sách, null là không câu nào.
    const muc = new Map();
    const cauCua = (notices, m) => notices.find(x => x.id === m.lenh) ?? notices.find(x => x.tu?.row === m.addr.row && x.tu.col === m.addr.col && x.value === m.value);
    function soat() {
      const { outbox, results, notices } = core.s, con = new Set(outbox.map(c => c.id));
      for (const c of outbox) if (!muc.has(c.id)) muc.set(c.id, { ...moTa(c, api.loi.data(), api.tenLoai), at: api.loi.stamp(), lenh: c.id, addr: c.addr, value: c.value });
      const hong = [], bo = [], traLoi = [];
      for (const [lenhId, m] of muc) {
        if (con.has(lenhId)) continue;
        if (m.cau === undefined) {
          const { result, code } = results.get(lenhId) ?? {};
          if (!['refused', 'conflict', 'dropped'].includes(result) || TU_BO.includes(code)) { muc.delete(lenhId); continue; }
          m.cau = cauCua(notices, m)?.id ?? null;
          // Ô ngày không có chỗ vẽ câu của lõi: để đó thì dòng sang tháng khác là ngày đã gõ rơi vào khay số. Chỉ câu "Chưa lưu …" nêu nó.
          if (m.addr.col === 'date' && m.cau !== null) { core.on.dismiss(m.cau); m.cau = null; }
          (result === 'dropped' ? bo : hong).push({ ...m, code });
        } else if (m.cau !== null && !notices.some(x => x.id === m.cau)) {
          // Câu đi mà khay không nhận thay: người dùng đã trả lời tại ô (Ghi số của tôi, Giữ số đang có, ×), hay lệnh gõ sau đã lưu.
          m.cau = cauCua(notices, m)?.id ?? null;
          if (m.cau === null) { traLoi.push(lenhId); muc.delete(lenhId); }
        }
      }
      if (traLoi.length) api.loi.answered(traLoi);
      if (!hong.length && !bo.length) return;
      // Một câu trả lời đưa tới nhiều nhất một số bị từ chối; các số bị bỏ theo vào cùng lượt, nên ô có cả hai chỉ còn tên số bấm sau.
      const [first = bo[0], ...rest] = hong, dropped = hong.length ? bo : bo.slice(1);
      const why = GONE_ROW.includes(first.code) ? 'dòng này không còn trong sổ.' : ['CELL_CHANGED', 'ROW_MOVED'].includes(first.code) ? undefined
        : first.code === 'CELL_STOPPED' ? null : messages.get(first.lenh) || 'chưa lưu được.';
      api.loi.lost(first, dropped, why);
      for (const m of rest) api.loi.lost(m, [], messages.get(m.lenh) || undefined);
    }
    // Đổi ngày là một lệnh của trang đang chạy, không phải ô gõ: nút bấm lúc nó đang ghi hay đang đọc lại thì bị trả lại như hôm nay.
    let guiNgay = false;
    api.loi.wait(() => core.s.outbox.filter(c => c.state === 'wait').map(c => muc.get(c.id)).filter(Boolean), dangDan,
      () => guiNgay || core.s.outbox.some(c => c.addr.col === 'date'));

    const answer = (y, reply) => { core.on.reply(y.id, reply); bao(); };
    async function read(channel) {
      stale = false;
      const ok = await channel.read();
      unread = !ok;
      return ok;
    }
    function findLine(data, y) {
      let lineId = y.cell.col.slice(5);
      while (newIds.has(lineId)) lineId = newIds.get(lineId);
      const line = rowOf(data, y.cell.row)?.fee_lines?.find(item => String(item.id) === lineId);
      if (!line) throw Object.assign(Error('Không còn khoản phụ phí này.'), { code: 'FEE_LINE_NOT_FOUND' });
      return line;
    }

    async function saved(channel, y, result, from) {
      const { c, line, before } = held, { kind } = y.cell.row, { col } = y.cell, key = `${kind}:${id(y)}`;
      const lines = result.targets?.[0]?.fee_lines, exact = result.version === from + 1;
      if (muc.has(y.id)) api.loi.saved(muc.get(y.id));   // trước khi vá: sửa khoản tìm chủ khoản theo mã cũ
      // Không đúng một bước: có người ghi xen. Không nâng version của bản đang giữ; from null thì kênh trả lại các lệnh không mang số đã thấy.
      channel.saved(data => confirmedWith(data, c, lines), exact ? from : null, result.version);
      stale = wrote = true;
      if (col === 'date') replies.set(y.id, result);
      const cells = [];
      const type = y.type ?? line?.fee_type_id ?? /^fee:(\d+)$/.exec(col)?.[1];
      if (lines && type !== undefined) cells.push([`${key}|fee:${type}`, total(lines, type)]);
      if (lines && line && y.op === 'set') {
        const old = new Set(before.map(item => String(item.id)));
        const fresh = lines.find(item => !old.has(String(item.id)) && Number(item.fee_type_id) === Number(line.fee_type_id) && String(item.amount_vnd) === y.value);
        if (fresh) newIds.set(String(line.id), String(fresh.id));
      }
      // Dòng sổ gốc: lệnh tiền làm Thành tiền (gồm VAT) đổi mà câu trả lời không mang số đó, nên đọc lại trước lệnh kế. Chỉ tin khi sổ
      // đọc về đúng là bản lệnh này để lại; có người ghi sau thì giữ số đã thấy cũ cho máy chủ xét.
      if (kind === 'legacy' && col !== 'date' && col !== 'fee:domestic' && await read(channel)) {
        const data = channel.data(), row = rowOf(data, y.cell.row);
        if (data.version === result.version && row) cells.push([`${key}|counted`, String(model().legacyShown(row.current.counted_vnd, row))]);
      }
      // Lõi lấy r.version làm bản mình đang giữ. Sổ nhảy thì lõi chưa có số của người kia, nên đưa số ngay dưới số máy chủ trả: số của mình vẫn
      // vào lõi, và bản đọc lại mang đúng số máy chủ vẫn mới hơn.
      answer(y, { ok: true, version: exact ? result.version : result.version - 1, cells });
    }

    async function refused(channel, y, response, result, from) {
      const code = response.status === 401 || response.status === 403 ? 'FORBIDDEN' : result?.error ?? 'UNKNOWN_ERROR';
      if (code === 'NO_CHANGE') { stale = true; if (muc.has(y.id)) api.loi.saved(muc.get(y.id)); answer(y, { ok: false, code }); return; }
      refusedAny = true;
      messages.set(y.id, result?.message ?? '');
      answer(y, { ok: false, code });
      await read(channel);   // số của người kia phải hiện trên màn trước lệnh kế
      channel.note(true, ROW_CHANGED.includes(code) || channel.data().version > from);
    }

    async function settle(channel, y, { response, result, lost, sent }) {
      if (lost) { answer(y, { lost: true }); return; }
      const from = sent.body.expected_version;
      if (response.ok) await saved(channel, y, result, from);
      else await refused(channel, y, response, result, from);
    }

    async function one(channel, y) {
      let command, line = null;
      try {
        if (y.cell.col.startsWith('line:')) line = findLine(channel.data(), y);
        command = lenh(y, line);
      } catch (error) {   // không dựng được lệnh: không gửi gì, số ở lại với câu "Chưa lưu", các lệnh sau đi tiếp
        refusedAny = true;
        messages.set(y.id, error.message);
        channel.note(true, false);
        answer(y, { ok: false, code: error.code ?? 'INVALID_COMMAND' });
        return;
      }
      guiNgay ||= y.cell.col === 'date';
      held = { c: core.s.outbox.find(item => item.id === y.id), line, before: rowOf(channel.data(), y.cell.row)?.fee_lines ?? [] };
      await settle(channel, y, await channel.send(command.path, command.body));
    }

    async function drain(channel) {
      for (;;) {
        for (let y = core.pump(); y; y = core.pump()) await one(channel, y);
        if (core.s.outbox.some(item => item.state === 'unsure')) { ketLuot(running); return; }
        if (!stale) break;
        await read(channel);   // hết việc gửi được: đọc lại một lần; gõ thêm trong lúc đọc thì đi tiếp
      }
      ketLuot(running);
      const tong = cauLuot();
      if (tong) channel.say([tong, api.notSaved()].filter(Boolean).join(' '));
      else if (wrote && unread) channel.say(SAVED_UNREAD);
      else if (unread) channel.say([api.notSaved(), 'Chưa đọc được sổ mới. Tải lại trang rồi kiểm tra.'].filter(Boolean).join(' '));
      else if (wrote && !refusedAny) channel.say(api.notSaved() || 'Đã lưu.');
      // Câu "Chưa lưu" của lệnh bị từ chối viết trước lượt đọc lại: sổ đã đọc về thì viết lại, không để nguyên "chưa đọc được sổ mới".
      else if (refusedAny && api.notSaved()) channel.say(api.notSaved());
      wrote = refusedAny = unread = guiNgay = false;
      for (const xem of [...nghe]) xem();   // bản đọc lại cuối lượt có thể vừa bỏ lệnh của một dòng đã mất
    }

    const sendable = () => {
      const { outbox, chan } = core.s;
      return !chan.has('tat') && !outbox.some(item => item.state === 'sent' || item.state === 'unsure')
        && outbox.some(item => item.state === 'wait' && !chan.has(item.saw.month));
    };
    // cellRun gọi ở nhịp sau: trang vẽ lại trong lúc đó có gọi day() lần nữa cũng không mở lượt thứ hai.
    function start(work) {
      running = Promise.resolve().then(() => api.cellRun(work)).then(() => { running = null; return day(); }, error => { running = null; throw error; });
      return running;
    }
    // Lệnh của lõi đổi thì vẽ lại: bản đang hiện là bản đã xác nhận cộng các lệnh chưa có kết quả.
    function draw() {
      if ([...luot].some(x => x.dang)) return;   // vẽ lại đè mất bảng dán đang "Đang ghi…"; ô vừa dán đổi khi cả lượt xong, như trước
      const now = core.s.outbox.filter(item => item.state !== 'ask').map(item => item.id).join();
      if (now === drawn) return;
      drawn = now;
      redraw();
    }
    function day() {
      soat();   // ghi nhận lệnh mới trước khi nó rời hàng đợi
      draw();
      return running ?? (sendable() ? start(drain) : Promise.resolve());
    }
    function thuLai() {
      if (running || !core.s.outbox.some(item => item.state === 'unsure')) return running ?? Promise.resolve();
      return start(async channel => {
        const y = core.on.retry();
        if (y) await settle(channel, y, await channel.send());   // kênh giữ sẵn đúng thân và khóa cũ
        await drain(channel);
      });
    }

    // ---- Cửa của khung ô Khác và nút Hoàn tác (mục 9, chặng 4): mỗi việc một ý định của lõi, bên gọi chỉ giữ mã lệnh rồi xem kết quả. ----
    // Trả mã lệnh vừa vào hàng đợi, null khi lõi không nhận việc gì (gõ lại đúng số đang có).
    function giao(viec) {
      const truoc = new Set(core.s.outbox.map(item => item.id));
      viec(core.on);
      const moi = core.s.outbox.find(item => !truoc.has(item.id));
      bao();
      day();
      return moi?.id ?? null;
    }
    // Khung ô Khác sau cú bấm bị chặn (KHUNG-PHU-PHI-01 (5), NHAP-LIEU-01 (11)): chữ số gõ tiếp là số rời, không nối vào số trong khung. Lõi giữ
    // như số gõ lúc đang có hộp (ask), không tạo lệnh; xong thì vào khay "Chưa vào ô nào". chan: vừa bị chặn; thoi: quay lại khung (bấm trong
    // khung, Esc, đóng khung) hay khung đã nhận số đó. Tab chỉ kết số mới, không chuyển tiêu điểm. Đã có số vào khay thì Enter không có số mới
    // không làm gì: người đang gõ cả dãy mà không nhìn. Bàn phím điện thoại và bộ gõ đưa chữ số tới bằng beforeinput hay ghép chữ, không có phím
    // đọc được: cùng đi một đường. Phím đã nhận thì chặn luôn nên không có beforeinput theo sau, phím đang ghép chữ thì đường phím bỏ qua.
    function soRoi() {
      let bat = false, moi = false, gui = false, ghep = null;   // moi: đang gõ số mới; gui: đã có số vào khay; ghep: ô Số tiền đang được ghép chữ
      const dong = () => giao(on => { on.done(); on.ask(); on.enter(); });
      const go = chu => {
        if (moi && !core.s.loose) gui = true;   // số trước đã được nơi khác cất vào khay
        giao(on => { if (!core.s.loose) on.leave(); on.ask(); on.digit(chu); }); moi = true; };
      // Một cụm chữ từ bàn phím: nhận chữ số và dấu trừ đứng đầu, dấu chấm, phẩy, khoảng trắng bỏ qua, chữ khác không nhận.
      const nhan = cum => { for (const chu of cum ?? '') if (/[0-9]/.test(chu) || chu === '-' && !core.s.loose) go(chu); };
      // Trình duyệt không cho chặn phần đang ghép nên nó hiện tạm trong ô: trả ô về số cũ trước mọi việc có thể đọc số đó.
      const tra = (cum = ghep?.chu) => {
        if (!ghep) return;
        const { o, truoc, da } = ghep;
        ghep.da = true; o.value = truoc;   // đánh dấu trước: đặt lại chữ của ô có thể phát compositionend ngay
        if (!da) nhan(cum);
      };
      // Số đang gõ dở nằm ở lõi, ai đưa vào cũng vậy (so-khach-v7-go-hang.js gõ thẳng vào đó sau Enter đầu): bị chặn hay đang trạng thái này thì kết.
      const xong = (tiep = false) => { tra(); const co = moi || (bat || tiep) && core.s.loose !== ''; bat = tiep; gui = tiep && (gui || co); moi = false; if (co) dong(); };
      const xoaLui = () => {
        if (!core.s.loose) return;
        giao(on => { on.ask(); on.input(core.s.loose.slice(0, -1)); });
        if (!core.s.loose) { moi = false; dong(); }   // xóa hết chữ số: coi như chưa có số mới
      };
      // true: khung không nhận phím này. oTien: gõ ở ô Số tiền. lap: phím đang giữ.
      function phim(key, oTien, lap) {
        if (key === 'Escape') { xong(); return false; }
        if (key === 'Tab') { xong(true); return true; }
        if (!oTien) return false;
        if (/^[0-9]$/.test(key) || !core.s.loose && key === '-') go(key);
        else if (key === 'Enter') { if (moi || core.s.loose) xong(true); else return gui || lap; }
        else if (key === 'Backspace') xoaLui();
        else return /^(Delete|Home|End|Arrow\w+)$/.test(key);
        return true;
      }
      return {
        chan: () => xong(true), thoi: () => xong(), nhac: cau => (gui ? cau.replace(/^(Chưa lưu số vừa gõ\.) Enter/, '$1 Bấm vào ô đó rồi Enter') : cau),
        su(event) {   // mọi sự kiện gõ ở khung phụ phí đi qua đây
          const { type, target } = event, oTien = target.matches('.fee-add-amount,.fee-line-amount');
          const chanHan = () => { event.preventDefault(); event.stopImmediatePropagation(); };
          // Lượt ghép mới thay ghi nhớ cũ: lượt bị cắt ngang mà không có compositionend thì số cũ không được đè lên chữ gõ sau.
          if (type === 'compositionstart') ghep = bat && oTien ? { o: target, truoc: target.value, chu: '', da: false } : null;
          else if (type === 'compositionend') { tra(event.data); ghep = null; }
          else if (!bat) return;
          else if (type === 'keydown') {
            const bo = event.ctrlKey || event.metaKey || event.altKey || (event.isComposing || event.keyCode === 229) && event.key !== 'Tab';
            if (ghep && event.key === 'Enter' || !bo && phim(event.key, oTien, event.repeat)) chanHan();   // Enter chốt chữ đang ghép: không lưu
          } else if (!oTien) return;
          else if (type === 'paste') {   // mỗi dòng hay ô dán là một số
            event.preventDefault();
            for (const so of event.clipboardData.getData('text/plain').split(/[\t\r\n]+/)) { nhan(so); xong(true); }
          } else if (type === 'compositionupdate') { if (ghep) ghep.chu = event.data; }
          else if (!/^insert(CompositionText|LineBreak)$/.test(event.inputType)) {   // beforeinput; LineBreak là Enter
            event.preventDefault();
            if (event.inputType === 'insertText') nhan(event.data); else if (event.inputType === 'deleteContentBackward' && !ghep) xoaLui();
          }
        },
      };
    }
    // Lời hứa trả kết quả sau khi lượt gửi đã đọc lại sổ, để bên gọi thấy dòng ở chỗ mới. doc(): null là chưa có gì để trả.
    const sauLuot = doc => new Promise(done => {
      const xem = () => {
        const ra = doc();
        if (!ra) return;
        nghe.delete(xem);
        const tra = () => done(ra);
        (running ?? Promise.resolve()).then(tra, tra);
      };
      nghe.add(xem);
      xem();
    });
    const tuXoa = [];   // mã khoản người gõ đã xóa ở khung, theo thứ tự xóa
    // Lệnh sửa khoản bị trả lại vì người khác đã thay khoản đó: id lệnh → { row, line: khoản mới, value, note } (fee-ui lần ra từ Lịch sử).
    const biThay = new Map();
    const cua = {
      // Số người gõ đang thấy ở dòng này, chụp lúc gõ chữ số đầu: tổng từng loại phí, tháng, Thành tiền của dòng sổ gốc.
      chup(row) {
        const so = core.s.so.cells, [kind, code] = row.split(':');
        const tong = new Map([...so].filter(([key]) => key.startsWith(`${row}|fee:`)).map(([key, value]) => [key.slice(row.length + 5), value]));
        // Khoản mình vừa xóa hay sửa mà lệnh còn đang đi: màn không còn số cũ, nên số đã thấy tính theo lệnh đó, không theo bản sổ.
        const lines = new Map((rowOf(api.loi.data(), { kind, id: Number(code) })?.fee_lines ?? []).map(line => [String(line.id), line]));
        for (const c of core.s.outbox) {
          const line = c.state !== 'ask' && c.addr.row === row && c.addr.col.startsWith('line:') && lines.get(c.addr.col.slice(5));   // 'ask': chưa đồng ý
          if (!line) continue;
          if (c.op === 'void') lines.delete(String(line.id)); else lines.set(String(line.id), { ...line, amount_vnd: c.value });
          const con = total([...lines.values()], line.fee_type_id);
          if (con === null) tong.delete(String(line.fee_type_id)); else tong.set(String(line.fee_type_id), con);
        }
        return { row, month: core.s.thang.get(row), counted: so.get(`${row}|counted`), tong, lines: [...lines.values()], moc: tuXoa.length };
      },
      them(row, type, value, { note, chup } = {}) {
        // Khoản cùng loại chính người gõ xóa SAU lúc chụp không còn là số họ đối chiếu: trừ ra khỏi số đã thấy, không đọc lại số nào trên sổ.
        // Lệnh xóa từ trước lúc chụp đã tính trong chup(): bị từ chối thì khoản còn trên màn và vẫn phải nằm trong số đã thấy.
        const sau = new Set(tuXoa.slice(chup?.moc));
        const cung = chup?.lines.filter(line => String(line.fee_type_id) === String(type)) ?? [], con = cung.filter(line => !sau.has(String(line.id)));
        const vnd = con.length < cung.length ? total(con) ?? undefined : chup?.tong.get(String(type));
        const saw = chup && { ...(vnd === undefined ? { state: 'missing' } : { state: 'value', vnd }), month: chup.month, ...(chup.counted === undefined ? {} : { counted: chup.counted }) };
        return giao(on => on.add(row, type, value, { note: note || undefined, saw }));
      },
      roi: soRoi(),
      // Lõi chỉ biết khoản khi bản sổ đưa vào nó có ô `line:`; không có thì khung gửi bằng hàng việc của khung.
      coKhoan: (row, lineId) => core.s.so.cells.has(`${row}|line:${lineId}`),
      // Sửa hay xóa một khoản không chọn ô nào: con trỏ, số đang gõ và số ở khay của người dùng ở nguyên (on.line).
      suaKhoan: (row, lineId, value, note) => giao(on => on.line(oKhoan(row, lineId), value, { note })),
      // Xóa sau lúc chụp mà máy chủ từ chối: số đã thấy thiếu khoản đó, máy chủ thấy lệch và không ghi số mới, câu báo nêu số như thường.
      xoaKhoan: (row, lineId) => giao(on => { tuXoa.push(String(lineId)); on.line(oKhoan(row, lineId), null); }),
      // Xóa một khoản ở nút bấm hay phím Delete: cửa của api giữ lại khi còn lệnh chưa rõ kết quả hay sổ có số người dùng chưa xem.
      // Trả câu để nơi gọi báo, '' khi không còn gì để báo.
      xoaNut(row, lineId) {
        const muc = moTa({ addr: oKhoan(row, lineId), op: 'void', value: null }, api.loi.data(), api.tenLoai);
        return api.loi.xoa(muc, () => cua.coKhoan(row, lineId), () => cua.xoaKhoan(row, lineId));
      },
      // Ô ngày (mục 9, chặng 4): khung nhập và câu hỏi chuyển tháng là của so-khach-v7-edit-ui.js, ở đây lõi nhận cả chữ rồi rời ô, con trỏ không
      // nằm lại. Số đã thấy là ngày và tháng nợ đang vẽ. null: lõi không có việc gì để gửi. Còn lại là lời hứa trả kết quả sau khi lượt gửi đã
      // đọc lại sổ: 'saved'; 'error' kèm NO_CHANGE hay câu từ chối; 'stale' khi không ghi (câu "Chưa lưu …" đã nói).
      // Lời hứa có thêm rut(): lệnh còn chờ tới lượt (chưa gửi gì) thì rút, trả true. Lõi chưa có cửa này (on.forget chỉ bỏ số chờ hỏi), nên gỡ ở
      // đây đúng như lõi gỡ một lệnh.
      doiNgay(row, iso) {
        // Còn lệnh không phải ô gõ ở phía trước (chuỗi vừa dán, điều chỉnh tháng, phiếu…): ngày sang tháng khác bị trả lại và được nêu,
        // máy không tự gửi (NHAP-LIEU-01 chặng 1, v445, v447). Ngày cùng tháng xếp hàng như mọi ô.
        if (api.loi.lenhKhac() && iso.slice(0, 7) !== String(core.s.thang.get(row)).slice(0, 7)) {
          cua.khongGhiNgay(row, iso, { vi: api.loi.somQua });
          return Object.assign(Promise.resolve({ status: 'stale', unread: true }), { rut: () => false });
        }
        const id = giao(on => { on.click({ row, col: 'date' }); on.input(iso); on.leave(); });
        if (id === null) return null;
        const rut = () => {
          const at = core.s.outbox.findIndex(c => c.id === id && c.state === 'wait');
          if (at < 0) return false;
          core.s.outbox.splice(at, 1);
          core.s.results.set(id, { result: 'dropped', code: 'DECLINED' });
          bao();
          day();
          return true;
        };
        const kq = () => {
          const { ket, code, cau, dung } = cua.ketQua(id);
          if (ket === 'saved') return { status: 'saved', result: replies.get(id) };
          if (ket === 'same') return { status: 'error', result: { error: 'NO_CHANGE' } };
          if (ket === 'refused') return { status: 'error', result: { error: code, message: cau } };
          return ket || dung ? { status: 'stale', unread: true } : null;
        };
        return Object.assign(sauLuot(kq), { rut });
      },
      thang: row => core.s.thang.get(row),   // tháng lõi đang thấy ở dòng này, cũng là tháng lệnh kế sẽ gửi đi
      // Ngày đã đổi từ lúc mở ô: không gửi gì, số đã gõ vào danh sách "Chưa lưu …" như lệnh bị từ chối vì sổ đổi.
      // Ngày gõ thêm không gửi được (so-khach-v7-ngay-cho.js) nói rõ hơn. vi: lý do, null là "nhập lại ô đó". chu: chữ nguyên văn khi không đọc
      // thành ngày (iso null). ten: số container, vì dòng có thể đã mất khỏi sổ.
      khongGhiNgay(row, iso, { vi, chu, ten, label } = {}) {
        const muc = { ...moTa({ addr: { row, col: 'date' }, value: iso, op: 'move' }, api.loi.data()), at: api.loi.stamp() };
        if (ten) muc.label = `ô ngày của ${row.startsWith('trip:') ? 'chuyến' : 'dòng'} ${ten} (${chu ?? iso.split('-').reverse().join('/')})`;
        if (label) muc.label = label;   // nơi gọi đã gọi tên ô: dòng không còn trên màn, chữ gõ chưa đọc thành ngày
        api.loi.lost(muc, [], vi);
      },
      // 'cho': lần hoàn tác (hay lần đổi ngày) trước còn chưa xong. null: lõi không có lần đổi ngày nào của dòng này để hoàn tác.
      // iso: ngày in ở dòng mờ vừa bấm; số đã thấy là của lõi (ngày và tháng lần đổi sau cùng của trang này để lại).
      hoanTac(row, iso) {
        if (core.s.outbox.some(item => item.addr.row === row && item.addr.col === 'date')) return 'cho';
        if (typeof core.on.undo !== 'function' || api.loi.lenhKhac()) return null;
        return giao(on => on.undo({ row, col: 'date' }, iso));
      },
      // Còn trong hàng đợi: { chuaRo, dung, sau: có lệnh chưa rõ đang chặn hàng }. Xong: { ket: 'saved' | 'same' | 'refused' | 'conflict' | 'dropped', code, cau: câu của máy chủ }.
      ketQua(id) {
        const c = core.s.outbox.find(item => item.id === id);
        if (c) return { chuaRo: c.state === 'unsure', dung: core.s.chan.has('tat') || core.s.chan.has(c.saw.month), sau: core.s.outbox.some(o => o.state === 'unsure') };
        const { result = 'dropped', code } = core.s.results.get(id) ?? {};
        return { ket: result, code, cau: messages.get(id) };
      },
      // Kết quả của một việc (như ketQua, đã có `ket`), trả sau khi sổ đã đọc lại: mất trả lời thì đợi tới khi người dùng bấm Thử lại.
      cho: id => sauLuot(() => { const ra = cua.ketQua(id); return ra.ket ? ra : null; }),
      // Như cho, nhưng mất trả lời cũng là biết: hàng việc của khung phụ phí không đứng chờ người dùng bấm Thử lại.
      choBiet: id => sauLuot(() => { const ra = cua.ketQua(id); return ra.ket || ra.chuaRo ? ra : null; }),
      // Bảng dán đã xem lại, bấm Ghi: mỗi chuyến một lệnh, số đã thấy chụp lúc này, số đang chờ hỏi ở ô được dán thì bị thay. Một số bị
      // từ chối chỉ đứng ở ô của nó (giao thức mục 10), các số khác vẫn đi. Trả 'xong', hay 'cho' khi còn lệnh đứng lại (câu tổng nói sau).
      // plan.after: dòng ngay dưới cột vừa dán, 'DUNG' khi hết bảng, null khi ghép theo số container.
      dan(loiViec, plan) {
        const col = plan.fee ? `fee:${plan.fee.typeId}` : 'price', o = row => row && { row: row.replace('-', ':'), col };
        const so = item => [o(`trip-${item.tripId}`), String(plan.fee ? item.amountVnd : item.priceVnd)];
        // Tên từng ô như lúc gõ tay, để câu "Chưa lưu …" nêu đúng ô khi lượt dán bị trả lại ở cửa chờ của trang.
        const cacO = plan.writes.map(item => { const [addr, value] = so(item); return moTa({ addr, value, op: 'set' }, api.loi.data(), api.tenLoai); });
        return api.loi.qua(cacO, () => new Promise(resolve => {
          const x = { ids: [], noun: plan.fee && plan.fee.typeId !== 'domestic' ? 'ô phụ phí' : 'giá', xong: resolve, dang: true };
          loiViec(on => {
            for (const item of plan.items) if (item.status === 'same') on.forget(o(`trip-${item.tripId}`));   // sổ đã đúng số đó: số chờ cũ ở ô hết
            x.ids = on.pasteAt(plan.writes.map(so), { after: o(plan.after), du: plan.items.filter(item => item.du).map(item => String(item.du)) });
            if (x.ids.length) luot.add(x);   // trước khi loiViec vẽ và gửi: sổ chưa được vẽ lại đè bảng dán
          });
          if (!x.ids.length) resolve('xong');
          else if (!running) ketLuot();   // không lượt gửi nào mở được (đang đứng vì khóa tháng, mất quyền): trả lời ngay
        }));
      },
      bo(id) { biThay.delete(id); core.on.dismiss(id); api.loi.answered([id]); muc.delete(id); bao(); },   // khung tự lo việc này: mục "Chưa lưu …" đi theo
      khoanBiThay(id, moi) { biThay.set(id, moi); },
      // Khoản thêm đụng số người khác (CELL_CHANGED, hay khoản cùng loại đứng sau nó): null khi không phải. doc: màn đã vẽ số của họ; dang: tổng
      // loại đó đang có; ghi: lõi nhận "Ghi số của tôi" cho đúng lệnh này (chỉ số gõ sau cùng, và không còn khoản cùng loại nào đang chờ).
      xungDot(id) {
        const thay = biThay.get(id);
        if (thay) { const dang = core.s.so.cells.get(`${thay.row}|line:${thay.line}`); return { doc: dang !== undefined, dang, ghi: dang !== undefined }; }
        const x = core.s.notices.find(y => y.id === id && y.kind === 'xung-dot' && 'doc' in y);
        if (!x) return null;
        const cung = y => y.op === x.op && y.loai === x.loai && y.addr.row === x.addr.row;
        const ghi = core.s.notices.findLast(y => 'doc' in y && cung(y)) === x && !core.s.outbox.some(cung);
        return { doc: x.doc, dang: core.s.so.cells.get(`${x.addr.row}|fee:${x.loai}`) ?? null, ghi };
      },
      // Lệnh mới với số đã thấy là số đang có, máy chủ vẫn so lại. null: lõi không nhận. Khoản bị thay thì lệnh mới trỏ vào khoản mới.
      ghi: id => {
        const thay = biThay.get(id);
        if (!thay) return giao(on => on.mine(id));
        const moi = cua.suaKhoan(thay.row, thay.line, thay.value, thay.note);
        if (moi !== null) cua.bo(id);
        return moi;
      },
      nghe(xem) { nghe.add(xem); return () => nghe.delete(xem); },
    };
    api.nhapLoi = cua;

    return { day, thuLai, messages, cua,
      get dangGui() { return core.s.outbox.some(item => item.state === 'sent' || item.state === 'unsure'); },
      // Còn số chưa tới máy chủ (kể cả đang dừng vì khóa tháng, mất quyền): trang hỏi trước khi rời.
      get chuaGui() { return core.s.outbox.some(item => item.state !== 'ask'); } };
  }

  return { tao, lenh, giaChuyen, giaDongGoc, phiLoai, khoanPhi, themPhi, noiDia, ngayChuyen, ngayDongGoc, chu, doiLoai, xoaNhieu, themNhieu };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7LoiGui;
