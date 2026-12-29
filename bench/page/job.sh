#!/bin/bash
# Runs on the build machine: gets the app of each commit, and gives the checkouts to turns.mjs or profile.mjs.
# bash bench/page/job.sh <script> <commit>[,<commit>] [the other arguments of the script]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
script=$1 commits=$2
shift 2
app=$TMPDIR/app
git clone --quiet --filter=blob:none --no-checkout https://github.com/alexshpunt/circus-app "$app"

checkouts=
for commit in ${commits//,/ }; do
  checkout=$TMPDIR/page-$commit
  [ -e "$checkout" ] || git -C "$app" worktree add --quiet --detach "$checkout" "$commit"
  checkouts+=${checkouts:+,}$checkout
done
node "$here/$script" "$checkouts" "$@"
