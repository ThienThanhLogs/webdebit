(() => {
'use strict';
// THEO-DOI-01 mục 9: lớp giả cho bản bấm thử. `ban-thu.js` chèn file này và file dữ liệu giả của trang trước mọi script của
// trang thật, nên giao diện thật chạy y nguyên mà không ra mạng:
// - fetch tới /api/ trả từ các đường dữ liệu giả khai bằng BanThu.on(method, path, fn); đường chưa khai trả 503 có câu báo;
// - EventSource (ai đang xem) và sendBeacon là bản câm; localStorage/sessionStorage là bộ nhớ trong RAM (bản thử chạy ở
//   nguồn mờ của hộp cát, bộ nhớ thật của trình duyệt bị chặn);
// - link sang trang khác không đi đâu, chỉ báo "Bản thử chỉ có trang này";
// - nhãn nổi góc dưới bên phải "Bản thử · dữ liệu giả" để không ai nhầm với sổ thật.
const routes = [];
const LABEL = 'Bản thử · dữ liệu giả';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: key => (data.has(String(key)) ? data.get(String(key)) : null),
    setItem: (key, value) => { data.set(String(key), String(value)); },
    removeItem: key => { data.delete(String(key)); },
    clear: () => { data.clear(); },
    key: index => [...data.keys()][index] ?? null,
    get length() { return data.size; },
  };
}
// Khung Browser của app Claude để trắng một khung nhúng vừa tự đổi địa chỉ, nên trong khung (trang xem trực tiếp) thì địa chỉ đứng yên.
if (window.parent !== window) for (const name of ['replaceState', 'pushState']) history[name] = () => {};

for (const name of ['localStorage', 'sessionStorage']) {
  try {
    Object.defineProperty(window, name, { value: memoryStorage(), configurable: true });
  } catch (_) {
    // Trình duyệt không cho thay: trang thật đã bọc try/catch khi dùng bộ nhớ.
  }
}

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });

// Bản thử còn được mở thẳng từ ổ đĩa hay trong khung xem file: ở file:// trình duyệt Windows đổi "/api/x" thành "/C:/api/x", ở about:srcdoc
// thì không có địa chỉ gốc để ghép. Đường dẫn vì vậy ghép vào một địa chỉ cố định và bỏ ký tự ổ đĩa.
const BASE = /^https?:$/.test(location.protocol) ? location.href : 'https://ban-thu.invalid/';
window.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url, BASE);
  const path = url.pathname.replace(/^\/[A-Za-z]:(?=\/)/, '');
  const method = String(init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
  let body = init.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (_) {
      // Không phải JSON: đưa nguyên chữ cho đường dữ liệu giả.
    }
  }
  const route = routes.find(r => r.method === method && r.path === path);
  if (!route) return json(503, { error: 'BAN_THU', message: 'Bản thử không có dữ liệu cho mục này.' });
  try {
    const out = await route.fn(body, url.searchParams);
    return out instanceof Response ? out : json(200, out);
  } catch (error) {
    return json(error.status || 422, { error: error.code || 'BAN_THU', message: error.message });
  }
};

window.EventSource = class {
  constructor(url) { this.url = String(url); this.readyState = 1; }
  addEventListener() { /* bản thử không có ai đang xem */ }
  removeEventListener() { /* như trên */ }
  close() { this.readyState = 2; }
};
try {
  Object.defineProperty(navigator, 'sendBeacon', { value: () => true, configurable: true });
} catch (_) {
  // Không thay được thì sendBeacon thật bị CSP connect-src chặn, trang không cần kết quả.
}

let tag = null, timer = 0;
function say(text) {
  if (!tag) return;
  tag.textContent = text;
  clearTimeout(timer);
  if (text !== LABEL) timer = setTimeout(() => say(LABEL), 2500);
}
document.addEventListener('DOMContentLoaded', () => {
  tag = document.createElement('div');
  tag.setAttribute('role', 'status');
  tag.dataset.banThu = '';
  Object.assign(tag.style, { position: 'fixed', right: '12px', bottom: '12px', zIndex: '2147483647', padding: '4px 12px',
    borderRadius: '999px', background: 'var(--nav, #1f2a37)', color: '#fff', font: '600 13px/20px system-ui, sans-serif',
    pointerEvents: 'none' });
  document.body.append(tag);
  say(LABEL);
});
document.addEventListener('click', event => {
  const link = event.target.closest?.('a[href]');
  const href = link?.getAttribute('href') || '';
  if (!link || event.defaultPrevented || href.startsWith('#') || href.startsWith('blob:') || href.startsWith('data:')) return;
  event.preventDefault();
  say('Bản thử chỉ có trang này.');
});

window.BanThu = {
  on(method, path, fn) { routes.push({ method: method.toUpperCase(), path, fn }); },
  fail(status, code, message) { return Object.assign(new Error(message), { status, code }); },
};
})();
