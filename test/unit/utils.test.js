"use strict";

const assert = require("node:assert");
const { beforeEach, test } = require("node:test");

const utils = require("../../app/utils.js");

const HASH = Buffer.alloc(20, 7);

// base58check with GoByte's prefixes: main 38 and 10, test and regtest 112 and 20
const address = (version) => require("bitcoinjs-lib").address.toBase58Check(HASH, version);

beforeEach(() => {
	global.activeBlockchain = "main";
});

test("mainnet addresses", () => {
	assert.match(address(38), /^G/);
	assert.deepStrictEqual(utils.tryParseAddress(address(38)), { type: "p2pkh", version: 38, hash: HASH.toString("hex") });
	assert.deepStrictEqual(utils.tryParseAddress(address(10)), { type: "p2sh", version: 10, hash: HASH.toString("hex") });
});

test("addresses of other networks and coins are refused", () => {
	for (const version of [112, 20, 0, 5, 76]) {
		assert.strictEqual(utils.tryParseAddress(address(version)), null, `version ${version}`);
	}

	global.activeBlockchain = "regtest";
	assert.strictEqual(utils.tryParseAddress(address(112)).type, "p2pkh");
	assert.strictEqual(utils.tryParseAddress(address(38)), null);
});

test("text that is no address is refused", () => {
	const broken = address(38).slice(0, -1) + (address(38).endsWith("x") ? "y" : "x");
	for (const text of [broken, "", "abc", "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4", undefined]) {
		assert.strictEqual(utils.tryParseAddress(text), null);
	}
});

test("special transactions", () => {
	assert.strictEqual(utils.getSpecialTxInfo({ type: 0 }), null);
	assert.deepStrictEqual(utils.getSpecialTxInfo({ type: 1, txid: "aa", proRegTx: { version: 1 } }),
		{ name: "Masternode Registration", payload: { version: 1 }, proTxHash: "aa" });
	assert.strictEqual(utils.getSpecialTxInfo({ type: 4, txid: "bb", proUpRevTx: { proTxHash: "aa" } }).proTxHash, "aa");
	assert.strictEqual(utils.getSpecialTxInfo({ type: 99, txid: "cc" }).payload, null);
});

test("quorum commitments have no inputs and are no coinbase transactions", () => {
	assert.strictEqual(utils.isCoinbaseTx({ vin: [] }), false);
	assert.strictEqual(utils.isCoinbaseTx({ vin: [{ coinbase: "00" }] }), true);
	assert.strictEqual(utils.isCoinbaseTx({ vin: [{ txid: "aa", vout: 0 }] }), false);
});
