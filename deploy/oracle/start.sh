#!/bin/sh
# Container entry on the Oracle VM: WEB_INSTANCES copies (default 3) of the
# Next.js standalone server on 127.0.0.1:3001, 3002, … and the front (rate
# limits, page cache headers, /healthz, load balancing) on :3000. One Node
# process renders on about one core; more copies = more pages a second.
# If any process stops, the container exits and Docker restarts it.
set -eu
n="${WEB_INSTANCES:-3}"
pids=""
ports=""
i=1
while [ "$i" -le "$n" ]; do
  port=$((3000 + i))
  PORT=$port HOSTNAME=127.0.0.1 node server.js &
  pids="$pids $!"
  ports="${ports:+$ports,}$port"
  i=$((i + 1))
done
NEXT_PORTS="$ports" PORT=3000 node deploy/oracle/front.mjs &
pids="$pids $!"
trap 'kill $pids 2>/dev/null' TERM INT
# Wait until any one exits, then stop the others.
while :; do
  for pid in $pids; do
    if ! kill -0 "$pid" 2>/dev/null; then
      kill $pids 2>/dev/null || true
      exit 1
    fi
  done
  sleep 2
done
