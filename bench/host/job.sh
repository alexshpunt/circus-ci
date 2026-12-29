#!/bin/bash
# Runs on the build machine: builds the agent host of each commit, and gives the programs to turns.mjs or profile.mjs.
# bash bench/host/job.sh <script> <commit>[,<commit>] [the other arguments of the script]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
script=$1 commits=$2
shift 2
core=$TMPDIR/core
git clone --quiet --filter=blob:none --no-checkout https://github.com/alexshpunt/circus-core "$core"

# A profiler needs the names of the functions. With line tables, heaptrack shows names without their module, and inlined functions in the
# wrong order. All commits get the same settings, so the comparison stays fair.
export CARGO_PROFILE_RELEASE_STRIP=false CARGO_PROFILE_RELEASE_DEBUG=false RUSTFLAGS=-Cforce-frame-pointers=yes
programs=
for commit in ${commits//,/ }; do
  program=$TMPDIR/host-$commit
  if [ ! -e "$program" ]; then
    git -C "$core" checkout --quiet "$commit"
    (cd "$core" && pi-cargo-build --platform linux --manifest-path "$core/Cargo.toml" --stage release/agent-host "$program" -- \
      cargo build --release --locked -p agent-host --bin agent-host)
  fi
  programs+=${programs:+,}$program
done
node "$here/$script" "$programs" "$@"
