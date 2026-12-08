// Downloads the certificate PDFs of the insurance group, one per scan (download-worker-*.js checks each download),
// and every 15 minutes lets booking-reader.js visit the booking group. Group names and element ids come from
// group-config.js on hao; an empty insurance group name means not configured, so do nothing.
const {visible, state, isOpen, stepTowards} = globalThis.insuranceConversation;
const reader = globalThis.insuranceBookingReader;
const insurance = {name: String(globalThis.insuranceGroupName || '').trim(), element: String(globalThis.insuranceGroupElement || '')};
let lastStatus = '';
let busy = false;
let openSince = 0;
async function scan() {
  if (busy || !insurance.name) return;
  busy = true;
  try {
    const open = isOpen(insurance.name, insurance.element);
    if (!open) {
      openSince = 0;
      stepTowards(insurance.name, insurance.element);
    } else if (!openSince) openSince = Date.now();
    const heading = open && Date.now() - openSince > 8000;
    if (heading && reader.due(openSince)) {
      await reader.visit(insurance);
      openSince = 0;
      return;
    }
    const cards = [];
    const pdfs = heading ? [...document.querySelectorAll('.file-message__content-title')].filter(n =>
      visible(n) && /^.{1,190}\.pdf$/i.test(n.textContent.trim())) : [];
    for (const label of pdfs) {
      let area = label;
      for (let depth = 0; area && depth < 7; depth++, area = area.parentElement) {
        if (area.innerText.trim().split(/\.pdf/i).length !== 2) break;
        const control = area.querySelector('[title*="Tải xuống"],[aria-label*="Tải xuống"],[class*="download" i]');
        if (control && visible(control)) {
          cards.push([label, control]);
          break;
        }
      }
    }
    const status = {heading, pdfs: pdfs.length, controls: cards.length, booking: reader.status(),
      open: state(insurance.name, insurance.element)};
    const key = JSON.stringify(status);
    if (key !== lastStatus) {
      await chrome.runtime.sendMessage({type: 'status', value: status});
      lastStatus = key;
    }
    for (const [label, control] of cards.reverse()) {
      const name = label.getAttribute('title') || label.textContent.trim();
      const message = label.closest('[data-qid],[data-msg-id],[id^="message"]');
      const key = (message?.dataset.qid || message?.dataset.msgId || message?.id || '') + '|' + name;
      if (await chrome.runtime.sendMessage({type: 'prepare', name, key})) {
        control.click();
        break;
      }
    }
  } finally { busy = false; }
}
setInterval(scan, 5000);
