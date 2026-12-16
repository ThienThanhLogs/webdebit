/* Vẽ mã QR ngay trên trang (WECHAT-BOT-01 mục 8): mã nối WeChat là thứ ai quét cũng dùng được, nên không gửi chữ của nó cho web
 * vẽ QR bên ngoài. Theo ISO/IEC 18004, chỉ phần trang cần: chữ ASCII (chế độ byte), mức sửa lỗi M, phiên bản 1 đến 16 (tối đa 450
 * ký tự; bộ não chặn ở 400).
 *
 *   QrWeb.matrix(text)        → mảng hàng, mỗi hàng là mảng true (ô đen) / false
 *   QrWeb.matrix(text, mask)  → như trên với kiểu phủ 0–7 cho trước (test so từng ô với thư viện khác)
 *   QrWeb.path(rows)          → thuộc tính d của <path> cho các ô đen, mỗi ô một đơn vị */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QrWeb = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  // Mức M, theo phiên bản 1–16: số byte sửa lỗi mỗi khối, số khối.
  const EC_BYTES = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28];
  const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10];
  const MASKS = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2,
    (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];

  // Số ô chứa dữ liệu (cả phần sửa lỗi) của một phiên bản, tính bằng byte.
  function totalBytes(version) {
    let cells = (16 * version + 128) * version + 64;
    if (version >= 2) {
      const marks = Math.floor(version / 7) + 2;
      cells -= (25 * marks - 10) * marks - 55;
      if (version >= 7) cells -= 36;
    }
    return cells >> 3;
  }
  const dataBytes = version => totalBytes(version) - EC_BYTES[version - 1] * BLOCKS[version - 1];

  // Nhân trong trường GF(2^8) với đa thức 0x11D.
  function multiply(a, b) {
    let out = 0;
    for (let bit = 7; bit >= 0; bit -= 1) out = ((out << 1) ^ ((out >>> 7) * 0x11d)) ^ (((b >>> bit) & 1) * a);
    return out;
  }
  function generator(degree) {
    const out = Array(degree).fill(0);
    out[degree - 1] = 1;
    let power = 1;
    for (let turn = 0; turn < degree; turn += 1) {
      for (let at = 0; at < degree; at += 1) out[at] = multiply(out[at], power) ^ (out[at + 1] ?? 0);
      power = multiply(power, 2);
    }
    return out;
  }
  function remainder(data, divisor) {
    const out = divisor.map(() => 0);
    for (const byte of data) {
      const factor = byte ^ out.shift();
      out.push(0);
      divisor.forEach((value, at) => { out[at] ^= multiply(value, factor); });
    }
    return out;
  }

  // Chữ → byte dữ liệu có đệm → chia khối, thêm phần sửa lỗi, xếp xen kẽ.
  function codewords(text, version) {
    const size = dataBytes(version);
    const bits = [];
    const put = (value, length) => { for (let bit = length - 1; bit >= 0; bit -= 1) bits.push((value >>> bit) & 1); };
    put(4, 4);
    put(text.length, version < 10 ? 8 : 16);
    for (const letter of text) put(letter.charCodeAt(0), 8);
    put(0, Math.min(4, size * 8 - bits.length));
    put(0, (8 - bits.length % 8) % 8);
    const data = [];
    for (let at = 0; at < bits.length; at += 8) data.push(parseInt(bits.slice(at, at + 8).join(''), 2));
    for (let pad = 0xec; data.length < size; pad ^= 0xec ^ 0x11) data.push(pad);

    const count = BLOCKS[version - 1], divisor = generator(EC_BYTES[version - 1]);
    const short = Math.floor(size / count), longFrom = count - size % count;   // các khối cuối dài hơn một byte
    const blocks = [];
    for (let index = 0, at = 0; index < count; index += 1) {
      const part = data.slice(at, at += short + (index >= longFrom ? 1 : 0));
      blocks.push({ part, check: remainder(part, divisor) });
    }
    const out = [];
    for (let at = 0; at <= short; at += 1) for (const { part } of blocks) if (at < part.length) out.push(part[at]);
    for (let at = 0; at < divisor.length; at += 1) for (const { check } of blocks) out.push(check[at]);
    return out;
  }

  // Tâm các hình vuông căn chỉnh trên mỗi trục.
  function alignment(version) {
    if (version === 1) return [];
    const count = Math.floor(version / 7) + 2;
    const step = Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
    const out = [6];
    for (let at = version * 4 + 10; out.length < count; at -= step) out.splice(1, 0, at);
    return out;
  }

  function checkBits(value, length, poly) {
    let rest = value;
    for (let turn = 0; turn < length; turn += 1) rest = (rest << 1) ^ ((rest >>> (length - 1)) * poly);
    return (value << length) | rest;
  }

  // Phần cố định (ba góc, đường gạch, ô căn chỉnh, phiên bản, kiểu phủ). `fixed` đánh dấu ô không chứa dữ liệu.
  function frame(version, mask) {
    const size = version * 4 + 17;
    const rows = Array.from({ length: size }, () => Array(size).fill(false));
    const fixed = Array.from({ length: size }, () => Array(size).fill(false));
    const set = (row, col, dark) => { rows[row][col] = Boolean(dark); fixed[row][col] = true; };
    for (let at = 0; at < size; at += 1) { set(6, at, at % 2 === 0); set(at, 6, at % 2 === 0); }
    for (const [top, left] of [[3, 3], [3, size - 4], [size - 4, 3]]) {
      for (let dr = -4; dr <= 4; dr += 1) for (let dc = -4; dc <= 4; dc += 1) {
        const ring = Math.max(Math.abs(dr), Math.abs(dc)), row = top + dr, col = left + dc;
        if (row >= 0 && row < size && col >= 0 && col < size) set(row, col, ring !== 2 && ring !== 4);
      }
    }
    const marks = alignment(version), last = marks.length - 1;
    marks.forEach((row, i) => marks.forEach((col, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dr = -2; dr <= 2; dr += 1) for (let dc = -2; dc <= 2; dc += 1) set(row + dr, col + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }));
    const format = checkBits(mask, 10, 0x537) ^ 0x5412;   // mức M là 00 nên năm bit chỉ còn kiểu phủ
    const bit = (value, at) => (value >>> at) & 1;
    for (let at = 0; at < 6; at += 1) set(at, 8, bit(format, at));
    set(7, 8, bit(format, 6));
    set(8, 8, bit(format, 7));
    set(8, 7, bit(format, 8));
    for (let at = 9; at < 15; at += 1) set(8, 14 - at, bit(format, at));
    for (let at = 0; at < 8; at += 1) set(8, size - 1 - at, bit(format, at));
    for (let at = 8; at < 15; at += 1) set(size - 15 + at, 8, bit(format, at));
    set(size - 8, 8, true);
    if (version >= 7) {
      const tag = checkBits(version, 12, 0x1f25);
      for (let at = 0; at < 18; at += 1) {
        const near = size - 11 + at % 3, far = Math.floor(at / 3);
        set(far, near, bit(tag, at));
        set(near, far, bit(tag, at));
      }
    }
    return { rows, fixed, size };
  }

  // Dữ liệu đi theo cặp cột từ phải sang, lên rồi xuống, bỏ cột gạch 6; ô dữ liệu đảo màu theo kiểu phủ.
  function draw(bytes, version, mask) {
    const { rows, fixed, size } = frame(version, mask);
    let at = 0;
    for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
      if (right === 6) right = 5;
      for (let turn = 0; turn < size; turn += 1) {
        const row = up ? size - 1 - turn : turn;
        for (const col of [right, right - 1]) {
          if (fixed[row][col]) continue;
          const dark = at < bytes.length * 8 && (bytes[at >> 3] >>> (7 - at % 8)) & 1;
          rows[row][col] = Boolean(dark) !== (MASKS[mask](row, col) === 0);
          at += 1;
        }
      }
    }
    return rows;
  }

  // Điểm phạt theo chuẩn: kiểu phủ ít điểm nhất là kiểu máy quét đọc dễ nhất.
  function penalty(rows) {
    const size = rows.length;
    let score = 0;
    for (const lines of [rows, rows.map((_, col) => rows.map(row => row[col]))]) {
      for (const line of lines) {
        const text = line.map(Number).join('');
        for (const run of text.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
        score += 40 * (text.match(/(?=10111010000|00001011101)/g) ?? []).length;
      }
    }
    for (let row = 1; row < size; row += 1) for (let col = 1; col < size; col += 1) {
      const dark = rows[row][col];
      if (rows[row - 1][col] === dark && rows[row][col - 1] === dark && rows[row - 1][col - 1] === dark) score += 3;
    }
    const share = rows.flat().filter(Boolean).length * 100 / (size * size);
    return score + 10 * Math.floor(Math.abs(share - 50) / 5);
  }

  function matrix(text, mask) {
    if (!/^[!-~]+$/.test(text)) throw Error('Chữ của mã QR không hợp lệ.');
    let version = 1;
    while (version <= EC_BYTES.length && text.length + (version < 10 ? 2 : 3) > dataBytes(version)) version += 1;
    if (version > EC_BYTES.length) throw Error('Chữ của mã QR quá dài.');
    const bytes = codewords(text, version);
    if (mask !== undefined) return draw(bytes, version, mask);
    const tries = MASKS.map((_, index) => draw(bytes, version, index));
    const scores = tries.map(penalty);
    return tries[scores.indexOf(Math.min(...scores))];
  }

  const path = rows => rows.map((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('');

  return { matrix, path };
});
