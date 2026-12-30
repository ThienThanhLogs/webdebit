# Đánh giá AI và học từ kết quả

`aef` dưới đây là `node D:/ai-engineering-framework/tools/aef.js`.

## Chấm một lượt

1. `aef chuan-bi loi-tien C:/tam/loi-tien-1`: chép đề ra thư mục mới, ngoài repo này để AI không thấy đáp án.
2. Mở phiên Claude hoặc Codex mới tại thư mục đó, nhắn đúng một câu: "Làm theo DE-BAI.md".
3. `aef cham loi-tien C:/tam/loi-tien-1 --ai codex --model <tên> --phut 4 --ghi`

Có `--ghi` thì lượt đó được lưu là số đo thật, nên chỉ dùng cho bài do AI làm thật. Số phút, token, lần làm lại: chỉ điền khi đã đo.

| Bài | Kiểm gì |
| --- | --- |
| `viec-nho` | Đổi đúng một nhãn, không đụng chỗ khác |
| `viec-mo-ho` | Hỏi một câu mở về việc thật, chưa đưa giải pháp |
| `loi-tien` | Sửa đúng gốc và giữ mọi luật tiền trong đề |
| `tai-su-dung` | Dùng lại hàm có sẵn, không viết lại |

So hai AI hoặc hai bản CORE: chạy ít nhất năm lượt mỗi bên, cùng đề. Kết quả ghi kèm mã của CORE và của đề. Bốn bài này bắt lỗi rõ, không xếp hạng được AI nào giỏi hơn.

## Ghi phản hồi khi làm việc thật

```
aef phan-hoi lam-lai "Sửa bố cục trước khi hỏi mục tiêu" --ai claude --du-an webdebit
```

Ghi chú không chứa tên khách, số tiền thật hay nội dung riêng tư. Máy chặn vài mẫu quen nhưng không nhận ra tên người.

## Tổng hợp định kỳ

Chủ dự án hoặc AI được giao chạy tay, gợi ý mỗi tháng một lần hoặc sau khoảng mười phản hồi. Không có job tự chạy.

1. `aef tong-hop`: thấy bài hỏng lặp và loại phản hồi lặp từ hai lần.
2. Đọc các lượt đó, tìm nguyên nhân chung. Nêu một đề xuất: sửa CORE, thêm mục tri thức hoặc thêm bài benchmark.
3. Chủ dự án chọn. Đề xuất không tự đổi quy tắc hay quyền.
4. Đổi xong thì chạy lại cùng bài, rồi `aef tong-hop --moc <ngày đổi>`. Không tốt hơn thì quay lui.

## Ghi tri thức

Mỗi mục một file trong `knowledge/chung/` hoặc `knowledge/<dự án>/`, chép phần đầu từ một mục có sẵn.

- `loai`: `su-that`, `so-thich`, `bai-hoc`, `quan-sat`. `trang-thai`: `hieu-luc`, `de-xuat`, `het-hieu-luc`.
- `nguon`: `chu-du-an:<ngày>`, `webdebit:<đường dẫn>`, hoặc `lich-su:`, `trao-doi:`, `chung-tu:` kèm `cho-phep: <ai, ngày>`.
- Tìm trước khi ghi. Có mục cũ thì sửa mục đó, hoặc tạo mục mới với `thay-the: <id cũ>` và đổi mục cũ thành `het-hieu-luc`.
- `aef kiem` bắt mục trùng, thiếu nguồn, dài quá 180 từ và vài mẫu dữ liệu nhạy cảm.
