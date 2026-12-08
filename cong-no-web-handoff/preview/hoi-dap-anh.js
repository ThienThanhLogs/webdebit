/* Gửi kèm ảnh trên trang Hỏi đáp (HOI-MAN-01 mục 9, người dùng chọn "Gửi kèm ảnh" 7/12/2026): nút kẹp giấy dưới ô gõ, dán ảnh
 * (Ctrl+V) hay kéo thả ảnh vào ô gõ, như khung chat của Claude. Mỗi câu một ảnh.
 *
 * Ảnh thu nhỏ ngay ở trình duyệt (cạnh dài 1568 px, JPEG): ảnh chụp điện thoại 5 MB còn vài trăm KB, máy chủ đọc nhanh và rẻ.
 * Ảnh chỉ ở bộ nhớ của trang: không vào sessionStorage hay localStorage, máy chủ đọc xong là bỏ. Nạp trước hoi-dap-trang.js. */
globalThis.HoiDapAnh = (() => {
  'use strict';
  const MAX_SIDE = 1568;           // Claude đọc ảnh tới cỡ này; lớn hơn chỉ tốn token
  const MAX_BYTES = 1_400_000;     // dưới trần 1,5 MB của máy chủ (doc_anh.MAX_BYTES)
  const QUALITIES = [0.9, 0.8, 0.65];
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.4 11.1-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l8.5-8.5a3.7 3.7 0 0 1 5.2 5.2l-8.5 8.5a1.8 1.8 0 0 1-2.6-2.6l7.8-7.8"/></svg>';
  const CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

  let current = null;              // { url, data, size }: ảnh đang kèm câu sau
  let busy = false;                // đang thu nhỏ một ảnh
  let els = null;
  let notify = () => {};

  const kb = size => `${Math.max(1, Math.round(size / 1000)).toLocaleString('vi-VN')} KB`;

  function toBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  // Ảnh bất kỳ trình duyệt đọc được → JPEG nền trắng (ảnh PNG trong suốt), cạnh dài tối đa MAX_SIDE, dưới MAX_BYTES; không được thì null.
  async function shrink(file) {
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const draw = canvas.getContext('2d');
      draw.fillStyle = '#fff';
      draw.fillRect(0, 0, canvas.width, canvas.height);
      draw.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of QUALITIES) {
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (blob && blob.size <= MAX_BYTES) return blob;
      }
      return null;
    } finally {
      bitmap.close();
    }
  }

  function say(text) {
    els.note.textContent = text;
    els.note.hidden = !text;
  }

  function draw() {
    els.strip.hidden = !current && !busy && els.note.hidden;
    els.thumb.hidden = !current;
    els.drop.hidden = !current;
    if (current) {
      els.thumb.src = current.url;
      els.size.textContent = `Ảnh · ${kb(current.size)}`;
    } else {
      els.thumb.removeAttribute('src');
      els.size.textContent = busy ? 'Đang thu nhỏ ảnh…' : '';
    }
    els.button.setAttribute('aria-pressed', String(Boolean(current)));
    notify();
  }

  function drop(revoke = true) {
    if (current && revoke) URL.revokeObjectURL(current.url);
    current = null;
    say('');
    draw();
  }

  async function take(file) {
    if (!file || busy) return;
    if (!String(file.type).startsWith('image/')) {
      say('Chỉ gửi kèm được ảnh (PNG, JPG…).');
      draw();
      return;
    }
    busy = true;
    say('');
    drop();
    try {
      const blob = await shrink(file);
      if (!blob) {
        say('Ảnh quá lớn, chụp lại phần cần hỏi rồi gửi.');
      } else {
        current = { url: URL.createObjectURL(blob), data: await toBase64(blob), size: blob.size };
      }
    } catch {
      say('Không đọc được ảnh này. Thử chụp lại hay lưu thành PNG, JPG.');
    } finally {
      busy = false;
      draw();
    }
  }

  const imageOf = list => Array.from(list ?? []).find(file => String(file.type).startsWith('image/')) ?? null;

  // Gắn vào ô gõ: `form` (khung ô gõ, nhận kéo thả), `input` (nhận dán), `row` (hàng nút dưới ô gõ), `onChange` (đổi nút Gửi).
  function gan({ form, input, row, onChange }) {
    if (!form || !input || !row || els) return;
    notify = onChange ?? notify;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'hdt-kem';
    button.setAttribute('aria-label', 'Gửi kèm ảnh');
    button.title = 'Gửi kèm ảnh (hay dán, kéo ảnh vào ô gõ)';
    button.innerHTML = ICON;
    const file = document.createElement('input');
    file.type = 'file';
    file.accept = 'image/*';
    file.hidden = true;
    file.id = 'hdt-anh-tep';
    const strip = document.createElement('div');
    strip.className = 'hdt-anh';
    strip.hidden = true;
    const thumb = document.createElement('img');
    thumb.className = 'hdt-anh-xem';
    thumb.alt = 'Ảnh gửi kèm câu sau';
    const size = document.createElement('span');
    size.className = 'hdt-anh-co';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'hdt-anh-bo';
    remove.setAttribute('aria-label', 'Bỏ ảnh');
    remove.title = 'Bỏ ảnh';
    remove.innerHTML = CLOSE;
    const note = document.createElement('span');
    note.className = 'hdt-anh-bao';
    note.setAttribute('role', 'status');
    note.hidden = true;
    strip.append(thumb, size, remove, note);
    els = { button, file, strip, thumb, size, drop: remove, note };
    row.prepend(button, file);
    form.prepend(strip);
    button.addEventListener('click', () => file.click());
    file.addEventListener('change', () => { take(file.files?.[0]); file.value = ''; });
    remove.addEventListener('click', () => { drop(); input.focus(); });
    input.addEventListener('paste', event => {
      const image = imageOf(event.clipboardData?.files);
      if (!image) return;
      event.preventDefault();
      take(image);
    });
    form.addEventListener('dragover', event => {
      if (Array.from(event.dataTransfer?.items ?? []).some(item => item.kind === 'file')) event.preventDefault();
    });
    form.addEventListener('drop', event => {
      const image = imageOf(event.dataTransfer?.files);
      if (!image) return;
      event.preventDefault();
      take(image);
      input.focus();
    });
  }

  // Ảnh đang kèm: { loai, du_lieu } để gửi máy chủ, kèm `url` để trang vẽ ảnh nhỏ ở câu hỏi; null nếu không có.
  function lay() {
    return current ? { loai: 'image/jpeg', du_lieu: current.data, url: current.url } : null;
  }

  // Đã gửi: bỏ ảnh khỏi ô gõ nhưng giữ `url` (câu hỏi vừa gửi còn vẽ ảnh nhỏ tới khi tải lại trang).
  function daGui() { drop(false); }

  return { gan, lay, daGui, co: () => Boolean(current), dangThuNho: () => busy, bao: text => { if (els) { say(text); draw(); } } };
})();
