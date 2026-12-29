#!/bin/bash
# Runs on the build machine: measures the page of each commit in turns.
# bash bench/page/job.sh <rounds> <commit> [<commit>]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
rounds=$1
shift
app=$TMPDIR/app
git clone --quiet --filter=blob:none --no-checkout https://github.com/alexshpunt/circus-app "$app"

checkouts=()
for commit in "$@"; do
  [ -e "$TMPDIR/page-$commit" ] || git -C "$app" worktree add --quiet --detach "$TMPDIR/page-$commit" "$commit"
  checkouts+=("$TMPDIR/page-$commit")
done
node "$here/turns.mjs" "$rounds" "${checkouts[@]}"
