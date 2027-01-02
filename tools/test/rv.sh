#!/bin/bash
# rv.sh "line" "line" ... : hand lines to the open browser and wait for the answers
n=0; rm -f rvd.out; touch rvd.out; printf '%s\n' "$@" > rvd.in; for i in $(seq 1 ${SECS:-95}); do sleep 1; n=$(grep -c "errs\|ERR\|UP" rvd.out); [ "$n" -ge $# ] && break; done; cat rvd.out
