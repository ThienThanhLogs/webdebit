// THONG-TIN-CTY-01: Apps Script của Sheet cầu "Thông tin cty – cho web", chạy bằng tài khoản người có quyền xem Sheet gốc
// (specs/v7-thong-tin-cty.md). Trên Sheet gốc, chữ gạch ngang là "không dùng nữa", mà IMPORTRANGE chỉ chép chữ. Script đọc
// Sheet gốc (chỉ đọc), bỏ chữ gạch ngang, giữ nguyên số dòng, rồi ghi ba tab WEB cho job v7_company_info_snapshot.py.
// Cài: dán file này vào Apps Script của Sheet cầu, chạy hàm caiDat một lần. Mã Sheet gốc lấy từ công thức IMPORTRANGE đang
// có ở tab cầu, nên không ghi trong mã.
const NGUON = [
  { cau: 'THÔNG TIN CTY', dich: 'WEB THÔNG TIN CTY', cot: 5 },
  { cau: 'TÀI KHOẢN USD', dich: 'WEB TÀI KHOẢN USD', cot: 4 },
];
const TAB_MOC = 'WEB ĐỒNG BỘ';
const PHUT = 15;

function timTab(file, ten) {
  const khoa = text => String(text).normalize('NFC').trim().toUpperCase();
  const tab = file.getSheets().find(item => khoa(item.getName()) === khoa(ten));
  if (!tab) throw new Error('Không thấy tab ' + ten);
  return tab;
}

function moSheetGoc(tabCau) {
  const match = tabCau.getRange('A1').getFormula().match(/IMPORTRANGE\(\s*"([^"]+)"/i);
  if (!match) throw new Error('Ô A1 của tab cầu không còn công thức IMPORTRANGE');
  return match[1].indexOf('http') === 0 ? SpreadsheetApp.openByUrl(match[1]) : SpreadsheetApp.openById(match[1]);
}

// Chữ còn dùng của một ô. Ô gạch một phần thì chỉ bỏ đoạn gạch.
function boChuGach(text, line, rich) {
  if (!text) return '';
  const caO = line === 'line-through';
  const runs = rich ? rich.getRuns() : [];
  if (runs.length < 2 || rich.getText() !== text) return caO ? '' : text;
  return runs.filter(run => {
    const gach = run.getTextStyle().isStrikethrough();
    return !(gach === null ? caO : gach);
  }).map(run => run.getText()).join('').trim();
}

function docBoGach(tab, soCot) {
  const range = tab.getRange(1, 1, tab.getLastRow(), soCot);
  const text = range.getDisplayValues();
  const lines = range.getFontLines();
  const rich = range.getRichTextValues();
  return text.map((row, r) => row.map((value, c) => boChuGach(value, lines[r][c], rich[r][c])));
}

function dongBo() {
  const cau = SpreadsheetApp.getActive();
  const goc = moSheetGoc(timTab(cau, NGUON[0].cau));
  // Đọc xong cả hai tab mới ghi: lỗi đọc giữa chừng không để lại bản nửa vời, mốc giờ cũ giữ nguyên.
  const ban = NGUON.map(nguon => ({ dich: nguon.dich, values: docBoGach(timTab(goc, nguon.cau), nguon.cot) }));
  ban.forEach(({ dich, values }) => {
    const tab = cau.getSheetByName(dich) || cau.insertSheet(dich);
    tab.clearContents();
    if (tab.getMaxRows() < values.length) tab.insertRowsAfter(tab.getMaxRows(), values.length - tab.getMaxRows());
    // Định dạng chữ trơn trước khi ghi: số tài khoản giữ số 0 đầu, dòng bắt đầu bằng "-" hay "+" không thành công thức.
    tab.getRange(1, 1, values.length, values[0].length).setNumberFormat('@').setValues(values);
  });
  const moc = cau.getSheetByName(TAB_MOC) || cau.insertSheet(TAB_MOC);
  moc.getRange('A1').setNumberFormat('@').setValue(new Date().toISOString());
}

function caiDat() {
  ScriptApp.getProjectTriggers().filter(item => item.getHandlerFunction() === 'dongBo')
    .forEach(item => ScriptApp.deleteTrigger(item));
  ScriptApp.newTrigger('dongBo').timeBased().everyMinutes(PHUT).create();
  dongBo();
}
