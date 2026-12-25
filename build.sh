#!/bin/bash

set -euo pipefail

BASE_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
BIN_DIR="${BASE_DIR}/bin"
LOG_DIR="${BASE_DIR}/log"

function resolve_maven {
    if [[ -x "${BASE_DIR}/mvnw" ]]; then
        printf '%s\n' "${BASE_DIR}/mvnw"
    elif command -v mvn >/dev/null 2>&1; then
        printf '%s\n' "mvn"
    else
        echo "Error: ${BASE_DIR}/mvnw is not executable and mvn is not on PATH" >&2
        return 1
    fi
}

function build_platform {
    local mvn_cmd
    mvn_cmd=$(resolve_maven)
    (
        cd -- "${BASE_DIR}"
        "${mvn_cmd}" --batch-mode clean package ${1+"$@"}
    )
}

function deploy_bin {
    mkdir -p "${BIN_DIR}" "${LOG_DIR}"

    cp -f "${BASE_DIR}/gomoku-battle-dashboard/target/"gomoku-battle-dashboard-*-jar-with-dependencies.jar "${BIN_DIR}/"
    cp -f "${BASE_DIR}/gomoku-battle-console/target/"gomoku-battle-console-*-jar-with-dependencies.jar "${BIN_DIR}/"
    cp -f "${BASE_DIR}/gomoku-battle-alphabetasearch/target/"gomoku-battle-alphabetasearch-*-jar-with-dependencies.jar "${BIN_DIR}/"
}

function main {
    build_platform ${1+"$@"}
    deploy_bin
}

main ${1+"$@"}

