# Thêm hoặc sửa story

## Năm luật

1. Story gọi thành phần thật. Không chép HTML, CSS của web vào `stories/` rồi gọi đó là thành phần.
2. Không gọi lẻ được thì dùng adapter và ghi chữ `ADAPTER` ở mô tả.
3. Tên khách, số cont, số tiền đều bịa. Số cont dùng đầu `DEMU`.
4. Không nạp file có gọi mạng vào `stories/adapters/thanh-phan-that.js`.
5. Chỉ bày giao diện đang chạy. Bản đề xuất đặt ở story tên có chữ `Đề xuất`, và chỉ khi người dùng yêu cầu.

## Chọn cách làm

| Thành phần | Cách làm | Mẫu |
| --- | --- | --- |
| Lớp `cn-…` hay hàm toàn cục | `render` trả `el('<button class="cn-btn">…')` | `stories/components/nut.stories.js` |
| Phần của Sổ khách | `soKhach({ title, show: ['.lớp-cần-xem'] })` | `stories/financial/tong-ket-thang.stories.js` |
| Cả màn Sổ khách | `soKhach({ title })` | `stories/screens/so-khach.stories.js` |

File CSS hay JS dùng chung mới thì thêm vào `thanh-phan-that.js`, đúng thứ tự trang thật nạp. Cần tình huống sổ mới (nhiều dòng, thiếu giá) thì thêm tùy chọn vào `stories/fixtures/so-khach-tuy-chon.js`, không dựng sổ giả thứ hai.

## Khung một file story

```js
import { expect } from 'storybook/test';
import { el } from '../adapters/dung-html.js';

export default {
  title: '04 Data Display/Nhãn mới', // số đầu quyết định thứ tự ở cột trái
  id: 'nhan-moi',                    // chữ không dấu: địa chỉ và tên ảnh chuẩn dựa vào đây, đặt rồi thì giữ
  argTypes: { chu: { name: 'Chữ' } },
  args: { chu: 'Quá hạn' },
  render: ({ chu }) => el(`<span class="cn-tag">${CongNoFormat.esc(chu)}</span>`),
};
export const Default = { name: 'Thường' };
export const LongContent = { name: 'Chữ dài', args: { chu: 'Quá hạn hơn ba tháng' } };
```

- Chữ người dùng gõ từ Controls luôn qua `CongNoFormat.esc`.
- Chỉ đưa vào Controls thứ có tác dụng thật.
- Chỉ viết trạng thái thành phần thật sự có. Hover và focus: để người xem tự rê, tự bấm Tab; viết `play` khi cần chứng minh hành vi (Escape, phím mũi tên, trả tiêu điểm).
- Trong adapter, `play` bắt đầu bằng `const doc = await khungXong(canvasElement)`.

## Trước khi mở PR

```powershell
npm run test:storybook
```

```powershell
npm run lint
```

Cập nhật dòng của thành phần trong [bảng kiểm kê](component-inventory.md). Story đáng giữ hình thì thêm vào danh sách `ANH` của `scripts/test-storybook.js`, chỉ khổ màn có ý nghĩa với nó, rồi chạy `--cap-nhat-anh` và **xem ảnh** trước khi commit. Sửa CSS của web làm ảnh lệch thì cập nhật ảnh trong cùng PR.

Nâng Storybook: cả bốn gói `storybook` và `@storybook/*` cùng một phiên bản.
