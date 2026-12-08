// Opening a Zalo Web conversation, shared by group.js (insurance group) and booking-reader.js (booking group).
// Zalo Web on hao shows one conversation at a time; its rows are .conv-item elements, or search results once a name
// was typed in the search box (the left list then holds only those results).
globalThis.insuranceConversation = (() => {
  const visible = node => node.getClientRects().length > 0;
  const norm = text => String(text ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const rowTitle = row => norm(row?.querySelector('.conv-item-title__name')?.textContent);

  // The conversation's row: the bound element when deployment set one, else a listed row or search result titled so.
  function findRow(name, elementId) {
    const bound = elementId && document.getElementById(elementId);
    if (bound) return bound;
    const wanted = norm(name);
    const listed = [...document.querySelectorAll('.conv-item')].find(n => visible(n) && rowTitle(n) === wanted);
    if (listed) return listed;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode.parentElement;
      if (norm(walker.currentNode.data) === wanted && visible(node)) {
        const row = node.closest('[class*="conv-item"],[class*="search-result"],[class*="contact-item"]');
        if (row) return row;
      }
    }
    return null;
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
  // rows listed, rows selected, selected rows that are this conversation's, its bound row present, its name typed.
  function state(name, elementId) {
    const selected = [...document.querySelectorAll('.conv-item.selected')];
    const search = searchBox();
    return {
      rows: document.querySelectorAll('.conv-item').length,
      selected: selected.length,
      mine: selected.filter(row => (elementId ? row.id === elementId : rowTitle(row) === norm(name))).length,
      bound: !!(elementId && document.getElementById(elementId)),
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
