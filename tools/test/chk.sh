#!/bin/bash
S=/tmp/claude-0/s/004420241866/scratchpad/work
r=0; for f in /home/user/nordschleife/js/*.js; do node --input-type=module --check < $f > $S/chk.txt 2>&1 || { echo "BAD $f"; head -7 $S/chk.txt | cut -c1-260; r=1; }; done; [ $r = 0 ] && echo "all modules parse"
python3 $S/swallow.py
exit $r
