# Cổng 8445 giữ kết nối giữa các yêu cầu (GIU-KET-NOI-01)

Trạng thái: ĐÃ CHỐT, ĐÃ TRIỂN KHAI trên `hao` 3/12/2026 18:39 giờ VN (#786, `Deploy hao` theo SHA `0af28ba`), ĐÃ KIỂM CHỨNG (số đo cuối spec). Người dùng hỏi "vậy giờ nên nâng cấp gì tiếp", Claude đo rồi đề xuất ba việc;
người dùng chọn việc này ("Làm luôn"). Cách làm do Claude chọn theo [`CLAUDE-ALL-01`](../docs/decisions/claude-all-01.md).
Phạm vi: tầng HTTP của `v7_ledger_api.py` trên cổng HTTPS trực tiếp 8445. Không đổi SQL, luật tiền, thân JSON, giao diện, cổng
8780 (Tailscale Serve 8443 đi vào đây) hay cấu hình `hao`.

## Người dùng và luồng

Người dùng mở web qua tên miền riêng cổng 8445. Mỗi lần mở trang, trình duyệt hỏi lại khoảng 15 file giao diện (ETag → 304)
và gọi vài API; mỗi tab gửi nhịp presence 10 giây một lần. Màn hình không đổi. Sau thay đổi, chuyển trang và đọc sổ nhanh hơn:
yêu cầu đi trên kết nối đã mở sẵn, không phải nối máy và bắt tay TLS lại từ đầu.

## Số đo trước khi làm

3/12/2026, đo từ PC cùng mạng văn phòng với `hao` qua cổng 8445 (curl, mỗi yêu cầu một kết nối như trình duyệt đang chịu):

| Phần | Thời gian |
| --- | --- |
| Tra tên miền | ~20 ms (có lần 110 ms) |
| Nối TCP | 17–38 ms |
| Bắt tay TLS | 25–107 ms |
| Máy chủ làm (file tĩnh nhỏ) | 6–30 ms |
| `GET /api/v7/ledger` một sổ 5 KB, trọn lượt | trung vị 126 ms, p90 188 ms (581 mẫu lúc rảnh) |

Cổng 8445 là `ThreadingHTTPServer` HTTP/1.0: trả lời xong là đóng kết nối, nên phần mở kết nối chiếm phần lớn thời gian của
một yêu cầu nhỏ. Một máy người dùng ngoài mạng văn phòng đi qua trạm chuyển tiếp của Tailscale (168 ms mỗi lượt đi về):
ước tính mỗi yêu cầu ~0,5 giây chỉ để mở kết nối (TCP + TLS + yêu cầu, ba lượt), giữ kết nối thì còn ~0,17 giây (một lượt).
Số này tính từ độ trễ đo được, chưa đo trên chính máy đó.

## Thiết kế

1. **Chỉ cổng 8445** (`TailnetHTTPSServer.keep_alive = True`) nói HTTP/1.1 và giữ kết nối; cổng 8780 vẫn HTTP/1.0 như cũ
   (trình duyệt tới Tailscale Serve đã đi HTTP/2; chặng Serve → API trên loopback rẻ), bot Zalo dùng cùng lớp server cũng vậy.
2. **Chờ yêu cầu kế tối đa `KEEP_ALIVE_SECONDS` = 30 giây** (hơn nhịp presence 10 giây, nên tab đang mở giữ được kết nối), xem
   socket mỗi 0,5 giây. Đóng sớm hơn khi:
   - API đang dừng êm (`STOPPING`, KHOI-DONG-LAI-01): kết nối rảnh đóng ngay, yêu cầu đang chạy trả lời kèm `Connection: close`;
   - server hết suất cho kết nối mới (`WORKERS` = 96 mỗi cổng, một suất một kết nối như cũ): kết nối rảnh nhường suất, kết nối mới
     không phải đợi 30 giây.
   Trình duyệt gửi lại yêu cầu nếu kết nối đã dùng bị đóng trước khi có trả lời (cuộc đua quen của keep-alive, giống hết hạn rảnh).
3. **Trạng thái từng yêu cầu không rớt sang yêu cầu sau** trên cùng kết nối: header, đã đọc thân, đã gửi đầu trả lời, mã trả lời,
   người làm; hạn đọc phần đầu (`HEAD_SECONDS`) tính từ lúc yêu cầu kế bắt đầu tới.
4. **Đóng kết nối sau trả lời** (có `Connection: close`) khi: mã lỗi ≥ 400, thân yêu cầu chưa đọc hết, luồng SSE, media Range,
   client xin đóng, đang dừng êm. Mọi trả lời giữ kết nối đều có `Content-Length` (304 không có thân).
5. Giữ nguyên: bắt tay TLS trong luồng xử lý có hạn 5 giây, hạn đọc phần đầu/thân, trần thân, trần luồng, gzip, ETag.

## Tiêu chí xong

- [x] Test (socket thật trên loopback): hai yêu cầu trên một kết nối dùng chung socket, trả lời HTTP/1.1; GET sau POST cũng vậy;
      `Expect: 100-continue` không làm hỏng trả lời sau.
- [x] Test: yêu cầu lỗi sau một yêu cầu thành công vẫn nhận đúng JSON lỗi (trạng thái không rớt), rồi kết nối đóng có báo trước.
- [x] Test: thân chưa đọc hết thì đóng; rảnh quá hạn thì đóng; `STOPPING` thì kết nối rảnh đóng dưới 1,5 giây và trả lời có
      `Connection: close`; hết suất thì kết nối rảnh nhường, kết nối mới được trả lời dưới 2 giây.
- [x] Test: cổng thường (8780) vẫn HTTP/1.0, đóng sau mỗi trả lời; cổng TLS thật giữ kết nối qua hai yêu cầu.
- [x] `npm run check` và `node scripts/check-secrets.js` xanh; CI xanh.
- [x] Trên `hao` sau deploy: curl hai yêu cầu một lệnh thấy dùng lại kết nối; đo lại trọn lượt đọc sổ và file tĩnh từ PC, ghi số
      vào spec này; lượt restart kế (deploy) vẫn dừng êm, journal không có traceback.

## Số đo sau triển khai (3/12/2026)

Cùng cách đo như trước (`node` từ PC cùng mạng văn phòng, mỗi 2 giây một vòng: hộp việc, một sổ 5 KB, một file tĩnh). `fetch`
của node giữ kết nối khi máy chủ cho; trước đó cổng HTTP/1.0 nên vòng nào cũng nối lại.

| Lúc rảnh (trung vị / p90) | Trước (581 mẫu) | Sau (82 mẫu) |
| --- | --- | --- |
| File tĩnh nhỏ | 17 / 89 ms | 4 / 5 ms |
| `GET /api/v7/inbox` | 25 / 111 ms | 13 / 14 ms |
| `GET /api/v7/ledger` một sổ | 126 / 188 ms | 117 / 151 ms |

- curl ba URL trong một lệnh: chỉ lượt đầu nối mới (32–145 ms với file tĩnh), hai lượt sau đi trên cùng kết nối (5 ms).
- Phần nhanh lên lớn nhất là đuôi chậm (p90) và các yêu cầu nhỏ; đọc sổ giờ gần như toàn là thời gian máy chủ làm (~110 ms).
  Node và trình duyệt giữ DNS và nối lại TLS nhanh nên phần mở kết nối với chúng nhỏ hơn số curl ở bảng đầu spec.
- Restart tay lúc 11:41:16 UTC khi đang có kết nối giữ mở: dừng êm 0,4 giây; một lượt đọc sổ chờ 1,4 giây, không lượt nào lỗi.
- Máy ngoài văn phòng đi qua trạm chuyển tiếp: chưa đo trên chính máy đó.
