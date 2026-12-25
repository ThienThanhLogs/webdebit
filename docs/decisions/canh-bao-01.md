# CANH-BAO-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chọn: **khi máy công nợ lỗi hoặc dừng thì báo qua email.** Khi không còn người nhập mở web hằng ngày, đây là cách duy nhất để biết máy đã ngừng theo Sheet.

Cách làm do Claude đặt:

1. **Một máy canh trên `hao`** (`v7_watchdog.py`, timer `v7-watchdog`, 15 phút một lần) kiểm tại chỗ, chỉ đọc:
   - web và DB còn trả lời (`/healthz`);
   - lượt đối soát còn mới, không báo lỗi ghi. Cùng luật "có thể cũ" với tab Việc cần làm: trong ngày quá 3 giờ, hoặc lúc nào cũng quá 14 giờ;
   - log sửa Sheet ([`SHEET-LOG-01`](sheet-log-01.md)) còn dòng mới và máy còn quyền đọc (Claude thêm 5/11/2026);
   - bản chụp Sheet không cũ quá 60 phút;
   - các timer còn bật; sao lưu không lỗi và không quá hạn;
   - đĩa còn trên 10% trống.
2. **Máy canh báo về một check trên healthchecks.io:** ổn thì ping thường, có việc thì ping `/fail` kèm danh sách. Dịch vụ đó gửi email tới tài khoản của chủ sổ khi chuyển sang lỗi và khi hết lỗi. **`hao` tắt hay mất mạng thì không còn ping, dịch vụ tự gửi email** sau thời gian chờ.
3. **Nội dung gửi đi chỉ có mã và số đếm,** không tên khách, không số tiền.

Chưa cấu hình link ping thì máy canh chỉ ghi journal, không làm gì khác.

**Vì sao không dùng cách khác:**

- Uptime Kuma nằm trên chính `hao`, nên `hao` tắt thì không báo được. `hao` là laptop 2011 không pin, đây là rủi ro thật.
- Gửi trực tiếp bằng Gmail phải để mật khẩu ứng dụng trên `hao`. Mật khẩu đó mở được cả hộp thư, trong khi link ping lộ ra chỉ làm báo sai.

**Không báo các việc sau**, vì không phải máy hỏng và đã có ở đầu tab Việc cần làm: khách cần xem, web đi trước Sheet, tab chưa tạo được sổ.

## Ngày / nguồn

4/11/2026, chat. Claude hỏi kênh cảnh báo khi máy lỗi hoặc dừng, người dùng chọn "Email". Audit DevOps 31/10/2026 mục 2 ghi "không có cảnh báo nào". Claude chọn healthchecks.io, gói miễn phí tới 20 check, theo các lý do trên. 5/11/2026 người dùng nói "Làm cảnh báo", Claude đưa phần mã chưa commit của phiên 4/11 lên.

## Hiệu lực và giới hạn

ĐÃ CHỐT kênh email. Chi tiết ở [spec](../../specs/v7-canh-bao.md), cách cài ở [runbook](../v7-deploy-runbook.md#máy-canh-báo-email-canh-bao-01--timer-v7-watchdog). Không đổi DB, quyền hay tiền. Không có tên khách trong nội dung gửi đi.

Giới hạn:

- Phải có người tạo tài khoản healthchecks.io và đặt link ping lên `hao`; Claude không tự tạo tài khoản.
- Đang báo lỗi mà có thêm lỗi khác thì không có email mới, vì dịch vụ chỉ gửi khi đổi trạng thái. Danh sách mới nhất nằm ở trang của check và ở journal.
- Lỗi lẻ tự lành trong ngưỡng thì không báo, có chủ đích để không nhiễu.
- Dịch vụ ngoài hỏng thì không có email. Tab Việc cần làm vẫn hiện trạng thái đối soát.

**Đối chiếu 28/11/2026:** healthchecks.io đã có 8 check bật email; phần bổ sung 23/11/2026 ĐÃ TRIỂN KHAI trên `hao` (#607 và phần tay theo nhật ký); ĐÃ KIỂM CHỨNG 23/11/2026: `--test-fail` gửi 5 email DOWN rồi 5 email UP ([nhật ký](../deploys/2026-11-23-van-hanh-canh-bao.md)).

## Bổ sung 18/11/2026: nguồn booking và hộp việc

Người dùng bấm "Vá cảnh báo" sau buổi diễn tập sang tháng 12 trên bản sao; Claude đặt chi tiết. Không đổi kênh, không đổi DB, quyền hay tiền.

- **Nguồn booking ngừng thêm chuyến.** `CONT_NGUON` (biển) và `CONT_BO` (bộ) là tab gộp phía Sheet; tab tháng mới chưa vào tab gộp thì runner vẫn chụp đều nên phép kiểm tuổi bản chụp không thấy, chuyến mới im lặng không vào web. Máy canh báo khi một nguồn không có dòng nào mang ngày trong 3 ngày gần nhất. Đo từ 1/5/2026 hai nguồn chưa từng trống quá 2 ngày liền. Tết sẽ có email: là báo đúng, bấm Pause trên trang của check nếu muốn yên. Bảng PS (`CONT_MASTER`) không áp vì quá thưa; tab PS tháng mới không vào chỉ làm phí PS về chậm.
- **Hộp việc hỏng im lặng.** Bản chụp chuyến không đọc được thì hộp việc đánh lỗi mọi sổ, máy ngừng dán chuyến và ghi giá mà bộ đếm lỗi tự ghi vẫn 0. API đưa tình trạng hộp việc vào `/healthz` (chỉ số đếm, không mã sổ); máy canh báo khi không đọc được bản chụp, khi có sổ lỗi 2 lượt nền liền trở lên, hoặc khi hộp việc không tính lại quá 90 phút.

Chi tiết và ngưỡng ở [spec](../../specs/v7-canh-bao.md).

## Bổ sung 18/11/2026: lưới an toàn

Máy canh có thêm mục "lưới an toàn": bốn phép kiểm chỉ đọc trên sổ thật, quyết định riêng ở [`LUOI-AN-TOAN-01`](luoi-an-toan-01.md). Cùng kênh email, cùng luật nội dung (không tên khách, số tiền). Khác các mục cũ một điểm: máy canh ghi một file mốc trong thư mục riêng của nó (`/var/lib/v7-watchdog`) để so lượt sau với lượt trước.

## Bổ sung 18/11/2026: bản sao ngoài máy

Người dùng bấm "Làm cảnh báo" sau khi Claude báo lịch kéo trên một PC đã hỏng từ ít nhất 17/11 mà không ai hay, và nói rõ việc này cần cấp thêm quyền trên `hao`. Ngưỡng theo lời người dùng: không PC nào kéo quá 2 ngày. Claude đặt chi tiết.

- PC kéo bằng SFTP chỉ đọc nên `hao` chỉ còn dòng đăng nhập SSH. Máy canh đọc các dòng đó trong journal và so dấu vân với danh sách khóa kéo khai ở `/etc/webdebit/alert.env` (ngoài Git). Báo khi không khóa kéo nào đăng nhập quá 48 giờ, kèm giờ kéo cuối; không gửi IP hay khóa.
- Quyền hẹp hơn đề xuất ban đầu: drop-in `doc-log-ssh.conf` cho riêng unit `v7-watchdog` nhóm `systemd-journal`; user `v7app` (cũng chạy API) không được thêm nhóm.
- Giới hạn: đăng nhập chưa chắc là kéo xong; kết quả `PASS` chỉ nằm ở `pull.log` trên PC. PC tắt cả hai ngày (nghỉ dài) thì có email: là báo đúng.

Triển khai: [nhật ký 18/11/2026](../deploys/2026-11-18-canh-bao-keo-ngoai-may.md).

## Bổ sung 23/11/2026: nhiều check, máy đối soát chạy mà không ghi, máy kéo tự báo

Audit vận hành chỉ đọc 23/11/2026 (mục O2, O4, O8) kết luận: mọi cảnh báo dùng chung một check nên một lỗi kéo dài che lỗi mới. Người dùng yêu cầu mở phiên sửa; Claude đặt chi tiết. Không đổi kênh, DB, quyền hay tiền.

- **Nhiều check.** Phép kiểm chia bốn nhóm: tiền (web, đối soát, bản chụp, nguồn chuyến, hộp việc, timer của các máy theo Sheet), lưới an toàn, sao lưu (timer sao lưu, đĩa, bản sao ngoài máy), Zalo (máy Zalo, bot). Nhóm có link riêng (`WEBDEBIT_ALERT_PING_URL_TIEN`, `_LUOI`, `_SAOLUU`, `_ZALO` trong `/etc/webdebit/alert.env`) thì báo về check của nó; chưa có thì về check chính như trước. Lưới an toàn chưa có link riêng thì đi chung check tiền. Check chính luôn nhận một ping mỗi lượt: khi mọi nhóm có check riêng nó chỉ còn là **nhịp sống**, không bao giờ Pause; nghỉ dài muốn yên thì Pause check của nhóm, không Pause nhịp sống.
- **Lưới an toàn tách riêng** vì nó đỏ tới khi có người chấp nhận ([`LUOI-AN-TOAN-01`](luoi-an-toan-01.md)); chung check với tiền thì lượt máy đối soát ghi sai sau đó không có email.
- **Máy đối soát chạy mà không ghi** (O4): báo khi `reconcile.json` ghi `mode` khác `fix` (unit thiếu `--fix`), và khi cầu dao hơn 40 khách lệch giữ hai lượt liền (đọc lượt trước trong `reconcile-log.jsonl`). Một lượt quá 40 thì chưa báo: thường là Sheet đang sửa dở.
- **Máy kéo bản sao tự báo** (O8): PC kéo xong (`PASS`) thì ping check riêng của PC đó, lỗi thì ping `/fail`; link nằm trong một file trên PC (`--ping-url-file`), không trong lệnh hay Git. Phép kiểm đăng nhập SSH của máy canh giữ nguyên.
- `--test-fail` gửi thử tới mọi check đang cấu hình, mỗi check một email. Thử thật 23/11/2026: đủ 5 email tới hộp thư (E3 của
  [checklist chuyển hẳn](../chuyen-han-checklist.md) đạt).
- **Máy 15 phút trong API** (O4, sau khi phiên sửa máy giá merge): `/healthz` phần `inbox` thêm số lỗi của máy ở lượt nền
  vừa xong và số lượt liền có lỗi, cờ đang bật (`WEBDEBIT_AUTO_SHEET`) và lần ghi cuối. Nhóm tiền báo khi lỗi lặp hai lượt
  liền, hay khi thiếu một cờ trong `WEBDEBIT_ALERT_AUTO_FLAGS` (mặc định đủ các cờ như `hao` đang bật; từ 4/12/2026 thêm `table` của [`BANG-GIA-06`](bang-gia-06.md)). Cố ý tắt cờ thì sửa
  biến này trong `alert.env` cùng lúc; không sửa thì email là đúng ý (drop-in sửa tay làm rơi cờ là chuyến, giá ngừng vào web
  mà web vẫn 200).

Cách cài: [runbook](../v7-deploy-runbook.md#máy-canh-báo-email-canh-bao-01--timer-v7-watchdog), tổng quan vận hành: [van-hanh.md](../van-hanh.md).

## Bổ sung 25/11/2026: bản giờ ra ngoài

Phiên điều phối giao làm trước 1/12/2026 vì từ ngày đó web là sổ duy nhất ([`WEB-CHINH-01`](web-chinh-01.md)); Claude đặt chi
tiết. Không đổi kênh, DB, quyền hay tiền. Timer mới `v7-backup-offsite-hourly` vào nhóm sao lưu của máy canh (ngưỡng 12 giờ
như bản giờ). PC kéo bản giờ ping **một check chung** `webdebit kéo bản giờ` (một PC kéo được là đủ; lịch cron mỗi giờ
6–22, chờ 3 giờ), không thêm check theo từng PC. Mọi PC tắt cả ngày thì có email: là đúng, vì không bản giờ nào rời `hao`.
Cách cài: [O7 của runbook](../v7-deploy-runbook.md#o7-bản-giờ-ra-ngoài--timer-v7-backup-offsite-hourly-bổ-sung-25112026).

## Bổ sung 3/12/2026: ổ cứng sắp hỏng

Người dùng hỏi có cần thuê VPS không; Claude khuyên chưa cần (tải nhỏ), chỗ yếu là `hao` (laptop 2011, một ổ HDD, không pin,
chưa UPS) và web là sổ duy nhất từ 1/12/2026 ([`WEB-CHINH-01`](web-chinh-01.md)). SMART đọc tay cùng ngày: ổ khỏe, không sector
hỏng, không lỗi. `smartd` đã chạy trên `hao` nhưng không báo ra ngoài. Người dùng chưa có tiền thuê VPS, chọn "Có, nối cảnh báo"
khi Claude nêu đây là việc mới trong lúc đóng băng ([`DONG-BANG-01`](dong-bang-01.md)); Claude đặt chi tiết. Không đổi kênh, DB,
quyền hay tiền.

- Timer root `webdebit-smart` mỗi giờ ghi `smartctl --json` từng ổ (không USB) ra `/var/lib/webdebit-smart`; máy canh chỉ đọc file
  đó, vì nó chạy dưới `v7app` không có quyền đọc thẳng ổ. Unit chạy script shell, không chạy mã của release dưới root.
- Báo về nhóm **sao lưu** (không thêm check trên healthchecks.io): ổ tự báo hỏng, có sector đọc không được, kết quả cũ quá 3 giờ;
  số sector đã thay hay lỗi của ổ tăng thì báo 24 giờ rồi tự hết, để ổ đã thay vài sector mà vẫn chạy không làm nhóm sao lưu đỏ
  mãi và che lỗi sao lưu.
- Giới hạn: SMART không bắt được mọi kiểu hỏng (ổ có thể chết đột ngột không báo trước); lưới thật vẫn là bản sao kéo về PC.
  Chưa canh nhiệt độ và chưa đặt lịch tự kiểm (self-test) của ổ.

Chi tiết ở [spec](../../specs/v7-canh-bao.md), cách cài ở
[runbook](../v7-deploy-runbook.md#ổ-cứng-bổ-sung-3122026--timer-webdebit-smart). ĐÃ TRIỂN KHAI trên `hao` 3/12/2026:
[nhật ký](../deploys/2026-12-03-canh-bao-o-cung.md).

## Bổ sung 8/12/2026: diễn tập phục hồi

Nhóm **sao lưu** thêm mục "diễn tập phục hồi": PC kéo bản sao mỗi tuần tự phục hồi thử bản mới nhất và gửi kết quả lên `hao`
([`PHUC-HOI-THU-01`](phuc-hoi-thu-01.md), ĐỀ XUẤT). Máy canh báo khi lượt gần nhất hỏng (nêu bước, giờ, PC) hoặc 8 ngày không
có lượt đạt (`WEBDEBIT_ALERT_RESTORE_DAYS`); thư mục kết quả chưa có thì im. Không thêm check, không đổi kênh, DB, quyền hay
tiền; nội dung báo chỉ có giờ, tên bước, nhãn PC.

## Bổ sung 8/12/2026: lưu WAL

Nhóm **sao lưu** thêm mục "lưu WAL" cho lưu WAL liên tục bằng pgBackRest ([`WAL-PITR-01`](wal-pitr-01.md), ĐỀ XUẤT; kho trên máy cài trên `hao` 9/12/2026).
Máy canh đọc hai file trạng thái do timer `webdebit-wal-status` (dưới `postgres`) ghi ở `/var/lib/webdebit-wal`, không đọc khóa
kho. Báo khi lưu WAL tắt, đẩy lỗi quá 30 phút, chậm từ 8 đoạn, kho lỗi hay chưa có bản nền, bản nền mới nhất của một kho quá
26 giờ hay lỗi checksum, file trạng thái cũ quá 1 giờ; thư mục chưa có thì im. Nội dung báo chỉ có giờ, tên đoạn WAL, số kho,
dòng đầu thông báo của pgBackRest (cắt 120 ký tự). Không thêm check, không đổi kênh.

## Bổ sung 9/12/2026: job giấy bảo hiểm Zalo

Phiên rà việc tắt task Windows giao ngày 9/12/2026: F3 của [`BAO-HIEM-ZALO-01`](bao-hiem-zalo-01.md), vì ngày 8/12/2026 bộ tải
trên `hao` đứng 36 phút mà không gì báo. Claude đặt chi tiết. Không thêm check, không đổi kênh, DB hay tiền.

- Nhóm **Zalo** thêm mục "giấy bảo hiểm Zalo": bộ tải và bộ đọc booking (extension trong container `webdebit-zalo-web`), bước
  nhập (cron 5 phút), bước ghi phí (cron 15 phút). Canh cả ngày đêm vì job chạy trên `hao`; máy Zalo ở PC vẫn chỉ 7–20 giờ.
  Từ 16/12/2026 (F4) kênh bot Zalo làm việc của bộ tải và bộ đọc booking: báo khi kênh chưa đọc lại hai nhóm quá 45 phút, đọc lỗi,
  sót tin hay còn giấy chưa tải được; mốc "chưa mở nhóm" bỏ.
- File của job nằm trong nhà `aohanh`, còn máy canh chạy dưới `v7app` với `ProtectHome=true`. Không nới quyền nhà `aohanh` hay
  sandbox của unit: script `insurance_watch_copy.sh` trong crontab của `aohanh` chép ba file trạng thái sang
  `/srv/v7/insurance/watch/` (nhóm `v7app`), máy canh chỉ đọc bản chép. Bước chép dừng thì chỉ báo câu đó.
- Nội dung báo chỉ có giờ, số đếm và trạng thái; chữ lỗi của trình duyệt không vào câu báo (có thể mang tên nhóm).
- Giới hạn: chung check với máy Zalo và bot, nên khi nhóm Zalo đang đỏ vì máy Zalo thì lỗi mới của job không có email mới.
  Gỡ cùng ngày bằng check riêng (mục dưới).

Chi tiết ở [spec F3](../../specs/v7-bao-hiem-zalo.md#f3-cảnh-báo-khi-job-đứng-giao-9122026), cách cài ở
[runbook](../v7-deploy-runbook.md#giấy-bảo-hiểm-zalo-bổ-sung-9122026--bước-chép-insurance_watch_copysh). ĐÃ TRIỂN KHAI trên
`hao` 9/12/2026: [nhật ký](../deploys/2026-12-09-canh-bao-bao-hiem-zalo-f3.md).

## Bổ sung 9/12/2026: check riêng cho giấy bảo hiểm

Người dùng chọn "Tách check riêng" ngày 9/12/2026 (chat, qua phiên rà việc tắt task Windows) sau khi Claude báo nhóm Zalo đỏ
suốt 7–20 giờ (máy Zalo ở PC im từ 4/12/2026, kênh bot không nối với bộ não), nên ban ngày lỗi mới của job giấy bảo hiểm không có
email. Claude đặt chi tiết. Không đổi kênh, câu báo, DB hay tiền.

- Nhóm thứ năm **bảo hiểm** (`baohiem`) nhận mục "giấy bảo hiểm Zalo" từ nhóm Zalo. Link riêng `WEBDEBIT_ALERT_PING_URL_BAOHIEM`
  (check `webdebit giấy bảo hiểm`, chu kỳ 15 phút, chờ 45 phút); chưa có thì đi chung check Zalo như trước, không có cả hai thì
  về check chính.
- `--test-fail <nhóm>` chỉ gửi thử tới check nhóm đó đang báo về, để thêm một check không làm các check khác đỏ giả;
  `--test-fail` không kèm nhóm vẫn gửi mọi check.

Chi tiết ở [spec F3](../../specs/v7-bao-hiem-zalo.md#f3-cảnh-báo-khi-job-đứng-giao-9122026), cách cài ở
[runbook](../v7-deploy-runbook.md#nhiều-check-bổ-sung-23112026-audit-vận-hành-o2).

## Bổ sung 9/12/2026: làm mới bản thử

Phiên điều phối giao ngày 9/12/2026, người dùng đồng ý ("Làm luôn") sau khi Claude báo lượt làm mới bản thử
(`v7-staging-refresh`, [`MIGRATION-BAN-THU-01`](migration-ban-thu-01.md)) lỗi thì chỉ `systemctl --failed` thấy. Claude đặt
chi tiết. Không đổi kênh, DB, quyền hay tiền.

- Mục "làm mới bản thử" chỉ hỏi systemd, không đọc DB. Báo khi timer không `active`, lượt gần nhất không `success` (nêu bước
  theo mã thoát: mã 6 là bản thử có migration máy thật chưa có, mã 7 là không đọc được quyền DB thật), hay lượt thành công gần
  nhất quá 26 giờ. Unit chưa cài thì im.
- Nhóm mới **bản thử** (`banthu`), không vào nhóm tiền vì bản thử không phải máy thật, không làm dừng sổ. Chưa có link riêng
  `WEBDEBIT_ALERT_PING_URL_BANTHU` thì đi chung check sao lưu (lượt làm mới là một lần phục hồi bản sao lưu), không có cả hai
  thì về check chính. Có chỗ cho check riêng vì mã 6 kéo dài tới khi migration lên máy thật, chung check thì che lỗi sao lưu
  mới; tạo check riêng là việc của chủ sổ.
- Giới hạn: systemd không giữ kết quả qua khởi động lại, nên lượt lỗi ngay trước khi `hao` khởi động lại chỉ được báo ở lượt
  đêm sau.

Chi tiết ở [spec](../../specs/v7-canh-bao.md), cách cài ở
[runbook](../v7-deploy-runbook.md#máy-canh-báo-email-canh-bao-01--timer-v7-watchdog).

## Bổ sung 9/12/2026: kênh bot Zalo chưa cài

Người dùng nói "ok sửa" ngày 9/12/2026 khi Claude báo mục "Bot Zalo: tiến trình kênh không nối với bộ não". Đọc trên `hao` thấy
không có lỗi mới: kênh `v7-zalo-kenh` chưa từng cài (chờ nick phụ, runbook ZALO-BOT-01). Cờ trả lời `WEBDEBIT_ZALO_BOT=1` bật
cho ô chat web từ 4/12/2026, nên kênh luôn "offline", và mục này đỏ suốt 7–20 giờ mỗi ngày. Mỗi lần bộ não khởi động lại, số
phút đếm lại từ đầu. Claude đặt chi tiết. Không đổi kênh, nhóm, câu báo, DB hay tiền.

- Máy canh hỏi systemd `LoadState` của `v7-zalo-kenh.service`. `not-found` thì bỏ dòng kênh. Bộ não im, bộ não báo lỗi, hạn
  mức và lượt tự kiểm công cụ vẫn báo như cũ.
- Hỏi systemd lỗi thì coi như kênh đã cài và vẫn báo, để kênh hỏng thật không bị giấu.
- Cài kênh theo runbook thì unit có mặt và mục kênh tự canh lại, không cần sửa máy canh.

Chi tiết ở [spec bot Zalo](../../specs/zalo-bot.md), test ở `tests/test_zalo_bot.py`.

## Bổ sung 9/12/2026: mọi job trên máy PC và container

Theo [`JOB-01`](job-01.md) phần 2 (người dùng giao "Làm phần 2" ngày 9/12/2026). Máy canh có nhóm mới `maypc`, báo về check
riêng `WEBDEBIT_ALERT_PING_URL_MAYPC` như đề xuất của spec (câu hỏi "check riêng hay gộp Zalo" người dùng chưa trả lời, nên theo
mặc định đã ghi trong `JOB-01`); chưa có check thì về check chính. Claude đặt chi tiết:

- Máy PC (MSI, `anhhao`) báo 5 phút một lần lên `hao`. Máy im quá 20 phút trong 7–20 giờ thì báo; giờ im tính theo giờ sửa file
  trên `hao`. Máy chưa từng báo là chưa cài: im.
- Job `alert: may-pc` trên PC: tắt, không thấy trên máy, lỗi 2 lượt liền, quá `late_after` chưa chạy, task chạy suốt
  (`always_on`) không chạy; Hermes gateway không chạy khi máy có job Hermes cần canh. Job `paused`/`off` mà đang bật cũng báo.
  Một lượt lỗi chỉ hiện trên tab.
- Container `alert: may-pc` trên `hao` (hai container Hermes, theo câu 4 của `JOB-01`): không chạy thì báo cả ngày đêm.
- Job đã có check khác (`zalo`, `sao-luu`…) chỉ hiện trên tab, không gửi email lần hai.

Chi tiết ở [spec](../../specs/van-hanh-danh-sach-job.md#phần-2-máy-tự-báo-máy-canh-và-tab-máy-chạy), cài theo
[runbook](../v7-deploy-runbook.md#mọi-job-máy-pc-tự-báo-container-trên-hao-bổ-sung-9122026--webdebit-job-report-task-webdebit-job-report),
test ở `tests/test_v7_job_status.py`, `tests/test_v7_watchdog.py`.

## Bổ sung 15/12/2026: Zalo đứng tin mà vẫn báo đang nối

Giao ngày 15/12/2026 qua phiên điều phối, sau khi Zalo trên máy Zalo bị đăng xuất gần 4 giờ mà máy canh không báo: khóa đọc tin
còn trong bộ nhớ nên trạng thái vẫn `attached`. Claude đặt chi tiết. Không đổi kênh, nhóm, luật "Zalo chưa mở" và "chưa đọc
được tin", DB hay tiền.

- Vẫn `attached` mà quá 90 phút của ngày làm việc (7:00–20:00 giờ VN, đồng hồ chạy từ 7:00) không có tin mới nào thì nhóm Zalo
  báo: mở Zalo trên máy Zalo xem có đang ở màn đăng nhập không. Tab Máy chạy, đầu trang Chat và Thu chi nói cùng luật.
- Ngưỡng đo trên giờ tin thật 31/10–23/11/2026: 90 phút báo giả 1 ngày trong 24, là một chủ nhật.

Luật, cách đo và giới hạn ở [spec máy Zalo](../../specs/zalo-agent.md#đứng-tin-khi-vẫn-attached-15122026), test ở
`tests/test_v7_watchdog.py`, `tests/test_v7_machine.py`.

## Bổ sung 15/12/2026: kênh bot Zalo đứng tin

Người dùng giao "Làm đi" trong chat ngày 15/12/2026, khi Claude đề xuất đem luật đứng tin ở mục trên sang bot Zalo và cho kênh tự
đăng nhập lại trước khi báo. Claude đặt chi tiết. Không đổi nhóm, email, DB hay tiền.

- Kênh `online` mà quá 90 phút của ngày làm việc không có tin nào thì tự đăng nhập lại đúng một lần, bằng file đã lưu như lượt 04:30.
- Đăng nhập lại xong mà quá 15 phút vẫn không có tin nào thì nhóm Zalo báo: nhắn thử nick của bot, không thấy trả lời thì quét QR lại.
  Tab Máy chạy và trang Bot Zalo tô vàng.
- Một lần mỗi đợt đứng tin, vì kênh chạy bằng nick làm việc ([`ZALO-BOT-01`](zalo-bot-01.md#kênh-dùng-nick-làm-việc--đã-chốt-11122026)).
  Bị phiên khác đá thì vẫn chờ người như trước.

Luật và số đo ở [spec bot Zalo](../../specs/zalo-bot.md#phần-1-kênh-zalo), nâng kênh theo
[runbook](../v7-deploy-runbook.md#bot-zalo-hỏi-đáp-zalo-bot-01--unit-v7-zalo-bot-và-v7-zalo-kenh), test ở
`tools/zalo_bot/kenh/test-kenh.js`, `tests/test_zalo_bot.py`.

## Bổ sung 23/12/2026: bot WeChat hỏi đáp

ĐÃ CHỐT, ĐÃ TRIỂN KHAI, ĐÃ KIỂM CHỨNG trên `hao` 23/12/2026 ([nhật ký](../deploys/2026-12-23-bot-wechat-quyen-doc-hai-check.md)). Người dùng giao chuẩn bị, xem PR nháp, rồi duyệt
từng phần trong cùng ngày: quyền đọc và hai check, merge, dừng thử. Trước đó máy canh không kiểm hai unit của
bot WeChat, nên bot dừng thì chỉ biết khi có người hỏi mà không được trả lời.

ĐÃ CHỐT (người dùng, 23/12/2026): mục tiêu báo trong **35 phút** cho giai đoạn một người dùng, tức ngưỡng 15 phút và máy canh 15 phút một lượt như hiện nay.

ĐỀ XUẤT, chưa chốt: mục tiêu **20 phút** trước đợt thử rộng. Cần máy canh chạy 5 phút một lần và ngưỡng 10 phút: chậm nhất khoảng 19 phút. Đổi lại gấp ba lượt chạy. Chỉ hạ
ngưỡng thì không đủ: 3 phút vẫn mất tới 22 phút vì phải chờ lượt kế.

Claude đặt chi tiết: phép kiểm, ngưỡng, câu báo và những gì không bắt được ở [spec](../../specs/v7-canh-bao.md#bot-wechat-bắt-được-gì-không-bắt-được-gì). Hai check riêng là điều
kiện trước khi merge: một check chỉ đỏ khi không ai được bot trả lời, một check cho phần đỏ kéo dài. Phần sau không bao giờ về check chính, vì ở đó nó che cả email "hao tắt".
Không đổi bot, kênh, DB, tiền hay phép kiểm bot Zalo.

ĐÃ CHỐT (người dùng, 23/12/2026): cho máy canh đọc file trạng thái bằng drop-in của riêng unit máy canh (gắn đúng một file `status.json`, chỉ đọc, `BindReadOnlyPaths`), và tạo hai
check riêng. ĐÃ TRIỂN KHAI trên `hao` cùng ngày ([nhật ký](../deploys/2026-12-23-bot-wechat-quyen-doc-hai-check.md)). So với
mở thư mục 0751, nhóm riêng, ACL và thư mục trạng thái riêng, cách này cho đọc ít nhất, không đổi quyền file nào của bot, không cài gói, không khởi động lại bot.

Cài và quay lại theo [runbook](../v7-deploy-runbook.md#bot-wechat-bổ-sung-23122026).

## Bổ sung 25/12/2026: lượt gắn ảnh của Zalo audit viewer

Từ 3/12 tới 25/12/2026 mọi lượt gắn ảnh của Zalo audit viewer trên PC đều lỗi mà không ai biết: viewer chỉ ghi lỗi vào file
`media-worker.json` của nó. Phiên sửa lỗi đó giao việc này kèm luật gợi ý; Claude đặt chi tiết. Dùng đúng đường có sẵn (nhịp tim của
agent Zalo, máy canh trên `hao`, email). Không đổi trang nào trên web, DB hay tiền.

- **Báo khi** lỗi liền từ 3 lượt và đã quá 15 phút, hoặc PC chạy đủ 24 giờ (Zalo đang nối) mà không lượt nào xong.
- **Không báo khi lượt chỉ chậm:** PC bận thì một lượt mất tới 45 phút. Giờ PC tắt, ngủ hay Zalo chưa mở không tính vào 24 giờ.
  File trạng thái thiếu hay hỏng thì chờ theo luật 24 giờ.
- **Một email khi bắt đầu lỗi, một email khi hết:** chỉ một lượt xong mới tính là hết lỗi; viewer chạy lại hay PC tắt thì không. Canh cả ngày
  đêm, khác phần còn lại của nhóm Zalo (7:00–20:00), vì nghỉ lúc 20:00 thì một lỗi kéo dài thành hai email mỗi ngày.
- **Chỉ gửi** mã lỗi, số đếm và giờ. Câu lỗi của Windows có thể chứa đường dẫn hay tên file nên chỉ lấy tên lớp lỗi.
- Nhóm riêng `anhzalo`, link riêng `WEBDEBIT_ALERT_PING_URL_ANHZALO`; chưa có thì đi chung check Zalo.

CÒN MỞ: chủ sổ có tạo check riêng không. Đi chung thì check Zalo đang đỏ sẵn vì việc khác sẽ che email của phần này, và ngược lại.

Khuôn dữ liệu ở [spec máy Zalo](../../specs/zalo-agent.md#hợp-đồng-dữ-liệu-giữa-máy-zalo-và-hao), cài theo
[runbook](../v7-deploy-runbook.md#nhiều-check-bổ-sung-23112026-audit-vận-hành-o2), test ở `tests/test_zalo_viewer_photos.py`.
