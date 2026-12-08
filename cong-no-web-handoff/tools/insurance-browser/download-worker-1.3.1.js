// Chromium on hao keeps running its stored copy of this worker after the file changes and the browser restarts;
// it loads a new one only when the file name and the manifest version both change (Chromium 156, 8/12/2026).
// So the name carries the version, and tests/test_zalo_insurance_browser.py pins this file's content.
const host = 'vn.webdebit.insurance';
// Chromium lets a page start one download on its own; from the second one on it waits for a person to
// press "Allow" (DownloadRequestLimiter), and nobody watches the browser on hao, so only one PDF per page
// load ever arrived. Allow Zalo Web to download several files, and report the setting in force.
const autoDownloads = chrome.contentSettings.automaticDownloads
  .set({primaryPattern: 'https://chat.zalo.me/*', setting: 'allow'})
  .then(() => chrome.contentSettings.automaticDownloads.get({primaryUrl: 'https://chat.zalo.me/'}))
  .then(value => value.setting, err => 'error: ' + String(err?.message || err));
async function notify(value) {
  try {
    return await chrome.runtime.sendNativeMessage(host, value);
  } catch (err) {
    if (value.type === 'status') {
      await chrome.downloads.download({url: 'data:application/json,' + encodeURIComponent(
        JSON.stringify({nativeError: String(err.message)})), filename: 'insurance-native-error.json', saveAs: false});
    }
    throw err;
  }
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!sender.url?.startsWith('https://chat.zalo.me/')) return;
  (async () => {
    if (msg.type === 'status') {
      return notify({type: 'status', heading: msg.value.heading, files: msg.value.pdfs, controls: msg.value.controls,
        autoDownloads: await autoDownloads, booking: msg.value.booking, open: msg.value.open});
    }
    // Texts of the booking group (booking-reader.js); the native host keeps only the container-booking pairs.
    if (msg.type === 'bookings') {
      if (!Array.isArray(msg.texts) || !msg.texts.every(text => typeof text === 'string')) return false;
      return (await notify({type: 'bookings', texts: msg.texts}))?.ok === true;
    }
    if (msg.type !== 'prepare' || !/^[^/\\]{1,190}\.pdf$/i.test(msg.name)) return false;
    const {done = {}, pending, retry = {}} = await chrome.storage.local.get(['done', 'pending', 'retry']);
    if (pending) {
      const found = await notify({type: 'ready', expected: pending.name, at: pending.at});
      if (found?.ok) {
        done[pending.key] = true;
        await chrome.storage.local.set({done});
        await chrome.storage.local.remove('pending');
      } else if (Date.now() - pending.at < 45000) return false;
      else {
        retry[pending.key] = Date.now() + 3600000;
        await chrome.storage.local.set({retry});
        await chrome.storage.local.remove('pending');
      }
    }
    if (done[msg.key] || retry[msg.key] > Date.now()) return false;
    await chrome.storage.local.set({pending: {key: msg.key, name: msg.name, at: Date.now()}});
    return true;
  })().then(reply, () => reply(false));
  return true;
});

chrome.downloads.onChanged.addListener(async change => {
  if (change.state?.current !== 'complete') return;
  const {pending, done = {}} = await chrome.storage.local.get(['pending', 'done']);
  if (!pending) return;
  const [item] = await chrome.downloads.search({id: change.id});
  if (!item || Date.parse(item.startTime) < pending.at - 1000 ||
      Date.parse(item.startTime) > pending.at + 45000) return;
  const result = await notify({type: 'pdf', expected: pending.name, path: item.filename});
  if (result?.ok) {
    await chrome.storage.local.set({done: {...done, [pending.key]: true}});
    await chrome.storage.local.remove('pending');
  }
});
