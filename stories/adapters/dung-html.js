/** Phần tử DOM từ chuỗi HTML (một phần tử gốc). Chữ do người xem gõ ở Controls phải qua CongNoFormat.esc trước. */
export function el(html) {
  const holder = document.createElement('template');
  holder.innerHTML = html.trim();
  return holder.content.firstElementChild;
}
