// @ts-check
/* Sổ khách bản live: chia bề ngang cho các cột của bảng chuyến (SO-GON-08, gói 3; SO-KHACH-MOT-TO-01 (5)). Hàm thuần; so-khach-v7-ui.js gọi mỗi
 * lần vẽ và mỗi lần vùng sổ đổi bề ngang. Không đổi bộ cột hay thứ tự cột.
 *
 * Bề ngang tối thiểu (baseWidths) đo theo chữ và số đang có trong tháng: cột tiền vừa con số dài nhất, kể cả số ở dòng tổng.
 * Chỗ còn lại (spread) chia theo thứ tự:
 *   1. Tuyến rồi Shipper, tới khi chữ dài nhất của tháng hiện đủ: chữ bị cắt là mất dữ liệu, tên cột phí hai dòng thì vẫn đọc được.
 *   2. Cột phí riêng, tới khi tên loại phí nằm trên một dòng. Cột cần ít được trước, để nhiều tên vừa một dòng nhất.
 *   3. Tuyến và Shipper tới mức trần (Shipper khoảng 2/5), để chúng không ăn hết chỗ dư.
 *   4. Phần còn lại chia đều cho mọi cột trừ STT; phần lẻ cho Tuyến.
 * Thiếu chỗ thì Tuyến nhường tới 110px, Shipper giữ tối thiểu SHIPPER_MIN; vẫn thiếu thì bảng cuộn ngang.
 * Trần của Tuyến là ROUTE_MAX, tháng có tuyến dài hơn thì theo tuyến đó, tới ROUTE_LONG (SO-GON-08 mục 31). */
const SoKhachV7ChiaCot = (() => {
  'use strict';
  const ROUTE_MAX = 300;
  const ROUTE_LONG = 420;
  const SHIPPER_MAX = 240;
  const SHIPPER_MIN = 90;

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
    if (spare < 0) {
      // Chưa đo được khung (fit 0) thì chỉ dời 10px từ Tuyến sang Shipper; khung hẹp thì hai cột chữ nhường chỗ.
      const share = shipper >= 0 ? 10 : 0;
      if (shipper >= 0) wide[shipper] += share;
      wide[route] -= share;
      if (fit) {
        const fromRoute = Math.min(-spare, wide[route] - 110);
        wide[route] -= fromRoute;
        if (shipper >= 0) wide[shipper] -= Math.max(0, Math.min(-spare - fromRoute, wide[shipper] - SHIPPER_MIN));
        if (total() > Math.floor(fit)) wide[route] += gapBeforePin(wide, Math.floor(fit), route);
      }
      return wide;
    }
    let rest = spare;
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

  // Đệm hai bên của ô tiền và của tên cột phí (nút mở menu lấn vào đệm này): 10px mỗi bên, cộng 2px sai số phông chữ.
  const NUM_PAD = 22;
  // Đệm hai bên của ô chữ: 8px mỗi bên, cộng 2px sai số.
  const TEXT_PAD = 18;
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
    return width === null ? text.length * 8 + NUM_PAD : Math.ceil(width) + NUM_PAD;
  }

  /** Bề ngang để tuyến dài nhất hiện đủ: nơi đi, mũi tên (đệm 4px mỗi bên), nơi đến, đệm ô; 0 khi không đo được.
   * @param {Array<[unknown, unknown]>} routes nơi đi, nơi đến của từng dòng
   * @param {string} family phông của sổ */
  function routeWidth(routes, family = '') {
    const font = family && `400 14px ${family}`, arrow = measure('→', font);
    if (arrow === null) return 0;
    const wide = end => measure(String(end ?? ''), font) ?? 0;
    return Math.max(0, ...routes.map(([origin, destination]) => wide(origin) + Math.ceil(arrow) + 8 + wide(destination) + TEXT_PAD));
  }

  /** Bề ngang để chữ dài nhất của một cột chữ hiện đủ; 0 khi không đo được.
   * @param {unknown[]} texts @param {string} family phông của sổ */
  function textWidth(texts, family = '') {
    const font = family && `400 14px ${family}`;
    return Math.max(0, ...texts.map(text => text ? (measure(String(text), font) ?? -TEXT_PAD) + TEXT_PAD : 0));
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

  // Số container là mã để đối chiếu nên không được cắt: đầu mã chữ rộng (MMAU, MWCU) thì cột rộng theo. Chữ gõ tay dài hơn CONT_MAX thì "…".
  const CONT_MIN = 112;
  const CONT_MAX = 140;
  /** @param {unknown[]} containers số container của tháng, kể cả dòng chờ vào sổ @param {string} family phông của sổ */
  const contWidth = (containers, family = '') => Math.min(CONT_MAX, Math.max(CONT_MIN, Math.ceil(textWidth(containers, family))));

  // Cột ngày ghi dd/mm (SO-KHACH-MOT-TO-01 (7)); ngày của năm khác hay chữ gõ tay trên Sheet thì rộng theo chữ, tới DAY_MAX, dài hơn thì "…".
  const DAY_MIN = 56;
  const DAY_MAX = 120;
  /** @param {unknown[]} days chữ đang hiện ở cột ngày @param {string} family phông của sổ */
  const dayWidth = (days, family = '') => Math.min(DAY_MAX, Math.max(DAY_MIN, Math.ceil(textWidth(days, family))));
  /** Bề ngang ô tiền vừa con số; không đo được chữ thì dùng mức `plain`. @param {string} text @param {string} family @param {number} least @param {number} plain */
  function amountWidth(text, family, least, plain, weight = 400) {
    const width = measure(String(text ?? ''), family && `${weight} 14px ${family}`);
    return width === null ? plain : Math.max(least, Math.ceil(width) + NUM_PAD);
  }

  // PHI-ROI-O-01: cột phí nới tại chỗ cho số đang chờ mà bảng quá khung, trong khi chưa vẽ lại được để chuyển sang cuộn ngang (người dùng đang gõ ô khác):
  // các cột chữ nhường tạm phần quá đó, theo thứ tự `from`, mỗi cột còn ít nhất LEND_MIN. Lần vẽ sau chia lại từ đầu.
  const LEND_MIN = 40;
  /** @param {number[]} wide @param {number} fit bề ngang dành cho các cột @param {number[]} from chỉ số các cột chữ */
  function lend(wide, fit, from) {
    const next = wide.slice();
    let over = next.reduce((sum, value) => sum + value, 0) - fit;
    for (const index of from) {
      const give = Math.max(0, Math.min(over, next[index] - LEND_MIN));
      next[index] -= give;
      over -= give;
    }
    return next;
  }

  /** Bề ngang ô vừa nhãn dài nhất: nhãn chữ 13px, đệm và viền của nhãn 16px; không có nhãn nào thì 0. @param {string[]} labels @param {string} family */
  const tagWidth = (labels, family) => Math.max(0, ...labels.map(text => Math.ceil(measure(text, family && `400 13px ${family}`) ?? text.length * 6.5) + 16 + NUM_PAD));

  /**
   * Bề ngang tối thiểu của từng cột, theo thứ tự cột của bảng chuyến. Cột STT có ô tích trước số thứ tự (rộng hơn khi quá 99 chuyến); cột
   * Thành tiền chừa lề phải cho nút ⋯ cuối dòng (NUT-XOA-DONG-02). Cột tiền vừa số dài nhất của tháng (`amounts`, model.widestAmounts), cột
   * giá còn vừa nhãn "Thiếu giá" hay nhãn giá booking dài nhất (`hints`); cột phí trống chỉ cần chỗ cho tên loại hai dòng và dấu "—"
   * (COT-PHU-PHI-01). Thiếu chỗ thì Tuyến và Shipper nhường (spread).
   * ocean: sổ có cột Cước tàu (COT-CUOC-TAU-01) bớt 6px STT, 8px Đơn giá có bảng giá (giá của sổ ít hơn một chữ số) để ô Cước tàu nằm trọn
   * trong khung 1265 khi chưa cuộn; cột phí riêng của sổ còn trống rộng 78px cho "Phí phát sinh".
   * @param {{ shipper: boolean, consignee: boolean, vat: boolean, priceTable: boolean, family?: string, empty: boolean[], book: boolean[], ocean: boolean,
   *   rows?: number, containers?: unknown[], days?: unknown[], carriers?: unknown[], hints?: string[], amounts?: { price: string, fees: string[], other: string, vat: string, amount: string } }} opts
   * @returns {number[]}
   */
  function baseWidths({ shipper, consignee, vat, priceTable, family = '', empty, book, ocean, rows = 0, containers = [], days = [], carriers = [], hints = [], amounts }) {
    const price = Math.max(tagWidth(hints, family), priceTable ? priceTableWidth(family) - (ocean ? 8 : 0) : amountWidth(amounts?.price ?? '', family, 92, 116));
    const carrier = Math.min(130, Math.max(72, Math.ceil(textWidth(carriers, family)) || 88));
    const fee = (none, index) => !none ? amountWidth(amounts?.fees[index] ?? '', family, 76, 100) : ocean && book[index] ? 78 : 60;
    return [(ocean ? 48 : 54) + (rows > 99 ? 8 : 0), contWidth(containers, family), carrier, ...(shipper ? [90] : []), ...(consignee ? [90] : []), dayWidth(days, family), 150, price,
      ...empty.map(fee), amountWidth(amounts?.other ?? '', family, 76, 100), ...(vat ? [amountWidth(amounts?.vat ?? '', family, 76, 104)] : []),
      amountWidth(amounts?.amount ?? '', family, 112, 128, 600) + 32];
  }

  return { spread, lend, baseWidths, CONT_MIN, CONT_MAX, DAY_MIN, DAY_MAX, feeHeadWidth, priceTableWidth, routeWidth, textWidth, amountWidth, ROUTE_MAX, ROUTE_LONG, SHIPPER_MAX, SHIPPER_MIN, PRICE_TABLE_MIN };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7ChiaCot;
