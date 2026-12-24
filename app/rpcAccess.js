"use strict";

// The commands that visitors may run through the RPC browser and the RPC terminal.
//
// This is a list of what is allowed, not of what is forbidden: a command that a later
// GoByte Core version adds stays closed until somebody has looked at it. Nothing here
// may change the node, touch its wallet or keys, or keep it busy for long.
//
// true: any parameters; array: only these subcommands (the first parameter)
const readOnlyCommands = {
	// address index
	"getaddressbalance": true,
	"getaddressdeltas": true,
	"getaddressmempool": true,
	"getaddresstxids": true,
	"getaddressutxos": true,

	// blockchain
	"getbestblockhash": true,
	"getbestchainlock": true,
	"getblock": true,
	"getblockchaininfo": true,
	"getblockcount": true,
	"getblockhash": true,
	"getblockhashes": true,
	"getblockheader": true,
	"getblockheaders": true,
	"getblockstats": true,
	"getchaintips": true,
	"getchaintxstats": true,
	"getdifficulty": true,
	"getmempoolancestors": true,
	"getmempooldescendants": true,
	"getmempoolentry": true,
	"getmempoolinfo": true,
	"getrawmempool": true,
	"getspecialtxes": true,
	"getspentinfo": true,
	"gettxout": true,
	"gettxoutproof": true,
	"verifytxoutproof": true,

	// control
	"help": true,
	"uptime": true,

	// masternodes and governance
	"getgovernanceinfo": true,
	"getsuperblockbudget": true,
	"gobject": ["count", "deserialize", "get", "getcurrentvotes", "list"],
	"masternode": ["count", "list", "payments", "winners"],
	"masternodelist": true,
	"mnsync": ["status"],
	"protx": ["diff"],
	"quorum": ["list"], // "quorum info" can return the node's secret key share
	"spork": ["active", "show"],

	// mining
	"getmininginfo": true,
	"getnetworkhashps": true,

	// network
	"getconnectioncount": true,
	"getnettotals": true,
	"getnetworkinfo": true,

	// raw transactions and utilities
	"createrawtransaction": true,
	"decoderawtransaction": true,
	"decodescript": true,
	"estimatesmartfee": true,
	"getrawtransaction": true,
	"verifymessage": true
};

const isMethodListed = (method) => {
	return typeof method === "string" && Object.prototype.hasOwnProperty.call(readOnlyCommands, method);
};

// The node matches command names exactly, but not all subcommands, so an unusual
// spelling is refused instead of being guessed at.
const isAllowed = (method, params=[]) => {
	if (!isMethodListed(method)) {
		return false;
	}

	const rule = readOnlyCommands[method];

	return rule === true || (Array.isArray(params) && rule.includes(params[0]));
};

module.exports = {
	isMethodListed: isMethodListed,
	isAllowed: isAllowed,
	allowedSubcommands: (method) => {
		return isMethodListed(method) && Array.isArray(readOnlyCommands[method]) ? readOnlyCommands[method] : null;
	}
};
