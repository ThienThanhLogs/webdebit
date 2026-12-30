// Tiến trình con của cham-bai.js: nạp mã bài làm, chạy từng ca và trả kết quả. Không biết đáp án.
const [, , tep, ham] = process.argv;
let vao = "";
process.stdin.on("data", (d) => { vao += d; }).on("end", () => {
  const f = require(tep)[ham];
  const ra = JSON.parse(vao).map((thamSo) => {
    const truoc = JSON.stringify(thamSo);
    try {
      const ketQua = f(...thamSo);
      return { ra: ketQua === undefined ? null : ketQua, doiDauVao: JSON.stringify(thamSo) !== truoc };
    } catch (e) {
      return { loi: String(e && e.message) };
    }
  });
  process.stdout.write(`\n@@KET-QUA@@${JSON.stringify(ra)}\n`);
});
