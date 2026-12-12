"""Một lần thử lời dặn trước khi lưu (HOI-LOI-DAN-01, specs/hoi-loi-dan.md "Thử lời dặn trước khi lưu"): chạy trong luồng nền của bộ não.

Hỏi tập câu khó (`eval.build`, nhóm `cau_kho.HARD_GROUPS`, bỏ câu cần cài dữ liệu giả) hai lần mỗi câu: một lần với lời dặn đang gõ,
một lần với lời dặn đang lưu, cùng bộ trả lời của web (Hermes, hết thì bộ cũ), chế độ kênh Zalo như bộ chấm (`cham_hai_bo`), rồi chấm
đúng/sai bằng `eval.score` và văn phong bằng Haiku (`cham_van_phong`). Tiền vào hạn mức ngày riêng của câu chấm. Bên "đang lưu" dùng lại
kết quả lần thử trước trong `BASE_SECONDS` nếu lời dặn đang lưu và bộ trả lời không đổi (các lần thử liền nhau chỉ tốn một nửa).
Chữ câu hỏi và câu trả lời có tên khách chỉ nằm trong RAM của `Job`: không vào nhật ký, không vào file.
"""

from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, replace
from typing import Any

from . import cham_hai_bo, cham_van_phong, model, tools, zalo_chu
from . import eval as bot_eval

MAX_CASES = 10
MAX_ANSWER = 1500          # chữ một câu trả lời đưa lên trang (câu Zalo ngắn; trần để dòng socket không phình)
WORKERS = 2                # Hermes tối đa 3 câu cùng lúc (`hermes.BUSY_MAX`): chừa chỗ cho người hỏi thật
BASE_SECONDS = 3600.0
ENGINE_NAME = {"hermes": "hermes", "cu": "bot"}   # `Answer.engine` của bộ đã trả lời


@dataclass
class Job:
    login: str
    text: str            # lời dặn đang gõ ("" là bỏ lời dặn)
    saved: str           # lời dặn đang lưu lúc bấm
    engine: str          # "hermes" | "cu"
    started: float
    state: str = "chay"  # chay | xong | loi
    done: int = 0
    total: int = 0       # số câu cần hỏi lần này (bên đang lưu dùng lại thì ít hơn); 0 là còn dựng câu mẫu
    cost: int = 0        # nano-USD tiêu lần này, câu trả lời và chấm văn phong
    error: str | None = None
    result: dict | None = None
    thread: threading.Thread | None = None


def pick_engine(service) -> str:
    return "hermes" if cham_hai_bo.engines(service).get("hermes") is not None else "cu"


def estimate(engine: str) -> int:
    """Ước tính nano-USD một lần thử đủ `MAX_CASES` câu hai bên, chỉ để báo trước và kiểm hạn mức còn lại."""
    return MAX_CASES * 2 * (bot_eval.ENGINE_ESTIMATE[engine] + cham_van_phong.ESTIMATE_NANO)


def build_cases(service, user) -> list[bot_eval.Case]:
    """Tập câu khó dựng từ sổ lúc này (đáp án theo số hôm nay). Bộ não không có API sổ: `LookupError`."""
    api = getattr(service.answerer, "api", None)
    if api is None:
        raise LookupError("khong_co_api")
    docs_root = getattr(getattr(service, "cfg", None), "docs_root", None)
    cases, _ = bot_eval.build(tools.Context(api, user, now=service.clock(), docs_root=docs_root), 100)
    return [case for case in cases if case.hard and not case.inject][:MAX_CASES]


def _ask(service, user, engine: str, case: bot_eval.Case, note: str) -> tuple[dict, int]:
    answerer = cham_hai_bo.with_note(cham_hai_bo.engines(service)[engine], note)
    try:
        result = answerer.answer(user, case.question, ())
    except Exception:  # noqa: BLE001 (lỗi bất ngờ: báo như câu lỗi, lần thử vẫn chạy tiếp)
        result = model.Answer(model.FAILED, "error", problems=["unexpected"])
    text = zalo_chu.gon(result.text, case.question)
    row: dict[str, Any] = {"diem": bot_eval.score(replace(result, text=text), case), "van": None, "ly_do": "", "tra_loi": text[:MAX_ANSWER],
                           "khac_bo": result.engine != ENGINE_NAME[engine]}
    cost = result.cost_nano_usd
    grader = cham_van_phong.grader_of(service)
    if grader is not None and result.outcome == "answered":
        grade = grader(case.question, text, "zalo")
        cost += grade.cost
        if grade.score is not None:
            row["van"], row["ly_do"] = grade.score, grade.reason
    return row, cost


def _side(rows: list[dict]) -> dict:
    marks = [row["van"] for row in rows if row["van"] is not None]
    return {"dung": sum(row["diem"] == "dung" for row in rows), "so_cau": len(rows), "van_tong": sum(marks), "van_so": len(marks),
            "khac_bo": sum(row["khac_bo"] for row in rows)}


def _shown(row: dict) -> dict:
    return {key: row[key] for key in ("diem", "van", "ly_do", "tra_loi")}


def summarize(cases: list[bot_eval.Case], new: dict[str, dict], saved: dict[str, dict]) -> dict:
    return {"moi": _side([new[case.id] for case in cases]), "luu": _side([saved[case.id] for case in cases]),
            "cau": [{"cau": case.question, "moi": _shown(new[case.id]), "luu": _shown(saved[case.id])} for case in cases]}


def run(service, trials, job: Job, user) -> None:
    """Thân luồng nền. Mọi lỗi thành `state = "loi"` (bộ não vẫn chạy); không ném ra ngoài luồng."""
    try:
        cases = build_cases(service, user)
        if not cases:
            raise LookupError("khong_co_cau")
        new: dict[str, dict] = {}
        saved = trials.reuse(job.saved, job.engine, service.clock(), {case.id for case in cases})
        tasks = [(case, side) for case in cases for side in ("moi", "luu") if side == "moi" or case.id not in saved]
        with trials.lock:
            job.total = len(tasks)

        def one(task: tuple[bot_eval.Case, str]) -> None:
            case, side = task
            row, cost = _ask(service, user, job.engine, case, job.text if side == "moi" else job.saved)
            with trials.lock:
                (new if side == "moi" else saved)[case.id] = row
                job.done += 1
                job.cost += cost

        with ThreadPoolExecutor(WORKERS) as pool:
            list(pool.map(one, tasks))
        trials.remember(job.saved, job.engine, service.clock(), saved)
        result = summarize(cases, new, saved)
        with trials.lock:
            job.result, job.state = result, "xong"
    except Exception as error:  # noqa: BLE001 (xem docstring)
        with trials.lock:
            job.state, job.error = "loi", "khong_co_cau" if isinstance(error, LookupError) else "loi"
    finally:
        service.counters.add("thu_loi_dan_xong", service.clock())
        service.write_log({"kenh": "cham", "login": job.login, "outcome": "thu_loi_dan", "bo": job.engine, "trang_thai": job.state,
                           "so_cau": job.total, "cost_nano_usd": job.cost}, service.clock())
