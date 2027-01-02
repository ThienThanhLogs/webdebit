// Chờ màn thật trong khung sẵn sàng, cho play function.

const QUIET = 250;   // trang vẽ lại bảng muộn nhất 150 ms sau khi đổi bề ngang (so-khach-v7-ui.js)

/** Xong khi `doc` không thêm bớt phần tử nào trong QUIET ms. @param {Document} doc */
const domYen = doc => new Promise(resolve => {
  let timer = 0;
  const watch = new MutationObserver(() => wait());
  const wait = () => { clearTimeout(timer); timer = setTimeout(() => { watch.disconnect(); resolve(); }, QUIET); };
  watch.observe(doc.body, { childList: true, subtree: true });
  wait();
});

/** Chờ cả sổ vẽ xong mọi lượt: bấm trong lúc trang còn vẽ lại thì nút vừa tìm được đã bị thay.
 *  @param {HTMLElement} canvasElement @returns {Promise<Document>} document của khung. */
export async function khungXong(canvasElement) {
  const frame = canvasElement.querySelector('iframe.sb-khung');
  for (let turn = 0; turn < 200; turn += 1) {
    const doc = frame.contentDocument;
    if (doc?.readyState === 'complete' && doc.querySelector(frame.dataset.ready)) {
      await frame.contentWindow.SoKhachV7Api.idle();
      await domYen(doc);
      return doc;
    }
    await new Promise(resolve => { setTimeout(resolve, 50); });
  }
  throw Error(`Sổ giả chưa vẽ xong ${frame.dataset.ready} sau 10 giây.`);
}
