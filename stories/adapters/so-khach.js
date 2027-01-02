// ADAPTER, không phải thành phần: mở màn Sổ khách thật trong khung riêng rồi chỉ để lộ phần cần xem.
//
// Các khối của Sổ khách (thanh tháng, bảng chuyến, tổng kết tháng) do phần so-khach-v7-*-ui.js vẽ từ `ctx` của cả trang nên chưa
// gọi lẻ được. Khung chạy đúng HTML, CSS, JS đang chạy với sổ giả (.storybook/man-that.js); adapter chỉ ẩn phần còn lại bằng CSS.
// Giống web thật: hình, chữ, phím, menu, hộp hỏi. Khác web thật: dữ liệu giả, không có người khác cùng mở sổ, phiếu thu không
// phân bổ theo nợ cũ trước như máy chủ, các lệnh ghi ngoài phiếu thu, đơn giá và cột phí trả câu báo bản thử.

/** @param {{ title: string, show?: string[], ready?: string, height?: number, width?: string, data?: object, month?: string }} options
 *  `show`: các khối cần để lộ; bỏ trống là cả màn. `ready`: phần tử báo sổ đã vẽ xong. `month`: tháng mở sẵn, "yyyy-mm". */
export function soKhach({ title, show = [], ready = show[0] ?? '.trip-list', height = 420, width = '100%', data = {}, month = '' }) {
  const frame = document.createElement('iframe');
  const query = new URLSearchParams({ customer: '1', hth: JSON.stringify({ ...data, show }), ...(month ? { month } : {}) });
  frame.title = title;
  frame.className = 'sb-khung';
  frame.style.height = `${height}px`;
  frame.style.width = width;
  frame.src = `hth-man/so-khach-v7-live.html?${query}`;
  frame.dataset.ready = ready;
  return frame;
}
