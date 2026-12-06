#!/bin/sh
# Container entry on the Oracle VM: the Next.js standalone server on
# 127.0.0.1:3001 and the front (rate limits, /healthz) on :3000.
# If either stops, the container exits and Docker restarts it.
set -eu
PORT=3001 HOSTNAME=127.0.0.1 node server.js &
next_pid=$!
NEXT_PORT=3001 PORT=3000 node deploy/oracle/front.mjs &
front_pid=$!
trap 'kill $next_pid $front_pid 2>/dev/null' TERM INT
# Wait until either one exits, then stop the other.
while kill -0 "$next_pid" 2>/dev/null && kill -0 "$front_pid" 2>/dev/null; do sleep 2; done
kill "$next_pid" "$front_pid" 2>/dev/null || true
exit 1
