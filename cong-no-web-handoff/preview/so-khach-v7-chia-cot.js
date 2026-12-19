// @ts-check
/* Sổ khách bản live: chia bề ngang cho các cột của bảng chuyến (SO-GON-08, gói 3). Hàm thuần; so-khach-v7-ui.js gọi mỗi lần
 * vùng sổ đổi bề ngang. Không đổi bộ cột, thứ tự cột hay bề ngang tối thiểu của từng cột.
 *
 * Khung chính 1280×560 (và 1265 khi có thanh cuộn): tới mốc REF_FIT, chỗ dư chia như trước gói 3 (Shipper khoảng 2/5, Tuyến
 * phần còn lại); thiếu chỗ thì Tuyến nhường tới 110px, Shipper giữ tối thiểu SHIPPER_MIN (SO-GON-08 mục 20, gói 8: 20px Đơn giá
 * bớt ra thành của Shipper, trước Shipper bị ép tới 70px và chữ chủ hàng thành "…").
 * Phần rộng hơn mốc (màn rộng) chia theo thứ tự:
 *   1. Tuyến, Shipper rồi Consignee, tới khi chữ dài nhất của tháng hiện đủ: chữ bị cắt là mất dữ liệu, tên cột phí hai dòng thì vẫn
 *      đọc được (THANH-CHUYEN-01; trước đó cột phí được trước nên sổ bảy cột phí ở màn 1920 vẫn cắt Tuyến).
 *   2. Cột phí riêng, tới khi tên loại phí nằm trên một dòng. Cột cần ít được trước, để nhiều tên vừa một dòng nhất.
 *   3. Tuyến và Shipper tới mức trần, để chúng không ăn hết chỗ dư.
 *   4. Phần còn lại chia đều cho mọi cột trừ STT; phần lẻ cho Tuyến.
 * Màn rộng mà bảng vẫn phải cuộn ngang (chín, mười cột phí) thì ép cột chữ không cứu được gì: Hãng tàu đủ chữ; Shipper lấy thêm 1/10,
 * Tuyến 2/5 phần khung rộng hơn mốc, tới khi đủ chữ hoặc chạm SHIPPER_SCROLL, ROUTE_SCROLL. Màn 1920 đọc đủ tuyến mà vẫn thấy sáu cột phí,
 * màn 1440 không bị chữ đẩy hết cột phí ra ngoài (GOT-HINH-THUC-01).
 * Trần của Tuyến là ROUTE_MAX, tháng có tuyến dài hơn thì theo tuyến đó, tới ROUTE_LONG (SO-GON-08 mục 31). */
const SoKhachV7ChiaCot = (() => {
  'use strict';
  const ROUTE_MAX = 300;
  const ROUTE_LONG = 420;
  const SHIPPER_MAX = 240;
  const SHIPPER_MIN = 90;
  const STT_MIN = 48;
  const CONTAINER_MIN = 104;
  const ROUTE_SCROLL = 310;
  const SHIPPER_SCROLL = 150;
  const CARRIER_SCROLL = 88;
  const CONSIGNEE_MAX = 180;
  // Kiểu Đối soát, [ít nhất, vừa, nhiều nhất]. Cột "Cần xử lý" đứng sát trước Thành tiền: 96 đủ nhãn dài nhất trên một dòng, 220 đủ hai nhãn cạnh
  // nhau; rộng hơn nữa thì nhãn đứng xa số. Thành tiền chỉ còn con số và nút ⋯.
  const RECON_ROUTE = [80, 160];
  const RECON_TODO = [96, 120, 220];
  const RECON_AMOUNT = 146;
  // Bề ngang dành cho cột ở khổ 1280 có thanh cuộn: vùng sổ đo được khoảng 1175px, trừ 28px lề; chừa thêm cho sai số phông chữ.
  const REF_FIT = 1160;

  /**
   * @param {number[]} base bề ngang tối thiểu của từng cột
   * @param {{ fit: number, route: number, shipper?: number, fees?: Array<{ index: number, need: number }>, routeNeed?: number, shipperNeed?: number, consignee?: number, consigneeNeed?: number }} opts
   *   fit: bề ngang dành cho các cột (vùng sổ trừ lề); 0 khi chưa đo được. fees: cột phí riêng và bề ngang cần cho tên một dòng.
   *   routeNeed, shipperNeed: bề ngang để tuyến, tên shipper dài nhất của tháng hiện đủ (routeWidth, textWidth).
   * @returns {number[]}
   */
  function spread(base, { fit, route, shipper = -1, fees = [], routeNeed = 0, shipperNeed = 0, consignee = -1, consigneeNeed = 0 }) {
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
        // Thiếu chỗ: khoảng trống trong STT và Số container nhường trước, rồi mới tới chữ của Tuyến và Shipper. Nhường hết mà bảng vẫn phải
        // cuộn ngang thì hai cột đó giữ nguyên: cột ghim cần thêm đệm trái, hẹp lại là cắt số container.
        let short = -spare;
        const text = [[route, 110], ...(shipper >= 0 ? [[shipper, SHIPPER_MIN]] : [])], air = [[0, STT_MIN], [1, CONTAINER_MIN]];
        const room = [...air, ...text].reduce((sum, [index, least]) => sum + Math.max(0, wide[index] - least), 0);
        for (const [index, least] of short <= room ? [...air, ...text] : text) {
          const give = Math.max(0, Math.min(short, wide[index] - least));
          wide[index] -= give;
          short -= give;
        }
        if (total() > Math.floor(fit)) {
          const roomy = Math.floor(fit) - REF_FIT;
          if (roomy > 0) {
            wide[2] = Math.max(wide[2], CARRIER_SCROLL);
            wide[route] = Math.max(wide[route], Math.min(ROUTE_SCROLL, Math.ceil(routeNeed), base[route] + Math.floor(roomy * 0.4)));
            if (shipper >= 0) wide[shipper] = Math.max(wide[shipper], Math.min(SHIPPER_SCROLL, Math.ceil(shipperNeed), base[shipper] + Math.floor(roomy * 0.1)));
          }
          wide[route] += gapBeforePin(wide, Math.floor(fit), route);
        }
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
    if (consignee >= 0) fill(consignee, Math.min(CONSIGNEE_MAX, consigneeNeed));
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
   * Kiểu xem Đối soát (SO-DOI-SOAT-01): bề ngang 0 là cột ẩn. Ẩn mọi cột từ Đơn giá tới trước Thành tiền, trừ cột sát Thành tiền: nó thành
   * cột "Cần xử lý" (so-khach-v7-kieu-bang-ui.js). Shipper, Consignee (giữa Hãng tàu và Ngày chuyến) chỉ ẩn khi không đủ chỗ. Chỗ dư: Tuyến
   * rồi Shipper đủ chữ, Cần xử lý đủ hai nhãn, Tuyến tới trần, còn lại chia đều cho các cột từ Hãng tàu tới Tuyến; Số container, Cần xử lý và Thành tiền giữ nguyên.
   * @param {number[]} base bề ngang tối thiểu của từng cột (baseWidths)
   * @param {{ fit: number, route: number, routeNeed?: number, shipper?: number, shipperNeed?: number }} opts
   * @returns {number[]}
   */
  function reconWidths(base, { fit, route, routeNeed = 0, shipper = -1, shipperNeed = 0 }) {
    const last = base.length - 1, todo = last - 1;
    const wide = base.map((value, index) => index > route && index < todo ? 0 : value);
    wide[route] = RECON_ROUTE[1];
    wide[todo] = RECON_TODO[1];
    const spare = () => Math.floor(fit) - wide.reduce((sum, value) => sum + value, 0);
    if (spare() < 0) for (let index = 3; index < route - 1; index += 1) wide[index] = 0;
    // Khung hẹp (768px): STT, Hãng tàu về mức của sổ có cột Cước tàu, Số container và Thành tiền vừa đủ chữ, rồi Cần xử lý, cuối cùng mới tới Tuyến nhường để bảng
    // không phải cuộn ngang.
    if (fit && spare() < 0) {
      wide[0] = Math.min(wide[0], 48);
      wide[1] = Math.min(wide[1], 96);
      wide[2] = Math.min(wide[2], 72);
      for (const [index, least] of [[last, RECON_AMOUNT], [todo, RECON_TODO[0]], [route, RECON_ROUTE[0]]]) wide[index] = Math.max(least, wide[index] + Math.min(0, spare()));
    }
    const shown = shipper >= 0 && wide[shipper] ? [[shipper, Math.min(SHIPPER_MAX, Math.ceil(shipperNeed))]] : [];
    for (const [index, most] of [[route, Math.min(ROUTE_LONG, Math.ceil(routeNeed))], ...shown, [todo, RECON_TODO[2]], [route, routeCap(routeNeed)]]) {
      wide[index] += Math.max(0, Math.min(spare(), most - wide[index]));
    }
    const grow = wide.flatMap((value, index) => value && index > 1 && index <= route ? [index] : []);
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
   * phải cho nút ⋯ cuối dòng (36px + đệm, NUT-XOA-DONG-02). Cột phí vừa đủ tổng in đậm của tháng cộng đệm hai bên (`totals`, chữ của
   * từng cột phí riêng rồi cột Khác; không đo được thì 100px): phần dôi ra về Tuyến, Shipper. Số chữ số của tổng không đổi thì cột
   * đứng yên. Cột phí trống chỉ cần chỗ cho tên loại hai dòng và dấu "–" (COT-PHU-PHI-01). Thiếu chỗ thì Tuyến và Shipper nhường (spread).
   * ocean: sổ có cột Cước tàu (COT-CUOC-TAU-01) bớt 12px STT, 16px Hãng tàu, 8px Đơn giá có bảng giá (giá của sổ ít hơn một chữ
   * số) để ô Cước tàu nằm trọn trong khung 1265 khi chưa cuộn; cột phí riêng của sổ (và DV hải quan, Nội địa) còn trống rộng 78px
   * để tên nằm gọn hai dòng.
   * @param {{ shipper: boolean, consignee: boolean, vat: boolean, priceTable: boolean, family?: string, empty: boolean[], book: boolean[], ocean: boolean, totals?: Array<string | null> }} opts
   * @returns {number[]}
   */
  function baseWidths({ shipper, consignee, vat, priceTable, family, empty, book, ocean, totals = [] }) {
    const price = priceTable ? priceTableWidth(family) - (ocean ? 8 : 0) : 116;
    const feeWidth = (text, least) => {
      const need = text && measure(text, family && `600 14px ${family}`);
      return need ? Math.max(least, Math.ceil(need) + 22) : 100;
    };
    return [ocean ? 48 : 60, 116, ocean ? 72 : 88, ...(shipper ? [90] : []), ...(consignee ? [90] : []), 92, 150, price,
      ...empty.map((none, index) => !none ? feeWidth(totals[index], 78) : ocean && book[index] ? 78 : 60), totals.length ? feeWidth(totals.at(-1) ?? '0', 90) : 100,
      ...(vat ? [104] : []), 160];
  }

  return { spread, reconWidths, baseWidths, feeHeadWidth, priceTableWidth, routeWidth, textWidth, ROUTE_MAX, ROUTE_LONG, SHIPPER_MAX, SHIPPER_MIN, PRICE_TABLE_MIN, REF_FIT };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7ChiaCot;
