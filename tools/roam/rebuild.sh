#!/bin/bash
cd /tmp/claude-0/s/004420241866/scratchpad/work; P=ve2/bin/python; set -eo pipefail; t0=$SECONDS; s(){ echo "== $1 $((SECONDS-t0))s"; }
if [ "$1" = all ]; then s net; $P roam/net.py | tail -12; s plan; $P roam/plan.py | tail -4; s split; ($P roam/atlas.py | tail -1)& $P roam/split.py | tail -c 30; wait; s surf; $P roam/all.py | tail -1; fi
s houses; $P roam/house.py | tail -1; $P roam/farh.py; ($P roam/special.py | tail -1)& ($P roam/marks.py | tail -2)& ($P roam/props.py | tail -3)& wait; ($P roam/built.py | tail -3)& ($P roam/ptex.py | tail -1)& wait; if [ "$1" = all ]; then s trees; ($P roam/trees.py | tail -3)& ($P roam/farm.py)& wait; $P roam/ring.py | tail -1; node roam/farp.mjs; $P roam/netx.py | tail -1; fi
s pack; $P roam/pk.py | tail -1; for i in 0 1 2 3; do node roam/packl.mjs $i 4 & done; wait; node roam/columns.mjs; s done
