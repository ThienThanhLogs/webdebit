/* Sổ khách V7 bản live — mở từ "Việc cần làm" ở Tổng quan: ?loc=thieu-gia|cho-kiem tô các chuyến cần xử lý và có nút
 * nhảy tới từng dòng, kể cả dòng ở tháng khác. TIM-CONT-01 (28/11/2026): mở từ kết quả tìm số cont ở ô Tìm khách, ?cont=<số> tô chuyến web và dòng
 * chuyến sổ gốc có đúng số cont đó (bỏ khoảng trắng, gạch, không phân biệt hoa thường), cùng thanh và nút nhảy. HOI-LAM-01 mục 4
 * (8/12/2026): nút mở đúng chỗ của Hỏi đáp mở ?chuyen=<mã>[,<mã>…] (tối đa 20 mã chuyến web) tô đúng các chuyến bot nói tới. Không ẩn dòng nào, để số cộng trong tháng vẫn đọc đúng như sổ. Tách từ so-khach-v7-ui.js
 * (31/10/2026, DOM không đổi). Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).loc = ctx => {
  'use strict';
  const { root, monthKey, monthLabel, redraw } = ctx;
  const LOC = {
    'thieu-gia': ['chuyến thiếu đơn giá', trip => trip.status === 'confirmed' && trip.is_missing_price === true],
    'cho-kiem': ['chuyến chờ kiểm', trip => trip.status === 'pending_review'],
  };
  // Chuyến chưa có đơn giá của cả sổ, theo tháng: [{ key, month, counted }]. Một luật cho nhãn "n chưa giá" của thanh tháng
  // (so-khach-v7-month-ui.js) và ?loc=thieu-gia, để bấm nhãn luôn tới đúng ngần ấy dòng. `counted`: dòng sổ gốc chưa có đơn giá
  // nhưng Sheet ghi sẵn Thành tiền nên vẫn nằm trong Phát sinh; chuyến web chưa có giá thì máy chủ không tính đồng nào.
  function missingPrice(data) {
    const legacy = (data.legacy_rows ?? []).filter(row => row.kind !== 'receipt' && row.current?.unit_price_vnd == null && !row.current?.deleted
      && (row.display?.flags ?? []).includes('MISSING_PRICE'))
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
  const tripsWanted = new Set((opened.get('chuyen') ?? '').split(',').filter(id => /^[1-9]\d{0,11}$/.test(id)).slice(0, 20));
  let locKind = opened.get('loc') ?? (tripsWanted.size ? 'chuyen' : contWanted ? 'cont' : null);
  let locJumped = false;
  // Khóa dòng "Đến dòng tiếp" đang đứng: sổ vẽ lại hay đổi tháng thì vẫn biết đang ở đâu trong danh sách.
  let locKey = null;
  // Dòng cần tô của ?loc= / ?cont= hiện tại: [khóa dòng của bảng tháng, tháng], cùng nhãn cho thanh việc.
  function targets(data) {
    if (locKind === 'chuyen' && tripsWanted.size) {
      const rows = (data.trips ?? []).filter(trip => !trip.deleted && tripsWanted.has(String(trip.id))).map(trip => [`trip-${trip.id}`, trip.month]);
      return { label: 'chuyến Hỏi đáp chỉ tới', rows };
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
    const rows = found.rows.map(([key, month]) => [key, monthKey(month)]).sort((a, b) => a[1].localeCompare(b[1]));
    const here = rows.filter(([, month]) => month === shown);
    const others = rows.filter(([, month]) => month !== shown);
    const hits = here.map(([key]) => root.querySelector(`[data-row="${key}"]`)).filter(Boolean);
    hits.forEach(row => row.classList.add('loc-hit'));
    const bar = document.createElement('div');
    bar.className = 'loc-bar';
    bar.setAttribute('role', 'status');
    const clear = label => `<button type="button" class="loc-clear" aria-label="${label}" title="${label}">×</button>`;
    const otherMonths = [...new Set(others.map(([, month]) => month))];
    if (hits.length) {
      const note = locKind === 'thieu-gia' ? `, ${missingPriceNote(missingPrice(data).filter(item => item.month === shown))}` : '';
      bar.innerHTML = `<span title="Các dòng này được tô vàng trong sổ"><b>${hits.length}</b> ${found.label} ở T${monthLabel(shown)}${note}`
        + `${others.length ? ` · ${others.length} ở tháng khác` : ''}</span><button type="button" class="loc-next">Đến dòng tiếp ›</button>${clear('Bỏ đánh dấu')}`;
    } else if (others.length) {
      const near = nearestMonth(otherMonths, shown);
      const count = others.filter(([, month]) => month === near).length;
      bar.innerHTML = `<span>T${monthLabel(shown)} không có ${found.label}. T${monthLabel(near)} còn <b>${count}</b> chuyến`
        + `${others.length > count ? `, cả sổ còn <b>${others.length}</b>` : ''}</span>`
        + `<button type="button" class="loc-go" data-month="${near}">Xem T${monthLabel(near)} ›</button>${clear('Đóng')}`;
    } else {
      bar.innerHTML = `<span>Sổ này không còn ${found.label} ở tháng nào.</span><a href="/dashboard-v7.html">Về Tổng quan</a>${clear('Đóng')}`;
    }
    const tasks = root.querySelector('.book-tasks');
    const price = tasks?.querySelector('.price-table-apply');
    if (price && locKind === 'thieu-gia') price.after(bar);
    else if (tasks) tasks.prepend(bar);
    else root.querySelector('.layout')?.before(bar);
    const go = ([key, month]) => {
      locKey = key;
      // Dòng ở tháng khác: sổ vẽ lại sang tháng đó (thanh này cũng dựng lại), rồi mới cuộn. Tháng đang xem còn ô gõ dở thì đứng yên.
      const moved = month !== shown;
      if (moved && !ctx.goMonth(month)) return;
      root.querySelector(`[data-row="${key}"]`)?.scrollIntoView({ block: 'center' });
      if (moved) root.querySelector('.loc-bar .loc-next')?.focus({ preventScroll: true });
    };
    bar.querySelector('.loc-next')?.addEventListener('click', () => {
      const at = here.findIndex(([key]) => key === locKey);
      go(at < 0 ? here[0] : rows[(rows.findIndex(([key]) => key === locKey) + 1) % rows.length]);
    });
    bar.querySelector('.loc-go')?.addEventListener('click', event => go(rows.find(([, month]) => month === event.currentTarget.dataset.month)));
    bar.querySelector('.loc-clear').addEventListener('click', () => {
      locKind = null;
      const query = new URLSearchParams(location.search); query.delete('loc'); query.delete('cont'); query.delete('chuyen');
      window.history.replaceState(null, '', `${location.pathname}?${query}`);
      root.querySelectorAll('tr.loc-hit').forEach(row => row.classList.remove('loc-hit'));
      root.querySelectorAll('.loc-bar').forEach(node => node.remove());
    });
    if (!locJumped && hits.length) { locJumped = true; go(here[0]); }
  }
  // Bấm "n chưa có giá" trên thanh tháng (so-khach-v7-month-ui.js): mở ?loc= ngay trong trang, không tải lại —
  // ghi loc= lên địa chỉ rồi vẽ lại: tháng có dòng cần xử lý tự hiện chi tiết, dòng được tô và sổ nhảy tới dòng đầu như link cũ.
  function showLoc(kind) {
    if (!Object.hasOwn(LOC, kind)) return;
    locKind = kind; locJumped = false; locKey = null;
    const query = new URLSearchParams(location.search); query.set('loc', kind);
    window.history.replaceState(window.history.state, '', `${location.pathname}?${query}`);
    redraw();
  }
  Object.assign(ctx, { locAfterRender, locMonths, showLoc, missingPrice, missingPriceNote });
};
