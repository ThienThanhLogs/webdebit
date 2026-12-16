#!/bin/sh
# Chép trạng thái job giấy bảo hiểm Zalo cho máy canh (BAO-HIEM-ZALO-01 F3, specs/v7-bao-hiem-zalo.md).
# Chạy dưới aohanh từ crontab (1-59/5: một phút trước mỗi lượt máy canh). Máy canh chạy dưới v7app với ProtectHome=true nên
# không đọc được /home/aohanh; /srv/v7/insurance (aohanh:v7app, setgid) thì đọc được.
# - Giữ giờ sửa của file gốc: máy canh tính tuổi theo đó.
# - Chép qua file tạm rồi đổi tên: máy canh không đọc phải file đang chép dở.
# - Bỏ qua file rỗng: shell cắt log ở đầu lượt và lượt mất khóa để log rỗng, nên bản chép của log là lượt gần nhất có số đếm.
# - Log chỉ chép khi không lượt nhập hay ghi phí nào giữ job.lock: lượt đang chạy có thể đã in dòng `failed` mà chưa in số
#   đếm. Lượt treo giữ khóa mãi thì bản chép cũ dần và máy canh báo bước đó không có kết quả mới.
# - Chạm `copied` sau mỗi lượt: máy canh biết bước chép còn chạy.
# - status.json do kênh bot Zalo ghi (v7zalokenh, zalo_bot/kenh/giay.js). Không theo symlink (cả thư mục cha), mở file bằng
#   O_NOFOLLOW, lấy tối đa 1 MiB: symlink ở đó sẽ bắt aohanh chép file khác của mình ra chỗ v7app đọc được (cùng lý do
#   is_symlink và trần cỡ file ở bước nhập).
set -u
out=${WEBDEBIT_INSURANCE_WATCH_DIR:-/srv/v7/insurance/watch}
giay=${WEBDEBIT_ZALO_GIAY_DIR:-/srv/v7/zalo-giay}
job=$HOME/webdebit-insurance
umask 027
copy() {
  [ -f "$1" ] && [ -s "$1" ] && [ "$(realpath -e -- "$1")" = "$1" ] || return 0
  dd if="$1" of="$out/.chep" bs=1M count=1 iflag=nofollow status=none &&
    touch -r "$1" "$out/.chep" && chmod 640 "$out/.chep" && mv -f "$out/.chep" "$out/${1##*/}"
}
copy "$giay/status.json"
if exec 9>>"$job/job.lock" && flock -n 9; then
  copy "$job/import-last.log"
  copy "$job/post-last.log"
  flock -u 9
fi
touch "$out/copied"
