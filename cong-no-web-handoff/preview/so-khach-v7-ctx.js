/* Sổ khách V7 bản live — hợp đồng ctx giữa lõi (initLive trong so-khach-v7-ui.js) và các phần so-khach-v7-*-ui.js.
 *
 * FIELDS: mỗi trường của ctx → [ai ghi, kiểu, ai đọc, ý nghĩa]. "core" là lõi; tên khác là tên phần trong PARTS.
 *   Ai ghi "core+fee": lõi tạo trường, phần fee được gán qua setter. Kiểu: giá trị | hàm | đọc (getter, luôn là giá trị mới
 *   nhất) | đọc/ghi (getter + setter) | danh sách (phần đẩy thêm) | móc (phần có thể không ghi, ví dụ trang thiếu
 *   Presence; nơi đọc gọi bằng ?.).
 * PARTS: thứ tự cài các phần — cũng là thứ tự trình nghe sự kiện của chúng trên #app, trước trình nghe của lõi —
 *   kèm file và các trường của phần khác mà phần đó đọc ngay lúc cài (phải do phần đứng trước ghi).
 *
 * install() cài theo PARTS, không theo thứ tự thẻ <script>, và dừng ngay (lỗi nêu tên trường/phần) khi lõi đưa thiếu
 * hoặc thừa trường, thiếu phần, phần đọc lúc cài trường chưa có, hay phần ghi trường không khai.
 * test-so-khach-v7-ctx.js đối chiếu hợp đồng này với mã từng file (đọc, ghi, thứ tự gói). Thêm phần mới: khai trường nó
 * ghi/đọc ở FIELDS, thêm một dòng ở PARTS, thêm file vào so-khach-v7-live.pack.json rồi chạy
 * `node scripts/build-so-khach-pack.js`. */
const SoKhachV7Ctx = (() => {
  'use strict';
  const FIELDS = {
    // Lõi: dữ liệu và hàm dùng chung.
    root: ['core', 'giá trị', 'act ask cols copy debit edit entry fee feewait formula head held history loc month nhap note offset pay paycell payedit phone pin presence price ps sheet trips undo vat view', 'phần tử #app chứa cả sổ'],
    model: ['core', 'giá trị', 'act ask cols debit edit entry fee feewait formula held history loc month nhap offset paycell payedit phone price ps sheet trips vat', 'SoKhachV7Model — mọi phép tính tiền (ARCH-03)'],
    api: ['core', 'giá trị', 'act ask cols debit edit entry fee feewait held history images nhap note offset paycell payedit pin price ps sheet undo vat', 'phiên API của sổ (đọc, gửi lệnh, giữ phiên bản)'],
    live: ['core', 'giá trị', 'debit edit entry head images offset paycell payedit presence price', 'SoKhachV7Api (tên khách, câu báo dùng chung)'],
    customerId: ['core', 'giá trị', 'debit entry head images nhap offset payedit pin presence price ps sheet', 'mã khách của sổ đang mở'],
    escape: ['core', 'hàm', 'act ask cols debit edit entry fee formula head held history images loc month nhap note offset pay paycell payedit phone pin price ps sheet trips vat', 'thoát HTML (CongNoFormat.esc)'],
    fmt: ['core', 'hàm', 'ask entry held history month nhap pay payedit price trips', 'chuỗi VND nguyên → "1.234.567", số âm "−1.234.567" (CongNoFormat.money); trống → "—"'],
    cell: ['core', 'hàm', 'trips', 'ô <td> chữ đã thoát'],
    num: ['core', 'hàm', 'month pay trips', 'ô <td> số, căn phải'],
    empty: ['core', 'hàm', 'trips', 'ô <td> trống'],
    spanOf: ['core', 'hàm', 'edit offset paycell sheet', 'số cột của bảng chứa một hàng (để chèn hàng trải hết bảng)'],
    dateText: ['core', 'hàm', 'ask edit entry history images month note offset pay paycell payedit pin price ps sheet trips', 'yyyy-mm-dd → dd/mm/yyyy'],
    dayHtml: ['core', 'hàm', 'edit month pay paycell trips', 'dd/mm/yyyy → chữ ô ngày ghi dd/mm; năm nằm trong ô mà không vẽ, ngày của năm khác tháng đang xem thì hiện cả năm'],
    sheetDay: ['core', 'hàm', 'month trips', 'ngày trong ô Sheet (số ngày Excel, ISO có giờ) → dd/mm/yyyy'],
    dateInput: ['core', 'hàm', 'month offset', 'dd/mm/yyyy gõ vào → yyyy-mm-dd'],
    monthKey: ['core', 'hàm', 'ask cols edit entry held history loc month pay paycell payedit price ps sheet trips undo', 'ngày/tháng → "yyyy-mm"'],
    monthLabel: ['core', 'hàm', 'ask cols debit edit entry history loc month pay paycell payedit price ps sheet vat', '"yyyy-mm" → "7/2026"'],
    liveOpenMonth: ['core', 'giá trị', 'month', 'tháng hiện tại theo đồng hồ máy (giờ VN), khi server chưa trả today_month'],
    methods: ['core', 'giá trị', 'entry paycell', 'các hình thức thu'],
    fieldNames: ['core', 'giá trị', 'edit nhap trips','tên ô chuyến cho nhãn đọc màn hình'],
    moved: ['core', 'giá trị', 'edit trips undo', 'Map dòng vừa đổi ngày sang tháng khác → tháng cũ (edit ghi nội dung)'],
    ghosts: ['core', 'giá trị', 'edit month trips undo', 'dòng mờ "đã chuyển sang tháng" ở tháng cũ (edit ghi nội dung)'],
    sheetFieldLabel: ['core', 'hàm', 'sheet', 'tên cột Sheet trong khung đối chiếu'],
    resolvableSheetFields: ['core', 'giá trị', 'sheet', 'cột lệch Sheet được lấy theo Sheet'],
    moneyText: ['core', 'hàm', 'edit entry nhap payedit','chữ gõ vào → chuỗi VND nguyên (qua model)'],
    referenceFields: ['core', 'hàm', 'entry offset', 'ô Ghi chú của khung Ghi phiếu thu → { reference }'],
    showNotice: ['core', 'hàm', 'act ask cols copy edit entry fee feewait held images month nhap note offset paycell payedit pin price ps sheet undo view','băng thông báo trên sổ'],
    renderSnapshot: ['core', 'hàm', 'ps sheet', 'vẽ cả sổ từ một bản GET'],
    redraw: ['core', 'hàm', 'edit held history images month pay price undo', 'vẽ lại từ bản đang có (không tải lại)'],
    redrawWhenFree: ['core', 'hàm', 'fee images price', 'vẽ lại vì dữ liệu về muộn: trong #app đang có dòng hỏi hay ô đang gõ thì hoãn tới khi hết'],
    paintSoon: ['core', 'hàm', 'feewait held nhap','vẽ lại ở nhịp sau, khi tiêu điểm đã tới ô kế; đang gõ thì hoãn'],
    fitWaits: ['core', 'hàm', 'feewait nhap','nới bề ngang cột tại chỗ cho vừa số phí đang chờ ở ô, không vẽ lại sổ; bảng quá khung thì cột chữ nhường tạm tới lần vẽ sau'],
    submit: ['core', 'hàm', 'ask edit entry fee images vat', 'gửi lệnh; lỗi thì hiện ở băng thông báo'],
    columns: ['core', 'giá trị', 'edit held month nhap note price trips','khung cột hiện tại: count, keys (tên cột để ghi chú bám theo), trip, feeStart, unitPrice, tags, all, shipper, shipperCell, consignee, consigneeCell'],
    feeTypeName: ['core', 'hàm', 'cols edit fee feewait formula history nhap note ps trips', 'mã loại phụ phí → tên'],
    feeTypes: ['core+fee', 'đọc/ghi', 'core cols debit edit fee nhap ps','danh mục loại phụ phí (fee nạp)'],
    feeColumnIds: ['core', 'đọc', 'cols', 'cột phụ phí của sổ theo bản GET đang vẽ: bộ chung mọi sổ (COT-PHU-PHI-02) rồi cột riêng của sổ'],
    bookFeeIds: ['core', 'đọc', 'cols', 'cột riêng của sổ (sau bộ chung, chỉ sổ này; COT-PHU-PHI-03), theo thứ tự'],
    shownFeeIds: ['core', 'đọc', 'cols fee formula month ps trips', 'cột riêng đang hiện: có khoản trong tháng đang xem, hoặc mọi cột khi đã bấm Hiện (SO-GON-07)'],
    shownCols: ['core', 'đọc', 'formula month trips', 'cột phí vẽ ra theo thứ tự: Cước tàu, customs, domestic rồi các loại còn lại của shownFeeIds (COT-CUOC-TAU-01)'],
    oceanId: ['core', 'đọc', 'cols fee formula month trips', 'mã loại Cước tàu khi sổ có cột riêng đó, không thì null (COT-CUOC-TAU-01)'],
    feeEmpty: ['core', 'đọc', 'cols month', 'số cột riêng trống cả tháng đang xem (SO-GON-07)'],
    feeShowAll: ['core', 'đọc', 'cols month', 'đang hiện cả cột phí trống: tháng mở, hoặc đã bấm nút (SO-GON-07 sửa đổi 25/11 và 17/12/2026)'],
    keepFeeColumn: ['core', 'hàm', 'cols', 'cột vừa thêm: còn trống vẫn hiện tới khi tải lại hay bấm nút cột phí trống (COT-PHI-CANH-KHAC-01)'],
    toggleFeeColumns: ['core', 'hàm', 'month', 'đổi hiện/ẩn cột phí trống cho mọi tháng của lần mở sổ này rồi vẽ lại (SO-GON-07)'],
    snapshot: ['core', 'đọc', 'act ask cols debit edit entry fee formula held history images nhap note offset paycell payedit price ps sheet trips vat','bản GET đang vẽ'],
    historyOpen: ['core+history', 'đọc/ghi', 'edit history', 'khung Lịch sử đang mở'],
    busyChecks: ['core', 'danh sách', 'act ask cols core debit entry fee images note payedit pin price vat', 'hàm báo đang mở khung/nhập dở → tạm dừng tự cập nhật'],
    leaveChecks: ['core', 'danh sách', 'core entry fee feewait held nhap note payedit','hàm báo hộp phiếu thu còn chữ, ảnh chưa lưu, chữ gõ ở khung phụ phí, giá chưa ghi, phí chờ xóa → đóng tab thì hỏi trước'],
    // Phần vẽ vùng màn hình.
    pageHead: ['head', 'hàm', 'core', 'phần trái đầu trang: tên khách ▾, mặt hàng của sổ'],
    historyList: ['history', 'hàm', 'core', 'phần thân khung Lịch sử từ bản GET đang vẽ; thân GET không có events thì nạp riêng khi khung mở, theo version (MO-SO-NHANH-02)'],
    legacyTripRow: ['trips', 'hàm', 'month', 'hàng chuyến của dòng sổ gốc'],
    webTripRow: ['trips', 'hàm', 'month', 'hàng chuyến web'],
    sheetPendingRows: ['trips', 'hàm', 'month', 'hàng chuyến Sheet chờ duyệt/lệch chưa nối'],
    bookingMissingRows: ['trips', 'hàm', 'month', 'dòng mờ chuyến booking có mà sổ chưa có (DONG-MO-BOOKING-01)'],
    doubled: ['trips', 'hàm', 'core month', 'Map dòng → dòng cùng container, cùng ngày cũng đang tính tiền: có thể tính 2 lần (TINH-2-LAN-01)'],
    conflictsAfterRender: ['trips', 'hàm', 'core', 'tô dòng khác Sheet, nhãn nói tiền có đổi không và nút Xem, sau khi vẽ'],
    payBlock: ['pay', 'hàm', 'month', 'khối phiếu thu của một tháng: các phiếu, nút Xem cả, phiếu đã hủy (SO-KHACH-MOT-TO-01 (4))'],
    openPays: ['pay', 'hàm', 'entry loc', 'mở đủ danh sách phiếu khi phiếu cần tới (hàng truyền vào) đang bị gọn'],
    openTag: ['month', 'hàm', 'core entry', 'nhãn "tạm tính" của số nợ khi còn chuyến chưa tính đủ, lời nhắc ghi tháng nào còn mấy chuyến; đủ số thì rỗng'],
    sumProbe: ['month', 'hàm', 'core', 'bốn dòng số nợ của mọi tháng trong sổ, chỉ để đo bề ngang cột số nợ'],
    rowOrder: ['month', 'hàm', 'loc', 'Map khóa dòng chuyến → chỗ đứng trong bảng (THU-TU-TAU-01), cho nút "Đến dòng tiếp"'],
    monthSections: ['month', 'hàm', 'core', 'các bảng tháng và thanh chip tháng'],
    shownMonthKey: ['month', 'hàm', 'cols core entry loc trips vat', 'tháng sẽ vẽ của một bản GET, để dựng khung cột trước khi vẽ (SO-GON-07)'],
    shownMonthCurrent: ['month', 'hàm', 'core', 'tháng sẽ vẽ có phải tháng hiện tại không: tháng hiện tại hiện đủ cột phí, tháng cũ ẩn cột trống (SO-GON-07)'],
    monthsAfterRender: ['month', 'hàm', 'core', 'cuộn tới tháng của ?month= và tô chip tháng đang xem sau khi vẽ'],
    showMonth: ['month', 'hàm', 'entry phone ps undo', 'hiện chi tiết một tháng đang thu gọn (vẽ lại) trước khi tìm dòng của tháng đó'],
    goMonth: ['month', 'hàm', 'held loc nhap trips','người bấm sang tháng khác: như showMonth nhưng tháng đang xem còn ô gõ dở thì báo và trả về false'],
    locAfterRender: ['loc', 'hàm', 'core', 'tô dòng và thanh ?loc= sau khi vẽ'],
    locMonths: ['loc', 'hàm', 'month', 'tháng có dòng ?loc= cần xử lý (để tự hiện chi tiết)'],
    // Phần tính năng: hàm cho phần khác.
    missingPrice: ['loc', 'hàm', 'held month', 'các chuyến chưa có đơn giá của cả sổ: [{ key, month, counted }], chung cho chấm việc, nhãn tạm tính và ?loc=thieu-gia'],
    setHistory: ['history', 'hàm', 'edit', 'mở hay đóng khung Lịch sử rồi vẽ lại sổ'],
    reviewReasonText: ['history', 'giá trị', 'edit', 'lý do CHỜ KIỂM → câu tiếng Việt'],
    todayIso: ['offset', 'hàm', 'edit entry month paycell payedit sheet', 'hôm nay (giờ VN) dạng yyyy-mm-dd'],
    startOffset: ['offset', 'hàm', 'entry', 'kiểm phiếu cấn trừ từ sổ khác và mở hộp xác nhận; false khi là phiếu Cấn trừ thường'],
    openOffsetSource: ['offset', 'hàm', 'entry', 'hiện ô Lấy từ sổ của khung Ghi phiếu thu (menu Cấn trừ từ sổ khác…)'],
    openOffsetReceipt: ['offset', 'hàm', 'act', 'mở hỏi hủy/sửa khoản cấn trừ'],
    // NUT-XOA-DONG-02: việc làm với dòng — ⋯ cuối dòng, ô tích ở cột STT, thanh việc làm, hộp hỏi giữa màn.
    askRows: ['ask', 'hàm', 'act entry sheet', 'hộp hỏi giữa màn trước khi xóa/hủy dòng: các dòng, số nợ tháng trước → sau do máy chủ tính thử'],
    rowInfo: ['ask', 'hàm', 'act', 'tên, ngày, số tiền một dòng của bản GET đang vẽ ("trip:12", "legacy:5", "adjustment:3", "receipt:pid")'],
    rowPick: ['act', 'hàm', 'month trips', 'ô tích chọn dòng ở cột STT (dòng xóa được của tháng mở)'],
    rowMore: ['act', 'hàm', 'month pay trips', 'nút ⋯ cuối dòng mở danh sách việc của dòng'],
    rowPicks: ['act', 'hàm', 'fee', 'các dòng đang tích; { fee: true } chỉ các chuyến thêm phụ phí được'],
    rowPicksClear: ['act', 'hàm', 'fee', 'bỏ tích mọi dòng (thêm phụ phí nhiều chuyến xong)'],
    rowVatItem: ['act', 'hàm', 'note', 'mục menu bỏ hay tính lại VAT của một dòng ("trip:12", "legacy:5"); null khi không có gì để bỏ (VAT-MOT-CHUYEN-01)'],
    findRow: ['edit', 'hàm', 'undo', 'chuyến ("trip") hay dòng sổ gốc ("legacy") theo mã, trong bản GET đang vẽ'],
    openInfoEdit: ['edit', 'hàm', 'sheet', 'mở sửa một ô chuyến'],
    openCell: ['edit', 'hàm', 'nhap paycell','gọi khi sắp mở một ô để gõ: bỏ câu "Chưa lưu …" của ô, trả nội dung ô để lúc đóng đặt lại'],
    editAdjustment: ['edit', 'hàm', 'act', 'mở dòng sửa số/ghi chú của một điều chỉnh cả tháng tại chỗ (SUA-DC-THANG-01)'],
    markOf: ['edit', 'hàm', 'core fee', 'nhận dạng một ô/nút (thẻ, lớp đầu, data-*) để tìm lại sau khi sổ vẽ lại'],
    findMark: ['edit', 'hàm', 'core fee', 'tìm lại ô/nút của markOf trong bảng đang hiện'],
    writePrice: ['edit', 'hàm', 'held', 'ghi đơn giá của một ô như vừa gõ xong; false khi trang chưa nhận lệnh, lý do đã báo'],
    showRow: ['undo', 'hàm', 'edit', 'hiện một dòng ("trip-12", "legacy-5") ở tháng của nó rồi cuộn tới'],
    ghostsMoved: ['undo', 'hàm', 'edit', 'dòng vừa sang tháng khác: bỏ dòng mờ không còn đúng, dòng mờ còn lại chỉ sang tháng mới; true khi tháng đó đang có dòng mờ'],
    noteAfterRender: ['note', 'hàm', 'core', 'góc xanh và chữ rê chuột ở các ô có ghi chú, sau khi vẽ (GHI-CHU-CHUYEN-01)'],
    noteTip: ['note', 'hàm', 'view', 'chữ rê chuột của ô có ghi chú, kèm chữ đủ khi ô đang bị cắt "…"'],
    notesOf: ['note', 'hàm', 'phone', 'mọi ghi chú của một dòng ("trip:12"): tên cột, nội dung, người ghi và ngày'],
    focusMark: ['edit', 'hàm', 'core', 'ghi ô đang có tiêu điểm trước khi vẽ lại'],
    typedBoxes: ['edit', 'hàm', 'core', 'các ô sửa tại chỗ, ô điều chỉnh cả tháng đang mở mà chữ trong ô khác lúc mở: đóng tab lúc này thì hỏi trước'],
    dateWaits: ['edit', 'hàm', 'core', 'còn ngày gõ thêm đang đợi gửi (so-khach-v7-ngay-cho.js): đóng tab, tải lại hay bấm liên kết lúc này thì hỏi trước'],
    // Đơn giá lạ chờ ở ô và con trỏ của bảng chuyến (GIA-DON-VI-01).
    keepPrice: ['held', 'hàm', 'edit', 'ô giá vừa gõ xong: true khi không có gì để gửi (giá lạ thành số chờ, hay vừa bỏ số chờ), false thì nơi gọi gửi như mọi giá'],
    priceSaved: ['held', 'hàm', 'edit', 'giá của ô vừa thành lệnh ghi: bỏ số chờ của ô'],
    numberPlaced: ['held', 'hàm', 'feewait', 'phụ phí của ô vừa ghi: bỏ đúng số đó của đúng dòng đó khỏi câu "chưa ghi" ở dòng tổng'],
    midNumber: ['held', 'hàm', 'core', 'đang gõ dở một số ở chỗ sổ không nhận: như đang gõ trong ô nhập, chưa được vẽ lại sổ'],
    typedIn: ['held', 'hàm', 'edit', 'ô nhập này đã được gõ thật, kể cả khi chữ gõ ra đúng như lúc mở; Ctrl+Z về như lúc mở thì coi như chưa gõ'],
    heldPaste: ['held', 'hàm', 'edit', 'bắt đầu ghi các số vừa dán, [{ key, value, fee }], ô đã dán vào, dòng cuối có số: chỗ đang gõ dở đi theo như gõ liền từng ấy số; sổ có đúng số dán lúc nào thì bỏ giá chờ có từ trước ở dòng đó và số ấy trong câu "chưa ghi". Trả về hàm gọi khi lượt dán xong, dừng hay chưa rõ; gọi với false là chưa lệnh nào đi được, coi như chưa dán'],
    heldValue: ['held', 'hàm', 'edit', 'số đang chờ của một ô giá, để mở ô với đúng số đó; null khi không có'],
    heldClick: ['held', 'hàm', 'fee', 'cú bấm chuột này vừa đưa con trỏ tới ô chờ: chỉ mở câu hỏi, chưa mở ô sửa'],
    heldText: ['held', 'hàm', 'copy', 'số của sổ ở một ô giá hay ô phí có số chưa ghi, chữ số liền; trống khi sổ chưa có'],
    heldPrices: ['held', 'hàm', 'core debit month', 'mọi giá đang chờ của cả sổ: [{ key, month, value }], chung cho chấm việc, nhãn tạm tính, bề ngang cột và câu nhắc của Debit note'],
    enterFrom: ['held', 'hàm', 'edit','Enter ở một ô vừa ghi xong: xuống ô cùng cột hàng dưới; vừa trả lời một giá chờ thì về chỗ đang gõ dở, không chắc là ô nào thì tới ô dừng'],
    arrowFrom: ['held', 'hàm', 'edit', 'phím ↑ ↓ ở một ô: sang ô cùng cột; true khi có hàng để sang'],
    cursorHolds: ['held', 'hàm', 'view', 'chuyến này đang có con trỏ, hay có thể là chỗ đang gõ dở: đang lọc thì chưa ẩn'],
    clearStop: ['held', 'hàm', 'view', 'Esc: bỏ câu "Hết chuyến…" ở dòng tổng; true khi có câu để bỏ'],
    heldDraw: ['held', 'hàm', 'core', 'bọc một lần vẽ lại cả sổ: giữ số chờ, con trỏ và câu hỏi đang mở'],
    heldAfterRender: ['held', 'hàm', 'core', 'vẽ lại số chờ vào ô và câu ở dòng tổng, sau nhãn bảng giá và trước khi đếm việc'],
    tellUnsaved: ['edit', 'hàm', 'paycell', 'ghi câu Chưa lưu kèm chữ đã gõ cạnh một ô vừa đóng, giữ qua các lần vẽ sau; không đè câu báo đang hiện'],
    focusBack: ['edit', 'hàm', 'core', 'trả tiêu điểm về ô đó sau khi vẽ lại (không rơi về BODY)'],
    focusIfFree: ['edit', 'hàm', 'note sheet', 'việc cũ xong thì đưa con trỏ về một chỗ, chỉ khi con trỏ không đứng ở đâu (hay còn ở chỗ của chính việc đó); người dùng đã sang ô khác thì để yên và trả false (NHAP-LIEU-01)'],
    entryButton: ['entry', 'hàm', 'core', 'nút "Ghi phiếu thu" ở đầu sổ (SO-GON-04)'],
    entryAfterRender: ['entry', 'hàm', 'core', 'băng kết quả phiếu vừa ghi và chỗ dán ảnh của khung Ghi phiếu thu, sau khi vẽ'],
    entryImageKey: ['entry', 'hàm', 'images', 'khóa nháp ảnh của khung Ghi phiếu thu (mở khung nếu đang đóng); null khi chưa ghi được'],
    afterOffsetSaved: ['entry', 'hàm', 'offset', 'cấn trừ ghi xong: khung Ghi phiếu thu về trống và đóng'],
    followOffset: ['entry', 'hàm', 'offset', 'cấn trừ chưa rõ đã ghi: khung khóa và chờ đúng lệnh đó, rồi gọi hàm đã lưu hay bị từ chối'],
    entryBox: ['entry', 'hàm', 'images', 'hộp Ghi phiếu thu: ảnh của phiếu đang nhập xem lớn nằm trong nó, cạnh ô gõ'],
    entryKit: ['entry', 'giá trị', 'payedit', 'mảnh dùng chung của hai hộp phiếu thu: showBox, methodRow, dueHtml (còn nợ trước → sau), askHtml (câu phải tích), dupId, dupText, flashReceipt (tô dòng phiếu 3 giây)'],
    editReceipt: ['payedit', 'hàm', 'act', 'mở hộp Sửa phiếu thu của một phiếu (SUA-PHIEU-01)'],
    editing: ['payedit', 'hàm', 'images', 'phiếu đang sửa trong hộp: { pid, box }, không thì null'],
    // Phụ phí chờ trả lời ở ô (PHI-ROI-O-01 sửa đổi 30/12 và 31/12/2026).
    feeClear: ['feewait', 'hàm', 'nhap price','các khoản đang gộp ở một ô cột phí ("trip:12", "4" hay "domestic"): số khoản, câu hỏi trước khi xóa, seen để so lại, send để gửi lệnh xóa; null khi ô trống hay dòng không nhận phụ phí'],
    feeAsk: ['feewait', 'hàm', 'nhap price','như feeClear, cho một số vừa gõ làm Thành tiền của dòng sổ gốc tính lại: câu hỏi Thành tiền trước → sau, send để gửi số đó'],
    feeSend: ['fee', 'hàm', 'feewait', 'gửi lệnh "đặt loại = số" của một ô cột phí (số trống là xóa); ném lỗi khi trang chưa nhận'],
    feeLinesAhead: ['fee', 'hàm', 'feewait', 'các khoản của một dòng, tính cả việc phụ phí đang đợi gửi trước nó'],
    feeQueued: ['feewait', 'hàm', 'held','số của ô phí vừa vào hàng đợi: ô hiện số mới, Thành tiền chờ máy chủ'],
    feeHold: ['feewait', 'hàm', 'fee', 'ô phí thành chờ trả lời, sổ còn nguyên: vừa bị xóa trắng rồi rời đi, hay vừa nhận một số làm Thành tiền của dòng sổ gốc tính lại'],
    feeUnhold: ['feewait', 'hàm', 'held','ô phí thôi chờ: đã trả lời, hay đã nhận số khác'],
    feeWaiting: ['feewait', 'hàm', 'held','ô này đang chờ trả lời: { clear: feeClear hay feeAsk theo sổ lúc này, same: vẫn đúng các khoản lúc người dùng gõ, amount: số vừa gõ, null là chờ xóa }; null khi không chờ'],
    feeWaits: ['feewait', 'hàm', 'core debit held', 'mọi ô phí đang chờ của cả sổ: [{ row, type, count, amount }], amount null là chờ xóa'],
    feeWaitAfterRender: ['feewait', 'hàm', 'held', 'đánh dấu lại các ô phí đang chờ sau khi vẽ; khoản vừa bị người khác đổi thì thôi chờ'],
    tellLostWaits: ['feewait', 'hàm', 'held', 'nói ra các ô phí vừa thôi chờ vì sổ đổi, sau khi vẽ xong'],
    feeLost: ['feewait', 'hàm', 'nhap', 'số phí lõi đang giữ chờ mà cột vừa bị bỏ: nói ra bằng câu "Chưa lưu …" như đường cũ'],
    feeChanged: ['feewait', 'hàm', 'nhap', 'khoản lõi đang giữ chờ bị bỏ vì người khác vừa đổi đúng ô đó: câu "Chưa lưu …" như đường cũ'],
    waitChanged: ['held', 'hàm', 'feewait', 'số ô phí đang chờ vừa đổi: vẽ lại nút đếm ở dòng tổng'],
    // Màn của lõi nhập liệu (?nhap-loi=1, so-khach-v7-loi-dom.js). Tắt thì chỉ có nhapLoi = false, các móc không có.
    nhapLoi: ['nhap', 'giá trị', 'held', 'đường nhập mới đang bật: phần held không nghe phím, chuột, không vẽ dòng tổng'],
    loiViec: ['nhap', 'móc', 'edit nhap', 'loiViec(job): chạy job(on) của lõi, vẽ lại, gửi, đưa tiêu điểm theo nếu con trỏ dời; trả thứ job trả. Phần khác gọi lõi chỉ qua đây'],
    loiSapDan: ['nhap', 'móc', 'edit', 'loiSapDan(list, from): gọi lúc bấm Ghi; trả hàm gọi khi lượt dán xong, false: bị trả lại thì nêu số thừa ngoài bảng tháng'],
    loiLoc: ['nhap', 'móc', 'view', 'bộ lọc vừa đổi mà sổ không vẽ lại: đưa lại cho lõi các hàng đang hiện'],
    loiChuaLuu: ['nhap', 'móc', 'month view', 'các dòng còn số chưa lưu trong lõi [{ key, month }]: việc phải làm, lọc Cần xử lý không giấu, viên tháng đếm'],
    loiTruocVe: ['nhap', 'móc', 'core', 'trước khi vẽ cả sổ: gỡ ô nhập của lõi để không bị coi là chữ gõ dở'],
    loiSauVe: ['nhap', 'móc', 'core', 'sau khi vẽ: đưa đúng sổ đang hiện vào lõi (on.snapshot), vẽ lại số chưa ghi, trả tiêu điểm'],
    loiDangLuu: ['nhap', 'móc', 'fee','loiDangLuu(td): ô còn lệnh của lõi chưa có kết quả, phím Delete chưa xóa được'],
    loiDoDang: ['nhap', 'móc', 'held','đang gõ dở một số ở chỗ sổ không nhận: chưa được vẽ lại sổ'],
    loiGiu: ['nhap', 'móc', 'held', 'lõi đang đứng ở chuyến này hay có thể về đó: đang lọc thì chưa ẩn'],
    loiCho: ['nhap', 'móc', 'held view', 'đơn giá đang chờ trong lõi, cùng dạng heldPrices'],
    loiPhiCho: ['nhap', 'móc', 'feewait','phụ phí đang chờ trong lõi, cùng dạng feeWaits'],
    loiHang: ['held', 'hàm', 'nhap', 'các hàng chuyến đang vẽ theo luật con trỏ: { row, shown, empty, work, waiting, doubt, loose }'],
    matGia: ['held', 'hàm', 'nhap', 'dòng không còn nhận đơn giá mà còn số chưa ghi ("trip-12", giá, container): nêu số đó ở "Chưa lưu"'],
    veChan: ['held', 'hàm', 'nhap','vẽ câu và nút đếm ở dòng tổng (ô ghi chú, các số đã nêu, chữ nút đếm); true khi có chuyện để nói'],
    hoiGia: ['held', 'hàm', 'nhap', 'lời hỏi của một giá chờ ("trip-12", giá): { text, more, how }; null khi dòng không còn'],
    giaPhaiHoi: ['held', 'hàm', 'nhap', 'đơn giá này của dòng này có phải chờ hỏi ở ô không (giá lạ, hay dòng phí lẻ)'],
    // Móc: lõi/phần khác gọi bằng ?. — phần không cài được (thiếu DOM, thiếu Presence) thì không có.
    sheetToMonth: ['sheet', 'hàm', 'trips', 'tháng máy sắp đưa chuyến tới khi lấy ngày theo Sheet (THEO-BOOKING-01), trống khi ngày không sang tháng khác'],
    sheetDiffKey: ['sheet', 'hàm', 'trips', 'tên một dòng khác Sheet (dòng trong sổ và dòng Sheet), nút khung mang theo thay cho số thứ tự (HANG-DOI-GIU-SO-01)'],
    removedAfterRender: ['sheet', 'móc', 'core', 'báo dòng Sheet không còn, sau khi vẽ'],
    goneActions: ['sheet', 'móc', 'phone', 'hai việc Giữ, Xóa của chuyến booking đã hủy hay đã xóa; null khi chuyến không thuộc loại đó (BOOKING-GACH-01)'],
    roadChoicesAfterRender: ['sheet', 'móc', 'core', 'chuyến bộ chờ chọn sổ (WEB-CHINH-01): dải và khung chọn sổ, sau khi vẽ'],
    feeTarget: ['fee', 'hàm', 'feewait formula held nhap price ps','chuyến hay dòng sổ gốc của một đích phụ phí ("trip:12", "legacy:5"): đơn giá, Thành tiền, các khoản, blocked (vì sao chưa nhận phụ phí, trống là nhận được); null khi không có'],
    feeTypeNamed: ['fee', 'hàm', 'cols', 'tên gõ tay → { type, made }: loại đã có tên đó hoặc loại vừa thêm vào danh mục; không được thì ném câu lỗi'],
    feeAfterRender: ['fee', 'móc', 'core', 'khôi phục khung phụ phí sau khi vẽ'],
    colsAfterRender: ['cols', 'móc', 'core', 'cột phí vừa đổi sáng lại và menu cột bám lại nút của nó sau khi vẽ (COT-PHU-PHI-02)'],
    feeColumnAdd: ['cols', 'móc', 'core', 'dấu + ở tên cột Khác: tách hay thêm cột phụ phí cho sổ này (COT-PHI-CANH-KHAC-01)'],
    rowActAfterRender: ['act', 'móc', 'ask core', 'tích lại dòng đã chọn còn trên màn và vẽ thanh việc làm sau khi vẽ'],
    rowPicksChanged: ['fee', 'móc', 'act', 'vừa đổi dòng tích: khung thêm phụ phí nhiều chuyến vẽ lại'],
    presenceStale: ['presence', 'móc', 'core', 'thêm tên người cùng mở sổ vào câu "Sổ vừa thay đổi"'],
    imagePrepare: ['images', 'hàm', 'pin', 'tệp ảnh người dùng đưa → { url, b64, type, sha256 }: chỉ nhận PNG, JPG, WebP, nén dưới 2 MB; không được thì ném câu lỗi'],
    imageFrom: ['images', 'hàm', 'images pin', 'ảnh máy chủ trả ({ content_type, data_base64 }) → object URL'],
    imagesOnSnapshot: ['images', 'móc', 'core', 'nạp danh sách ảnh chứng từ khi có bản GET mới'],
    imageClip: ['images', 'móc', 'pay', 'nút 📎 cạnh số tiền phiếu'],
    imageEntryBox: ['images', 'móc', 'entry', 'chỗ dán ảnh trong khung Ghi phiếu thu'],
    imageEditBox: ['images', 'móc', 'payedit', 'kẹp giấy hay nút chọn ảnh trong hộp Sửa phiếu thu'],
    afterReceiptSaved: ['images', 'móc', 'entry', 'đính ảnh đã dán sau khi ghi phiếu; trả { text, todo } cho băng kết quả: câu báo, và còn việc cho người hay không'],
    imageEntryClear: ['images', 'móc', 'entry', 'nút Xóa nháp: bỏ mọi ảnh chưa ghi của phiếu đang nhập'],
    imageEntryCount: ['images', 'móc', 'entry', 'số ảnh chưa ghi của phiếu đang nhập (còn nháp hay không)'],
    closeDraftImage: ['images', 'móc', 'entry payedit', 'thu lại ảnh của phiếu đang nhập đang xem lớn; false khi không có ảnh nào đang mở'],
    editImages: ['payedit', 'móc', 'images', 'danh sách ảnh vừa đổi hay ảnh chưa đính được: hộp Sửa phiếu thu vẽ lại kẹp giấy, mời Thử lại khi mất mạng (tham số: câu đứng trước lời mời)'],
    priceOnSnapshot: ['price', 'móc', 'core', 'nạp trạng thái bảng giá khi có bản GET mới'],
    vatSetting: ['vat', 'móc', 'core', 'nút VAT trên thanh chuyến (cài đặt sổ), nền xanh khi tháng đang xem có tính VAT (VAT-SO-01)'],
    priceButtons: ['price', 'móc', 'core', 'nút của bảng giá ở đầu sổ: { task: Điền giá theo bảng (thanh việc), setting: nút Bảng giá trên thanh chuyến }'],
    priceAfterRender: ['price', 'móc', 'core', 'chữ nhỏ giá theo bảng ở ô Đơn giá sau khi vẽ'],
    priceTableOn: ['price', 'móc', 'core', 'sổ có bảng giá: ô Đơn giá có thể in nhãn "≠ bảng" hay lý do thiếu giá nên cột rộng 136px (SO-GON-08 gói 8)'],
    psAfterRender: ['ps', 'móc', 'core', 'nút và khung tách phụ phí theo PS sau khi vẽ'],
    psOpen: ['ps', 'móc', 'loc', 'mở hộp phụ phí phát sinh của một dòng ("trip-12", "legacy-5"), khi mở từ Việc cần làm (QT-01)'],
    placeAtCell: ['ps', 'hàm', 'fee', 'đặt một hộp nổi cạnh ô đã mở nó: dưới, trên hay trái ô tùy chỗ trống'],
    psPlace: ['ps', 'móc', 'core', 'đặt lại hộp phụ phí đang mở cạnh nhãn hay ô của nó, sau khi bề ngang cột đã xong'],
    viewButtons: ['view', 'hàm', 'month', 'nút lọc "Cần xử lý (n)" và "Ghi chú (n)" trên thanh bảng chuyến'],
    viewAfterRender: ['view', 'hàm', 'core', 'đếm và đánh dấu các dòng cần xử lý, giữ bảng đang lọc, sau khi vẽ (SO-KHACH-MOT-TO-01 (6))'],
    keepTodo: ['view', 'hàm', 'ps', 'sang cont cần xem ở tháng khác thì tháng đó cũng lọc Cần xử lý'],
    rowWork: ['view', 'hàm', 'held', 'hàng này còn việc cần xử lý khác ngoài đơn giá không'],
    markCut: ['view', 'hàm', 'core pay', 'chữ bị cắt "…" đọc đủ khi rê chuột, Tab, chạm; số bị cột ghim che một phần thì ghi "…" (SO-GON-08 mục 31); sau khi chia xong bề ngang cột'],
    formulaAfterRender: ['formula', 'móc', 'core', 'ô máy tính của hàng chuyến bấm được để xem công thức, sau khi vẽ (CONG-THUC-O-01)'],
    pinPaint: ['pin', 'hàm', 'pay', 'xếp lại giấy nhớ khi khối phiếu thu gọn hay mở'],
    pinAfterRender: ['pin', 'móc', 'core', 'giấy nhớ của khách bên phải phiếu thu, sau khi vẽ (GHI-CHU-KHACH-01)'],
    phoneAsks: ['phone', 'hàm', 'ps', 'điện thoại: mở lần lượt khung chi tiết của các cont có phụ phí cần xem; màn rộng trả false'],
    phoneAfterRender: ['phone', 'móc', 'core', 'bảng chuyến ba cột và khung chi tiết trên điện thoại, sau khi vẽ (DIEN-THOAI-CHUYEN-01)'],
  };
  const PARTS = [
    // phone đứng đầu: trình nghe pha capture của nó chặn sửa ô trên điện thoại trước mọi phần khác.
    ['phone', 'so-khach-v7-phone-ui.js', []],
    // Ngay sau phone: bật (?nhap-loi=1) thì trình nghe pha capture của nó nhận ô số trước mọi phần còn lại; held đọc nhapLoi lúc cài.
    ['nhap', 'so-khach-v7-loi-dom.js', []],
    ['head', 'so-khach-v7-head-ui.js', []],
    ['history', 'so-khach-v7-history-ui.js', []],
    ['sheet', 'so-khach-v7-sheet-ui.js', []],
    ['offset', 'so-khach-v7-offset-ui.js', []],
    ['ask', 'so-khach-v7-row-ask-ui.js', []],
    ['act', 'so-khach-v7-row-act-ui.js', []],
    ['edit', 'so-khach-v7-edit-ui.js', ['reviewReasonText', 'todayIso']],
    ['held', 'so-khach-v7-gia-cho-ui.js', ['nhapLoi']],
    ['undo', 'so-khach-v7-hoan-tac-ui.js', []],
    ['paycell', 'so-khach-v7-sua-phieu-ui.js', []],
    ['note', 'so-khach-v7-ghi-chu-ui.js', []],
    ['fee', 'so-khach-v7-fee-ui.js', []],
    ['feewait', 'so-khach-v7-phi-cho-ui.js', []],
    ['cols', 'so-khach-v7-cot-phi-ui.js', []],
    ['copy', 'so-khach-v7-copy-ui.js', []],
    ['presence', 'so-khach-v7-presence-ui.js', []],
    ['images', 'so-khach-v7-images-ui.js', []],
    ['debit', 'so-khach-v7-debit-ui.js', []],
    ['price', 'so-khach-v7-price-ui.js', []],
    ['vat', 'so-khach-v7-vat-ui.js', []],
    ['ps', 'so-khach-v7-ps-ui.js', []],
    ['entry', 'so-khach-v7-entry-ui.js', []],
    ['payedit', 'so-khach-v7-sua-phieu-hop-ui.js', []],
    ['trips', 'so-khach-v7-trips-ui.js', ['rowPick', 'rowMore']],
    ['pay', 'so-khach-v7-pay-ui.js', ['rowMore']],
    ['month', 'so-khach-v7-month-ui.js', ['legacyTripRow', 'webTripRow', 'sheetPendingRows', 'bookingMissingRows', 'payBlock', 'rowPick', 'rowMore', 'todayIso']],
    ['loc', 'so-khach-v7-loc-ui.js', []],
    ['view', 'so-khach-v7-kieu-bang-ui.js', []],
    ['formula', 'so-khach-v7-cong-thuc-ui.js', []],
    ['pin', 'so-khach-v7-ghi-chu-khach-ui.js', []],
  ];
  const KINDS = ['giá trị', 'hàm', 'đọc', 'đọc/ghi', 'danh sách', 'móc'];
  const writer = name => FIELDS[name][0].split('+')[0];
  const setters = name => FIELDS[name][0].split('+').slice(1);
  const readers = name => FIELDS[name][2].split(' ').filter(Boolean);

  function install(ctx, registry) {
    const fail = text => { throw Error(`Hợp đồng ctx sổ khách (so-khach-v7-ctx.js): ${text}`); };
    const core = Object.keys(FIELDS).filter(name => writer(name) === 'core');
    const given = Object.keys(ctx);
    const missing = core.filter(name => !given.includes(name)), extra = given.filter(name => !core.includes(name));
    if (missing.length || extra.length) fail(`lõi thiếu ${missing.join(', ') || '–'}; thừa ${extra.join(', ') || '–'}`);
    for (const name of Object.keys(registry)) if (!PARTS.some(([part]) => part === name)) fail(`phần "${name}" chưa khai trong PARTS`);
    for (const [name, file, needs] of PARTS) {
      if (typeof registry[name] !== 'function') fail(`thiếu phần "${name}" (thẻ <script src="${file}">)`);
      const absent = needs.filter(field => ctx[field] === undefined);
      if (absent.length) fail(`phần "${name}" cần ${absent.join(', ')} ngay lúc cài nhưng chưa có`);
      const before = new Set(Object.keys(ctx));
      registry[name](ctx);
      const stray = Object.keys(ctx).filter(field => !before.has(field) && (!Object.hasOwn(FIELDS, field) || writer(field) !== name));
      if (stray.length) fail(`phần "${name}" ghi trường không khai: ${stray.join(', ')}`);
    }
    const lacking = Object.keys(FIELDS).filter(name => writer(name) !== 'core' && FIELDS[name][1] !== 'móc' && ctx[name] === undefined);
    if (lacking.length) fail(`chưa phần nào ghi ${lacking.join(', ')}`);
    return ctx;
  }

  return { FIELDS, PARTS, KINDS, writer, setters, readers, install };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7Ctx;
