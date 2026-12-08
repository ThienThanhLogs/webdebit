// Reads the booking group for the insurance job (spec v7-bao-hiem-zalo.md, F2). Each visit opens the group, takes
// every message not read on an earlier visit (scrolling back until one read before shows up), sends the texts that
// may name a container and a booking to the native host through the worker, and returns to the insurance group.
// The pairs are cut out in insurance_native.py with the Windows job's rules; no text is stored here or on disk.
globalThis.insuranceBookingReader = (() => {
  const {sleep, openConversation} = globalThis.insuranceConversation;
  const name = String(globalThis.bookingGroupName || '').trim();
  const element = String(globalThis.bookingGroupElement || '');
  const VISIT_EVERY_MS = 15 * 60 * 1000;   // the group gets ~95 messages a day; a booking comes days before its certificate
  const SETTLED_MS = 60 * 1000;            // the insurance group stays open this long before a visit
  const STEP_MS = 2000;                    // one scroll to the top loads ~8 older messages
  const MAX_STEPS = 60;                    // ~480 messages: the busiest 30 minutes so far had 244
  const FIRST_STEPS = 30;                  // first visit ever: nothing read before to stop at
  const SEEN_LIMIT = 5000;
  const BATCH_BYTES = 12000;               // the native host takes messages under 16 KB
  let lastVisit = 0;
  let status = null;

  const due = openSince => !!name && Date.now() - lastVisit >= VISIT_EVERY_MS && Date.now() - openSince >= SETTLED_MS;

  // The message's own text: its text containers, without a quoted message it replies to.
  function messageText(message) {
    const parts = [];
    for (const box of message.querySelectorAll('.text-message__container')) {
      if (box.closest('[class*="quote" i]')) continue;
      if (!box.querySelector('[class*="quote" i]')) {
        parts.push(box.innerText);
        continue;
      }
      for (const span of box.querySelectorAll('span.text')) if (!span.closest('[class*="quote" i]')) parts.push(span.innerText);
    }
    return parts.join('\n');
  }

  // Cheap filter, wider than the native host's rules: a booking line and something shaped like a container.
  const mayHoldBooking = text => /book/i.test(text) && /[A-Z]{4}\p{Nd}{7}/u.test(text);

  function scrollBox() {
    for (let node = document.querySelector('.chat-message')?.parentElement; node; node = node.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight) return node;
    }
    return null;
  }

  // Messages on screen, without those of the conversation shown before the visit (ids in `other`).
  const messages = other => [...document.querySelectorAll('.chat-message')].filter(m => m.id && !other.has(m.id));

  // Wait until the group's messages are on screen and their number stopped changing.
  async function settle(other) {
    let count = -1;
    await sleep(3000);
    for (let i = 0; i < 15; i++, await sleep(1000)) {
      const now = messages(other).length;
      if (now && now === count) return;
      count = now;
    }
  }

  function batches(texts) {
    const result = [[]];
    let size = 0;
    for (const text of texts) {
      const bytes = new TextEncoder().encode(JSON.stringify(text)).length + 1;
      if (bytes > BATCH_BYTES) continue;
      if (size + bytes > BATCH_BYTES) {
        result.push([]);
        size = 0;
      }
      result.at(-1).push(text);
      size += bytes;
    }
    return result.filter(batch => batch.length);
  }

  async function read(report, other) {
    const {bookingSeen = []} = await chrome.storage.local.get('bookingSeen');
    const seen = new Set(bookingSeen);
    const found = new Map();   // message id -> text worth sending, '' otherwise
    const box = scrollBox();
    let reached = false;
    for (let still = 0; ;) {
      const before = found.size;
      for (const message of messages(other)) {
        if (seen.has(message.id)) reached = true;
        else if (!found.has(message.id)) {
          const text = messageText(message);
          found.set(message.id, mayHoldBooking(text) ? text : '');
        }
      }
      still = found.size === before && report.steps ? still + 1 : 0;
      if (reached || !box || still >= 3 || report.steps >= (seen.size ? MAX_STEPS : FIRST_STEPS)) break;
      box.scrollTop = 0;
      await sleep(STEP_MS);
      report.steps++;
    }
    if (box) box.scrollTop = box.scrollHeight;
    report.gap = seen.size > 0 && !reached;
    report.messages = found.size;
    const texts = [...found.values()].filter(Boolean);
    report.texts = texts.length;
    for (const batch of batches(texts)) {
      if (!await chrome.runtime.sendMessage({type: 'bookings', texts: batch})) throw new Error('not stored');
      report.sent += batch.length;
    }
    await chrome.storage.local.set({bookingSeen: bookingSeen.concat([...found.keys()]).slice(-SEEN_LIMIT)});
  }

  // Visit the booking group, then go back to `back` (the insurance group). Never throws.
  async function visit(back) {
    lastVisit = Date.now();
    const report = {at: new Date(lastVisit).toISOString(), opened: false, steps: 0, messages: 0, texts: 0, sent: 0,
      gap: false, error: ''};
    // The insurance group's messages may stay on screen for a moment after the switch: never count them as read.
    const other = new Set(messages(new Set()).map(m => m.id));
    try {
      report.opened = await openConversation(name, element);
      if (!report.opened) throw new Error('booking group not opened');
      await settle(other);
      await read(report, other);
    } catch (err) {
      report.error = String(err?.message || err).slice(0, 80);
    }
    status = report;
    await openConversation(back.name, back.element);
  }

  return {due, visit, status: () => status};
})();
