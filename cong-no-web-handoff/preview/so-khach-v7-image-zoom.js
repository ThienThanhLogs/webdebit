/* Sổ khách V7 bản live — phóng to, kéo và tải ảnh trong khung xem ảnh chứng từ (CHUNG-TU-01, specs/v7-dan-chung-tu.md).
 * Không đụng ctx: so-khach-v7-images-ui.js đưa khung thân (.image-viewer-body), thẻ <img> đã nạp và thanh nút của khung.
 * Mức gốc là "Vừa ngang": ảnh rộng bằng khung, ảnh dọc (chụp màn hình điện thoại) cuộn xuống để xem tiếp, vì thu cả ảnh dọc
 * vào khung cạnh sổ (cao khoảng 250px trên màn 1280×560) thì chữ quá nhỏ. "Cả ảnh" (nút −) thu cả ảnh vào khung; các mức
 * phóng là bội của mức gốc. Ảnh nhỏ hơn khung giữ cỡ thật, không phóng nhòe ở mức gốc.
 * Bấm vào ảnh: chưa phóng thì phóng 200% quanh chỗ bấm, đang phóng thì về mức gốc. Kéo ảnh để xem chỗ khác; Ctrl + lăn
 * chuột phóng/thu quanh con trỏ như trình xem ảnh của Windows; lăn thường vẫn cuộn ảnh. */
(() => {
  'use strict';
  const STEPS = [1, 1.5, 2, 3, 4, 6];   // chỉ số 0 là mức gốc; -1 là "Cả ảnh" khi ảnh cao hơn khung
  const GAP = 16;          // chừa quanh ảnh khi vừa khung
  const DRAG_PX = 4;       // nhấc chuột trong 4px coi là bấm, không phải kéo
  let current = null;      // bộ điều khiển của ảnh đang hiện; gắn ảnh mới thì bộ cũ thôi nghe

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  // Gắn vào ảnh vừa nạp; trả { zoomBy(±1), fit(), dispose() }. `step` là mức đang giữ (-1, chỉ số trong STEPS), `onStep` báo mức mới.
  function bind({ body, img, bar = null, step = 0, onStep = () => {} }) {
    current?.dispose();
    let width = 1, whole = 1;   // tỷ lệ so với cỡ thật: vừa ngang, cả ảnh
    let drag = null;
    const lowest = () => (whole < width * 0.95 ? -1 : 0);
    const measure = () => {
      width = Math.min(1, (body.clientWidth - GAP) / img.naturalWidth);
      if (!(width > 0)) width = 1;   // khung chưa có cỡ (đang ẩn): vẽ cỡ thật, đo lại khi khung hiện
      whole = Math.min(width, (body.clientHeight - GAP) / img.naturalHeight);
      if (!(whole > 0)) whole = width;
    };
    measure();
    let at = clamp(step, lowest(), STEPS.length - 1);
    // Nút − mức + trên thanh: "Cả ảnh", "Vừa ngang" hoặc phần trăm so với vừa ngang (200% = to gấp đôi lúc vừa ngang).
    function label() {
      const level = bar?.querySelector('.image-zoom-level');
      if (level) {
        level.textContent = at < 0 ? 'Cả ảnh' : at ? `${Math.round(STEPS[at] * 100)}%` : 'Vừa ngang';
        level.title = at ? 'Bấm để về vừa ngang' : 'Ảnh rộng bằng khung; lăn chuột để xem phần dưới';
      }
      const out = bar?.querySelector('.image-zoom-out'), into = bar?.querySelector('.image-zoom-in');
      if (out) out.disabled = at <= lowest();
      if (into) into.disabled = at === STEPS.length - 1;
    }
    // Đổi cỡ mà giữ điểm ảnh dưới `anchor` (tọa độ trong khung; mặc định giữa khung) đứng yên. `top`: lần vẽ đầu, mép trên ảnh.
    function paint(anchor = null, top = false) {
      if (at < lowest()) at = 0;   // khung đổi cỡ, cả ảnh đã vừa ngang
      const ax = anchor?.x ?? body.clientWidth / 2, ay = top ? 0 : anchor?.y ?? body.clientHeight / 2;
      const fx = top || !img.offsetWidth ? 0.5 : (body.scrollLeft + ax - img.offsetLeft) / img.offsetWidth;
      const fy = top || !img.offsetHeight ? 0 : (body.scrollTop + ay - img.offsetTop) / img.offsetHeight;
      img.style.width = `${Math.max(1, Math.round(img.naturalWidth * (at < 0 ? whole : width * STEPS[at])))}px`;
      body.classList.toggle('zoomed', at > 0);
      body.scrollLeft = img.offsetLeft + clamp(fx, 0, 1) * img.offsetWidth - ax;
      body.scrollTop = img.offsetTop + clamp(fy, 0, 1) * img.offsetHeight - ay;
      label();
    }
    function zoomTo(next, anchor) {
      next = clamp(next, lowest(), STEPS.length - 1);
      if (next === at) return;
      at = next;
      onStep(at);
      paint(anchor);
    }
    const inBody = event => {
      const box = body.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };

    const onDown = event => {
      if (event.button !== 0) return;
      event.preventDefault();   // không bôi đen, không kéo ảnh ra ngoài (kéo thả ảnh vào trang là đính ảnh)
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: body.scrollLeft, top: body.scrollTop, moved: false };
      img.setPointerCapture?.(event.pointerId);
    };
    const onMove = event => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_PX) return;
      drag.moved = true;
      body.classList.add('panning');
      body.scrollLeft = drag.left - dx;
      body.scrollTop = drag.top - dy;
    };
    const onUp = event => {
      if (!drag || event.pointerId !== drag.id) return;
      const moved = drag.moved;
      drag = null;
      body.classList.remove('panning');
      if (!moved && event.type === 'pointerup') zoomTo(at > 0 ? 0 : STEPS.indexOf(2), inBody(event));
    };
    const onWheel = event => {
      if (!event.ctrlKey) return;
      event.preventDefault();   // Ctrl + lăn trong khung phóng ảnh, không phóng cả trang
      zoomTo(at + (event.deltaY < 0 ? 1 : -1), inBody(event));
    };
    const onDragStart = event => event.preventDefault();
    img.addEventListener('pointerdown', onDown);
    img.addEventListener('pointermove', onMove);
    img.addEventListener('pointerup', onUp);
    img.addEventListener('pointercancel', onUp);
    img.addEventListener('dragstart', onDragStart);
    body.addEventListener('wheel', onWheel, { passive: false });
    // Khung đổi cỡ (Mở lớn, đổi cỡ cửa sổ): tính lại cỡ vừa ngang, giữ mức đang phóng.
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { measure(); paint(); }) : null;

    paint(null, true);
    observer?.observe(body);
    const control = {
      zoomBy: delta => zoomTo(at + delta),
      fit: () => zoomTo(0),
      dispose() {
        observer?.disconnect();
        img.removeEventListener('pointerdown', onDown);
        img.removeEventListener('pointermove', onMove);
        img.removeEventListener('pointerup', onUp);
        img.removeEventListener('pointercancel', onUp);
        img.removeEventListener('dragstart', onDragStart);
        body.removeEventListener('wheel', onWheel);
        if (current === control) current = null;
      },
    };
    current = control;
    return control;
  }

  // Tải ảnh về máy đúng tệp đã lưu (không nén lại): link tạm có thuộc tính download.
  function download(url, name) {
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
  }

  window.SoKhachV7ImageZoom = { STEPS, bind, download, release: () => current?.dispose() };
})();
