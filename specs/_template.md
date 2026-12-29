# <Tên thay đổi>

Trạng thái: ĐỀ XUẤT | ĐÃ CHỐT (ai, ngày, phạm vi)

Initiative: <link hồ sơ trong `product/initiatives/` nếu có; với thay đổi nhỏ nêu lý do/nguồn trực tiếp>

## Bài toán và bằng chứng

<Vấn đề hiện tại, người chịu ảnh hưởng, quan sát/nguồn theo ngày, baseline nếu có, outcome hoặc lỗi cụ thể cần giải quyết. Phân biệt giả định và dữ kiện. Xem [Product Operating Model](../product/README.md).>

<Khi có lỗi, ghi ca tái hiện, nơi lệch đầu tiên và cách loại trừ nguyên nhân khác. Với thay đổi nhiều tầng, ghi nơi quyết định, bên đọc/ghi, phương án đã cân nhắc và lý do chọn. Theo [mức rủi ro](../product/README.md#kiểm-theo-rủi-ro), nêu ca hỏng quan trọng, đáp án tính độc lập, cách phát hiện và phục hồi.>

## Yêu cầu đã thống nhất

<Playback ngắn gồm ý định, người dùng/tác vụ, phạm vi, ràng buộc, tiêu chí thành công và các quyết định cần làm rõ. Dẫn nguồn yêu cầu/quyết định đã được người dùng nêu hoặc xác nhận, ghi câu hỏi còn mở và việc nào phụ thuộc. Với yêu cầu rõ ràng, ghi căn cứ hiện có; không cần một lượt xác nhận thừa. Theo [Requirements Elicitation & Alignment](../product/README.md#làm-rõ-và-thống-nhất-yêu-cầu-requirements-elicitation--alignment).>

## Người dùng và luồng (bước 1, bắt buộc với frontend)

<Người thao tác (vai trò), bối cảnh thật, luồng sử dụng từng bước, kết quả, điều kiện bị chặn. Theo [UX](../docs/ux-guidelines.md); điều chưa biết ghi CÒN MỞ và hỏi người dùng, không tự giả định.>

## Đầu ra

<Kết quả quan sát được khi xong; một đoạn ngắn.>

## Đối chiếu dữ liệu và code hiện có (bước 2, bắt buộc với frontend)

<Trường dữ liệu, hàm/API có sẵn, câu thông báo hiện có, dữ liệu fixture/thật sẽ hiện trên màn hình, phần dùng được và phần còn thiếu. Mockup lấy số liệu từ đây.>

## Giao tiếp frontend–backend (bước 5, khi có)

<Hàm/API, tham số, giá trị trả về, lỗi và câu thông báo, quyền; nêu rõ fixture hay tích hợp.>

## Nguồn quyết định

- <Link `docs/decisions.md`/`docs/business-rules.md`; ghi CÒN MỞ nếu chưa chốt.>

## Hành vi và bất biến

- <Quy tắc phải giữ: VND nguyên, NULL khác 0, không cộng lại lịch sử trong opening...>

## Tiêu chí nghiệm thu

- [ ] <Test/lệnh cụ thể và kết quả mong đợi>
- [ ] <Frontend, bước 7: bàn phím/focus, nhập sai, bấm lặp, tải chậm/mất mạng, thiếu quyền — theo phạm vi tác động>
- [ ] <Frontend, bước 8: người dùng tự đi hết luồng trên bản thử và xác nhận>

## Ảnh chụp giao diện (tùy chọn, khi có giao diện)

Kịch bản để script chụp giao diện thật trước/sau thay đổi cho reviewer, theo [multi-agent](../docs/multi-agent.md#ảnh-chụp-giao-diện). Mỗi trạng thái ứng với một board mockup; thử bằng `-Step capture` trước khi giao agent.

```json
{
  "page": "cong-no-web-handoff/preview/so-khach-v7.html",
  "viewports": [[1280, 720]],
  "states": [
    {"name": "1-ten-trang-thai", "board": "<tên board mockup>", "note": "<người dùng đang làm gì>",
     "shot": "#month-2026-03",
     "steps": [{"click": "#month-2026-03 [data-action=\"open-editor\"]"}]}
  ]
}
```

## Phạm vi agent

Mục này là phạm vi thực thi giữa chủ nhiệm vụ và AI. Các trường bên dưới cũng dùng được với `scripts/agent-run.ps1` khi dùng runner lịch sử.

- Agent: <AI được chủ dự án giao nhiệm vụ>
- Review (model Claude review chốt, effort tùy chọn; thiếu dòng = opus): opus | sonnet medium — opus cho ghi tiền/phân bổ/opening/quyền
- Được sửa:
  - `đường/dẫn/file.py`
  - `tests/test_file.py`
- Ngân sách diff: 200 dòng
- Lệnh kiểm (script chạy từ gốc worktree bằng cmd.exe; `{python}` là venv của checkout chính):
  - `npm run test:unit`
  - `cd cong-no-web-handoff && {python} -m unittest discover -s tests -v`
- Cấm:
  - Thêm dependency, framework, layer hoặc abstraction mới không có trong spec.
  - Refactor/đổi tên ngoài file được sửa; "dọn dẹp" ngoài yêu cầu.
  - Đổi schema, trường tiền, quyền, quy tắc nghiệp vụ; chạy DDL/import/deploy; chạm dữ liệu thật.
- Khi cần vượt phạm vi: dừng, không tự mở rộng; ghi câu hỏi ở mục "Câu hỏi mở" bên dưới.

## Hoàn tác

<Revert commit/PR; không đụng dữ liệu.>

## Bằng chứng

<Revision, lệnh đã chạy, kết quả; phân biệt fixture / tích hợp / live. Ghi PR đã merge, bằng chứng release và kết quả đo/kiểm với người dùng nếu có. Initiative chỉ chuyển validated sau khi có đánh giá outcome thực tế; trường hợp chưa đo ghi bước tiếp theo.>

## Câu hỏi mở

- <Agent hoặc reviewer ghi vào đây.>
