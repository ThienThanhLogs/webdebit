// The group's name comes from group-config.js on hao; empty means not configured, so do nothing.
const group = String(globalThis.insuranceGroupName || '').trim();
const visible = node => node.getClientRects().length > 0;
const describe = node => node ? [node.tagName, node.id, String(node.className)].join(' ').slice(0, 140) : '';
const chain = node => {
  const result = [];
  for (; node && result.length < 7; node = node.parentElement) result.push(describe(node));
  return result;
};
let lastStatus = '';
let busy = false;
let stableSince = 0;
async function scan() {
  if (busy || !group) return;
  busy = true;
  try {
    const leaves = Array.from(document.querySelectorAll('span,div,strong,b')).filter(n => !n.children.length && visible(n));
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const headers = [];
    let searchButton;
    while (walker.nextNode()) {
      const n = walker.currentNode.parentElement;
      if (walker.currentNode.data.trim() === group && visible(n)) headers.push(n);
      if (walker.currentNode.data.trim() === 'Tìm kiếm' && visible(n)) searchButton = n;
    }
    const conversations = [...document.querySelectorAll('.conv-item')].filter(n =>
      visible(n) && n.querySelector('.conv-item-title__name')?.textContent.trim() === group);
    const bound = document.getElementById(globalThis.insuranceGroupElement);
    const selected = bound?.classList.contains('selected') && bound;
    if (!selected) stableSince = 0;
    else if (!stableSince) stableSince = Date.now();
    const heading = selected && Date.now() - stableSince > 8000 &&
      document.querySelectorAll('.conv-item.selected').length === 1;
    if (!heading) {
      const entry = bound || conversations[0] || headers.find(n => n.closest('[class*="conv-item"],[class*="search-result"],[class*="contact-item"]'));
      if (entry && !selected) entry.click();
      else if (!headers.length) {
        const search = document.querySelector('#contact-search-input,input[placeholder="Tìm kiếm"]');
        if (!search && searchButton) searchButton.click();
        if (search && !search.value && search instanceof HTMLInputElement) {
          search.click();
          search.focus();
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, group);
          search.dispatchEvent(new Event('input', {bubbles: true}));
        }
      }
    }
    const cards = [];
    const pdfs = heading ? [...document.querySelectorAll('.file-message__content-title')].filter(n =>
      visible(n) && /^.{1,190}\.pdf$/i.test(n.textContent.trim())) : [];
    let example = null;
    for (const label of pdfs) {
      let area = label;
      for (let depth = 0; area && depth < 7; depth++, area = area.parentElement) {
        if (area.innerText.trim().split(/\.pdf/i).length !== 2) break;
        const control = area.querySelector('[title*="Tải xuống"],[aria-label*="Tải xuống"],[class*="download" i]');
        if (!example && depth === 4) example = [chain(label), [...area.querySelectorAll('i,button,svg')].map(describe).slice(0, 12)];
        if (control && visible(control)) {
          cards.push([label,control]);
          break;
        }
      }
    }
    const status = {heading: !!heading, bound: !!bound, selected: !!selected, headers: headers.map(chain).slice(0,3), searchButton: describe(searchButton),
      inputs: [...document.querySelectorAll('input')].filter(visible).map(describe).slice(0,5),
      fileNodes: leaves.filter(n => /\.pdf$/i.test(n.textContent.trim())).slice(0,2).map(chain),
      pdfs: pdfs.length, controls: cards.length, example};
    const key = JSON.stringify(status);
    if (key !== lastStatus) {
      await chrome.runtime.sendMessage({type: 'status', value: status});
      lastStatus = key;
    }
    for (const [label,control] of cards.reverse()) {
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
