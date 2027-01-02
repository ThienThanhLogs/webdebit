/* Sổ khách V7 bản live — chữ của khung xem lại cột vừa dán (GIA-O-01 (B)) và thứ tự các dòng lượt dán đi qua. Chỉ dựng HTML và đọc bảng;
 * nghe dán, bấm Ghi và con trỏ ở so-khach-v7-edit-ui.js. */
window.SoKhachV7PasteBox = ctx => {
  'use strict';
  const { model, escape, fmt, dateText } = ctx;
  // Các hàng chuyến đang hiện của bảng: đang lọc Cần xử lý (so-khach-v7-kieu-bang-ui.js) thì bỏ hàng bị ẩn, trừ hàng đang đứng.
  const shownRows = cell => {
    const own = cell.closest('tr'), todo = cell.closest('.trip-card.is-todo');
    return [...cell.closest('table.trip-list').querySelectorAll('tr[data-row]')].filter(row => !todo || row === own || row.matches('.todo-row'));
  };
  const priceText = value => (value === null ? 'chưa có giá' : `${fmt(value)} đ`);
  const feeText = value => (value === null ? 'trống' : `${fmt(String(value))} đ`);
  // `fee`: null khi dán cột Đơn giá; { typeId, name } khi dán cột phụ phí riêng (PHU-PHI-01). Cùng khung, cùng luật bỏ qua.
  function html(plan, parsed, fee = null) {
    const noun = fee ? `${fee.name}` : 'giá';
    const errors = parsed.errors;
    const writes = plan?.writes ?? [];
    const skipped = (plan?.items ?? []).filter(item => item.status === 'skip');
    const same = (plan?.items ?? []).filter(item => item.status === 'same').length;
    const blank = (plan?.items ?? []).filter(item => item.status === 'empty').length;
    const rest = [same ? `${same} chuyến ${fee ? 'số' : 'giá'} như đang có` : '', blank ? `${blank} dòng trống` : ''].filter(Boolean).join(', ');
    const before = item => (fee ? feeText(item.oldVnd) : priceText(item.oldPriceVnd));
    const after = item => (fee ? feeText(item.amountVnd) : priceText(item.priceVnd));
    const doubtText = fee ? { small: 'dưới 10.000 đ: nghi sai đơn vị', large: 'trên 100 triệu đ: nghi thừa số 0' } : SoKhachV7GiaLa.REASONS;
    const notes = item => [item.overwrite ? `ghi đè ${fee ? 'số' : 'giá'} đang có` : '', fee && !item.counted ? 'chuyến chưa có giá: chưa cộng vào nợ' : '',
      item.doubt ? `${fee ? '' : 'giá '}${doubtText[item.doubt]}` : ''].filter(Boolean);
    // "Dòng N" theo dòng đã dán để đối chiếu với nguồn chép.
    const list = [...writes.map(item => `<li><div class="what">Dòng ${item.line} · ${escape(item.container)} · ${escape(dateText(item.date))} · ${escape(before(item))} → <strong>${escape(after(item))}</strong>`
        + `${notes(item).length ? `<small>${notes(item).map(escape).join(' · ')}</small>` : ''}</div></li>`),
      ...skipped.map(item => `<li class="paste-skip"${item.du ? ` data-du="${escape(item.du)}"` : ''}><div class="what">Dòng ${item.line}${item.container ? ` · ${escape(item.container)}` : ''}${item.du ? ` · ${fmt(item.du)} đ` : ''} · không ghi: ${escape(item.reason)}</div></li>`)].join('');
    if (errors.length) {
      return `<div class="price-panel err" role="alert" aria-label="Chưa dán được ${escape(noun)}"><p><strong>Chưa dán được: chưa ghi gì.</strong></p><ul>${errors.slice(0, 8).map(text => `<li><div class="what">${escape(text)}</div></li>`).join('')}</ul>`
        + '<div class="price-actions"><button type="button" class="paste-cancel">Đóng</button></div></div>';
    }
    if (!writes.length) {
      return `<div class="price-panel err" role="alert" aria-label="Không có ${escape(noun)} để ghi"><p><strong>Không có ${escape(noun)} nào để ghi.</strong>${rest ? ` ${escape(rest)}.` : ''}</p><ul class="paste-list">${list}</ul>`
        + '<div class="price-actions"><button type="button" class="paste-cancel">Đóng</button></div></div>';
    }
    const how = parsed.mode === 'container' ? 'Ghép theo số container.' : 'Theo thứ tự dòng, từ chuyến đang đứng trở xuống.';
    const overwrite = writes.filter(item => item.overwrite).length, doubt = writes.filter(item => item.doubt).length;
    const flags = [overwrite ? `${overwrite} chuyến ghi đè ${fee ? 'số' : 'giá'} đang có` : '',
      doubt ? `${doubt} ${fee ? 'số ngoài khoảng thường gặp, nghi sai đơn vị' : 'giá khác thường, nghi sai đơn vị hay số 0'}` : ''].filter(Boolean).join(', ');
    const label = fee ? `Ghi ${writes.length} ô ${fee.name}` : `Ghi ${writes.length} giá`;
    return `<div class="price-panel confirm" role="region" aria-label="Xem lại ${escape(noun)} dán"><p><strong>Ghi ${escape(noun)} cho ${writes.length} chuyến?</strong> ${how} Tổng còn nợ `
      + `${escape(model.formatVnd(plan.beforeVnd))} đ → <strong>${escape(model.formatVnd(plan.afterVnd))} đ</strong>${plan.vatExcluded ? ` ${model.VAT_PREVIEW_NOTE}` : ''}.${rest ? ` Bỏ qua ${escape(rest)}.` : ''} Mỗi chuyến ghi Lịch sử riêng.</p>${flags ? `<p class="paste-flags">Lưu ý: ${escape(flags)}.</p>` : ''}`
      + `<ul class="paste-list">${list}</ul><div class="price-actions"><button type="button" class="paste-write primary">${escape(label)}</button>`
      + '<button type="button" class="paste-cancel">Thôi</button></div></div>';
  }
  return { html, shownRows };
};
