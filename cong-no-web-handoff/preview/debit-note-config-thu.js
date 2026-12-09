// Cấu hình debit note cho test: bản mặc định của repo (thông tin công ty để trống, giá trị thật nằm trong file cấu hình
// riêng trên máy chủ, WEBDEBIT_DEBIT_NOTE_CONFIG) cộng một công ty giả để kiểm phần đầu trang và chân trang.
'use strict';
const fs = require('fs');
const path = require('path');

const base = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'web', 'debit-note-config.default.json'), 'utf8'));
const COMPANY_THU = { name: 'DEMO LOGISTICS CO.,LTD', address: '1 Demo Street, Demo Ward, Ho Chi Minh City, Vietnam', email: 'billing@example.test' };

module.exports = { ...base, company: { ...base.company, ...COMPANY_THU } };
