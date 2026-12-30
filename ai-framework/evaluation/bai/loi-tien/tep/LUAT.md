# Luật phân bổ phiếu thu (đã chốt)

1. Tiền thu trừ vào tháng nợ cũ nhất trước. Tháng ghi dạng `MM/YYYY`.
2. Tháng có số nợ âm hoặc bằng 0 thì bỏ qua, không cộng vào tiền thu.
3. `no: null` nghĩa là chưa biết số nợ: bỏ qua tháng đó, không coi là 0 và không tạo dòng phân bổ.
4. Tiền còn thừa trả ở `du`. Không tạo dòng phân bổ 0 đồng.
5. Không làm đổi mảng đầu vào: màn khác đang dùng chung mảng đó.
