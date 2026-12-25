// Hàng chờ lượt test trên một máy (LUOT-TEST-01): nhiều phiên cùng chạy test thì thay nhau, không cùng lấp đầy máy.
// Hàng chờ không làm test nhanh hơn (lượt nhiều file còn chậm hơn); nó giữ cho việc khác trên máy không bị giật.
//
// Hai làn riêng, để lượt dài không chặn lượt ngắn:
//   trinh-duyet  mỗi file test trình duyệt giữ một chỗ (preview/shared-browser.js tự xin, gọi kiểu gì cũng qua đây)
//   ca-bo        mỗi lượt chạy cả bộ unittest Python hay bộ test JS không trình duyệt (check.js, run-tests.js)
//
// Một chỗ là một named pipe (Windows) hay abstract socket (Linux) mà tiến trình đang mở. Hệ điều hành tự đóng nó khi
// tiến trình chết, kể cả bị kill, nên không có file khóa nào bị bỏ lại làm cả máy chờ mãi.
//
// Hàng chờ chỉ để máy đỡ quá tải, không phải cổng kiểm: chờ quá MAX_WAIT_MS hay hệ điều hành báo lỗi lạ thì cứ chạy,
// không bao giờ làm test đỏ. Trên GitHub (`CI`) mỗi máy chỉ có một lượt nên không xếp hàng.

const net = require("node:net");

// Đo 25/12/2026 trên PC 6 nhân 12 luồng: 4 trình duyệt test cùng chạy thì CPU 83%, 5 cái thì 100%. Bộ unittest đủ chỉ dùng
// khoảng nửa luồng nhưng dài 4 phút, nên đi làn riêng. Số đo khi có và không có hàng chờ: docs/decisions/luot-test-01.md.
const LANES = { "trinh-duyet": 4, "ca-bo": 2 };
const MAX_WAIT_MS = 10 * 60 * 1000;
const FIRST_NOTE_MS = 3000;
const NOTE_EVERY_MS = 60 * 1000;

// Có biến này là tiến trình cha đã giữ chỗ (tiến trình con thừa hưởng): xin thêm thì cha con có thể chờ nhau mãi.
// Tự đặt biến này trước lệnh là chạy ngay, không xếp hàng.
const HELD = "WEBDEBIT_CO_LUOT";

function address(name, platform = process.platform) {
  if (platform === "win32") return `\\\\.\\pipe\\webdebit-luot-test-${name}`;
  if (platform === "linux") return `\0webdebit-luot-test-${name}`;
  return null; // máy khác: file socket không tự mất khi tiến trình chết, nên không xếp hàng
}

// Giữ một chỗ: trả server đang mở, hoặc null khi tiến trình khác đang giữ.
function hold(path) {
  return new Promise((resolve, reject) => {
    const server = net.createServer((socket) => socket.destroy());
    server.once("error", (error) => (error.code === "EADDRINUSE" ? resolve(null) : reject(error)));
    server.listen(path, () => resolve(server.unref()));
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Chờ tới lượt trong một làn, trả hàm trả chỗ. `options` chỉ để test: số chỗ, tên làn riêng, thời gian ngắn.
async function takeTurn(lane, options = {}) {
  const { places = LANES[lane], env = process.env, maxWaitMs = MAX_WAIT_MS, firstNoteMs = FIRST_NOTE_MS, say = console.error } = options;
  if (!places) throw new Error(`không có làn "${lane}"; các làn: ${Object.keys(LANES).join(", ")}`);
  if (env.CI || env[HELD] || !address(lane)) return () => {};

  const start = Date.now();
  let nextNote = firstNoteMs;
  for (;;) {
    for (let i = 0; i < places; i++) {
      let server;
      try {
        server = await hold(address(`${lane}-${i}`));
      } catch (error) {
        say(`Hàng chờ test (${lane}) không dùng được: ${error.message}. Chạy luôn.`);
        return () => {};
      }
      if (!server) continue;
      env[HELD] = lane;
      return () => {
        delete env[HELD];
        server.close();
      };
    }
    const waited = Date.now() - start;
    if (waited >= maxWaitMs) {
      say(`Chờ lượt test (${lane}) đã ${Math.round(waited / 1000)} giây, chạy luôn.`);
      return () => {};
    }
    if (waited >= nextNote) {
      say(`Chờ lượt test (${lane}): ${places} lượt khác đang chạy trên máy này, đã chờ ${Math.round(waited / 1000)} giây.`);
      nextNote = waited + NOTE_EVERY_MS;
    }
    // Lệch nhịp để nhiều tiến trình chờ không cùng hỏi một lúc.
    await sleep(200 + Math.random() * 200);
  }
}

module.exports = { HELD, LANES, MAX_WAIT_MS, address, takeTurn };
