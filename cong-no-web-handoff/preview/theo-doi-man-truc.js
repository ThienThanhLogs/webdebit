(() => {
'use strict';
// THEO-DOI-02 (bản "khủng", 4/12/2026): nút "Màn trực" của màn Theo dõi việc: chuyển sang tab Hôm nay, nền tối, ẩn menu và nút sửa,
// phóng to chữ để treo trên màn hình lớn; xin trình duyệt toàn màn hình (bị từ chối vẫn vào màn trực). Bấm lại, Esc hay thoát toàn
// màn hình là về như cũ, kể cả chế độ Sáng/Tối/Theo máy người dùng đã chọn (không ghi đè lựa chọn đã lưu).
const button = document.getElementById('truc');
const root = document.documentElement;
let before = null;

function label(on) {
  button.innerHTML = window.Octicon(on ? 'screen-normal' : 'screen-full');
  button.append(on ? 'Thoát màn trực' : 'Màn trực');
  button.setAttribute('aria-pressed', String(on));
}

function enter() {
  before = root.dataset.nkTheme;
  root.dataset.nkTheme = 'dark';
  document.body.classList.add('td-truc');
  if (location.hash !== '#hom-nay') location.hash = '#hom-nay';
  label(true);
  root.requestFullscreen?.().catch(() => { /* trình duyệt không cho: vẫn ở màn trực trong cửa sổ */ });
}

function leave() {
  if (!document.body.classList.contains('td-truc')) return;
  document.body.classList.remove('td-truc');
  if (window.nkTheme) window.nkTheme.set(window.nkTheme.get());
  else if (before) root.dataset.nkTheme = before;
  label(false);
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
}

button.addEventListener('click', () => (document.body.classList.contains('td-truc') ? leave() : enter()));
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) leave(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !document.querySelector('dialog[open]')) leave(); });
label(false);
})();
