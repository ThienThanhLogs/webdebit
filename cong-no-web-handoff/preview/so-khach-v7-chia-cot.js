// @ts-check
/* Sổ khách bản live: chia bề ngang cho các cột của bảng chuyến (SO-GON-08, gói 3). Hàm thuần; so-khach-v7-ui.js gọi mỗi lần
 * vùng sổ đổi bề ngang. Không đổi bộ cột, thứ tự cột hay bề ngang tối thiểu của từng cột.
 *
 * Khung chính 1280×560 (và 1265 khi có thanh cuộn): tới mốc REF_FIT, chỗ dư chia như trước gói 3 (Shipper khoảng 2/5, Tuyến
 * phần còn lại); thiếu chỗ thì Tuyến nhường tới 110px, Shipper giữ tối thiểu SHIPPER_MIN (SO-GON-08 mục 20, gói 8: 20px Đơn giá
 * bớt ra thành của Shipper, trước Shipper bị ép tới 70px và chữ chủ hàng thành "…").
 * Phần rộng hơn mốc (màn rộng) chia theo thứ tự:
 *   1. Tuyến rồi Shipper, tới khi chữ dài nhất của tháng hiện đủ: chữ bị cắt là mất dữ liệu, tên cột phí hai dòng thì vẫn đọc được
 *      (THANH-CHUYEN-01; trước đó cột phí được trước nên sổ bảy cột phí ở màn 1920 vẫn cắt Tuyến).
 *   2. Cột phí riêng, tới khi tên loại phí nằm trên một dòng. Cột cần ít được trước, để nhiều tên vừa một dòng nhất.
 *   3. Tuyến và Shipper tới mức trần, để chúng không ăn hết chỗ dư.
 *   4. Phần còn lại chia đều cho mọi cột trừ STT; phần lẻ cho Tuyến.
 * Trần của Tuyến là ROUTE_MAX, tháng có tuyến dài hơn thì theo tuyến đó, tới ROUTE_LONG (SO-GON-08 mục 31). */
const SoKhachV7ChiaCot = (() => {
  'use strict';
  const ROUTE_MAX = 300;
  const ROUTE_LONG = 420;
  const SHIPPER_MAX = 240;
  const SHIPPER_MIN = 90;
  // Kiểu Đối soát, [ít nhất, vừa, nhiều nhất]. Cột Thành tiền chứa cả nhãn việc: 214 đủ nhãn dài nhất khi nhãn nằm dưới số, 244 đủ số và một nhãn
  // trên một dòng, 320 đủ nhãn dài hoặc hai nhãn; rộng hơn nữa thì số đứng xa nhãn.
  const RECON_ROUTE = [88, 160];
  const RECON_AMOUNT = [214, 244, 320];
  // Bề ngang dành cho cột ở khổ 1280 có thanh cuộn: vùng sổ đo được khoảng 1175px, trừ 28px lề; chừa thêm cho sai số phông chữ.
  const REF_FIT = 1160;

  /**
   * @param {number[]} base bề ngang tối thiểu của từng cột
   * @param {{ fit: number, route: number, shipper?: number, fees?: Array<{ index: number, need: number }>, routeNeed?: number, shipperNeed?: number }} opts
   *   fit: bề ngang dành cho các cột (vùng sổ trừ lề); 0 khi chưa đo được. fees: cột phí riêng và bề ngang cần cho tên một dòng.
   *   routeNeed, shipperNeed: bề ngang để tuyến, tên shipper dài nhất của tháng hiện đủ (routeWidth, textWidth).
   * @returns {number[]}
   */
  function spread(base, { fit, route, shipper = -1, fees = [], routeNeed = 0, shipperNeed = 0 }) {
    const wide = base.slice();
    const total = () => wide.reduce((sum, value) => sum + value, 0);
    const spare = Math.floor(fit) - total();
    if (spare < 0 || Math.floor(fit) <= REF_FIT) {
      // Không rộng hơn khung 1280: đúng phép chia trước gói 3, kể cả 10px Shipper lấy của Tuyến khi không dư chỗ.
      const extra = Math.max(0, spare);
      const share = shipper >= 0 ? Math.floor(extra / 2.4 + 10) : 0;
      if (shipper >= 0) wide[shipper] += share;
      wide[route] += extra - share;
      if (fit && spare < 0) {
        const fromRoute = Math.min(-spare, wide[route] - 110);
        wide[route] -= fromRoute;
        if (shipper >= 0) wide[shipper] -= Math.max(0, Math.min(-spare - fromRoute, wide[shipper] - SHIPPER_MIN));
        if (total() > Math.floor(fit)) wide[route] += gapBeforePin(wide, Math.floor(fit), route);
      }
      return wide;
    }
    // Rộng hơn khung 1280: phần tới mốc chia như cũ, phần vượt mốc theo thứ tự ở đầu file.
    const old = Math.max(0, REF_FIT - total());
    const share = shipper >= 0 ? Math.min(old, Math.floor(old / 2.4 + 10)) : 0;
    if (shipper >= 0) wide[shipper] += share;
    wide[route] += old - share;
    let rest = spare - old;
    const fill = (index, need) => {
      const give = Math.min(rest, Math.max(0, Math.ceil(need) - wide[index]));
      wide[index] += give;
      rest -= give;
    };
    fill(route, Math.min(ROUTE_LONG, routeNeed));
    if (shipper >= 0) fill(shipper, Math.min(SHIPPER_MAX, shipperNeed));
    const wants = fees.map(fee => ({ index: fee.index, more: Math.max(0, Math.ceil(fee.need) - wide[fee.index]) }))
      .filter(fee => fee.more > 0).sort((a, b) => a.more - b.more);
    for (const fee of wants) {
      const give = Math.min(fee.more, rest);
      wide[fee.index] += give;
      rest -= give;
    }
    const routeRoom = Math.max(0, routeCap(routeNeed) - wide[route]);
    const shipperRoom = shipper >= 0 ? Math.max(0, SHIPPER_MAX - wide[shipper]) : 0;
    const pair = Math.min(rest, routeRoom + shipperRoom);
    let toShipper = shipper >= 0 ? Math.min(shipperRoom, pair, Math.floor(pair / 2.4 + 10)) : 0;
    const toRoute = Math.min(routeRoom, pair - toShipper);
    toShipper = Math.min(shipperRoom, pair - toRoute);
    wide[route] += toRoute;
    if (shipper >= 0) wide[shipper] += toShipper;
    rest -= toRoute + toShipper;
    if (rest > 0) {
      const each = Math.floor(rest / (wide.length - 1));
      for (let index = 1; index < wide.length; index += 1) wide[index] += each;
      wide[route] += rest - each * (wide.length - 1);
    }
    return wide;
  }

  const routeCap = need => Math.max(ROUTE_MAX, Math.min(ROUTE_LONG, Math.ceil(need)));
  /** Bảng rộng hơn khung (cột cuối ghim bên phải): chỗ hở giữa cột cuối cùng hiện trọn và cột ghim khi chưa cuộn. Cho Tuyến phần này
   *  thì cột đứng sau nằm hẳn dưới cột ghim, không hiện nửa con số. Tuyến chưa hiện trọn thì 0. */
  function gapBeforePin(wide, fit, route) {
    const room = fit - wide[wide.length - 1];
    let edge = 0, index = 0;
    while (index < wide.length - 1 && edge + wide[index] <= room) edge += wide[index++];
    return index > route ? room - edge : 0;
  }

  /**
   * Kiểu xem Đối soát (SO-DOI-SOAT-01): bề ngang 0 là cột ẩn. Ẩn mọi cột từ Đơn giá tới trước Thành tiền; Shipper, Consignee (giữa Hãng tàu
   * và Ngày chuyến) chỉ ẩn khi không đủ chỗ. Chỗ dư: Tuyến tới trần, Thành tiền đủ hai nhãn, rồi chia đều cho các cột trừ STT và Thành tiền.
   * @param {number[]} base bề ngang tối thiểu của từng cột (baseWidths)
   * @param {{ fit: number, route: number, routeNeed?: number }} opts
   * @returns {number[]}
   */
  function reconWidths(base, { fit, route, routeNeed = 0 }) {
    const last = base.length - 1;
    const wide = base.map((value, index) => index > route && index < last ? 0 : value);
    wide[route] = RECON_ROUTE[1];
    wide[last] = RECON_AMOUNT[1];
    const spare = () => Math.floor(fit) - wide.reduce((sum, value) => sum + value, 0);
    if (spare() < 0) for (let index = 3; index < route - 1; index += 1) wide[index] = 0;
    // Khung hẹp (768px): STT, Hãng tàu về mức của sổ có cột Cước tàu, rồi Thành tiền (nhãn xuống dòng dưới được), cuối cùng mới tới Tuyến nhường để
    // bảng không phải cuộn ngang.
    if (fit && spare() < 0) {
      wide[0] = Math.min(wide[0], 48);
      wide[2] = Math.min(wide[2], 72);
      for (const [index, least] of [[last, RECON_AMOUNT[0]], [route, RECON_ROUTE[0]]]) wide[index] = Math.max(least, wide[index] + Math.min(0, spare()));
    }
    for (const [index, most] of [[route, routeCap(routeNeed)], [last, RECON_AMOUNT[2]]]) wide[index] += Math.max(0, Math.min(spare(), most - wide[index]));
    const grow = wide.flatMap((value, index) => value && index && index < last ? [index] : []);
    const each = Math.max(0, Math.floor(spare() / grow.length));
    for (const index of grow) wide[index] += each;
    wide[route] += Math.max(0, spare());
    return wide;
  }

  // Tên cột phí riêng là nút mở menu: chữ đậm 14px, đệm ô 5px mỗi bên, đệm nút 6px mỗi bên và viền, dấu ▾ cùng khoảng cách.
  const FEE_HEAD_PAD = 40;
  /** @type {CanvasRenderingContext2D | null | undefined} */
  let pen;
  /** Bề ngang chữ theo phông; null khi không đo được (chạy ngoài trình duyệt). */
  function measure(text, font) {
    if (!font) return null;
    if (pen === undefined) pen = globalThis.document?.createElement('canvas')?.getContext?.('2d') ?? null;
    if (!pen) return null;
    pen.font = font;
    return pen.measureText(text).width;
  }
  /** Bề ngang cần để tên cột phí nằm một dòng; không đo được chữ thì ước theo số ký tự. */
  function feeHeadWidth(name, font = '') {
    const text = String(name ?? '');
    const width = measure(text, font);
    return width === null ? text.length * 8 + FEE_HEAD_PAD : Math.ceil(width) + FEE_HEAD_PAD;
  }

  /** Bề ngang để tuyến dài nhất hiện đủ: nơi đi, mũi tên (đệm 4px mỗi bên), nơi đến, lề phải 8px và 2px sai số; 0 khi không đo được.
   * @param {Array<[unknown, unknown]>} routes nơi đi, nơi đến của từng dòng
   * @param {string} family phông của sổ */
  function routeWidth(routes, family = '') {
    const font = family && `400 14px ${family}`, arrow = measure('→', font);
    if (arrow === null) return 0;
    const wide = end => measure(String(end ?? ''), font) ?? 0;
    return Math.max(0, ...routes.map(([origin, destination]) => wide(origin) + Math.ceil(arrow) + wide(destination) + 18));
  }

  /** Bề ngang để chữ dài nhất của một cột chữ hiện đủ (lề phải 8px và 2px sai số); 0 khi không đo được.
   * @param {unknown[]} texts @param {string} family phông của sổ */
  function textWidth(texts, family = '') {
    const font = family && `400 14px ${family}`;
    return Math.max(0, ...texts.map(text => text ? (measure(String(text), font) ?? -10) + 10 : 0));
  }

  // Sổ có bảng giá: ô Đơn giá in số hàng trăm triệu và nhãn "≠ bảng" (13px đậm, cách số 6px) cùng dòng, hoặc lý do thiếu giá
  // thay số; đệm ô 10px mỗi bên. Segoe UI vừa PRICE_TABLE_MIN; phông rộng hơn (DejaVu trên Linux) thì cột rộng theo chữ đo được.
  const PRICE_TABLE_MIN = 136;
  /** @param {string} family phông của sổ (rỗng: không đo, dùng mức tối thiểu) */
  function priceTableWidth(family = '') {
    const number = measure('500.000.000', family && `400 14px ${family}`);
    const tag = measure('≠ bảng', family && `600 13px ${family}`);
    const reason = measure('ngoài ngày có giá', family && `600 14px ${family}`);
    if (number === null || tag === null || reason === null) return PRICE_TABLE_MIN;
    return Math.max(PRICE_TABLE_MIN, Math.ceil(Math.max(number + 6 + tag, reason)) + 22);
  }

  /**
   * Bề ngang tối thiểu của từng cột, theo thứ tự cột của bảng chuyến. Cột STT có ô tích trước số thứ tự; cột Thành tiền chừa lề
   * phải cho nút ⋯ cuối dòng (36px + đệm, NUT-XOA-DONG-02). Cột phí đủ cho tổng in đậm cỡ "117.000.000" cộng đệm hai bên; cột
   * phí trống chỉ cần chỗ cho tên loại hai dòng và dấu "–" (COT-PHU-PHI-01). Thiếu chỗ thì Tuyến và Shipper nhường (spread).
   * ocean: sổ có cột Cước tàu (COT-CUOC-TAU-01) bớt 12px STT, 16px Hãng tàu, 8px Đơn giá có bảng giá (giá của sổ ít hơn một chữ
   * số) để ô Cước tàu nằm trọn trong khung 1265 khi chưa cuộn; cột phí riêng của sổ còn trống rộng 78px cho "Phí phát sinh".
   * @param {{ shipper: boolean, consignee: boolean, vat: boolean, priceTable: boolean, family?: string, empty: boolean[], book: boolean[], ocean: boolean }} opts
   * @returns {number[]}
   */
  function baseWidths({ shipper, consignee, vat, priceTable, family, empty, book, ocean }) {
    const price = priceTable ? priceTableWidth(family) - (ocean ? 8 : 0) : 116;
    return [ocean ? 48 : 60, 116, ocean ? 72 : 88, ...(shipper ? [90] : []), ...(consignee ? [90] : []), 92, 150, price,
      ...empty.map((none, index) => !none ? 100 : ocean && book[index] ? 78 : 60), 100, ...(vat ? [104] : []), 160];
  }

  return { spread, reconWidths, baseWidths, feeHeadWidth, priceTableWidth, routeWidth, textWidth, ROUTE_MAX, ROUTE_LONG, SHIPPER_MAX, SHIPPER_MIN, PRICE_TABLE_MIN, REF_FIT };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7ChiaCot;
