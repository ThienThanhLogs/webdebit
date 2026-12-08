#!/usr/bin/env bash
# Chạy TRÊN hao, làm lệnh bắt buộc (forced command) của khóa SSH deploy. Chỉ đổi release của app:
# không migration, không chạm DB. Cài đặt và gate: docs/hao-auto-deploy.md.
#
#   current            in SHA đang chạy (hoặc "none")
#   deploy <sha40>     nhận tar của gói mã từ stdin, chuyển symlink, restart, kiểm sống, kiểm sau deploy, lỗi thì quay lại
#   deploy <sha40> bo-qua-ban-thu
#                      sửa gấp lúc bản thử hỏng: máy thật nhận SHA dù bản thử chưa chạy (vẫn kiểm sống, kiểm sau deploy)
#   staging current|deploy <sha40>
#                      y như trên, cho bản thử (staging): conf riêng nên unit, cổng, RELEASES_DIR, khóa lượt và mốc số sổ riêng
set -euo pipefail

read -r -a args <<< "${SSH_ORIGINAL_COMMAND:-$*}"
CONF=${WEBDEBIT_DEPLOY_CONF:-/etc/webdebit-deploy.conf}
target=may-that
if [[ ${args[0]:-} == staging ]]; then
  target=staging
  CONF=${WEBDEBIT_STAGING_CONF:-/etc/webdebit-deploy-staging.conf}
  args=("${args[@]:1}")
fi
action=${args[0]:-}
sha=${args[1]:-}
flag=${args[2]:-}
if [[ -n $flag ]] && ! [[ $target == may-that && $action == deploy && $flag == bo-qua-ban-thu ]]; then
  echo "tham số không nhận: $flag" >&2; exit 2
fi
# shellcheck source=/dev/null
. "$CONF"
: "${RELEASES_DIR:?}" "${CURRENT_LINK:?}" "${UNIT:?}" "${HEALTH_URL:?}"
# Conf của máy thật có STAGING_CONF thì máy thật chỉ nhận SHA mà bản thử đang chạy (đã qua kiểm sống và kiểm sau deploy trên DB
# bản sao). Bản thử không tự chặn chính nó.
STAGING_CONF=${STAGING_CONF:-}
if [[ $target == staging ]]; then STAGING_CONF=; fi
KEEP=${KEEP:-5}
# Kiểm sống chạm DB (audit DevOps 31/10, #6): /healthz cùng gốc với HEALTH_URL, trừ khi conf đặt HEALTHZ_URL.
[[ $HEALTH_URL =~ ^(https?://[^/]+) ]] || { echo "HEALTH_URL không hợp lệ" >&2; exit 2; }
HEALTHZ_URL=${HEALTHZ_URL:-${BASH_REMATCH[1]}/healthz}
# BAN-MOI-01 mục 2 (8/12/2026): đọc thử file giao diện và đường đọc chính (danh sách khách, Tổng quan, một sổ, số Việc cần làm),
# mục 3: đối chiếu bất biến sổ trên các trả lời đó.
CHECK_URL=${CHECK_URL:-$HEALTHZ_URL/sau-deploy}
# Số sổ đang dùng của lượt đạt gần nhất; lượt sau gửi lên để thấy số sổ tụt bất thường. Số giảm là đúng thì xóa file này.
COUNT_FILE=${COUNT_FILE:-$RELEASES_DIR/.so-dang-dung}

current_sha() { cat "$CURRENT_LINK/.release-sha" 2>/dev/null || echo none; }

staged_sha() {
  # Đọc conf bản thử trong tiến trình con: biến của nó không đè biến của máy thật.
  ( set +u; CURRENT_LINK=; . "$STAGING_CONF" 2>/dev/null; cat "$CURRENT_LINK/.release-sha" 2>/dev/null ) || echo none
}

alive() {
  # Chỉ 200: /healthz chạy SELECT 1 qua psql của app; DB hỏng trả 503, route thiếu trả 403/404 đều là lỗi.
  local code
  code=$(curl --silent --output /dev/null --max-time 10 --write-out '%{http_code}' "$HEALTHZ_URL" || true)
  [[ $code == 200 ]] && systemctl is-active --quiet "$UNIT"
}

checked() {
  # Chỉ chạy cho bản mới, sau khi đã sống: bản cũ lúc quay lại có thể chưa có đường này. Ba lần, cách 5 giây, vì sổ đọc lần
  # đầu sau khởi động còn nguội và lệnh ghi chen giữa hai lần đọc làm số lệch tạm. Log Actions của repo public: chỉ in
  # ĐẠT/KHÔNG ĐẠT, mã HTTP và mã bất biến, không bao giờ in thân trả lời; chi tiết ở journal của dịch vụ.
  local out code body codes before url=$CHECK_URL count_re='"so_dang_dung": ?([0-9]+)' _
  before=$(cat "$COUNT_FILE" 2>/dev/null || true)
  [[ $before =~ ^[0-9]{1,7}$ ]] && url+="?so_truoc=$before"
  for _ in 1 2 3; do
    out=$(curl --silent --max-time 60 --write-out '\n%{http_code}' "$url" || true)
    code=${out##*$'\n'}
    body=${out%$'\n'*}
    if [[ $code == 200 ]]; then
      if [[ $body =~ $count_re ]]; then
        { printf '%s\n' "${BASH_REMATCH[1]}" > "$COUNT_FILE"; } 2>/dev/null || echo "cảnh báo: không ghi được mốc số sổ" >&2
      fi
      echo "kiểm sau deploy ĐẠT"
      return 0
    fi
    sleep 5
  done
  codes=$(grep -oE '"hong": ?\[[^]]*\]' <<< "$body" | grep -oE '[A-Z][A-Z_]+' | tr '\n' ' ' || true)
  codes=${codes% }
  echo "kiểm sau deploy KHÔNG ĐẠT (HTTP $code)${codes:+: $codes}; chi tiết: journalctl -u $UNIT | grep BAN-MOI-01" >&2
  return 1
}

case $action in
  current) current_sha ;;
  deploy)
    [[ $sha =~ ^[0-9a-f]{40}$ ]] || { echo "sha không hợp lệ" >&2; exit 2; }
    exec 9>"$RELEASES_DIR/.deploy.lock"
    flock -n 9 || { echo "đang có lượt deploy khác" >&2; exit 3; }

    new="$RELEASES_DIR/$sha"
    prev=
    [[ -f $CURRENT_LINK/.release-sha ]] && prev=$(readlink -f "$CURRENT_LINK")
    if [[ $(current_sha) == "$sha" ]]; then echo "đã chạy $sha, bỏ qua"; exit 0; fi
    # Sửa gấp lúc bản thử hỏng (DB bản thử làm mới lỗi, unit bản thử hỏng): lượt Deploy hao chạy tay với ô bo_qua_ban_thu gửi
    # `deploy <sha> bo-qua-ban-thu` (docs/hao-auto-deploy.md#sửa-gấp-khi-bản-thử-hỏng). Kiểm sống và kiểm sau deploy vẫn chạy.
    if [[ -n $STAGING_CONF && $flag == bo-qua-ban-thu ]]; then
      echo "BỎ QUA bản thử (sửa gấp): bản thử đang chạy $(staged_sha), máy thật nhận $sha" >&2
    elif [[ -n $STAGING_CONF ]] && [[ $(staged_sha) != "$sha" ]]; then
      echo "bản thử chưa chạy $sha (đang chạy: $(staged_sha)): không đưa lên máy thật, máy thật giữ $(current_sha);" \
        "lên bản thử trước bằng 'staging deploy $sha' (docs/hao-auto-deploy.md, mục Bản thử)" >&2
      exit 6
    fi

    rm -rf "$new.tmp"
    install -d -m 755 "$new.tmp"
    # Từ chối đường dẫn tuyệt đối, '..' và liên kết; gói chỉ gồm file thường.
    tar -x --no-same-owner --no-same-permissions -C "$new.tmp"
    if find "$new.tmp" \( -type l -o -name '..' \) | grep -q .; then
      rm -rf "$new.tmp"; echo "gói có liên kết, từ chối" >&2; exit 4
    fi
    chmod -R o+rX "$new.tmp"
    printf '%s\n' "$sha" > "$new.tmp/.release-sha"
    rm -rf "$new"; mv "$new.tmp" "$new"

    # Đổi bản và kiểm sống luôn gọi trong điều kiện `if` (audit 19/11/2026, A04): gọi trần thì restart trả mã khác 0
    # làm `set -e` thoát ngay, bỏ qua nhánh quay lại, `current` nằm lại trên bản hỏng. Restart lỗi giờ cũng quay lại
    # như kiểm sống lỗi; quay lại thì restart và kiểm sống lại bản cũ. Lượt hỏng luôn thoát 5.
    # Test chạy thật khối từ `switch()` tới dòng `ponytail` với lệnh OS giả (cong-no-web-handoff/tests/test_v7_api_healthz.py).
    switch() { ln -sfn "$1" "$CURRENT_LINK.new" && mv -T "$CURRENT_LINK.new" "$CURRENT_LINK" && sudo -n systemctl restart "$UNIT"; }
    wait_alive() { local _; for _ in $(seq 1 15); do sleep 2; if alive; then return 0; fi; done; return 1; }
    failure=
    if ! switch "$new"; then failure="đổi bản hoặc restart thất bại"
    elif ! wait_alive; then failure="kiểm sống thất bại"
    elif ! checked; then failure="kiểm sau deploy thất bại (đọc thử trang, sổ hoặc bất biến)"
    fi
    if [[ -n $failure ]]; then
      echo "$failure, quay lại ${prev:-không có bản cũ}" >&2
      if [[ -n $prev ]]; then
        if switch "$prev" && wait_alive; then
          echo "đã quay lại $(basename "$prev"), bản cũ kiểm sống đạt" >&2
        else
          echo "QUAY LẠI CHƯA ĐẠT: $(basename "$prev") restart hoặc kiểm sống thất bại, cần xử lý tay (docs/hao-auto-deploy.md)" >&2
        fi
      fi
      exit 5
    fi
    echo "đã chạy $sha (trước đó: $(basename "${prev:-none}"))"
    # ponytail: release cũ thuộc root giữ lại; admin dọn riêng nếu cần giới hạn dung lượng.
    # Bản mới đã chạy và kiểm sống xong: dọn bản cũ lỗi (vd. __pycache__ do service ghi, 29/10/2026) chỉ cảnh báo, không làm đỏ lượt.
    ls -1dt "$RELEASES_DIR"/*/ 2>/dev/null | tail -n +$((KEEP + 1)) | while read -r old; do
      [[ $(stat -c %u "${old%/}") == "$UID" ]] || continue
      [[ $(readlink -f "$old") == $(readlink -f "$CURRENT_LINK") ]] && continue
      rm -rf "$old" 2>/dev/null || echo "cảnh báo: không dọn hết $old (file của user khác); admin dọn tay" >&2
    done
    ;;
  *) echo "lệnh không hỗ trợ" >&2; exit 2 ;;
esac
