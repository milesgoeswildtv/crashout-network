#!/usr/bin/env bash
set -eu -o pipefail
root=${FOLDED_CLEARANCE_STATE_DIR:-/var/lib/folded-clearance}
script_dir=$(dirname "$(realpath "$0")")
mode=${1:-soak}
case "$mode" in capacity|soak) ;; *) exit 2 ;; esac
umask 077
mkdir -p "$root"
exec 9>"$root/runner.lock"
flock -n 9
run="$root/$(date -u +%Y%m%dT%H%M%SZ)-$mode-$$"
mkdir "$run"
ln -sfn "$run" "$root/latest-$mode"
record() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*" | tee -a "$run/controller.log"; }
record "Started $mode; evidence $run"
node "$script_dir/hosted-workload.mjs" "$mode" "$run" >"$run/driver.log" 2>&1 &
driver=$!
interrupted() {
  trap - TERM INT HUP
  record 'Interrupted; elapsed time does not count toward a new soak.'
  kill -TERM "$driver" 2>/dev/null || true
  wait "$driver" 2>/dev/null || true
  exit 1
}
trap interrupted TERM INT HUP
began=$(date +%s)
while kill -0 "$driver" 2>/dev/null; do
  sleep 10 &
  wait "$!" || true
  now=$(date +%s)
  last=$began
  if [ -f "$run/hosted-events.jsonl" ]; then last=$(stat -c %Y "$run/hosted-events.jsonl"); fi
  if [ $((now-last)) -gt 90 ]; then
    record 'Staging heartbeat expired.'
    interrupted
  fi
done
if ! wait "$driver"; then
  record 'Driver failed. Preserve its evidence and reconcile staging before retrying.'
  exit 1
fi
record "Completed $mode."
