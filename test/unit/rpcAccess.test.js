"use strict";

const assert = require("node:assert");
const { test } = require("node:test");

const rpcAccess = require("../../app/rpcAccess.js");

test("read-only commands are allowed", () => {
	for (const command of [["getblockcount"], ["getblock", "00"], ["help"], ["protx", "diff", 1, 2], ["spork", "show"], ["gobject", "list"]]) {
		assert.ok(rpcAccess.isAllowed(command[0], command.slice(1)), command.join(" "));
	}
});

test("wallet, key, admin and mining commands are refused", () => {
	const commands = [
		"abandontransaction", "addnode", "backupwallet", "clearbanned", "debug", "disconnectnode", "dumphdinfo", "dumpprivkey",
		"dumpwallet", "encryptwallet", "fundrawtransaction", "generate", "generatetoaddress", "getbalance", "getblocktemplate",
		"getnewaddress", "getpeerinfo", "getwalletinfo", "importprivkey", "invalidateblock", "keypoolrefill", "listaddressgroupings",
		"listunspent", "loadwallet", "logging", "move", "preciousblock", "privatesend", "prioritisetransaction", "pruneblockchain",
		"reconsiderblock", "savemempool", "sendmany", "sendrawtransaction", "sendtoaddress", "setban", "setmocktime",
		"setnetworkactive", "settxfee", "signmessage", "signmessagewithprivkey", "signrawtransaction", "stop", "submitblock",
		"voteraw", "walletlock", "walletpassphrase", "walletpassphrasechange"
	];

	for (const command of commands) {
		assert.strictEqual(rpcAccess.isAllowed(command, []), false, command);
	}
});

test("only the listed subcommands are allowed", () => {
	const commands = [
		["bls", "generate"], ["gobject", "submit"], ["gobject", "vote-many"], ["masternode", "genkey"], ["masternode", "outputs"],
		["mnsync", "reset"], ["protx", "register_fund"], ["protx", "revoke"], ["quorum", "info"], ["quorum", "sign"],
		["spork", "SPORK_2_INSTANTSEND_ENABLED", 0], ["spork"], ["protx"]
	];

	for (const command of commands) {
		assert.strictEqual(rpcAccess.isAllowed(command[0], command.slice(1)), false, command.join(" "));
	}
});

test("unusual spellings and types are refused", () => {
	for (const command of ["Stop", " stop", "STOP", "", null, undefined, 1, {}, ["getblock"], "toString", "constructor", "__proto__"]) {
		assert.strictEqual(rpcAccess.isAllowed(command, []), false, String(command && command.toString ? command : ""));
	}

	assert.strictEqual(rpcAccess.isAllowed("spork", ["Show"]), false);
	assert.strictEqual(rpcAccess.isAllowed("spork", [["show"]]), false);
	assert.strictEqual(rpcAccess.isAllowed("spork", "show"), false);
});
