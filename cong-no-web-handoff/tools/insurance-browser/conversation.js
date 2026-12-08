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

  // True when exactly one row is selected and it is this conversation's.
  function isOpen(name, elementId) {
    const rows = document.querySelectorAll('.conv-item.selected');
    if (rows.length !== 1) return false;
    return elementId ? rows[0].id === elementId : rowTitle(rows[0]) === norm(name);
  }

  // One step towards the conversation: click its row when it is there, otherwise type its name in the search box.
  function stepTowards(name, elementId) {
    const row = findRow(name, elementId);
    if (row) {
      if (!row.classList.contains('selected')) row.click();
      return;
    }
    const search = document.querySelector('#contact-search-input,input[placeholder="Tìm kiếm"]');
    if (!(search instanceof HTMLInputElement)) {
      searchButton()?.click();
      return;
    }
    if (norm(search.value) === norm(name)) return;   // results for this name are on their way
    search.click();
    search.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, name);
    search.dispatchEvent(new Event('input', {bubbles: true}));
  }

  async function openConversation(name, elementId, ms = 20000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(1000)) {
      if (isOpen(name, elementId)) return true;
      stepTowards(name, elementId);
    }
    return isOpen(name, elementId);
  }

  return {visible, norm, sleep, isOpen, stepTowards, openConversation};
})();
