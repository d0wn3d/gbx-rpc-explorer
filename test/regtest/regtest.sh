#!/usr/bin/env bash
# Start a GoByte Core regtest node (and one peer) with some history and the explorer on top of it, run the
# tests against them, then stop everything.
#
#   GOBYTED=/path/to/gobyted npm run test:regtest
#
# Needs curl, Node.js, and Python 3 with the gobyte_hash module. With arguments, it runs them as a command
# instead of the tests. The command gets EXPLORER_URL, GOBYTE_RPC_URL, GOBYTE_RPC_USER, GOBYTE_RPC_PASSWORD
# and CHAIN_IDS, a JSON file with the ids of what is on the chain.
set -euo pipefail

: "${GOBYTED:?Set GOBYTED to the path of a gobyted binary}"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
readonly ROOT_DIR
readonly RPC_PORT="${RPC_PORT:-13564}"
readonly P2P_PORT="${P2P_PORT:-13565}"
readonly PEER_RPC_PORT="${PEER_RPC_PORT:-13566}"
readonly WEB_PORT="${WEB_PORT:-3003}"
readonly BLOCKS="${BLOCKS:-1050}" # past the first reward reductions (every 150) and the start of the budget (1000)

export GOBYTE_RPC_URL="http://127.0.0.1:${RPC_PORT}"
export GOBYTE_RPC_USER="explorer"
export GOBYTE_RPC_PASSWORD="explorer"
export EXPLORER_URL="http://127.0.0.1:${WEB_PORT}"

work_dir="$(mktemp -d)"
export CHAIN_IDS="${work_dir}/ids.json"
pids=()

# shellcheck disable=SC2317,SC2329 # called by the trap
cleanup() {
    [[ "${#pids[@]}" -eq 0 ]] || kill "${pids[@]}" 2>/dev/null || true
    wait || true
    rm -rf "${work_dir}"
}
trap cleanup EXIT

# rpc METHOD PARAMS_AS_JSON
# shellcheck disable=SC2317,SC2329 # called through wait_for
rpc() {
    curl --silent --show-error --fail --user "${GOBYTE_RPC_USER}:${GOBYTE_RPC_PASSWORD}" \
        --data-binary "{\"method\":\"$1\",\"params\":${2:-[]}}" "${GOBYTE_RPC_URL}"
}

# shellcheck disable=SC2317,SC2329 # called through wait_for
has_peer() {
    rpc getconnectioncount | grep --quiet '"result":[1-9]'
}

# wait_for DESCRIPTION COMMAND...
wait_for() {
    local description="$1"
    shift
    for _ in $(seq 60); do
        if "$@" >/dev/null 2>&1; then
            return 0
        fi
        sleep 1
    done
    echo "Timed out waiting for ${description}" >&2
    tail -n 30 "${work_dir}"/*.log >&2 || true
    return 1
}

mkdir "${work_dir}/node" "${work_dir}/peer" "${work_dir}/cache"
"${GOBYTED}" -regtest -datadir="${work_dir}/node" -server -listen=1 -port="${P2P_PORT}" -connect=0 -txindex=1 \
    -addressindex=1 -spentindex=1 -rpcport="${RPC_PORT}" -rpcuser="${GOBYTE_RPC_USER}" \
    -rpcpassword="${GOBYTE_RPC_PASSWORD}" -fallbackfee=0.0001 -maxtipage=2147483647 >"${work_dir}/gobyted.log" 2>&1 &
pids+=("$!")
wait_for "gobyted" rpc getblockcount

# getblocktemplate refuses to work without a peer
"${GOBYTED}" -regtest -datadir="${work_dir}/peer" -listen=0 -rpcport="${PEER_RPC_PORT}" \
    -connect="127.0.0.1:${P2P_PORT}" >"${work_dir}/peer.log" 2>&1 &
pids+=("$!")
wait_for "the peer" has_peer

python3 "${ROOT_DIR}/test/regtest/chain.py" "${BLOCKS}" >"${CHAIN_IDS}"

# Started in a directory of its own, so that a developer's .env file is not read
(
    cd "${work_dir}"
    exec env HOME="${work_dir}" BTCEXP_PORT="${WEB_PORT}" BTCEXP_BITCOIND_PORT="${RPC_PORT}" \
        BTCEXP_BITCOIND_USER="${GOBYTE_RPC_USER}" BTCEXP_BITCOIND_PASS="${GOBYTE_RPC_PASSWORD}" \
        BTCEXP_DEMO=true BTCEXP_RPC_ALLOWALL=true BTCEXP_SLOW_DEVICE_MODE=false BTCEXP_NO_RATES=true \
        BTCEXP_RATE_LIMIT_WINDOW_MINUTES=-1 BTCEXP_FILESYSTEM_CACHE_DIR="${work_dir}/cache" \
        node "${ROOT_DIR}/bin/www"
) >"${work_dir}/explorer.log" 2>&1 &
pids+=("$!")
wait_for "the explorer" curl --silent --fail "${EXPLORER_URL}/api/blocks/tip"

if [[ "$#" -eq 0 ]]; then
    set -- node --test "${ROOT_DIR}/test/regtest/explorer.test.js"
fi

status=0
"$@" || status=$?
if [[ "${status}" -ne 0 ]]; then
    grep "btcexp:error" "${work_dir}/explorer.log" | tail -n 40 >&2 || true
fi
exit "${status}"
