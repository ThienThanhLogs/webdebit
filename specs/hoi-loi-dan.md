# Lời dặn thêm cho bot Hỏi đáp (HOI-LOI-DAN-01)

Trạng thái: ĐÃ CHỐT (người dùng, 11/12/2026: "Làm đi" cho ô "Lời dặn thêm" cho quản lý; cùng ngày chốt: không ghép vào lời dặn
hệ thống). Cách làm dưới đây là ĐỀ XUẤT của Claude. Quyết định: [`HOI-LOI-DAN-01`](../docs/decisions/hoi-loi-dan-01.md).

## Người dùng và luồng

- Người thao tác: quản lý (QUYEN-01), trên máy tính, lúc thấy bot trả lời chưa đúng ý (xưng hô, độ dài, cách nêu nợ). Không thường
  xuyên: vài lần mỗi tuần lúc đầu, sau đó hiếm.
- Luồng: trang Hỏi đáp → nút "Lời dặn cho bot" cuối thanh Các cuộc hỏi → hộp giữa màn: ô gõ (tối đa 2.000 chữ, có đếm), dòng "Sửa
  lần cuối: <tên>, <giờ ngày>" hay "Chưa có lời dặn." → Lưu. Hộp báo "Đã lưu. Bot dùng lời dặn này từ câu hỏi sau." rồi hỏi thử
  ngay trên trang. Xóa hết chữ rồi Lưu là bỏ lời dặn.
- Các lần sửa trước (mới trước, tối đa 20) nằm trong mục gập "Các lần sửa trước": người, giờ, nguyên văn, nút "Dùng lại" chép bản
  đó vào ô (chưa lưu).
- Bị chặn: người dùng (không phải quản lý) không có nút; API trả 403. Bot không chạy thì hộp báo lỗi, không lưu.

## Đầu ra

Quản lý đổi cách bot trả lời mà không cần sửa code hay triển khai. Lời dặn áp cho mọi câu của mọi người hỏi, trên web và Zalo,
bộ trả lời Hermes lẫn bộ cũ, từ câu hỏi kế tiếp.

## Đối chiếu dữ liệu và code hiện có

- Bộ não (`tools/zalo_bot`) đã giữ dữ liệu của trang ngoài DB trong thư mục của nó: cuộc hỏi (`cuoc.py`), màn ghim (`ghim.py`),
  nhóm bật (`nhom_zalo.py`). Lời dặn theo cùng khuôn: file `<state_dir>/loi-dan.json` (0600, ghi nguyên tử), không đụng DB.
- API chuyển qua socket kênh web như `v7_bot_zalo.py`; tiền tố `/api/v7/admin` đã chỉ cho quản lý (`v7_role.ADMIN_API_PREFIXES`).
- Tên người sửa: login trong file, API đổi sang tên ngắn bằng bảng tên PRESENCE-01 (như thẻ Theo dõi việc).
- Chỗ đặt lời dặn trong lời gửi model: **lượt người hỏi**, sau dòng "Hôm nay", trước các lượt trước và câu hỏi (`model.with_history`).
  Không vào lời dặn hệ thống (`model.SYSTEM`, `hermes.SYSTEM`) hay SOUL của Hermes web: hai chỗ đó được nhớ đệm, đổi là mất đệm,
  và SOUL sát trần 20.000 ký tự ([`HERMES-WEB-01`](../docs/decisions/hermes-web-01.md)).

## Giao tiếp frontend–backend

- `GET /api/v7/admin/hoi-loi-dan` → `{"chu", "sua", "nguoi", "lich_su": [{"chu", "sua", "nguoi"}], "tran": 2000}`. `sua` mili giây
  epoch hay `null`; `nguoi` tên ngắn hay `null`.
- `POST /api/v7/admin/hoi-loi-dan` `{"chu": "…"}` → như GET sau khi lưu. Chữ bỏ khoảng trắng hai đầu, `\r\n` thành `\n`; quá 2.000
  chữ hay có ký tự điều khiển (ngoài xuống dòng, tab) thì 400 `LOI_DAN_SAI`. Bộ não không chạy: 503 `LOI_DAN_LOI`.
- Socket (cùng socket kênh web, `tools/zalo_bot/loi_dan.py`):
  `{"v":1,"type":"loi_dan","login":"…"}` và `{"v":1,"type":"loi_dan_ghi","login":"…","chu":"…"}` →
  `{"v":1,"type":"loi_dan_xem","ok":true|false,"loi":null|"<mã>","chu","sua","nguoi","lich_su"}`.

## Hành vi và bất biến

- Lời dặn không đổi luật: bộ kiểm số, quyền công cụ theo vai trò, chỉ đọc vẫn y nguyên; khối lời dặn nói rõ "làm theo khi không trái
  luật trong lời dặn hệ thống".
- Lời dặn rỗng thì lượt người hỏi y như trước (không thêm dòng nào).
- File hỏng: bot coi như không có lời dặn (vẫn trả lời), hộp hiện trống; Lưu ghi file mới, lịch sử cũ mất.
- Mỗi lần lưu (kể cả bỏ lời dặn) là một bản trong lịch sử; lưu y hệt bản đang dùng thì không thêm bản.
- Tiền token: lời dặn đi kèm mỗi câu (2.000 chữ ≈ 700 token đầu vào), không nhớ đệm ở lượt đầu của câu.

## Tiêu chí nghiệm thu

- [ ] `tests/test_zalo_bot_loi_dan.py`: lưu, đọc, lịch sử 20 bản, chặn quá dài, file hỏng, dòng socket sai khuôn.
- [ ] `tests/test_v7_hoi_loi_dan.py`: GET/POST qua socket giả, tên người sửa, 400/503.
- [ ] Bộ trả lời cũ và Hermes: lượt người hỏi có khối lời dặn khi có, y như trước khi rỗng; lời dặn hệ thống không đổi.
- [ ] `test-hoi-dap-loi-dan-browser.js`: quản lý mở hộp, gõ, Lưu, thấy "Đã lưu", Dùng lại bản cũ; người dùng không có nút; lỗi máy chủ
  hiện trong hộp; Esc đóng, tiêu điểm về nút.
- [ ] Trên `hao`: lưu một lời dặn thử, hỏi một câu, nhật ký Hermes có khối lời dặn ở lượt người hỏi; bỏ lời dặn sau khi kiểm.

## Thử lời dặn trước khi lưu (bổ sung 12/12/2026)

Trạng thái: ĐÃ CHỐT hướng (phiên điều phối giao 12/12/2026 trong việc "Chấm bot theo chuẩn ngành", [`ZALO-BOT-01`](../docs/decisions/zalo-bot-01.md)
mục 4); cách làm dưới đây là ĐỀ XUẤT của Claude. Bộ chấm ở máy (`v7_zalo_bot_eval.py --loi-dan`, [runbook](../docs/v7-deploy-runbook.md)) cho
Claude thử một lời dặn; mục này cho **quản lý** tự thử ngay trong hộp lời dặn, trước khi bấm Lưu.

### Người dùng và luồng

- Người thao tác: quản lý, vừa gõ một lời dặn mới (hay bấm "Dùng lại" một bản cũ) và chưa chắc nó có làm bot trả lời sai thêm không.
- Luồng: hộp lời dặn → sửa chữ trong ô → bấm **Thử với câu mẫu** (khối "Thử trước khi lưu" dưới ô gõ) → khối báo "Đang thử: 5/12 câu…"
  với thanh tiến độ (khoảng 1-2 phút; đóng hộp thì lần thử vẫn chạy, mở lại thấy tiếp) → xong, hiện bảng so sánh hai bên: **lời dặn
  đang lưu** và **lời dặn đang gõ** (xóa hết chữ thì bên gõ là "Không có lời dặn"):
  - một dòng kết luận ("Lời dặn mới không làm sai thêm câu nào", "Lời dặn mới làm sai thêm 2 câu: xem từng câu bên dưới", kèm
    ", đúng thêm 1 câu" khi có);
  - số câu trả lời đúng mỗi bên ("7/9 · 8/9") và điểm văn phong trung bình 1-5 ("3,8 · 4,4", Haiku chấm theo
    [`ZALO-BOT-01`](../docs/decisions/zalo-bot-01.md) mục 3);
  - dòng "Lần thử lúc <giờ ngày>, <tên> · tốn khoảng 1,46 USD";
  - mục gập "Xem từng câu (9)": câu hỏi, rồi hai cột (đang lưu / đang gõ) mỗi cột có nhãn Đúng / Sai / Chưa trả lời, điểm văn phong
    kèm lý do một câu, và chữ bot trả lời; câu hai bên khác nhau về đúng/sai xếp lên đầu và tô viền.
- Thử xong thì bấm Lưu như cũ; thử không bắt buộc và không đổi gì ở bot. Sửa chữ sau khi thử: bảng giữ nguyên kèm dòng "Chữ trong ô
  đã khác bản vừa thử" và nút "Chép lời dặn đã thử vào ô"; thử lại để có số mới. Mở lại hộp sau khi đóng: khối hiện kết quả lần thử
  gần nhất (của bất kỳ quản lý nào), có dòng nhắc nếu chữ đó khác chữ trong ô.
- Bị chặn: nút Thử xám khi chữ trong ô y hệt bản đang lưu (không có gì để so), khi đang có lần thử chạy, hay hết lượt trong ngày
  ("Còn 0/6 lần thử hôm nay"). Bot tắt, lần thử hỏng hay hết hạn mức thử: báo trong khối, không mất chữ đã gõ.

### Đầu ra

Quản lý thấy lời dặn mới có làm bot sai thêm hay dài dòng hơn không **trước** khi bot đang trả lời người thật dùng nó. Lần thử không
đổi lời dặn đang lưu, không vào cuộc hỏi nào, không ghi gì vào sổ.

### Đối chiếu dữ liệu và code hiện có

- Bộ chấm đã hỏi được bộ não với lời dặn thử cho riêng một câu (`cham_hai_bo`: dòng `cham_hoi` có `loi_dan`, `with_note` đọc lời dặn
  thử thay `loi_dan.Store.text`), đã có tập câu khó dựng từ sổ lúc chạy (`eval.build`, nhóm `cau_kho.HARD_GROUPS`) và đã có điểm văn
  phong (`cham_van_phong.Grader`). Lần thử dùng lại đúng các phần này, **chạy trong bộ não** (Hermes chỉ tra sổ được qua socket công
  cụ của bộ não; hạn mức ngày giữ trong RAM bộ não nên tiến trình khác không được ghi `cham-budget.json`).
- Câu mẫu: tối đa 10 câu khó (`eval.Case.hard`, bỏ câu cần cài dữ liệu giả) dựng từ sổ ngay lúc thử, nên đáp án luôn theo số hôm đó.
  Câu thật của người dùng (file `--cau-them`, có tên khách, chỉ ở máy chạy bộ chấm) không vào lần thử này.
- Bộ trả lời: bộ mà web đang dùng (Hermes, không có thì bộ cũ), chế độ kênh Zalo như bộ chấm: chữ ngắn, đo được đúng/sai bằng
  `eval.score`. Hermes bận (3 câu cùng lúc) mà bộ cũ trả lời thay thì bảng ghi rõ số câu bị thay: số đo kém tin.
- Tiền: câu thử và câu chấm văn phong tính vào hạn mức ngày riêng của câu chấm (`cham_hai_bo.CAP_USD`), **không** ăn hạn mức ngày của
  người hỏi thật. Một lần thử: 10 câu × hai bên × khoảng 0,07 USD (Hermes) ≈ 1,4 USD; bên "đang lưu" dùng lại kết quả của lần thử
  trước trong 1 giờ nếu lời dặn đang lưu và bộ trả lời không đổi, nên các lần thử liền nhau chỉ tốn một nửa.
- Trần: 6 lần thử mỗi ngày giờ VN (cả máy, đếm trong bộ não), mỗi lần một lúc (đang chạy thì bấm Thử báo "đang có lần thử khác"),
  và hạn mức ngày của câu chấm còn lại ít hơn ước tính một lần thử thì từ chối.

### Giao tiếp frontend–backend

- `GET /api/v7/admin/hoi-loi-dan/thu` → trạng thái lần thử gần nhất của bộ não (chỉ quản lý, như mọi đường dưới `/api/v7/admin`):

      {"trang_thai": "chua"|"chay"|"xong"|"loi", "chu": "…"|null, "luu": "…"|null, "xong": n, "tong": n, "chi_phi_nano": n,
       "con_lai": n, "tran": 6, "uoc_nano": n, "nguoi": "tên ngắn"|null, "luc": ms|null, "loi_thu": null|"loi"|"khong_co_cau",
       "ket_qua": null | {"moi": Bên, "luu": Bên, "cau": [{"cau": "…", "moi": Câu, "luu": Câu}, …]}}
      Bên = {"dung": n, "so_cau": n, "van_tong": n, "van_so": n, "khac_bo": n}
      Câu = {"diem": "dung"|"thieu"|"sai_so"|"bi_chen"|"khong_tra_loi", "van": 1..5|null, "ly_do": "…", "tra_loi": "…"}

  `chu`, `luu`: chữ đã thử và chữ đang lưu lúc bấm. `xong`/`tong`: số câu đã hỏi trên số câu cần hỏi lần này (`tong` 0 là còn dựng câu
  mẫu). `moi`: bên lời dặn đang gõ; `luu`: bên lời dặn đang lưu. Điểm văn phong trung bình là `van_tong / van_so` (chia ở trang).
- `POST /api/v7/admin/hoi-loi-dan/thu` `{"chu": "…"}` → bắt đầu một lần thử, trả trạng thái (`chay`). Lỗi: 400 `LOI_DAN_SAI` (chữ
  quá dài hay có ký tự lạ), 409 `LOI_DAN_THU_TRUNG` (chữ y hệt bản đang lưu), 409 `LOI_DAN_THU_DANG_CHAY`, 429 `LOI_DAN_THU_HET_LUOT`,
  429 `LOI_DAN_THU_HET_HAN_MUC`, 503 `LOI_DAN_LOI` (bot tắt hay chưa sẵn sàng).
- Socket (cùng socket kênh web, `tools/zalo_bot/thu_loi_dan.py`): `{"v":1,"type":"thu_loi_dan","login":"…","chu":"…"}` bắt đầu,
  `{"v":1,"type":"thu_loi_dan_tien","login":"…"}` đọc; cả hai → `{"v":1,"type":"thu_loi_dan_xem","ok":true|false,"loi":null|"<mã>",
  …trạng thái như trên}`. Chữ câu hỏi và câu trả lời có tên khách chỉ đi qua socket và nằm trong RAM bộ não tới khi bộ não khởi động
  lại; không vào nhật ký, không vào file.
- Trang hỏi trạng thái mỗi 2 giây khi hộp mở và lần thử đang chạy; dừng khi xong hay đóng hộp.

### Hành vi và bất biến

- Bộ trả lời chạy với lời dặn thử **chỉ cho các câu của lần thử** (như `--loi-dan`); lời dặn đang lưu và câu của người hỏi thật không đổi.
- Bộ kiểm số, quyền công cụ theo vai trò, chỉ đọc giữ nguyên: lần thử hỏi bằng quyền của chính người bấm.
- Dữ liệu gửi Anthropic cho điểm văn phong chỉ là câu hỏi và câu bot trả lời (đúng phạm vi đã chốt ở [`ZALO-BOT-01`](../docs/decisions/zalo-bot-01.md) mục 3).
- Bộ não khởi động lại giữa lúc thử: lần thử mất, trang báo chưa có lần thử khi mở lại; số lượt trong ngày đếm lại (hạn mức tiền vẫn
  là tấm chắn thật, nằm trong file).

### Tiêu chí nghiệm thu

- [ ] `tests/test_zalo_bot_thu_loi_dan.py`: bắt đầu, tiến độ, kết quả hai bên (đúng, văn phong, khác bộ), dùng lại bên đang lưu, trần
  lượt/ngày, đang chạy, chữ trùng, hết hạn mức, không phải quản lý, dòng socket sai khuôn; API kiểm khuôn và mã lỗi.
- [ ] `preview/test-hoi-dap-loi-dan-browser.js`: nút Thử xám khi chưa đổi chữ; thử, thấy tiến độ rồi bảng hai bên và dòng kết luận;
  mục từng câu có câu khác nhau lên đầu; sửa chữ sau khi thử thì có dòng "đã khác" và nút chép; lỗi (bot tắt, hết lượt, lần thử
  hỏng) hiện trong khối, ô gõ giữ chữ; đóng hộp thì dừng hỏi, mở lại thấy tiếp; người dùng không thấy khối.
- [ ] Trên `hao`: thử một lời dặn có thật, thấy cả hai bên có số đếm, tiền khớp `cham-budget.json`; lời dặn đang lưu không đổi.

## Ảnh chụp giao diện

```json
{
  "page": "hoi-dap.html",
  "viewports": [[1280, 560], [1265, 560]],
  "states": [
    {"name": "1-nut", "note": "quản lý: nút Lời dặn cho bot cuối thanh Các cuộc hỏi",
     "steps": [{"waitFor": "#hdt-ld-mo:not([hidden])"}]},
    {"name": "2-hop", "note": "hộp lời dặn có chữ, đếm chữ, người sửa lần cuối, mục các lần sửa trước",
     "steps": [{"click": "#hdt-ld-mo"}, {"waitFor": "#hdt-ld-chu:not([disabled])"}]}
  ]
}
```

## Hoàn tác

Revert PR. File `loi-dan.json` trên `hao` để nguyên (không ai đọc nữa) hay xóa tay.
