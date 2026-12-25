#!/bin/bash

set -euo pipefail

BASE_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
BIN_DIR="${BASE_DIR}/bin"
LOG_DIR="${BASE_DIR}/log"

function usage {
    cat <<EOM
Usage: $(basename "$0") [OPTION]... [-- TOURNAMENT_OPTION...]
  -c VALUE    specify the configuration file
  -d          run without UI (headless / tournament mode)
  -p          validate the AlphaZero setup and exit
  -h          display help

Headless tournament options (forwarded when -d is set):
  --games N         number of games to play
  --black AGENT     agent id or name for Black
  --white AGENT     agent id or name for White
  --swap-sides      alternate Black and White each game
  --timeout-ms MS   per-move agent response timeout in milliseconds
  --log-out PATH    write JSONL game records to PATH
EOM
}

function fail {
    echo "Error: $*" >&2
    return 1
}

function alphazero_preflight {
    local player_config=$1
    local alpha_command
    alpha_command=$(sed -n 's/^[[:space:]]*agent\.alphazero\.cmd[[:space:]]*=[[:space:]]*//p' "$player_config" | tail -n 1)
    if [[ -z "$alpha_command" ]]; then
        fail "agent.alphazero.cmd is missing from ${player_config}"
    fi

    (
        cd "$BASE_DIR"
        sh -c "${alpha_command} --preflight"
    )
}

function main {
    local jar_filename="gomoku-battle-dashboard-*-jar-with-dependencies.jar"
    local player_config=""
    local preflight_only=false
    local headless=false
    local -a extra_args=()

    while [[ $# -gt 0 ]]; do
        case "$1" in
            -c)
                if [[ $# -lt 2 ]]; then
                    fail "Option -c requires a value"
                fi
                player_config=$2
                shift 2
                ;;
            -d)
                jar_filename="gomoku-battle-console-*-jar-with-dependencies.jar"
                headless=true
                shift
                ;;
            -p)
                preflight_only=true
                shift
                ;;
            -h|--help)
                usage
                return 0
                ;;
            --)
                shift
                extra_args+=("$@")
                break
                ;;
            --games|--black|--white|--timeout-ms|--log-out)
                if [[ $# -lt 2 ]]; then
                    fail "Option $1 requires a value"
                fi
                extra_args+=("$1" "$2")
                shift 2
                ;;
            --games=*|--black=*|--white=*|--timeout-ms=*|--log-out=*|--swap-sides)
                extra_args+=("$1")
                shift
                ;;
            -*)
                fail "Unknown option: $1"
                ;;
            *)
                fail "Unexpected argument: $1"
                ;;
        esac
    done

    if [[ -z "$player_config" ]]; then
        usage
        return 2
    fi
    if [[ ! -f "$player_config" ]]; then
        fail "Player configuration does not exist: ${player_config}"
    fi
    if [[ ${#extra_args[@]} -gt 0 && "$headless" != true ]]; then
        fail "Tournament options require -d (headless mode)"
    fi
    if ! command -v java >/dev/null 2>&1; then
        fail "Java is not installed or not on PATH"
    fi

    local -a jars=()
    local had_nullglob=0
    shopt -q nullglob && had_nullglob=1
    shopt -s nullglob
    jars=("${BIN_DIR}"/${jar_filename})
    (( had_nullglob == 0 )) && shopt -u nullglob
    if (( ${#jars[@]} == 0 )); then
        fail "No launch JAR found in ${BIN_DIR}; run ./build.sh first"
    fi
    if (( ${#jars[@]} > 1 )); then
        fail "Multiple launch JARs found in ${BIN_DIR}; clean and rebuild"
    fi

    if [[ "$preflight_only" == true ]]; then
        alphazero_preflight "$player_config"
        echo "Battle preflight passed"
        return 0
    fi

    mkdir -p "$LOG_DIR"
    java -jar "${jars[0]}" -player "$player_config" ${extra_args[@]+"${extra_args[@]}"}
}

main "$@"
