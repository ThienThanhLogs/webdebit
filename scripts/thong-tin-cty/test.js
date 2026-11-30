// Apps Script của Sheet cầu Thông tin cty (scripts/thong-tin-cty/Code.gs): bỏ chữ gạch ngang, ghi ba tab WEB. Dữ liệu giả.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const run = (text, struck) => ({ getText: () => text, getTextStyle: () => ({ isStrikethrough: () => struck }) });
const richOf = (...runs) => ({ getRuns: () => runs, getText: () => runs.map(item => item.getText()).join('') });

// cells: mảng dòng; mỗi ô là chuỗi, {gach: chữ} (gạch cả ô) hoặc {doan: [[chữ, gạch], …]}.
function sourceTab(name, cells) {
  const text = cell => (typeof cell === 'string' ? cell : cell.gach ?? cell.doan.map(part => part[0]).join(''));
  const grid = cells.map(row => [...row, ...Array(5 - row.length).fill('')]);
  return {
    getName: () => name,
    getLastRow: () => grid.length,
    getRange: (row, column, rows, columns) => {
      const part = grid.slice(0, rows).map(line => line.slice(0, columns));
      return {
        getDisplayValues: () => part.map(line => line.map(text)),
        getFontLines: () => part.map(line => line.map(cell => (cell.gach === undefined ? 'none' : 'line-through'))),
        getRichTextValues: () => part.map(line => line.map(cell => (cell.doan ? richOf(...cell.doan.map(p => run(...p))) : null))),
      };
    },
  };
}

function world({ formula = '=IMPORTRANGE("ma-sheet-goc-gia", "\'THÔNG TIN CTY\'!A1:AA")', source } = {}) {
  const written = {};
  const log = [];
  const target = name => ({
    getName: () => name,
    getMaxRows: () => 1,
    insertRowsAfter: () => log.push(`them dong ${name}`),
    clearContents: () => { written[name] = null; log.push(`xoa ${name}`); },
    getRange: () => {
      const range = {
        setNumberFormat: format => { assert.equal(format, '@'); return range; },
        setValues: values => { written[name] = values; log.push(`ghi ${name}`); },
        setValue: value => { written[name] = value; log.push(`ghi ${name}`); },
        getFormula: () => formula,
      };
      return range;
    },
  });
  const tabs = [target('THÔNG TIN CTY'.normalize('NFD'))];
  const bridge = {
    getSheets: () => tabs,
    getSheetByName: name => tabs.find(tab => tab.getName() === name) ?? null,
    insertSheet: name => { const tab = target(name); tabs.push(tab); return tab; },
  };
  const triggers = [];
  const opened = [];
  const context = {
    SpreadsheetApp: {
      getActive: () => bridge,
      openById: id => { opened.push(id); return { getSheets: () => source }; },
      openByUrl: url => { opened.push(url); return { getSheets: () => source }; },
    },
    ScriptApp: {
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: item => triggers.splice(triggers.indexOf(item), 1),
      newTrigger: handler => ({ timeBased: () => ({ everyMinutes: minutes => ({
        create: () => triggers.push({ getHandlerFunction: () => handler, minutes }),
      }) }) }),
    },
    Date, Error, String,
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8'), context);
  return { context, written, log, triggers, opened };
}

const SOURCE = () => [
  sourceTab('THÔNG TIN CTY', [
    ['', '', 'SHIPPER', 'THONG TIN XUAT HOA DON'],
    ['', '', { gach: 'THU CU CO' }, { gach: 'CONG TY CU' }],
    ['', '', { doan: [['DIA CHI CU ', true], ['DIA CHI MOI', false]] }, '000123'],
  ]),
  sourceTab('TÀI KHOẢN USD', [['', 'KHOI', 'ACCOUNT NUMBER', '-0001'], ['', '', 'SWIFT', { gach: 'GIAVNVX' }]]),
];

test('Sheet cầu: bỏ chữ gạch cả ô và gạch một phần, giữ nguyên số dòng, ghi mốc giờ sau cùng', () => {
  const { context, written, log, opened } = world({ source: SOURCE() });
  context.dongBo();
  assert.deepEqual(opened, ['ma-sheet-goc-gia']);
  const plain = value => JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(written['WEB THÔNG TIN CTY']), [
    ['', '', 'SHIPPER', 'THONG TIN XUAT HOA DON', ''],
    ['', '', '', '', ''],
    ['', '', 'DIA CHI MOI', '000123', ''],
  ]);
  assert.deepEqual(plain(written['WEB TÀI KHOẢN USD']), [['', 'KHOI', 'ACCOUNT NUMBER', '-0001'], ['', '', 'SWIFT', '']]);
  assert.match(written['WEB ĐỒNG BỘ'], /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);
  assert.equal(log.at(-1), 'ghi WEB ĐỒNG BỘ');
});

test('Sheet cầu: đọc Sheet gốc lỗi hoặc mất công thức IMPORTRANGE thì không ghi gì', () => {
  const missing = world({ source: SOURCE().slice(0, 1) });
  assert.throws(() => missing.context.dongBo(), /TÀI KHOẢN USD/);
  assert.deepEqual(missing.log, []);
  const noFormula = world({ formula: '', source: SOURCE() });
  assert.throws(() => noFormula.context.dongBo(), /IMPORTRANGE/);
  assert.deepEqual(noFormula.log, []);
});

test('Sheet cầu: caiDat chạy lại vẫn chỉ một lịch 15 phút', () => {
  const { context, triggers } = world({ source: SOURCE() });
  context.caiDat();
  context.caiDat();
  assert.deepEqual(triggers.map(item => [item.getHandlerFunction(), item.minutes]), [['dongBo', 15]]);
});
