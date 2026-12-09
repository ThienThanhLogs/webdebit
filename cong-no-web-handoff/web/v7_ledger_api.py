"""Trial-only V7 JSON API for an isolated test container, including CT-2SO."""

from __future__ import annotations

import argparse
import os
import re
import ssl
import subprocess
import sys
import threading
import time
from urllib.parse import urlsplit

import v7_access
import v7_api_restart
import v7_api_state
import v7_identity
import v7_inbox
import v7_last_seen
import v7_nhat_ky
import v7_telegram
import v7_theo_doi
import v7_zalo_chat
from v7_api_guard import loopback
from v7_api_handle import handle  # noqa: F401
from v7_api_http import Handler
from v7_api_server import WORKERS, TailnetHTTPSServer, ThreadingHTTPServer
from v7_api_sheet import (
    approve_prices,  # noqa: F401
    approve_ps_fees,  # noqa: F401
    approve_receipts,  # noqa: F401
    approve_sheet,  # noqa: F401
    customer_name_mapping,  # noqa: F401
    named_customer,  # noqa: F401
    resolve_sheet_conflict,  # noqa: F401
)
from v7_api_tables import (
    ASSETS,  # noqa: F401
    CAST,  # noqa: F401
    ERRORS,  # noqa: F401
    IMAGE_MARK,  # noqa: F401
    IMAGE_PATH,  # noqa: F401
    MAX_BIGINT,  # noqa: F401
    MAX_BODY,  # noqa: F401
    MAX_IMAGE_BODY,  # noqa: F401
    MAX_IMAGE_BYTES,  # noqa: F401
    PAGES,  # noqa: F401
    PREVIEW,  # noqa: F401
    ROUTES,  # noqa: F401
    SQL,  # noqa: F401
)
from v7_api_validate import (
    ApiError,  # noqa: F401
    validate,  # noqa: F401
    validate_get,  # noqa: F401
    vnd,  # noqa: F401
)
from v7_psql import (
    Psql,
    PsqlDirect,
    _PsqlRunner,  # noqa: F401
)

# Bố cục từ 9/12/2026: file này là điểm vào (`python v7_ledger_api.py`, systemd trên hao) và chỉ còn `main` (đọc tham số, dựng
# máy chủ, bật luồng nền). Mã HTTP ở các module `v7_api_*`, không module nào import ngược file này (chạy như script thì nó là
# `__main__`, import lại sẽ có bản thứ hai của mọi đối tượng toàn cục):
#   v7_api_state   đối tượng toàn cục trong RAM (PRESENCE, READS, WARMER, BOOKS, INBOX), đọc qua `v7_api_state.<TÊN>`
#   v7_api_guard   chặn Host, trần thân lệnh, Content-Length, kiểm sống /healthz
#   v7_api_routes  bảng định tuyến POST/GET ngoài ROUTES       v7_api_handle  `handle`: route, bộ nhớ đọc, cờ demo/real_copy
#   v7_api_assets  file giao diện (gzip, ETag, mã bản)          v7_api_http    lớp Handler (hạn đọc, giữ kết nối, danh tính, quyền)
#   v7_api_send    lớp cha của Handler: gửi JSON, file, media, SSE, kiểm sau deploy
#   v7_api_server  máy chủ HTTP loopback và HTTPS tailnet (TLS)
# cùng `v7_api_tables` (bảng tra), `v7_api_validate` (kiểm dữ liệu), `v7_psql` (psql), `v7_api_sheet` (đồng bộ Sheet/PS).
# Tên ghi `noqa: F401` chỉ re-export cho test và công cụ gọi, đọc qua `api.`. Vá (patch) thì vá ở module có mã đọc tên đó, không
# vá ở đây: chỉ `main` đọc tên của file này (test_v7_ledger_api kiểm không test nào vá tên khác của `api`).


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default=os.getenv("V7_API_HOST", "127.0.0.1"))
    parser.add_argument(
        "--port", type=int, default=int(os.getenv("V7_API_PORT", "8780"))
    )
    target = parser.add_mutually_exclusive_group()
    target.add_argument("--container")
    target.add_argument("--direct-socket-dir")
    parser.add_argument("--database")
    # ponytail: fake harness has no app EXECUTE grants; switch to v7_app after grants exist.
    parser.add_argument("--db-user")
    # F8 (audit 23/11/2026): chỉ bật bằng cờ dòng lệnh, không bằng biến môi trường (dễ sót trong drop-in hay profile).
    parser.add_argument("--insecure-dev-actor")
    parser.add_argument(
        "--behind-tailscale-serve",
        action="store_true",
        default=os.getenv("V7_API_BEHIND_TAILSCALE_SERVE", "0") == "1",
        help="Trust identity supplied by Tailscale Serve on a loopback listener",
    )
    parser.add_argument("--serve-host", action="append", default=[],
                        help="Exact Host value accepted from Tailscale Serve; requires --behind-tailscale-serve")
    parser.add_argument("--tailnet-https-ip", default=os.getenv("V7_TAILNET_HTTPS_IP"),
                        help="Bind a second HTTPS listener to this node's Tailscale IPv4")
    parser.add_argument("--tailnet-https-port", type=int, default=8445)
    parser.add_argument("--tailnet-https-host", default=os.getenv("V7_TAILNET_HTTPS_HOST"))
    parser.add_argument("--tailnet-tls-cert", default=os.getenv("V7_TAILNET_TLS_CERT"))
    parser.add_argument("--tailnet-tls-key", default=os.getenv("V7_TAILNET_TLS_KEY"))
    parser.add_argument("--allowed-login", action="append", default=[],
                        help="Tailscale login allowed to use the ledger (ACCESS-01); repeatable, merged with "
                             "WEBDEBIT_ALLOWED_LOGINS (comma/space separated). Serve mode requires at least one")
    parser.add_argument("--admin-login", action="append", default=[],
                        help="Tailscale login that sees the admin pages (QUYEN-01); repeatable, merged with "
                             "WEBDEBIT_ADMIN_LOGINS. Unset: every allowed login is admin")
    parser.add_argument("--read-only-peer-uid", action="append", default=[],
                        help="Local uid allowed to send the Tailscale identity header for GET only (F4, e.g. the Zalo bot); "
                             "repeatable, merged with WEBDEBIT_READ_ONLY_PEER_UIDS. uid 0 (tailscaled) is always trusted")
    parser.add_argument("--access-file", default=os.getenv("WEBDEBIT_ACCESS_FILE"),
                        help="JSON file of logins managed on the Người dùng page (QUYEN-02); added to the fixed lists")
    source = parser.add_mutually_exclusive_group()
    source.add_argument(
        "--demo", action="store_true", help="Mark GET snapshots as fake demo data"
    )
    source.add_argument(
        "--real-copy",
        action="store_true",
        help="Mark isolated real-data copy; not production",
    )
    args = parser.parse_args()
    if args.serve_host and not args.behind_tailscale_serve:
        parser.error("--serve-host requires --behind-tailscale-serve")
    if args.insecure_dev_actor is not None and args.behind_tailscale_serve:
        parser.error("--insecure-dev-actor cannot be combined with Tailscale Serve mode (F8)")
    peer_env = os.getenv("WEBDEBIT_READ_ONLY_PEER_UIDS")
    try:
        read_only_uids = v7_identity.parse_peer_uids(" ".join([*args.read_only_peer_uid, peer_env or ""]))
    except v7_identity.IdentityError:
        parser.error("read-only peer uids must be positive integers other than 0 (F4)")
    if read_only_uids and not args.behind_tailscale_serve:
        parser.error("--read-only-peer-uid requires --behind-tailscale-serve")
    if any((args.tailnet_https_ip, args.tailnet_https_host, args.tailnet_tls_cert, args.tailnet_tls_key)):
        if not all((args.tailnet_https_ip, args.tailnet_https_host, args.tailnet_tls_cert, args.tailnet_tls_key)):
            parser.error("tailnet HTTPS requires IP, host, certificate and key")
        if not args.behind_tailscale_serve:
            parser.error("tailnet HTTPS requires Serve mode and no dev actor")
        if not 1 <= args.tailnet_https_port <= 65535:
            parser.error("invalid tailnet HTTPS port")
        try:
            node_ip = subprocess.run(["tailscale", "ip", "-4"], check=True, capture_output=True,
                                     text=True, timeout=5).stdout.strip()
        except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
            parser.error(f"cannot verify Tailscale IP: {type(exc).__name__}")
        if args.tailnet_https_ip != node_ip:
            parser.error("tailnet HTTPS IP does not match this Tailscale node")
    accepted_hosts = args.serve_host + ([args.tailnet_https_host] if args.tailnet_https_host else [])
    for value in accepted_hosts:
        try:
            port_value = urlsplit("//" + value).port or 443
        except ValueError:
            port_value = 0
        if not re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*(?::[1-9][0-9]{0,4})?", value) or not 1 <= port_value <= 65535:
            parser.error("--serve-host requires lowercase fqdn[:port]")
    if args.tailnet_https_host and not args.tailnet_https_host.endswith(f":{args.tailnet_https_port}"):
        parser.error("tailnet HTTPS host must include the listener port")
    # ACCESS-01: the allowlist lives in the unit drop-in on the host, never in Git. Serve mode without it
    # must not start: every tailnet identity reaching Serve would otherwise be a valid ledger actor.
    allowed_env = os.getenv("WEBDEBIT_ALLOWED_LOGINS")
    allowed_raw = None
    if args.allowed_login or allowed_env is not None:
        allowed_raw = ",".join([*args.allowed_login, allowed_env or ""])
    try:
        allowed_logins = v7_identity.parse_allowed_logins(allowed_raw)
    except v7_identity.IdentityError as exc:
        parser.error(f"allowed logins invalid: {exc.code}")
    if args.behind_tailscale_serve and not allowed_logins:
        parser.error("--behind-tailscale-serve requires at least one allowed login "
                     "(--allowed-login or WEBDEBIT_ALLOWED_LOGINS; ACCESS-01)")
    # QUYEN-01: admin list lives next to the allowlist on the host. Each admin must also be allowed, or the list is a typo.
    admin_env = os.getenv("WEBDEBIT_ADMIN_LOGINS")
    admin_raw = None
    if args.admin_login or admin_env is not None:
        admin_raw = ",".join([*args.admin_login, admin_env or ""])
    try:
        admin_logins = v7_identity.parse_allowed_logins(admin_raw)
    except v7_identity.IdentityError as exc:
        parser.error(f"admin logins invalid: {exc.code}")
    if admin_logins is not None and not admin_logins:
        parser.error("admin logins set but empty (QUYEN-01)")
    if admin_logins and allowed_logins is not None and not admin_logins <= allowed_logins:
        parser.error("every admin login must also be an allowed login (QUYEN-01)")
    if args.direct_socket_dir:
        if not args.database or args.database == "webdebit_ledger":
            parser.error("direct mode requires explicit non-legacy database")
        args.db_user = args.db_user or "v7_app"
    else:
        args.container = args.container or os.getenv("V7_API_CONTAINER")
        if not args.container:
            parser.error("one of --container or --direct-socket-dir is required")
        args.database = args.database or os.getenv(
            "V7_API_DATABASE", "webdebit_v7_test"
        )
        args.db_user = args.db_user or os.getenv("V7_API_DB_USER", "postgres")
    if args.port == 8777:
        parser.error("port 8777 belongs to the read-only opening app")
    # API HTTP stays loopback-only; optional HTTPS binds only this node's Tailscale IPv4.
    if not loopback(args.host):
        parser.error("V7 API HTTP only binds loopback; expose it with tailscale serve")
    Handler.runner = (
        PsqlDirect(args.direct_socket_dir, args.database, args.db_user)
        if args.direct_socket_dir
        else Psql(args.container, args.database, args.db_user)
    )
    Handler.bind_host, Handler.port = args.host, args.port
    Handler.default_actor = args.insecure_dev_actor
    Handler.dev_actor_mode = args.insecure_dev_actor is not None
    Handler.behind_tailscale_serve = args.behind_tailscale_serve
    Handler.serve_hosts = tuple(accepted_hosts)
    Handler.allowed_logins = allowed_logins
    Handler.admin_logins = admin_logins
    Handler.read_only_uids = read_only_uids
    if args.access_file and not os.path.isdir(os.path.dirname(os.path.abspath(args.access_file))):
        parser.error("access file folder does not exist (QUYEN-02)")
    v7_access.STORE = v7_access.AccessStore(args.access_file, allowed_logins, admin_logins)
    v7_last_seen.SEEN = v7_last_seen.LastSeen(v7_last_seen.file_next_to(args.access_file))
    Handler.demo = args.demo
    Handler.real_copy = args.real_copy
    v7_zalo_chat.warm()
    # KHOI-DONG-LAI-01: systemd còn giữ cổng từ tiến trình trước (fd store) thì nhận lại socket đó, không thì tự bind như trước
    # rồi gửi cho systemd giữ, để lần `restart` sau cổng không đóng.
    inherited = v7_api_restart.inherited_sockets()
    bound = []
    secure = None
    if args.tailnet_https_ip:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.minimum_version = ssl.TLSVersion.TLSv1_2
        context.load_cert_chain(args.tailnet_tls_cert, args.tailnet_tls_key)
        # F1: socket nghe để trần; mỗi kết nối bắt tay TLS trong luồng của nó, có hạn (TailnetHTTPSServer).
        held = v7_api_restart.take(inherited, args.tailnet_https_ip, args.tailnet_https_port)
        secure = TailnetHTTPSServer((args.tailnet_https_ip, args.tailnet_https_port), Handler, context,
                                    bind_and_activate=held is None)
        if held is not None:
            v7_api_restart.adopt(secure, held)
        else:
            bound.append(secure.socket)
    held = v7_api_restart.take(inherited, args.host, args.port)
    plain = ThreadingHTTPServer((args.host, args.port), Handler, bind_and_activate=held is None)
    if held is not None:
        v7_api_restart.adopt(plain, held)
    else:
        bound.append(plain.socket)
    for sock in inherited:   # địa chỉ API không còn nghe (đổi IP tailnet): `systemctl stop` rồi `start` để systemd bỏ hẳn
        print(f"V7 API: bỏ socket systemd trao mà không dùng {sock.getsockname()}", file=sys.stderr, flush=True)
        sock.close()
    if v7_api_restart.keep_in_systemd(bound):
        print(f"V7 API: systemd giữ {len(bound)} cổng qua lần khởi động lại", file=sys.stderr, flush=True)
    servers = [plain] if secure is None else [plain, secure]
    v7_api_restart.stop_on_term(servers)
    if args.access_file:
        # KHOI-DONG-LAI-01: kết quả hộp việc lưu cạnh file người dùng (thư mục API đã được ghi, như lan-vao.json); vừa khởi động
        # thì hiện ngay kết quả lượt trước trong lúc tính lại, không để Việc cần làm trống khoảng 46 giây sau mỗi lượt deploy.
        v7_api_state.INBOX.cache_path = os.path.join(os.path.dirname(os.path.abspath(args.access_file)), v7_inbox.CACHE_FILE_NAME)
        print(f"V7 API: hộp việc {'hiện kết quả lượt trước trong lúc tính lại' if v7_api_state.INBOX.restore() else 'tính từ đầu'}",
              file=sys.stderr, flush=True)
    v7_api_state.INBOX.start(Handler.runner)   # tính sẵn hộp ngoại lệ ở nền ngay khi khởi động
    v7_api_state.INBOX.keep_fresh(Handler.runner)   # rồi tính lại theo từng đợt Sheet, kể cả khi không ai mở Việc cần làm
    v7_api_state.WARMER.start(Handler.runner)       # HIEU-NANG-03: tính sẵn Tổng quan
    v7_api_state.BOOKS.start(Handler.runner)        # HIEU-NANG-04: tính sẵn sổ vừa mở
    v7_nhat_ky.journal().start()       # NHAT-KY-01: hỏi GitHub PR mới mỗi 5 phút
    v7_theo_doi.board().start()        # THEO-DOI-01: hỏi GitHub PR đang mở mỗi 5 phút, thẻ chạy theo PR
    v7_telegram.start(Handler.runner)  # TELEGRAM-01: chỉ chạy khi WEBDEBIT_TELEGRAM=1 và có /etc/webdebit/telegram.env (mặc định tắt)
    if secure is not None:
        threading.Thread(target=secure.serve_forever, daemon=True).start()
    plain.serve_forever()
    # Tới đây là đã nhận SIGTERM: chờ yêu cầu đang chạy xong. Lúc `restart`, kết nối mới nằm ở hàng đợi của socket systemd giữ
    # chờ tiến trình sau.
    started = time.monotonic()
    finished = v7_api_restart.finish(servers, WORKERS)
    print(f"V7 API: dừng êm {'xong' if finished else 'hết hạn chờ, còn yêu cầu dở'} sau {time.monotonic() - started:.1f} giây",
          file=sys.stderr, flush=True)


if __name__ == "__main__":
    main()
    # Thoát cứng chỉ ở điểm vào của tiến trình, không trong main(): test gọi main() với server giả, os._exit(0) ở đó làm cả
    # lượt unittest dừng giữa chừng mà vẫn báo xanh (3/12/2026, #779 → mọi test sau test_v7_ledger_api không chạy).
    v7_api_restart.exit_now()
