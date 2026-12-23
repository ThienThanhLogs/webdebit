/* Sổ khách V7 bản live — mở từ "Việc cần làm" ở Tổng quan: ?loc=thieu-gia|cho-kiem tô các chuyến cần xử lý và có nút
 * nhảy tới từng dòng. TIM-CONT-01 (28/11/2026): mở từ kết quả tìm số cont ở ô Tìm khách, ?cont=<số> tô chuyến web và dòng
 * chuyến sổ gốc có đúng số cont đó (bỏ khoảng trắng, gạch, không phân biệt hoa thường), cùng thanh và nút nhảy. HOI-LAM-01 mục 4
 * (8/12/2026): nút mở đúng chỗ của Hỏi đáp mở ?chuyen=<mã>[,<mã>…] (tối đa 20 mã chuyến web) tô đúng các chuyến bot nói tới. Không ẩn dòng nào, để số cộng trong tháng vẫn đọc đúng như sổ.
 * AUDIT-UX-1217 (QT-01): một việc của Việc cần làm mở đúng chuyến của nó: ?chuyen=<mã> (g<mã> là dòng sổ gốc) hay ?nguon=<16 ký tự
 * đầu dấu vân> (chuyến booking chưa vào sổ), kèm ?mo=ps|booking|viec để mở luôn hộp của việc đó và có đường về Việc cần làm. PT-01: một
 * dòng của Bảng thu mở đúng phiếu: ?phieu=<số phiếu> (g<mã> là khoản thu sổ gốc). Tách từ so-khach-v7-ui.js
 * (31/10/2026, DOM không đổi). Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).loc = ctx => {
  'use strict';
  const { root, model, monthKey, monthLabel } = ctx;
  const LOC = {
    'thieu-gia': ['chuyến thiếu đơn giá', trip => trip.status === 'confirmed' && trip.is_missing_price === true],
    'cho-kiem': ['chuyến chờ kiểm', trip => trip.status === 'pending_review'],
  };
  // Chuyến chưa có đơn giá của cả sổ, theo tháng: [{ key, month, counted }]. Một luật cho chấm việc của viên tháng, nhãn "tạm tính"
  // (so-khach-v7-month-ui.js), nhãn Thiếu giá trong bảng và ?loc=thieu-gia. `counted`: dòng sổ gốc chưa có đơn giá
  // nhưng Sheet ghi sẵn Thành tiền nên vẫn nằm trong Phát sinh; chuyến web chưa có giá thì máy chủ không tính đồng nào.
  function missingPrice(data) {
    const legacy = (data.legacy_rows ?? []).filter(row => row.kind !== 'receipt' && !row.current?.deleted && model.legacyPriceMissing(row))
      .map(row => ({ key: `legacy-${row.id}`, month: monthKey(row.month), counted: !/^0*$/.test(String(row.current?.counted_vnd ?? '')) }));
    const trips = (data.trips ?? []).filter(trip => !trip.deleted && LOC['thieu-gia'][1](trip))
      .map(trip => ({ key: `trip-${trip.id}`, month: monthKey(trip.month), counted: false }));
    return [...legacy, ...trips];
  }
  // Phát sinh đang gồm gì khi có chuyến chưa có giá.
  function missingPriceNote(items) {
    const counted = items.filter(item => item.counted).length, left = items.length - counted;
    if (!counted) return 'chưa cộng vào Phát sinh';
    return left ? `${left} chưa cộng vào Phát sinh, ${counted} tính theo Thành tiền của sổ gốc` : 'Phát sinh tính theo Thành tiền của sổ gốc';
  }
  const contKey = value => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const opened = new URLSearchParams(location.search);
  const contWanted = contKey(opened.get('cont'));
  const tripsWanted = new Set((opened.get('chuyen') ?? '').split(',').filter(id => /^g?[1-9]\d{0,11}$/.test(id)).slice(0, 20));
  const sourceWanted = /^[0-9a-f]{16}$/.exec(opened.get('nguon') ?? '')?.[0] ?? null;
  const payWanted = /^[A-Za-z0-9][\w.-]{0,39}$/.exec(opened.get('phieu') ?? '')?.[0] ?? null;
  // Mở từ Việc cần làm (ps, booking, viec) hay từ danh sách "web chưa có" của Báo cáo tháng (baocao).
  const todoWork = ['ps', 'booking', 'viec', 'baocao'].find(name => name === opened.get('mo')) ?? null;
  const fromReport = todoWork === 'baocao';
  const reportMonth = /^\d{4}-\d{2}$/.exec(opened.get('month') ?? '')?.[0] ?? null;
  let locKind = opened.get('loc') ?? (tripsWanted.size || sourceWanted ? 'chuyen' : payWanted ? 'phieu' : contWanted ? 'cont' : null);
  let locJumped = false;
  // Khóa dòng "Đến dòng tiếp" đang đứng: sổ vẽ lại hay đổi tháng thì vẫn biết đang ở đâu trong danh sách.
  let locKey = null;
  let bookingOpen = todoWork === 'booking';
  if (bookingOpen) root.addEventListener?.('click', event => { if (event.isTrusted && event.target.closest('.sheet-diff,.loc-clear')) bookingOpen = false; }, true);
  // Dòng cần tô của ?loc= / ?cont= hiện tại: [khóa dòng của bảng tháng, tháng], cùng nhãn cho thanh việc.
  function targets(data) {
    if (locKind === 'chuyen') {
      const live = (data.trips ?? []).filter(trip => !trip.deleted && tripsWanted.has(String(trip.id))).map(trip => [`trip-${trip.id}`, trip.month]);
      const legacy = (data.legacy_rows ?? []).filter(row => row.kind === 'trip' && !row.current?.deleted && tripsWanted.has(`g${row.id}`)).map(row => [`legacy-${row.id}`, row.month]);
      const waiting = (data.sheet_sync?.items ?? []).filter(row => sourceWanted && !row.existing_id && row.source_fingerprint?.startsWith(sourceWanted)).map(row => [`nguon-${sourceWanted}`, row.event_date]);
      return { label: fromReport ? 'chuyến chờ duyệt' : todoWork ? 'chuyến mở từ Việc cần làm' : 'chuyến Hỏi đáp chỉ tới', rows: [...live, ...legacy, ...waiting] };
    }
    if (locKind === 'phieu' && payWanted) {
      const live = (data.receipts ?? []).filter(row => row.pid === payWanted && row.voided_by_event == null).map(row => [`phieu-${row.pid}`, row.date]);
      const legacy = (data.legacy_rows ?? []).filter(row => row.kind === 'receipt' && !row.current?.deleted && `g${row.id}` === payWanted).map(row => [`phieu-g${row.id}`, row.month]);
      return { label: 'phiếu mở từ Bảng thu', unit: 'phiếu', rows: [...live, ...legacy] };
    }
    if (locKind === 'cont' && contWanted) {
      const live = (data.trips ?? []).filter(trip => !trip.deleted && contKey(trip.container) === contWanted)
        .map(trip => [`trip-${trip.id}`, trip.month]);
      const legacy = (data.legacy_rows ?? []).filter(row => row.kind === 'trip' && !row.current?.deleted
        && contKey(row.current?.container ?? row.display?.container) === contWanted).map(row => [`legacy-${row.id}`, row.month]);
      return { label: `chuyến số cont ${contWanted}`, rows: [...live, ...legacy] };
    }
    const rule = Object.hasOwn(LOC, locKind ?? '') ? LOC[locKind] : null;
    if (!rule) return null;
    if (locKind === 'thieu-gia') return { label: rule[0], rows: missingPrice(data).map(item => [item.key, item.month]) };
    return { label: rule[0], rows: (data.trips ?? []).filter(trip => !trip.deleted && rule[1](trip)).map(trip => [`trip-${trip.id}`, trip.month]) };
  }
  const rowOf = key => (key.startsWith('phieu-')
    ? root.querySelector(`td.receipt[data-pid="${CSS.escape(key.slice(6))}"],[data-legacy-pay="${CSS.escape(key.slice(6))}"]`)?.closest('tr')
    : root.querySelector(key.startsWith('nguon-') ? `[data-sheet-source="${key.slice(6)}"]` : `[data-row="${key}"]`));
  // Việc mở từ Việc cần làm vừa được người khác hay máy xử lý xong trong lúc sổ mở: chuyến vẫn còn, nói rõ để khỏi tìm tiếp.
  function workDone(data, keys) {
    const open = list => (list ?? []).some(item => keys.includes(`${item.target_kind ?? item.existing_kind}-${item.target_id ?? item.existing_id}`));
    if (todoWork === 'ps' && data.ps_fees && !data.ps_fees.unavailable) return open([...(data.ps_fees.ready ?? []), ...(data.ps_fees.review ?? [])]) ? '' : ' · phụ phí đã xử lý xong';
    if (todoWork === 'booking' && data.sheet_sync && !data.sheet_sync.unavailable && !sourceWanted) return open((data.sheet_sync.items ?? []).filter(item => !item.closed)) ? '' : ' · booking không còn khác sổ';
    return '';
  }
  // Trạng thái bảng Việc cần làm (bộ lọc, sổ, nhóm) trang đó lưu cho tab này, để "Về Việc cần làm" về đúng chỗ.
  function todoHref() {
    let query = '';
    try { query = sessionStorage.getItem('webdebit.viecDangXem') ?? ''; } catch { /* trình duyệt chặn bộ nhớ tab: về trang đầu */ }
    return `/viec-can-lam.html${/^\?[\w=&%.:-]*$/.test(query) ? query : ''}`;
  }
  // SO-GON-04: tháng có dòng cần xử lý tự hiện chi tiết (so-khach-v7-month-ui.js). Tháng có chuyến web đứng trước: mở từ Việc cần làm
  // (chỉ đếm chuyến web) phải tới đúng chuyến đó, không tới dòng sổ gốc của một tháng cũ.
  function locMonths(data) {
    const rows = targets(data)?.rows ?? [];
    return [...rows.filter(([key]) => key.startsWith('trip-')), ...rows].map(([, month]) => monthKey(month));
  }
  // Tháng gần tháng đang xem nhất còn dòng cần xử lý: lùi về trước đã, không có mới tới tháng sau.
  const nearestMonth = (months, shown) => months.filter(key => key < shown).at(-1) ?? months[0];
  // Gọi sau mỗi lần vẽ sổ: tô lại các dòng và dựng lại mục ?loc= trong thanh việc.
  // SK-N2 (audit 25/11/2026, người dùng chọn A): không còn dải riêng trên thẻ tháng; là một mục của thanh việc (SO-GON-06 (2)),
  // đứng ngay sau nút "Điền giá theo bảng" khi đang tô chuyến thiếu giá. Trang không có thanh việc thì vẫn đặt trên sổ như cũ.
  // Màn chỉ vẽ một tháng, nên câu luôn nói rõ phạm vi: tháng đang xem, các tháng khác, hay cả sổ (soát UX 17/12/2026 mục 1).
  function locAfterRender(data) {
    const found = targets(data);
    if (!found) return;
    const shown = ctx.shownMonthKey(data);
    // Chuyến booking chưa có ngày vẽ ngay ở tháng đang xem.
    const order = ctx.rowOrder(data), place = key => order.get(key) ?? order.size;   // dòng chờ đứng dưới các chuyến
    const rows = found.rows.map(([key, month]) => [key, monthKey(month) || shown]).sort((a, b) => a[1].localeCompare(b[1]) || place(a[0]) - place(b[0]));
    const here = rows.filter(([, month]) => month === shown);
    const others = rows.filter(([, month]) => month !== shown);
    const hits = here.map(([key]) => rowOf(key)).filter(Boolean);
    hits.forEach(row => row.classList.add('loc-hit'));
    const bar = document.createElement('div');
    bar.className = 'loc-bar';
    bar.setAttribute('role', 'status');
    const clear = label => `<button type="button" class="loc-clear" aria-label="${label}" title="${label}">×</button>`;
    const back = fromReport ? `<a href="/bao-cao-thang.html?${reportMonth ? `month=${encodeURIComponent(reportMonth)}&amp;` : ''}webchua=1">Về Báo cáo tháng</a>`
      : todoWork ? `<a href="${ctx.escape(todoHref())}">Về Việc cần làm</a>` : '';
    const otherMonths = [...new Set(others.map(([, month]) => month))];
    if (hits.length) {
      const note = locKind === 'thieu-gia' ? `, ${missingPriceNote(missingPrice(data).filter(item => item.month === shown))}` : '';
      bar.innerHTML = `<span title="Các dòng này được tô vàng trong sổ"><b>${hits.length}</b> ${found.label} ở T${monthLabel(shown)}${note}${workDone(data, found.rows.map(([key]) => key))}`
        + `${others.length ? ` · ${others.length} ở tháng khác` : ''}</span><button type="button" class="loc-next">Đến dòng${rows.length > 1 || !(todoWork || found.unit) ? ' tiếp' : ''} ›</button>${back}${clear('Bỏ đánh dấu')}`;
    } else if (others.length) {
      const near = nearestMonth(otherMonths, shown);
      const count = others.filter(([, month]) => month === near).length;
      bar.innerHTML = `<span>T${monthLabel(shown)} không có ${found.label}. T${monthLabel(near)} còn <b>${count}</b> ${found.unit ?? 'chuyến'}`
        + `${others.length > count ? `, cả sổ còn <b>${others.length}</b>` : ''}</span>`
        + `<button type="button" class="loc-go" data-month="${near}">Xem T${monthLabel(near)} ›</button>${back}${clear('Đóng')}`;
    } else {
      // Tìm số cont từ Báo cáo tháng: chuyến đó vốn chưa có trong sổ, không phải vừa mất.
      if (fromReport && locKind === 'cont') bar.innerHTML = `<span>Sổ này không có ${found.label}.</span>${back}${clear('Đóng')}`;
      else bar.innerHTML = `<span>Sổ này không còn ${found.label}${todoWork ? ': chuyến đã xóa, sang sổ khác hoặc vừa xử lý xong' : found.unit ? ': phiếu đã hủy hoặc sang sổ khác' : ' ở tháng nào'}.</span>${back || (found.unit ? '<a href="/bang-thu.html">Về Bảng thu</a>' : '<a href="/dashboard-v7.html">Về Tổng quan</a>')}${clear('Đóng')}`;
    }
    const tasks = root.querySelector('.book-tasks');
    const price = tasks?.querySelector('.price-table-apply');
    if (price && locKind === 'thieu-gia') price.after(bar);
    else if (tasks) tasks.prepend(bar);
    else root.querySelector('.layout')?.before(bar);
    // Dòng đang thấy trọn thì để yên: cuộn lúc đó chỉ đẩy chính thanh này khuất dưới đầu trang.
    const inSight = row => {
      const box = row.getBoundingClientRect();
      return [box.top + 2, box.bottom - 2].every(y => row.contains(document.elementFromPoint(box.left + 4, y)));
    };
    const go = ([key, month]) => {
      locKey = key;
      // Dòng ở tháng khác: sổ vẽ lại sang tháng đó (thanh này cũng dựng lại), rồi mới cuộn. Tháng đang xem còn ô gõ dở thì đứng yên.
      const moved = month !== shown;
      if (moved && !ctx.goMonth(month)) return;
      if (key.startsWith('phieu-')) ctx.openPays(rowOf(key));
      const row = rowOf(key);
      if (row && !inSight(row)) row.scrollIntoView({ block: 'center' });
      if (moved) root.querySelector('.loc-bar .loc-next')?.focus({ preventScroll: true });
    };
    bar.querySelector('.loc-next')?.addEventListener('click', () => {
      const at = here.findIndex(([key]) => key === locKey);
      go(at < 0 ? here[0] : rows[(rows.findIndex(([key]) => key === locKey) + 1) % rows.length]);
    });
    bar.querySelector('.loc-go')?.addEventListener('click', event => go(rows.find(([, month]) => month === event.currentTarget.dataset.month)));
    bar.querySelector('.loc-clear').addEventListener('click', () => {
      locKind = null;
      const query = new URLSearchParams(location.search); for (const name of ['loc', 'cont', 'chuyen', 'nguon', 'phieu', 'mo']) query.delete(name);
      window.history.replaceState(null, '', `${location.pathname}?${query}`);
      root.querySelectorAll('tr.loc-hit').forEach(row => row.classList.remove('loc-hit'));
      root.querySelectorAll('.loc-bar').forEach(node => node.remove());
    });
    if (!locJumped && hits.length) {
      locJumped = true;
      go(here[0]);
      // Mở luôn hộp của việc vừa bấm; chỉ mở để xem, không ghi quyết định nào.
      if (todoWork === 'ps') ctx.psOpen?.(hits[0].dataset.row);
    }
    // Khung đối chiếu booking mất khi sổ vẽ lại (danh sách khách về muộn, tự cập nhật): mở lại tới khi người dùng tự đóng.
    if (bookingOpen && hits.length) hits[0].querySelector('.sheet-diff[aria-expanded="false"]')?.click();
  }
  Object.assign(ctx, { locAfterRender, locMonths, missingPrice });
};
