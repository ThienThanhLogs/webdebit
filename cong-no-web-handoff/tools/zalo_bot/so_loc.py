"""So hai bộ lọc tin nhóm, Gemini Decision 2 và Haiku, trên cùng một bộ tin giả (ZALO-BOT-01, mục "Bộ lọc nhóm dùng Gemini").

Mọi tin trong `CASES` (bộ chỉnh) và `HELD_OUT` (bộ kiểm) là tự đặt: không lấy từ nhóm thật, tên khách là tên giả. Nhãn đúng đặt theo luật của bộ lọc (`loc_nhom.SYSTEM`),
gồm tin viết tắt, không dấu, tiếng lóng, hỏi tiếp câu bot vừa trả lời, tin của bot khác, việc giữa người với người.

Chạy trên `hao` với hai file khóa (runbook); không `--yes` thì chỉ in số tin, không gọi model. Tiền tính riêng (`so-loc-budget.json`, trần
1 USD mỗi ngày), không ăn hạn mức của người hỏi. In cho mỗi bộ: số đúng, bỏ sót (nên trả lời mà im), chen nhầm (nên im mà trả lời), nhận
nhầm người là bot, trung vị thời gian, tiền; rồi từng tin sai. Dòng ngưỡng cho biết Gemini sai bao nhiêu nếu đổi `RELATED_FROM`.
Số đúng in cả theo lượt hỏi và theo tin: một tin sai cả 3 lần là 3 lượt nhưng vẫn là một tin. Bộ khó, bộ kiểm 2, 3 và tin mập mờ
(`so_loc_tin.py`) chia theo loại, in thêm số tin sai mỗi loại; tin mập mờ không có đúng sai, chỉ in model chọn gì.
"""

from __future__ import annotations

import argparse
import collections
import concurrent.futures
import os
import statistics
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass

from . import config, loc_gemini, loc_nhom, model, so_loc_tin
from .budget import NANO, Budget

CAP_USD = 1
THRESHOLDS = (0.3, 0.4, 0.5, 0.6, 0.7)
SAID = "Alpha Fruit còn nợ 120 triệu, quá hạn 45 triệu."
BOT = ("Bot", SAID)


@dataclass(frozen=True)
class Case:
    text: str
    related: bool
    context: tuple[tuple[str, str], ...] = ()
    owner: bool = False      # tin có @nhắc chủ nick
    followed: bool = False   # người gửi vừa được bot trả lời
    robot: bool = False      # tin của bot khác
    kind: str = ""           # loại tin (`so_loc_tin.py`)


def _ask(*texts: str) -> list[Case]:
    return [Case(text, True) for text in texts]


def _chat(*texts: str) -> list[Case]:
    return [Case(text, False) for text in texts]


def _next(*texts: str, related: bool = True) -> list[Case]:
    return [Case(text, related, (("Cùng người", "alpha fruit còn nợ nhiêu"), BOT), followed=True) for text in texts]


def _robot(*texts: str) -> list[Case]:
    return [Case(text, False, robot=True) for text in texts]


CASES: tuple[Case, ...] = (
    # Hỏi bot: đủ dấu, không dấu, viết tắt
    *_ask("Alpha Fruit còn nợ bao nhiêu?", "alpha fruit con no nhiu", "tổng nợ giờ bn", "tong no thang nay", "top 5 khách nợ nhiều nhất",
          "khách nào quá hạn trên 3 tháng", "hôm qua thu được bao nhiêu", "cont đuôi 4821 của khách nào", "cont 4821 tính tiền chưa",
          "booking của Beta Trading tháng 11 đi mấy cont", "giá đi cảng của Beta Trading nhiêu v", "t12 gamma chạy mấy chuyến r",
          "Beta Trading trả lần cuối khi nào", "ai sửa sổ Alpha Fruit hôm nay", "xe nào chạy nhiều nhất tháng này", "ck hôm qua của gamma vô sổ chưa",
          "check giùm công nợ beta", "cho xin ds khách nợ trên 500tr", "bot làm được gì vậy", "con bot này dùng sao ta", "bot ơi xem được bảng giá ko"),
    # Hỏi tiếp câu bot vừa trả lời
    *_next("45tr đó của tháng nào", "sai rồi, trả rồi mà", "còn beta thì sao", "quá hạn là sao", "ủa sao nhiều dữ", "chi tiết từng tháng",
           "số này tính tới hôm nay chưa", "gì kì v, hôm qua mới ck mà"),
    *_next("ok cảm ơn", "haha ghê", "anh Tú ơi gọi Alpha đòi đi", "rồi để chiều em gọi họ", related=False),
    # Chuyện giữa người với người
    *_chat("ăn cơm chưa mọi người", "sáng nay mưa to quá", "ok anh", "dạ em gửi rồi ạ", "mai họp 9h nha cả nhà", "chúc mừng sinh nhật chị Lan",
           "anh Tú lấy cont chưa", "chị ơi em xin nghỉ chiều nay", "xe em đang kẹt ở cửa khẩu", "đã hạ cont xong", "cont này seal số mấy vậy anh Hùng",
           "ai đặt cơm trưa không", "tài xế báo trễ 1 tiếng", "hehe", "👍", "để em hỏi lại khách rồi báo anh", "anh duyệt giúp em phiếu chi nhé anh Tú",
           "lương tháng này chuyển chưa chị kế toán ơi", "Beta Trading mới gọi, họ hẹn thứ 6 trả", "khách gamma khó tính ghê"),
    Case("em gửi anh rồi đó", False, (("Người khác", "gửi anh bảng kê tháng 11 đi em"),)),
    Case("chắc tầm 3 giờ", False, (("Người khác", "mấy giờ xe về tới bãi vậy"),)),
    Case("@Chủ anh ơi chiều có qua kho không", False, owner=True),
    Case("@Chủ duyệt giúp em đơn nghỉ", False, owner=True),
    Case("@Chủ Alpha Fruit còn nợ bao nhiêu", True, owner=True),
    Case("@Chủ tra giúp cont đuôi 4821", True, owner=True),
    # Bot khác tự báo
    *_robot("🔁 Container đổi tàu. Thay đổi so với lần báo trước: ETA 18/12 thành 20/12", "Em chỉ hỗ trợ tra booking, anh chị gửi số booking giúp em",
            "[Tự động] 17:00 đã cập nhật lịch tàu, 3 booking thay đổi", "⏰ Nhắc việc: nộp báo cáo tuần trước 17h. Tin nhắn tự động, không cần trả lời"),
)

# Bộ kiểm: viết và commit trước khi sửa lời hỏi của Gemini theo kết quả `CASES` (16/12/2026). Không sửa lời hỏi theo tin sai ở đây;
# đã nhìn kết quả để sửa thì phải viết bộ kiểm mới.
_PRICE = (("Cùng người", "giá chạy cảng của omega bao nhiêu"), ("Bot", "Omega: 3 bảng giá, cảng A 4.500.000 đ, cảng B 5.200.000 đ, áp từ tháng 10."))
HELD_OUT: tuple[Case, ...] = (
    *_ask("omega con thieu bao nhieu tien", "cho hỏi delta nợ từ tháng mấy", "tháng 10 thu đc tổng cộng bn v", "khách nào chưa trả đồng nào tháng này",
          "phiếu thu hôm thứ 2 của omega ghi chưa nhỉ", "có bao nhiêu chuyến chưa có giá", "cont đuôi 7730 đi ngày nào", "bk 5518 có mấy cont v",
          "so sánh nợ omega với delta giùm", "xe 1234 tháng này chạy được mấy chuyến", "tháng 11 chi dầu hết nhiêu", "omega tháng trước trả mấy lần",
          "ai nhập phiếu thu của delta hôm qua vậy", "liệt kê mấy khách quá hạn lâu nhất", "delta sao nợ tăng dữ vậy", "doanh thu tuần này",
          "bot có xem được ảnh chuyển khoản không", "hỏi bot sao cho đúng nhỉ", "bot lấy số liệu ở đâu ra thế", "nợ cty sigma nhiêu", "check cont 7730 giúp"),
    *[Case(text, True, _PRICE, followed=True) for text in (
        "cảng B tính phí nâng hạ chưa", "cái đó áp tới khi nào", "có giá kho không", "sai giá rồi, 4tr2 mà", "thế delta nhiêu", "áp là áp sao", "wtf mắc v",
        "gửi lại giá cảng A coi")],
    *[Case(text, False, _PRICE, followed=True) for text in (
        "oke nha", "hihi giỏi", "chị Mai báo khách giá này nha", "để em nhắn khách chốt")],
    *_chat("trưa nay ai đi ăn bún không", "em tới bãi rồi", "dạ vâng chị", "anh em nhớ đội mũ bảo hộ nha", "cả nhà ơi mất điện rồi", "xe hư giữa đường rồi anh Nam ơi",
           "chị Mai in giúp em tờ lệnh với", "em chuyển khoản cho khách rồi nha chị", "khách sigma đòi đổi giờ lấy hàng", "mai ai trực", "anh Nam ơi cont lên xe chưa",
           "tối nay đá banh không", "kẹt xe quá trời", "ok chốt vậy đi", "sao hôm nay im ắng vậy", "bảo vệ kêu dời xe kìa", "em nghỉ trưa xíu", "😂😂",
           "chị kế toán ơi em nộp hóa đơn dầu ở đâu", "delta họ khen mình làm nhanh"),
    Case("chạy rồi, tầm 5h tới", False, (("Người khác", "xe delta chạy chưa em"),)),
    Case("chưa, mai em làm", False, (("Người khác", "em làm phiếu chi chưa"),)),
    Case("@Chủ mai em xin về sớm nha", False, owner=True),
    Case("@Chủ khách tới văn phòng rồi ạ", False, owner=True),
    Case("@Chủ tháng này omega trả được bao nhiêu rồi", True, owner=True),
    Case("@Chủ coi dùm delta quá hạn mấy tháng", True, owner=True),
    *_robot("🔁 Booking đổi giờ cắt máng. Thay đổi so với lần báo trước: 10:00 thành 15:00", "Xin lỗi, em chỉ hỗ trợ tra lịch tàu. Vui lòng gửi mã tàu",
            "🤖 Báo cáo tự động 08:00: 12 lệnh mới, 2 lệnh trễ"),
)


def _kinds(kinds: so_loc_tin.Kinds) -> tuple[Case, ...]:
    return tuple(Case(text, related, scene.context, scene.owner, scene.followed, scene.robot, kind)
                 for kind, (scene, asks, chats) in kinds.items() for related, texts in ((True, asks), (False, chats)) for text in texts)


GROUPS = {"chinh": ("bộ chỉnh", CASES), "kiem": ("bộ kiểm", HELD_OUT), "kho": ("bộ khó", _kinds(so_loc_tin.HARD)),
          "kiem-2": ("bộ kiểm 2", _kinds(so_loc_tin.HELD_OUT_2)), "kiem-3": ("bộ kiểm 3", _kinds(so_loc_tin.HELD_OUT_3)),
          "map-mo": ("tin mập mờ", _kinds(so_loc_tin.GRAY))}
CHOICES = {name: (name,) for name in GROUPS} | {"ca-hai": ("chinh", "kiem"), "tat-ca": ("chinh", "kiem", "kho", "kiem-2", "kiem-3")}


@dataclass(frozen=True)
class Row:
    case: Case
    verdict: loc_nhom.Verdict
    ms: int

    @property
    def broken(self) -> bool:
        return self.verdict.reason not in loc_nhom.REASONS

    @property
    def wrong(self) -> bool:
        return not self.broken and self.verdict.related != self.case.related


def run(judge: Callable[..., loc_nhom.Verdict], cases: tuple[Case, ...], clock: Callable[[], float] = time.perf_counter,
        at_once: int = 1) -> list[Row]:
    def ask(case: Case) -> Row:
        started = clock()
        verdict = judge(case.text, list(case.context), case.owner, case.followed)
        return Row(case, verdict, round((clock() - started) * 1000))

    with concurrent.futures.ThreadPoolExecutor(at_once) as pool:
        return list(pool.map(ask, cases))


def by_kind(rows: list[Row]) -> str:
    """Số tin từng bị chấm sai ít nhất một lần, theo loại; loại không sai tin nào thì không in."""
    wrong = collections.Counter(row.case.kind for row in {row.case: row for row in rows if row.wrong}.values())
    total = collections.Counter(case.kind for case in {row.case for row in rows})
    return "  sai theo loại: " + ("; ".join(f"{kind} {count}/{total[kind]}" for kind, count in wrong.most_common()) or "không")


def leaning(name: str, rows: list[Row]) -> list[str]:
    """Tin mập mờ: mỗi tin model cho bot trả lời mấy lần trên số lần hỏi được."""
    votes: dict[Case, list[Row]] = collections.defaultdict(list)
    for row in rows:
        votes[row.case].append(row)
    lines = [name]
    for case, asked in votes.items():
        good = [row for row in asked if not row.broken]
        shares = [row.verdict.share for row in good if row.verdict.share is not None]
        share = f" (xác suất {statistics.mean(shares):.2f})" if shares else ""
        lines.append(f"  {case.kind}: {' '.join(case.text.split())} → trả lời {sum(row.verdict.related for row in good)}/{len(good)}{share}")
    return lines


def summary(name: str, rows: list[Row]) -> list[str]:
    good = [row for row in rows if not row.broken]
    missed = [row for row in good if row.case.related and not row.verdict.related]
    butted = [row for row in good if not row.case.related and row.verdict.related]
    muted = [row for row in good if row.verdict.reason == "bot_khac" and not row.case.robot]
    cost = sum(row.verdict.cost for row in rows)
    cases, wrong_cases = {row.case for row in rows}, {row.case for row in rows if row.wrong}
    lines = [f"{name}: đúng {len(good) - len(missed) - len(butted)}/{len(rows)} lượt, {len(cases) - len(wrong_cases)}/{len(cases)} tin đúng mọi lần; bỏ sót {len(missed)}; chen nhầm {len(butted)}; "
             f"nhận nhầm người là bot {len(muted)}; lỗi {len(rows) - len(good)}; trung vị {int(statistics.median(row.ms for row in rows))} ms; "
             f"{cost / NANO:.5f} USD"]
    for title, wrong in (("bỏ sót", missed), ("chen nhầm", butted), ("nhầm là bot", muted)):
        times = collections.Counter(row.case for row in wrong)
        for case, row in {row.case: row for row in wrong}.items():
            share = "" if row.verdict.share is None else f" (xác suất {row.verdict.share:.2f})"
            lines.append(f"  {title} {times[case]} lần: {' '.join(case.text.split())} → {row.verdict.reason}{share}")
    for code in sorted({row.verdict.gemini_error or row.verdict.reason for row in rows if row.broken}):
        lines.append(f"  mã lỗi: {code}")
    return lines


def thresholds(rows: list[Row]) -> str:
    """Số tin sai của Gemini theo từng ngưỡng: bỏ sót + chen nhầm."""
    known = [(row.case.related, row.verdict.share) for row in rows if row.verdict.share is not None]
    parts = [f"{at}: {sum(want and share < at for want, share in known)}+{sum(not want and share >= at for want, share in known)}"
             for at in THRESHOLDS]
    return "Gemini theo ngưỡng (bỏ sót+chen nhầm): " + "; ".join(parts)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="So bộ lọc tin nhóm Gemini Decision 2 với Haiku trên tin giả (ZALO-BOT-01).")
    parser.add_argument("--yes", action="store_true", help="gọi model thật (chừng 0,02 USD một lượt cả hai model)")
    parser.add_argument("--bo", choices=tuple(CHOICES), default="ca-hai",
                        help="kiem-3: chỉ để chấm; chinh, kho, kiem-2: đã dùng để sửa lời hỏi; map-mo: tin luật chưa nói rõ; tat-ca: mọi bộ có đúng sai")
    parser.add_argument("--lan", type=int, choices=range(1, 6), default=1, help="số lần hỏi mỗi tin (model có thể đổi ý)")
    parser.add_argument("--cung-luc", type=int, choices=range(1, 41), default=1, help="số tin hỏi cùng lúc (ép tải)")
    args = parser.parse_args(argv)
    try:
        cfg = config.from_env()
    except config.ConfigError as error:
        print(f"so-loc: cấu hình sai ({error})", file=sys.stderr)
        return 2
    groups = [GROUPS[choice] for choice in CHOICES[args.bo]]
    for name, cases in groups:
        asks = sum(case.related for case in cases)
        print(f"so-loc: {name} {len(cases)} tin giả, {asks} tin hỏi bot, {len(cases) - asks} tin không, mỗi tin {args.lan} lần")
    if not args.yes:
        print("so-loc: chưa gọi model; thêm --yes để chạy")
        return 0
    if not cfg.gemini_key or not os.environ.get("ANTHROPIC_API_KEY"):
        print("so-loc: cần cả GEMINI_API_KEY và ANTHROPIC_API_KEY", file=sys.stderr)
        return 2
    budget = Budget(cfg.state_dir / "so-loc-budget.json", CAP_USD)
    by_gemini, by_haiku = loc_gemini.LocGemini(cfg.gemini_key, budget), loc_nhom.LocNhom(model.make_client(), budget)
    for name, cases in groups:
        gemini, haiku = (run(judge, cases * args.lan, at_once=args.cung_luc) for judge in (by_gemini, by_haiku))
        if name == "tin mập mờ":
            print("\n".join([f"== {name}", *leaning(loc_gemini.MODEL, gemini), *leaning(loc_nhom.MODEL, haiku)]))
            continue
        print("\n".join([f"== {name}", *summary(loc_gemini.MODEL, gemini), by_kind(gemini), thresholds(gemini),
                         *summary(loc_nhom.MODEL, haiku), by_kind(haiku)]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
