// Chặn dữ liệu nhạy cảm lọt vào phần được đưa lên Git. Chỉ bắt được mẫu quen; tên người và tên khách
// không có mẫu nên người ghi vẫn phải tự lọc.
const MAU = [
  { ten: "khóa hoặc mật khẩu", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk|ghp|gho|xox[bp]|AKIA)[-_A-Za-z0-9]{16,}|\b(?:password|mật khẩu|api[_-]?key|secret|token)\s*[:=]\s*["']?[^\s"']{8,}/i },
  { ten: "email", re: /\b[\w.+-]+@[\w-]+\.[a-z]{2,}\b/i },
  { ten: "số điện thoại", re: /(?<!\d)(?:\+84|0)\d{9}(?!\d)/ },
  { ten: "số container", re: /\b[A-Z]{4}\s?\d{7}\b/ },
  { ten: "số tiền từ bảy chữ số", re: /(?<![\d.])\d{1,3}(?:[.,]\d{3}){2,}(?![\d.])/ },
];

function timNhayCam(text) {
  const loi = [];
  text.split(/\r?\n/).forEach((dong, i) => {
    // Không in lại chuỗi bắt được, để báo lỗi không thành chỗ rò rỉ thứ hai.
    for (const mau of MAU) if (mau.re.test(dong)) loi.push({ dong: i + 1, ten: mau.ten });
  });
  return loi;
}

module.exports = { timNhayCam };
