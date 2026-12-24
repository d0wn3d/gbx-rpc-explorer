"use strict";

const debug = require("debug");
const debugLog = debug("btcexp:config");

const crypto = require('crypto');
const path = require('path');

const apiDocs = require("../docs/api.js");

let baseUrl = (process.env.BTCEXP_BASEURL || "/").trim();
if (!baseUrl.startsWith("/")) {
	baseUrl = "/" + baseUrl;
}
if (!baseUrl.endsWith("/")) {
	baseUrl += "/";
}


const credentials = require("./credentials.js");

const currentCoin = process.env.BTCEXP_COIN || "GBX";

const rpcCred = credentials.rpc;


// without a configured secret or RPC password, sessions only last until the next restart
const cookieSecret = process.env.BTCEXP_COOKIE_SECRET
 || (rpcCred.password && crypto.createHmac('sha256', JSON.stringify(rpcCred))
                               .update('gbx-rpc-explorer-cookie-secret').digest('hex'))
 || crypto.randomBytes(32).toString('hex');


// default=false env vars
[
	"BTCEXP_DEMO",
	"BTCEXP_PRIVACY_MODE",
	"BTCEXP_NO_INMEMORY_RPC_CACHE",
	"BTCEXP_RPC_ALLOWALL",
	"BTCEXP_UI_HIDE_INFO_NOTES",

].forEach(function(item) {
	if (process.env[item] === undefined) {
		process.env[item] = "false";

		debugLog(`Config(default): ${item}=false`)
	}
});


// default=true env vars
[
	"BTCEXP_NO_RATES",
	"BTCEXP_SLOW_DEVICE_MODE"

].forEach(function(item) {
	if (process.env[item] === undefined) {
		process.env[item] = "true";

		debugLog(`Config(default): ${item}=true`)
	}
});

const demoSite = (process.env.BTCEXP_DEMO.toLowerCase() == "true");

// A public site never opens the whole RPC interface, whatever else is configured
const rpcAllowAll = (process.env.BTCEXP_RPC_ALLOWALL.toLowerCase() == "true" && !demoSite);

const slowDeviceMode = (process.env.BTCEXP_SLOW_DEVICE_MODE.toLowerCase() == "true");

module.exports = {
	host: process.env.BTCEXP_HOST || "127.0.0.1",
	port: process.env.PORT || process.env.BTCEXP_PORT || 3002,
	secureSite: process.env.BTCEXP_SECURE_SITE == "true",

	baseUrl: baseUrl,
	apiBaseUrl: apiDocs.baseUrl,

	coin: currentCoin,

	displayDefaults: {
		displayCurrency: (process.env.BTCEXP_DISPLAY_CURRENCY || "gbx"),
		localCurrency: (process.env.BTCEXP_LOCAL_CURRENCY || "usd"),
		theme: (process.env.BTCEXP_UI_THEME || "dark"),
		timezone: (process.env.BTCEXP_UI_TIMEZONE || "local")
	},

	cookieSecret: cookieSecret,

	privacyMode: (process.env.BTCEXP_PRIVACY_MODE.toLowerCase() == "true"),
	slowDeviceMode: slowDeviceMode,
	demoSite: demoSite,
	queryExchangeRates: (process.env.BTCEXP_NO_RATES.toLowerCase() != "true" && process.env.BTCEXP_PRIVACY_MODE.toLowerCase() != "true"),
	noInmemoryRpcCache: (process.env.BTCEXP_NO_INMEMORY_RPC_CACHE.toLowerCase() == "true"),
	
	rpcConcurrency: (process.env.BTCEXP_RPC_CONCURRENCY || (slowDeviceMode ? 3 : 10)),

	// one directory per node, since the files hold data of its chain
	filesystemCacheDir: path.join(
		process.env.BTCEXP_FILESYSTEM_CACHE_DIR || path.join(process.cwd(), "cache"),
		`${rpcCred.host}-${rpcCred.port}`.replace(/[^a-zA-Z0-9.-]/g, "_")),

	noTxIndexSearchDepth: (+process.env.BTCEXP_NOTXINDEX_SEARCH_DEPTH || 3),

	rateLimiting: {
		windowMinutes: process.env.BTCEXP_RATE_LIMIT_WINDOW_MINUTES || 15,
		windowMaxRequests: process.env.BTCEXP_RATE_LIMIT_WINDOW_MAX_REQUESTS || 200
	},

	// false: only the read-only commands listed in rpcAccess.js
	rpcAllowAll: rpcAllowAll,

	redisUrl:process.env.BTCEXP_REDIS_URL,

	site: {
		hideInfoNotes: process.env.BTCEXP_UI_HIDE_INFO_NOTES,
		homepage:{
			recentBlocksCount: parseInt(process.env.BTCEXP_UI_HOME_PAGE_LATEST_BLOCKS_COUNT || (slowDeviceMode ? 5 : 10))
		},
		blockTxPageSize: (slowDeviceMode ? 10 : 20),
		addressTxPageSize: 10,
		txMaxInput: (slowDeviceMode ? 3 : 15),
		browseBlocksPageSize: parseInt(process.env.BTCEXP_UI_BLOCKS_PAGE_BLOCK_COUNT || (slowDeviceMode ? 10 : 25)),
		browseMempoolTransactionsPageSize: (slowDeviceMode ? 10 : 25),
		addressPage:{
			txOutputMaxDefaultDisplay:10
		},
		valueDisplayMaxLargeDigits: 4,
		toolSections: [
			{name: "Basics", items: [0, 2]},
			{name: "Mempool", items: [4, 14, 5]},
			{name: "Analysis", items: [9, 16, 10, 11, 12, 3, 17]},
			{name: "Masternodes", items: [8, 13]},
			{name: "Technical", items: [15, 6, 7, 1]},
		]
	},

	credentials: credentials,

	siteTools:[
	/* 0 */		{name:"Node Details", url:"./node-details", desc:"Node basics (version, uptime, etc)", iconClass:"bi-info-circle"},
	/* 1 */		{name:"Peers", url:"./peers", desc:"Details about the peers connected to this node.", iconClass:"bi-diagram-3"},

	/* 2 */		{name:"Browse Blocks", url:"./blocks", desc:"Browse all blocks in the blockchain.", iconClass:"bi-boxes"},
	/* 3 */		{name:"Transaction Stats", url:"./tx-stats", desc:"See graphs of total transaction volume and transaction rates.", iconClass:"bi-graph-up"},

	/* 4 */		{name:"Mempool Summary", url:"./mempool-summary", desc:"Detailed summary of the current mempool for this node.", iconClass:"bi-hourglass-split"},
	/* 5 */		{name:"Browse Mempool", url:"./mempool-transactions", desc:"Browse unconfirmed/pending transactions.", iconClass:"bi-book"},

	/* 6 */		{name:"RPC Browser", url:"./rpc-browser", desc:"Browse the RPC commands of this node. See docs and execute read-only commands.", iconClass:"bi-journal-text"},
	/* 7 */		{name:"RPC Terminal", url:"./rpc-terminal", desc:"Execute read-only RPC commands against this node.", iconClass:"bi-terminal"},

	/* 8 */		{name:"Masternodes", url:"./masternodes", desc:"All registered masternodes, their status and last payment.", iconClass:"bi-hdd-network"},

	/* 9 */		{name:"Mining Summary", url:"./mining-summary", desc:"Summary of recent data about miners.", iconClass:"bi-hammer"},
	/* 10 */	{name:"Block Stats", url:"./block-stats", desc:"Summary data for blocks in configurable range.", iconClass:"bi-stack"},
	/* 11 */	{name:"Block Analysis", url:"./block-analysis", desc:"Summary analysis for all transactions in a block.", iconClass:"bi-chevron-double-down"},
	/* 12 */	{name:"Difficulty History", url:"./difficulty-history", desc:"The mining difficulty over time.", iconClass:"bi-clock-history"},

	/* 13 */	{name:"Governance", url:"./governance", desc:"Budget proposals, their votes and the next superblock.", iconClass:"bi-bank"},

	/* 14 */	{name:"Next Block", url:"./next-block", desc:"View a prediction for the next block, based on the current mempool.", iconClass:"bi-minecart-loaded"},

	/* 15 */	{name:"API", url:`.${apiDocs.baseUrl}/docs`, desc:"View docs for the public API.", iconClass:"bi-braces-asterisk"},

	/* 16 */	{name:"UTXO Set", url:"./utxo-set", desc:"View the latest UTXO Set.", iconClass:"bi-list-columns"},

	/* 17 */	{name:"Block Rewards", url:"./block-rewards", desc:"How the block reward is split, and when it goes down next.", iconClass:"bi-pie-chart"},
	]
};

debugLog(`Config(final): privacyMode=${module.exports.privacyMode}`);
debugLog(`Config(final): slowDeviceMode=${module.exports.slowDeviceMode}`);
debugLog(`Config(final): demo=${module.exports.demoSite}`);
debugLog(`Config(final): rpcAllowAll=${module.exports.rpcAllowAll}`);
