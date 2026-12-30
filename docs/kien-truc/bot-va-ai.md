# Kiến trúc: bot và AI

[← Toàn cảnh](toan-canh.md)

Bot trả lời câu hỏi về công nợ qua Zalo, WeChat và trang Hỏi đáp. Đối chiếu với mã ở commit `208bdcd9`, ngày 31/12/2026. Spec: [`zalo-bot.md`](../../specs/zalo-bot.md), [`hermes-web.md`](../../specs/hermes-web.md), [`bot-wechat.md`](../../specs/bot-wechat.md).

## Bài toán

Model ngôn ngữ viết câu trôi chảy nhưng không đảm bảo con số đúng. Với công nợ, một số sai nói trôi chảy tệ hơn không trả lời. Vì vậy bot được thiết kế quanh một luật:

> **Model chọn dữ liệu và viết câu. Mã điền số.** Số nào không truy được về kết quả công cụ của chính câu hỏi đó thì không được gửi đi.

Luật thứ hai: **bot chỉ đọc.** Không có công cụ ghi nào tồn tại, nên một câu lệnh chèn trong dữ liệu cũng không có gì để gọi.

## Các tiến trình

```mermaid
flowchart LR
  subgraph NG["Người hỏi"]
    Z["Zalo"]
    W["WeChat"]
    H["Trang Hỏi đáp"]
  end
  subgraph K["Kênh: chạm mạng ngoài"]
    KZ["v7-zalo-kenh<br/>Node, zca-js"]
    KW["v7-wechat-kenh<br/>Python, iLink"]
  end
  subgraph B["Bộ não: giữ khóa model"]
    BZ["v7-zalo-bot"]
    BW["v7-wechat-bot<br/>cùng mã, chạy riêng"]
  end
  subgraph HM["Hermes web: mạng kín"]
    HE["Hermes<br/>container"]
    PX["Cổng ra"]
  end
  API["API web<br/>chỉ GET"]
  AN["Anthropic"]
  GM["Gemini"]
  Z <--> KZ <-->|"socket Unix"| BZ
  W <--> KW <-->|"socket Unix"| BW
  H --> API
  API <-->|"socket Unix"| BZ
  BZ -->|"tên người hỏi"| API
  BW -->|"tên người hỏi"| API
  BZ --> AN
  BZ -->|"lọc tin nhóm"| GM
  BZ <-->|"câu hỏi, công cụ theo mã phiên"| HE
  HE --> PX --> AN
  BW --> AN
```

**Vì sao tách kênh và bộ não.** Kênh Zalo chạy thư viện bên thứ ba, không chính thức. Coi như nó có thể bị chiếm: nó chạy user riêng, không có khóa Anthropic, và hệ điều hành chặn nó gọi vào web hay mạng nội bộ. Nó chỉ đưa được chữ của người nhắn. Bộ não kiểm từng dòng nhận: đúng khuôn, tối đa 16 KB (riêng dòng ảnh lớn hơn), sai thì bỏ và đếm.

**Vì sao hai bộ não.** Zalo và WeChat dùng cùng mã nhưng khác tiến trình, thư mục, danh sách người hỏi và hạn mức. Một bên hết tiền hay hỏng không kéo bên kia.

**Vì sao có Hermes.** Nó là bộ trả lời thứ hai, bật theo từng người. Hermes nghĩ và chọn công cụ; danh tính, quyền, công cụ và bộ kiểm số vẫn ở bộ não. Không nối được, hay lỗi, thì bộ não quay về bộ trả lời cũ trong 180 giây ([`HERMES-WEB-01`](../decisions/hermes-web-01.md)).

## Một câu hỏi đi qua đâu

```mermaid
sequenceDiagram
  autonumber
  participant U as Người hỏi
  participant C as Bộ não
  participant A as API web
  participant M as Model
  U->>C: "khách X còn nợ bao nhiêu"
  C->>C: người này có trong danh sách? quá nhịp? còn hạn mức?
  C->>A: dò vai trò trên web
  loop tối đa 8 lần gọi công cụ, 90 giây
    M->>C: gọi tim_khach, rồi no_khach
    C->>C: chắc đúng một sổ chưa?
    C->>A: GET bằng tên người hỏi
    A-->>C: JSON
    C->>M: kết quả đã bỏ các trường không cần
  end
  M-->>C: "{t2.ten} còn nợ {t2.no_vnd}"
  C->>C: điền số, kiểm mọi số còn lại
  alt có số không nguồn
    C->>M: trả lại, nêu chỗ sai, một lần
  end
  C-->>U: câu trả lời, kèm sổ và giờ dữ liệu
```

## Năm lớp chặn số sai

**1. Chỗ trống.** Model viết `{t2.no_vnd}`: kết quả thứ hai, trường `no_vnd`. Mã đọc giá trị, định dạng, điền vào. Chỉ một số loại trường trích được: tiền, tên sổ, ngày, số đếm, tỉ lệ. Chữ do người ngoài đặt, như tên nhóm chat, không trích được.

**2. Kiểm phần còn lại** ([`verify.py`](../../cong-no-web-handoff/tools/zalo_bot/verify.py)). Mọi chữ số model tự gõ phải khớp một giá trị đã tra. Số làm tròn phải có "khoảng", "hơn", "gần" và đúng chiều. Số 0 tiền gõ tay luôn bị chặn, vì "không tra được" và "hết nợ" trông giống nhau.

**3. Cổng chọn sổ** ([`cong_chon_so.py`](../../cong-no-web-handoff/tools/zalo_bot/cong_chon_so.py)). Tên khách gần giống nhau là nguồn sai lớn nhất: số đúng của sổ khác. Khi tìm tên mà chưa chắc một sổ, mọi công cụ theo khách bị khóa, và cả các kết quả đã tra trước cũng bị đóng, cho tới khi người hỏi nêu rõ. Thà hỏi thừa một lần.

**4. Máy in danh sách** ([`ke_ds.py`](../../cong-no-web-handoff/tools/zalo_bot/ke_ds.py)). Model chép danh sách dài thì rớt dòng và đếm lệch. Nên nó chỉ viết một dòng lệnh nêu bảng, điều kiện và mẫu dòng; mã lọc, in, đếm và cộng.

**5. Phép tính qua công cụ.** Cộng, trừ, tỉ lệ đi qua công cụ `tinh` trên số đã tra. Model không tính nhẩm.

Kiểm hỏng lần đầu thì trả lại cho model sửa một lần. Vẫn hỏng thì bot nói "Chưa chắc số này. Xem trên web."

### Điều năm lớp này không bắt được

Số **thật** đặt **sai chỗ**: model trỏ tới "nợ quá hạn" khi người ta hỏi "tổng nợ". Cả hai đều là số có nguồn. Hai cách giảm: bot luôn tự ghi sổ nào, kỳ nào ở cuối câu; và bộ câu mẫu đo tỉ lệ này. Không cách nào loại hẳn.

## Quyền và dữ liệu

- **Bot không có quyền riêng.** Nó gọi API bằng tên người hỏi và chỉ nhận được cái người đó xem được trên web. Vai trò dò lại từ web, không lưu trong bot.
- **Trong nhóm Zalo**, quyền là của nhóm. Chỉ nhóm nội bộ có trong danh sách mới được trả lời. Ai vào nhóm là đọc được số theo quyền của nhóm đó, nên người dùng giữ ai được vào ([`ZALO-BOT-01`](../decisions/zalo-bot-01.md)).
- **Bỏ bớt trước khi gửi model.** Mỗi công cụ khai danh sách trường được giữ; ngoài danh sách đó chỉ trường tiền (`*_vnd`) đi qua. Thêm một cột chữ vào API không tự làm lộ cột đó ra ngoài.
- **Hermes không tự biết ai đang hỏi.** Mỗi câu có một mã phiên ngẫu nhiên, hết hạn khi câu xong. Công cụ chỉ chạy với mã còn sống, dưới quyền người hỏi của mã đó.
- **Chữ trong dữ liệu không phải lệnh.** Tên nhóm hay tên khách có thể chứa câu chèn. Lời dặn nói rõ điều này, và bộ câu mẫu có ca thử. Lớp chặn thật là không có công cụ ghi và không trích được chữ tự do.

| Dữ liệu ra ngoài | Tới đâu | Không gửi |
| --- | --- | --- |
| Câu hỏi, phần công cụ trả đã lược | Anthropic | Tin chat của khách, số tài khoản |
| Tin nhóm nội bộ, để biết có phải câu hỏi | Gemini, dự phòng Anthropic | Tin nhóm có khách |
| Ảnh tiền OCR không chắc, đã che | Gemini | Ảnh gốc |
| Ảnh người hỏi gửi kèm câu | Anthropic | |
| Câu hỏi, câu trả lời, ảnh bảng | Zalo hoặc WeChat, như mọi tin chat | |

Dòng cuối là rủi ro đã nêu và được chấp nhận: tên khách và số nợ nằm trong lịch sử chat của người hỏi.

## Công cụ

Bộ não có 28 công cụ đọc. Chúng gọi cùng API với màn hình nên không có đường tính thứ hai. Nhóm chính: tìm khách, nợ một khách, danh sách khách theo điều kiện, theo tháng, phiếu thu, chuyến và container, lịch sử sửa, bảng giá, việc cần làm, tài liệu. Nhóm chỉ quản lý: Đội xe, thu chi, máy chạy, người dùng.

Trang Hỏi đáp có thêm vài công cụ dựng màn cạnh khung chat và soạn **phiếu thu nháp**. Nháp chỉ điền sẵn khung Ghi phiếu thu ở Sổ khách. Người hỏi kiểm rồi tự bấm Ghi. API kiểm lại khuôn của mọi thứ bot gửi về, sai thì bỏ phần đó và giữ câu chữ.

Truy vấn SQL tự do cho model là **ĐỀ XUẤT**, chưa làm: nó mở lại đúng rủi ro mà các lớp trên đóng.

## Trần và chi phí

| Trần | Giá trị |
| --- | --- |
| Tin mỗi người | 6 mỗi phút, 3 câu chờ |
| Trong nhóm | 20 câu mỗi giờ mỗi người |
| Một câu | 8 lần gọi công cụ, 12 bước, 90 giây |
| Ngữ cảnh | 10 lượt gần nhất trong 2 giờ |
| Tiền mỗi ngày | 10 USD cho Zalo và web, 1 USD cho WeChat |

Trần tiền kiểm **trước** mỗi lượt gọi model, theo số token thật cộng dồn trong ngày. Hết thì bot nói hết hạn mức; sổ không bị ảnh hưởng.

## Đo chất lượng

Đổi một chữ trong lời dặn có thể làm hỏng câu khác, và không test thường nào thấy. Nên có bộ câu mẫu ([`eval.py`](../../cong-no-web-handoff/tools/zalo_bot/eval.py)):

- Đáp án tính từ API lúc chạy, không ghi cứng, nên luôn đúng với sổ hôm đó.
- Chấm bằng mã: đúng, thiếu, sai số, không trả lời. "Sai số" tách khỏi "không trả lời", vì hai lỗi này nặng nhẹ khác hẳn nhau.
- Chạy một câu nhiều lần. Model trả lời khác nhau mỗi lần, nên đúng một lần không chứng minh gì.
- Có ca khó: tên gần giống, ngày tương đối, công cụ lỗi, dữ liệu chứa câu chèn.
- Model được chọn bằng bộ này theo luật "rẻ nhất mà không sai số tiền nào".

Hằng ngày 6:30, bot tự chạy mọi công cụ một lượt không gọi model, để biết API đổi làm công cụ gãy trước khi có người hỏi. Câu trả lời hỏng thật được gom ở tab Cần xem của trang Bot Zalo. Cách sửa: [sửa bằng mã, không bằng lời dặn](../development.md#sửa-bot-hỏi-đáp-khi-trả-lời-sai).

## AI ở chỗ khác

| Chỗ | Việc | Có ghi sổ không |
| --- | --- | --- |
| Nhật ký công việc | Tóm tắt PR thành câu thường | Không |
| Đọc ảnh tiền ở PC | Số tiền từ ảnh OCR không chắc | Không, chỉ đối chiếu |
| CI | Một lượt đọc riêng cho PR đụng tiền, DB hay triển khai | Không, chỉ nhận xét |

Không có chỗ nào AI quyết định một khoản tiền.

## Khi hỏng

| Hỏng | Người hỏi thấy | Ai biết |
| --- | --- | --- |
| Anthropic lỗi | "Bot lỗi, chưa tra được. Xem trên web." | Bộ đếm trong ngày |
| Hermes lỗi | Không gì, bộ cũ trả lời | Nhật ký ghi bộ nào trả lời |
| Kênh mất phiên đăng nhập | Im lặng | Máy canh, sau 15 phút |
| Bộ não treo | Im lặng | Nhịp tim đứng quá 15 phút |
| Bản mới được triển khai | Có thể chậm một câu | Bộ não tự thấy đổi bản rồi chạy lại |

## Giới hạn

1. **Kênh Zalo không chính thức.** Zalo đổi giao thức là gãy tới khi có bản vá; tài khoản có thể bị khóa. Rủi ro đã nêu và chấp nhận.
2. **iLink chưa có tài liệu chính thức cho lập trình viên.** Có thể đổi không báo trước.
3. **Số đúng, sai trường** vẫn lọt được, như đã nói.
4. **Lời dặn dài gần trần.** Lời dặn của Hermes sát 20.000 ký tự. Thêm luật mới bằng chữ sẽ đẩy luật cũ ra, nên luật mới nên là mã.
5. **Đổi lời dặn, kỹ năng hay mô tả công cụ của Hermes không theo `Deploy hao`.** Phải cài lại container bằng tay.
