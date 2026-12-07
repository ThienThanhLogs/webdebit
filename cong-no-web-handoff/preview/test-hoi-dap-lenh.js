const assert = require('node:assert/strict');
const test = require('node:test');

// Lệnh "/", chọn khách "@" (hoi-dap-lenh.js) và chép, CSV (hoi-dap-xuat.js) của trang Hỏi đáp. Dữ liệu giả.
globalThis.CongNoFormat = require('./cong-no-format.js');
const lenh = require('./hoi-dap-lenh.js');
const xuat = require('./hoi-dap-xuat.js');
const goiLai = require('./hoi-dap-goi-lai.js');
const choGui = require('./hoi-dap-cho-gui.js');

const ROWS = [
  { id: 7, name: 'KHACH BAY', commodity: 'durian', status: 'active' },
  { id: 8, name: 'Khách Bảy Hai', display_name: 'KHACH BAY HAI', status: 'inactive' },
  { id: 9, name: 'KHACH TAM', aliases: ['Chị Bảy chợ'], status: 'active' },
  { id: 10, name: 'KHACH CHIN', status: 'active' },
  { id: 'x', name: 'hỏng' },
];

test('Chọn khách @: lọc không dấu theo tên, tên hiển thị, tên khác; tên bắt đầu bằng chữ gõ lên trước, sổ ngừng xuống sau', () => {
  assert.deepEqual(lenh.matchCustomers(ROWS, 'bay').map(item => item.row.id), [7, 9, 8]);
  assert.deepEqual(lenh.matchCustomers([{ id: 1, name: 'XTAMY' }, { id: 2, name: 'KHACH TAM' }], 'tam').map(item => item.row.id), [2, 1]);
  assert.deepEqual(lenh.matchCustomers(ROWS, 'KHACH BAY').map(item => item.label), ['KHACH BAY', 'KHACH BAY HAI']);
  assert.deepEqual(lenh.matchCustomers(ROWS, 'cho').map(item => item.row.id), [9]);
  assert.deepEqual(lenh.matchCustomers(ROWS, 'khong co').length, 0);
  assert.equal(lenh.matchCustomers(ROWS, '').length, 4, 'chưa gõ gì: mọi sổ hợp lệ, tối đa 8');
  assert.equal(lenh.matchCustomers(Array.from({ length: 20 }, (_, i) => ({ id: i + 1, name: `KHACH ${i}` })), 'khach').length, 8);
});

test('Gọi lại câu đã hỏi: ghi bỏ khoảng trắng, bỏ câu trống và câu trùng câu liền trước, giữ 50 câu mới nhất', () => {
  assert.deepEqual(goiLai.them([], '  Câu một  '), ['Câu một']);
  assert.deepEqual(goiLai.them(['Câu một'], 'Câu một'), ['Câu một']);
  assert.deepEqual(goiLai.them(['Câu một', 'Câu hai'], 'Câu một'), ['Câu một', 'Câu hai', 'Câu một']);
  assert.deepEqual(goiLai.them(['Câu một', 5, ''], '   '), ['Câu một']);
  const many = Array.from({ length: 60 }, (_, i) => `Câu ${i}`);
  assert.deepEqual(goiLai.them(many, 'Câu mới').slice(-2), ['Câu 59', 'Câu mới']);
  assert.equal(goiLai.them(many, 'Câu mới').length, 50);
});

test('Gọi lại câu đã hỏi: ↑ từ ô trống ra câu mới nhất, lùi tới câu đầu thì đứng; ↓ tới câu mới hơn, quá câu mới nhất về ô trống', () => {
  assert.equal(goiLai.buoc(3, null, -1), 2);
  assert.equal(goiLai.buoc(3, 2, -1), 1);
  assert.equal(goiLai.buoc(3, 0, -1), 0);
  assert.equal(goiLai.buoc(3, 1, 1), 2);
  assert.equal(goiLai.buoc(3, 2, 1), null);
  assert.equal(goiLai.buoc(3, null, 1), null);
  assert.equal(goiLai.buoc(0, null, -1), null);
});

test('Câu chờ gửi: nối câu sau xuống dòng dưới câu trước, bỏ khoảng trắng và phần trống, cắt ở 1000 ký tự', () => {
  assert.equal(choGui.noi('', '  Câu hai  '), 'Câu hai');
  assert.equal(choGui.noi('Câu hai', 'Câu ba'), 'Câu hai\nCâu ba');
  assert.equal(choGui.noi('Câu hai', '   '), 'Câu hai');
  assert.equal(choGui.noi(null, undefined), '');
  assert.equal(choGui.noi('a'.repeat(990), 'b'.repeat(20)).length, 1000);
});

test('Câu chờ gửi: câu trả lời thường thì gửi; thôi chờ, lỗi hay chưa có câu trả lời thì về lại ô gõ', () => {
  assert.equal(choGui.sauKhiTra({ k: 'a', text: 'Còn nợ 1.000.000 đ' }), 'gui');
  assert.equal(choGui.sauKhiTra({ k: 'a', text: 'Đã thôi chờ câu này.', thoi: true }), 'tra-lai');
  assert.equal(choGui.sauKhiTra({ k: 'a', text: 'Chưa gửi được câu hỏi.', error: true }), 'tra-lai');
  assert.equal(choGui.sauKhiTra({ k: 'q', text: 'Câu một' }), 'tra-lai');
  assert.equal(choGui.sauKhiTra(undefined), 'tra-lai');
});

test('Lệnh /: lọc theo mã lệnh hay lời lệnh; câu hỏi sẵn không có chỗ khách thì gửi luôn', () => {
  assert.deepEqual(lenh.matchCommands('').map(cmd => cmd.ma), lenh.LENH.map(cmd => cmd.ma));
  assert.equal(lenh.matchCommands('tong')[0].ma, 'tong-quan');
  assert.equal(lenh.matchCommands('so sanh')[0].ma, 'so-sanh');
  assert.equal(lenh.matchCommands('chep')[0].viec, 'chep');
  assert.deepEqual(lenh.matchCommands('zzz'), []);
  for (const cmd of lenh.LENH) assert.ok(cmd.viec || cmd.cau, cmd.ma);
});

test('Chép: chữ trả lời rồi các dòng nguồn; CSV có BOM, số nguyên không chấm nhóm, ô trống để trống, chặn công thức', () => {
  assert.equal(xuat.copyText({ text: 'KHACH BAY còn nợ 12.500.000 đ.', notes: ['Sổ: KHACH BAY (mã 7)', 'Nguồn: Sổ khách'] }),
    'KHACH BAY còn nợ 12.500.000 đ.\n\nSổ: KHACH BAY (mã 7)\nNguồn: Sổ khách');
  assert.equal(xuat.copyText({ text: 'Chưa tra được.' }), 'Chưa tra được.');
  const bang = { loai: 'bang', tieu_de: 'Khách trễ', cot: [{ nhan: 'Khách', kieu: 'chu' }, { nhan: 'Nợ', kieu: 'tien' }, { nhan: 'Tỉ lệ', kieu: 'ti_le' }],
    dong: [['KHACH BAY, chợ', 12500000, '36,1'], ['=HYPERLINK("x")', null, null], ['Ghi "chú"', 0, '1,0']], con: 3 };
  assert.equal(xuat.csv(bang), '﻿Khách,Nợ,Tỉ lệ\r\n"KHACH BAY, chợ",12500000,"36,1"\r\n"\'=HYPERLINK(""x"")",,\r\n'
    + '"Ghi ""chú""",0,"1,0"\r\nCòn 3 dòng không có trong màn\r\n');
  const many = { loai: 'nhieu', khoi: [{ loai: 'the_so', o: [] }, { ...bang, tieu_de: 'A', dong: [], con: 0 }, { ...bang, tieu_de: 'B', dong: [] }] };
  assert.equal(xuat.csv(many), '﻿A\r\nKhách,Nợ,Tỉ lệ\r\n\r\nB\r\nKhách,Nợ,Tỉ lệ\r\nCòn 3 dòng không có trong màn\r\n');
  assert.equal(xuat.csv({ loai: 'the_so', o: [] }), null);
  assert.equal(xuat.csv(null), null);
  // Tên tệp theo giờ Việt Nam, không theo múi giờ máy: 17:05 UTC đã là 00:05 ngày hôm sau ở Việt Nam.
  assert.equal(xuat.stamp(new Date('2026-12-06T07:30:00Z')), '2026-12-06-1430');
  assert.equal(xuat.stamp(new Date('2026-12-06T17:05:00Z')), '2026-12-07-0005');
});
