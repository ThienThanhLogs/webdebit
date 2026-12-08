// Opening a Zalo Web conversation, shared by group.js (insurance group) and booking-reader.js (booking group).
// Zalo Web on hao shows one conversation at a time; its rows are .conv-item elements, or search results once a name
// was typed in the search box (the left list then holds only those results).
globalThis.insuranceConversation = (() => {
  const visible = node => node.getClientRects().length > 0;
  const norm = text => String(text ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const rowTitle = row => norm(row?.querySelector('.conv-item-title__name')?.textContent);

  // The conversation's row, known the way isOpen() knows it: the bound element when deployment set one (search
  // results carry the same id), else a listed row or search result titled so. A row picked any other way (a row
  // titled alike under another id, a text node elsewhere) can be clicked forever without ever counting as open,
  // and the name is then never typed into the search box.
  function findRow(name, elementId) {
    if (elementId) return document.getElementById(elementId);
    const wanted = norm(name);
    return [...document.querySelectorAll('.conv-item')].find(n => visible(n) && rowTitle(n) === wanted) || null;
  }

  function searchButton() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (walker.currentNode.data.trim() === 'Tìm kiếm' && visible(walker.currentNode.parentElement)) {
        return walker.currentNode.parentElement;
      }
    }
    return null;
  }

  const searchBox = () => document.querySelector('#contact-search-input,input[placeholder="Tìm kiếm"]');

  // Where the page stands for this conversation, as counts only (group.js sends it in the extension's status):
  // rows listed, rows selected, selected rows that are this conversation's, rows titled with its name, its bound
  // row present, a search box present, its name in the box.
  function state(name, elementId) {
    const rows = [...document.querySelectorAll('.conv-item')];
    const selected = rows.filter(row => row.classList.contains('selected'));
    const search = searchBox();
    return {
      rows: rows.length,
      selected: selected.length,
      mine: selected.filter(row => (elementId ? row.id === elementId : rowTitle(row) === norm(name))).length,
      titled: rows.filter(row => rowTitle(row) === norm(name)).length,
      bound: !!(elementId && document.getElementById(elementId)),
      box: search instanceof HTMLInputElement,
      typed: search instanceof HTMLInputElement && norm(search.value) === norm(name),
    };
  }

  // True when exactly one row is selected and it is this conversation's.
  function isOpen(name, elementId) {
    const now = state(name, elementId);
    return now.selected === 1 && now.mine === 1;
  }

  const RETYPE_MS = 10000;   // search results took ~1.3 s on hao
  let typedAt = 0;

  // One step towards the conversation: click its row when it is there, otherwise type its name in the search box.
  function stepTowards(name, elementId) {
    const row = findRow(name, elementId);
    if (row) {
      if (!row.classList.contains('selected')) row.click();
      return;
    }
    const search = searchBox();
    if (!(search instanceof HTMLInputElement)) {
      searchButton()?.click();
      return;
    }
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    if (norm(search.value) === norm(name)) {
      if (Date.now() - typedAt < RETYPE_MS) return;   // results for this name are on their way
      // Still no row: the name went in while Zalo Web was loading after a restart (hao, 8/12/2026) and the box
      // does not search the same text twice. Empty it first, then type the name again.
      setValue.call(search, '');
      search.dispatchEvent(new Event('input', {bubbles: true}));
    }
    search.click();
    search.focus();
    setValue.call(search, name);
    search.dispatchEvent(new Event('input', {bubbles: true}));
    typedAt = Date.now();
  }

  async function openConversation(name, elementId, ms = 20000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(1000)) {
      if (isOpen(name, elementId)) return true;
      stepTowards(name, elementId);
    }
    return isOpen(name, elementId);
  }

  return {visible, norm, sleep, state, isOpen, stepTowards, openConversation};
})();
