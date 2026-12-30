# AI Engineering Framework

Cách làm chung cho Claude và Codex ở mọi dự án, kèm tri thức có nguồn, kiểm kiến trúc và cách chấm AI. Quy tắc của từng dự án luôn thắng.

Cần Node 24 trở lên, không cài thêm gì. Framework không có job nền.

## Có gì

| Đường dẫn | Vai trò |
| --- | --- |
| [CORE.md](CORE.md) | Hướng dẫn chung, tối đa 350 từ. File duy nhất hai AI nạp mỗi phiên |
| [knowledge/](knowledge) | Tri thức: `chung/` cho mọi dự án (có [hồ sơ chủ dự án](knowledge/chung/ho-so-chu-du-an.md)), `<dự án>/` cho riêng dự án |
| [projects/webdebit/](projects/webdebit/README.md) | Bản đồ nguồn, đề xuất và luật kiến trúc của WebDebit |
| [docs/kiem-chung.md](docs/kiem-chung.md) | Phân tích và kiểm thay đổi quan trọng |
| [docs/danh-gia-va-hoc.md](docs/danh-gia-va-hoc.md) | Benchmark, phản hồi, tổng hợp, cách ghi tri thức |
| [evaluation/](evaluation) | Đề ở `bai/`, đáp án riêng ở `dap-an/` |
| [progress.md](progress.md) | Bằng chứng từng phase và việc còn mở |

## Lệnh

Chạy được từ mọi thư mục:

```
node D:/ai-engineering-framework/tools/aef.js --help
node D:/ai-engineering-framework/tools/aef.js kiem
node D:/ai-engineering-framework/tools/aef.js tim "làm lại giao diện" --du-an webdebit
node D:/ai-engineering-framework/tools/aef.js kien-truc --du-an webdebit --goc <worktree>
node D:/ai-engineering-framework/tools/aef.js tong-hop
node --test D:/ai-engineering-framework/tests/aef.test.js
```

Mã thoát: 0 đạt, 1 không đạt, 2 dùng sai hoặc không chạy được. Test liên quan WebDebit đọc worktree `grill-discovery`; worktree đó đã dọn thì đặt `WEBDEBIT_GOC` sang bản khác, nếu không các test này báo bỏ qua.

## Dùng từ Claude và Codex

Thêm một đoạn vào file cấp máy của mỗi AI:

```
Đọc D:/ai-engineering-framework/CORE.md khi bắt đầu việc. Quy tắc dự án luôn thắng. Không có file đó thì tiếp tục theo dự án.
```

Claude có thể nạp thẳng bằng dòng `@D:/ai-engineering-framework/CORE.md`. Từ đó AI tự gọi `tim` hoặc `kien-truc` khi việc cần.

## Nâng cấp

1. Sửa file, chạy `kiem` và bộ test. Cả hai phải đạt.
2. Đổi CORE thì chấm lại benchmark trước và sau, so bằng `tong-hop --moc <ngày>`.
3. Commit riêng từng thay đổi để quay lui được từng cái. Mọi phiên mới dùng ngay bản trong thư mục này.

## Quay lui

- Một thay đổi hỏng: `git revert <commit>` trong repo này.
- Ngừng dùng cả framework: bỏ đoạn đã thêm ở hai file cấp máy. Các dự án không phụ thuộc framework nên vẫn chạy như cũ.

## Hạn mức Claude và Codex

Chạy `node D:/ai-engineering-framework/tools/relay.js status` để xem số liệu. Xem [cách bàn giao ở 95%](docs/model-routing.md). Chạy toàn bộ test bằng `node --test tests/*.test.js`.
