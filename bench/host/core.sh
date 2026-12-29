#!/bin/sh
# Stands for Herdr Core, which gives each agent a terminal. It also starts the keepers, because the host calls this program under the
# name circus-host for that. BENCH_HOST is the command of the host, BENCH_TERMINALS a folder for the terminals.

# The memory of the host is measured, not that of the agents.
unset LD_PRELOAD
case "$0" in */circus-host) exec $BENCH_HOST "$@" ;; esac

command=$1
shift
case "$command" in
  run)
    while [ "$1" != -- ]; do
      case "$1" in
        --label) label=$2; shift ;;
        --cwd) cwd=$2; shift ;;
      esac
      shift
    done
    shift
    terminal=$(mktemp "$BENCH_TERMINALS/tXXXXXX")
    printf '{"address":"%s","state":"live","labels":{"%s":"%s"}}\n' "$terminal" "${label%%=*}" "${label#*=}" > "$terminal"
    mkfifo "$terminal.keys"
    cd "$cwd" || exit 1
    # Open in both directions, so that the program never sees the end of its keys.
    HC_TERMINAL_ID=$terminal setsid "$@" <> "$terminal.keys" > /dev/null 2>&1 &
    ;;
  get)
    [ -f "$1" ] && exec cat "$1"
    echo '{"error":{"kind":"not_found","message":"no terminal"}}' >&2
    exit 3
    ;;
  events)
    echo '{"terminals":[]}'
    exec sleep 86400
    ;;
  connect)
    cat > /dev/null
    echo '{"id":1,"result":{}}'
    ;;
  ls) echo '[]' ;;
esac
