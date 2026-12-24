#!/usr/bin/env python3
"""Build a GoByte regtest chain for the tests, with transactions and masternodes.

Blocks are mined through getblocktemplate and submitblock.

The generatetoaddress RPC of GoByte Core 0.16.2.x cannot be used, because the blocks
that it makes on regtest are missing or carry a wrong hash.

Needs the gobyte_hash module (https://github.com/d0wn3d/gobyte_hash).
"""
import argparse
import base64
import hashlib
import json
import os
import struct
import time
import urllib.error
import urllib.request

import gobyte_hash


# Regtest allows this target only for a block more than two target spacings (300 s) after its
# parent.
MIN_DIFFICULTY_BITS = 0x207fffff
MIN_DIFFICULTY_TARGET = 0x7fffff << (8 * (0x20 - 3))
BLOCK_SPACING = 301


class Rpc:
    def __init__(self, url, user, password):
        self.url = url
        token = base64.b64encode(f"{user}:{password}".encode()).decode()
        self.headers = {"Authorization": f"Basic {token}"}

    def call(self, method, *params):
        body = json.dumps({"method": method, "params": params}).encode()
        request = urllib.request.Request(self.url, body, self.headers)
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.load(response)["result"]
        except urllib.error.HTTPError as error:
            raise RuntimeError(f"{method}: {error.read().decode()}") from error


def sha256d(data):
    return hashlib.sha256(hashlib.sha256(data).digest()).digest()


def compact_size(n):
    if n < 0xfd:
        return struct.pack("<B", n)
    if n <= 0xffff:
        return b"\xfd" + struct.pack("<H", n)
    return b"\xfe" + struct.pack("<I", n)


def push_height(height):
    """Serialize the block height the way CScript() << nHeight does."""
    if height <= 16:
        return bytes([0x50 + height])
    data = height.to_bytes(height.bit_length() // 8 + 1, "little")
    return bytes([len(data)]) + data


def make_coinbase(template, script_pub_key):
    payload = bytes.fromhex(template["coinbase_payload"])
    version = 3 | (5 << 16) if payload else 2  # DIP2 version and CbTx type
    script_sig = push_height(template["height"]) + b"\x00"
    tx = struct.pack("<I", version)
    tx += b"\x01" + bytes(32) + b"\xff" * 4
    tx += compact_size(len(script_sig)) + script_sig + b"\xff" * 4
    payees = template["masternode"] + template["superblock"]
    miner_value = template["coinbasevalue"] - sum(payee["amount"] for payee in payees)
    outputs = [(miner_value, script_pub_key)]
    outputs += [(payee["amount"], bytes.fromhex(payee["script"])) for payee in payees]
    tx += compact_size(len(outputs))
    for value, script in outputs:
        tx += struct.pack("<q", value) + compact_size(len(script)) + script
    tx += struct.pack("<I", 0)
    if payload:
        tx += compact_size(len(payload)) + payload
    return tx


def merkle_root(hashes):
    while len(hashes) > 1:
        if len(hashes) % 2:
            hashes.append(hashes[-1])
        hashes = [sha256d(hashes[i] + hashes[i + 1]) for i in range(0, len(hashes), 2)]
    return hashes[0]


def mine_block(rpc, script_pub_key, first_time):
    template = rpc.call("getblocktemplate")
    txs = [make_coinbase(template, script_pub_key)]
    txs += [bytes.fromhex(tx["data"]) for tx in template["transactions"]]
    parent = rpc.call("getblockheader", template["previousblockhash"])
    block_time = max(parent["time"] + BLOCK_SPACING, first_time)

    prefix = struct.pack("<i", template["version"])
    prefix += bytes.fromhex(template["previousblockhash"])[::-1]
    prefix += merkle_root([sha256d(tx) for tx in txs])
    prefix += struct.pack("<II", block_time, MIN_DIFFICULTY_BITS)

    nonce = 0
    while True:
        header = prefix + struct.pack("<I", nonce)
        block_hash = gobyte_hash.getPoWHash(header)
        if int.from_bytes(block_hash, "little") <= MIN_DIFFICULTY_TARGET:
            break
        nonce += 1

    block = header + compact_size(len(txs)) + b"".join(txs)
    error = rpc.call("submitblock", block.hex())
    if error is not None:
        raise RuntimeError(f"Block {template['height']} rejected: {error}")
    return block_hash[::-1].hex()


def mine(rpc, script_pub_key, count, last_block_time=None):
    """Mine count blocks. Their times are spaced by BLOCK_SPACING, or end at last_block_time."""
    first_time = 0
    if last_block_time is not None:
        first_time = last_block_time - count * BLOCK_SPACING
    for _ in range(count):
        block_hash = mine_block(rpc, script_pub_key, first_time)
    return block_hash


def register_masternode(rpc, index, funding_address):
    """Register a masternode with its own keys. Return its ProTx hash and operator secret."""
    operator = rpc.call("bls", "generate")
    owner = rpc.call("getnewaddress")
    pro_tx_hash = rpc.call(
        "protx", "register_fund", rpc.call("getnewaddress"), f"127.0.0.1:{13000 + index}", owner,
        operator["public"], owner, 0, rpc.call("getnewaddress"), funding_address)
    return pro_tx_hash, operator


def send_data(rpc, data):
    """Send a transaction that carries data in an OP_RETURN output."""
    raw = rpc.call("createrawtransaction", [], {"data": data.hex()})
    funded = rpc.call("fundrawtransaction", raw)["hex"]
    signing_rpc = "signrawtransactionwithwallet"
    if rpc.call("getnetworkinfo")["version"] < 170000:
        signing_rpc = "signrawtransaction"
    return rpc.call("sendrawtransaction", rpc.call(signing_rpc, funded)["hex"])


def populate(rpc, blocks):
    """Build a chain that has at least one of everything the explorer shows.

    Return the ids that the tests look up.
    """
    miner = rpc.call("getnewaddress")
    script_pub_key = bytes.fromhex(rpc.call("validateaddress", miner)["scriptPubKey"])
    receiver = rpc.call("getnewaddress")
    pubkeys = []
    for _ in range(2):
        address = rpc.call("getnewaddress")
        info_rpc = "validateaddress"
        if rpc.call("getnetworkinfo")["version"] >= 170000:
            info_rpc = "getaddressinfo"
        pubkeys.append(rpc.call(info_rpc, address)["pubkey"])
    multisig = rpc.call("createmultisig", 2, pubkeys)["address"]

    tail = 20
    # The history ends about now. A node calls itself synced only when its tip is recent.
    mine(rpc, script_pub_key, blocks - tail, int(time.time()) - tail * BLOCK_SPACING)

    # A provider transaction has to be funded from one address
    funding = rpc.call("getnewaddress")
    rpc.call("sendtoaddress", funding, 4000)
    mine(rpc, script_pub_key, 1)
    updated, operator = register_masternode(rpc, 1, funding)
    mine(rpc, script_pub_key, 1)
    revoked, revoked_operator = register_masternode(rpc, 2, funding)
    mine(rpc, script_pub_key, 1)

    ids = {"miner": miner, "receiver": receiver, "multisig": multisig, "proRegTx": updated}
    ids["proUpServTx"] = rpc.call("protx", "update_service", updated, "127.0.0.1:13010",
                                  operator["secret"], "", funding)
    mine(rpc, script_pub_key, 1)
    ids["proUpRegTx"] = rpc.call("protx", "update_registrar", updated, "", "",
                                 rpc.call("getnewaddress"), funding)
    mine(rpc, script_pub_key, 1)
    ids["proUpRevTx"] = rpc.call("protx", "revoke", revoked, revoked_operator["secret"], 1,
                                 funding)
    mine(rpc, script_pub_key, 1)

    ids["payment"] = rpc.call("sendtoaddress", receiver, 12.5)
    ids["toMultisig"] = rpc.call("sendtoaddress", multisig, 3)
    ids["data"] = send_data(rpc, b"GoByte explorer test")
    outputs = {rpc.call("getnewaddress"): 0.01 * (i + 1) for i in range(30)}
    ids["manyOutputs"] = rpc.call("sendmany", "", {k: round(v, 8) for k, v in outputs.items()})
    ids["block"] = mine(rpc, script_pub_key, 1)
    mine(rpc, script_pub_key, blocks - rpc.call("getblockcount"))

    # The mempool: an independent payment, and one that spends an unconfirmed output
    ids["mempool"] = rpc.call("sendtoaddress", receiver, 1.25)
    ids["mempoolData"] = send_data(rpc, b"unconfirmed")
    return ids


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("blocks", type=int, help="height of the new chain, at least 520")
    args = parser.parse_args()

    rpc = Rpc(os.environ["GOBYTE_RPC_URL"], os.environ["GOBYTE_RPC_USER"],
              os.environ["GOBYTE_RPC_PASSWORD"])
    print(json.dumps(populate(rpc, args.blocks), indent=2))


if __name__ == "__main__":
    main()
