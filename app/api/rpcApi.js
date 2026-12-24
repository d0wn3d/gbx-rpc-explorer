"use strict";

const debug = require('debug');
const debugLog = debug("btcexp:rpc");

const async = require("async");
const Decimal = require("decimal.js");

const utils = require("../utils.js");
const config = require("../config.js");
const coins = require("../coins.js");
const coinConfig = coins[config.coin];
const statTracker = require("../statTracker.js");


const rpcQueue = async.queue(function(task, callback) {

	task.rpcCall(function() {
		callback();

	});

}, config.rpcConcurrency);

global.rpcStats = {};



function getBlockchainInfo() {
	return new Promise((resolve, reject) => {
		getRpcData("getblockchaininfo").then((getblockchaininfo) => {
			// keep global.pruneHeight updated
			if (getblockchaininfo.pruned) {
				global.pruneHeight = getblockchaininfo.pruneheight;
			}

			resolve(getblockchaininfo);
			
		}).catch(reject);
	});
	
}

function getBlockCount() {
	return getRpcData("getblockcount");
}

function getNetworkInfo() {
	return getRpcData("getnetworkinfo");
}

function getNetTotals() {
	return getRpcData("getnettotals");
}

function getMempoolInfo() {
	return getRpcData("getmempoolinfo");
}

function getMiningInfo() {
	return getRpcData("getmininginfo");
}

function getUptimeSeconds() {
	return getRpcData("uptime");
}

function getPeerInfo() {
	return getRpcData("getpeerinfo");
}

async function getBlockTemplate() {
	const blockTemplate = await getRpcDataWithParams({method:"getblocktemplate", parameters:[]});
	if (!blockTemplate) {
		// e.g. a node without peers, or one that is still syncing
		throw new Error("The node has no block template");
	}

	// the template has neither txids (they equal "hash" here) nor sizes, only the raw data
	blockTemplate.transactions = blockTemplate.transactions.map(({ data, hash, ...tx }) => {
		return { txid: hash, size: data.length / 2, ...tx };
	});

	return blockTemplate;
}

function getAllMempoolTxids() {
	return getRpcDataWithParams({method:"getrawmempool", parameters:[false]});
}

function getSmartFeeEstimate(mode="CONSERVATIVE", confTargetBlockCount) {
	return getRpcDataWithParams({method:"estimatesmartfee", parameters:[confTargetBlockCount, mode]});
}

function getNetworkHashrate(blockCount=coinConfig.blocksPerDay) {
	return getRpcDataWithParams({method:"getnetworkhashps", parameters:[blockCount]});
}

function getBlockStats(hash) {
	return getRpcDataWithParams({method:"getblockstats", parameters:[hash]});
}

function getBlockStatsByHeight(height) {
	return getRpcDataWithParams({method:"getblockstats", parameters:[height]});
}

function getUtxoSetSummary() {
	return getRpcData("gettxoutsetinfo");
}

function getChainTxStats(blockCount, blockhashEnd=null) {
	let params = [blockCount];
	if (blockhashEnd) {
		params.push(blockhashEnd);
	}

	return getRpcDataWithParams({method:"getchaintxstats", parameters:params});
}

function getBlockByHeight(blockHeight) {
	return new Promise(function(resolve, reject) {
		getRpcDataWithParams({method:"getblockhash", parameters:[blockHeight]}).then(function(blockhash) {
			getBlockByHash(blockhash).then(function(block) {
				resolve(block);

			}).catch(function(err) {
				reject(err);
			});
		}).catch(function(err) {
			reject(err);
		});
	});
}

function getBlockHeaderByHash(blockhash) {
	return getRpcDataWithParams({method:"getblockheader", parameters:[blockhash]});
}

function getBlockHeaderByHeight(blockHeight) {
	return new Promise(function(resolve, reject) {
		getRpcDataWithParams({method:"getblockhash", parameters:[blockHeight]}).then(function(blockhash) {
			getBlockHeaderByHash(blockhash).then(function(blockHeader) {
				resolve(blockHeader);

			}).catch(function(err) {
				reject(err);
			});
		}).catch(function(err) {
			reject(err);
		});
	});
}

function getBlockHashByHeight(blockHeight) {
	return getRpcDataWithParams({method:"getblockhash", parameters:[blockHeight]});
}

function getBlockByHash(blockHash) {
	return getRpcDataWithParams({method:"getblock", parameters:[blockHash]})
		.then(async function(block) {
			block.coinbaseTx = await getRawTransaction(block.tx[0], blockHash);
			block.totalFees = await getBlockTotalFees(block.coinbaseTx, block.height, blockHash);
			block.miner = utils.identifyMiner(block.coinbaseTx, block.height);

			return block;

		}).catch(function(err) {
				// the block is pruned, use `getblockheader` instead
				debugLog('getblock failed, falling back to getblockheader', blockHash, err);
				return getRpcDataWithParams({method:"getblockheader", parameters:[blockHash]})
					.then(function(block) { block.tx = []; return block });
		}).then(function(block) {
				block.subsidy = coinConfig.blockRewardFunction(block.height, global.activeBlockchain);
				return block;
		})
}

// Usually the coinbase transaction tells the fees: they are what it pays on top of the
// block reward. In a superblock it pays budget proposals as well, so ask the node.
async function getBlockTotalFees(coinbaseTx, blockHeight, blockHash) {
	if (coinConfig.isSuperblock(blockHeight, global.activeBlockchain)) {
		const blockStats = await getBlockStats(blockHash);
		if (!blockStats) {
			// the node needs txindex=1 for this
			return null;
		}

		return new Decimal(blockStats.totalfee).dividedBy(coinConfig.baseCurrencyUnit.multiplier);
	}

	return utils.getBlockTotalFeesFromCoinbaseTxAndBlockHeight(coinbaseTx, blockHeight);
}

async function getAddress(address) {
	const result = await getRpcDataWithParams({method:"validateaddress", parameters:[address]});

	// 0.16.x also tells whether the address belongs to the node's own wallet. That is nobody else's business.
	const { isvalid, address: validAddress, scriptPubKey, isscript } = result;

	return isvalid ? { isvalid, address: validAddress, scriptPubKey, isscript } : { isvalid };
}

function getRawTransaction(txid, blockhash) {
	return new Promise(function(resolve, reject) {
		if (txid == coinConfig.genesisCoinbaseTransactionIdsByNetwork[global.activeBlockchain]) {
			getBlockchainInfo().then(function(blockchainInfoResult) {
				let result = coinConfig.genesisCoinbaseTransactionsByNetwork[global.activeBlockchain];

				resolve({ ...result, confirmations: blockchainInfoResult.blocks + 1 });

			}).catch(function(err) {
				reject(err);
			});

		} else {
			let extra_params = blockhash ? [ blockhash ] : [];
			getRpcDataWithParams({method:"getrawtransaction", parameters:[txid, 1, ...extra_params]}).then(function(result) {
				if (result == null || result.code && result.code < 0) {
					return Promise.reject(result);
				}

				resolve(result);

			}).catch(function(err) {
				if (!global.txindexAvailable) {
					noTxIndexTransactionLookup(txid, blockhash).then(resolve, reject);
				} else {
					reject(err);
				}
			});
		}
	});
}

async function noTxIndexTransactionLookup(txid, blockhash) {
	// Try looking up in recent blocks
	if (!blockhash) {
		let tip_height = await getRpcDataWithParams({method:"getblockcount", parameters:[]});
		for (let height=tip_height; height>Math.max(tip_height - config.noTxIndexSearchDepth, 0); height--) {
			let recentBlockhash = await getRpcDataWithParams({method:"getblockhash", parameters:[height]});
			try {
				return await getRawTransaction(txid, recentBlockhash);

			} catch (_) {
				// not in this block
			}
		}
	}

	throw new Error(`The requested tx ${txid} cannot be found in mempool transactions or recently confirmed transactions`)
}

function getUtxo(txid, outputIndex) {
	return new Promise(function(resolve, reject) {
		getRpcDataWithParams({method:"gettxout", parameters:[txid, outputIndex]}).then(function(result) {
			if (result == null) {
				resolve("0");

				return;
			}

			if (result.code && result.code < 0) {
				reject(result);

				return;
			}

			resolve(result);

		}).catch(function(err) {
			reject(err);
		});
	});
}

async function getMempoolTxDetails(txid, includeAncDec=true) {
	const entry = await getRpcDataWithParams({method:"getmempoolentry", parameters:[txid]});
	if (!entry) {
		throw new Error(`Transaction ${txid} is not in the mempool`);
	}

	// 0.16.x has no "fees" object. There the ancestor and descendant fees are in satoshis, the others in GBX.
	if (!entry.fees) {
		const satsToGbx = (sats) => new Decimal(sats).dividedBy(coinConfig.baseCurrencyUnit.multiplier).toNumber();

		entry.fees = {
			base: entry.fee,
			modified: entry.modifiedfee,
			ancestor: satsToGbx(entry.ancestorfees),
			descendant: satsToGbx(entry.descendantfees)
		};
	}

	const mempoolDetails = { entry: entry };

	if (includeAncDec) {
		[ mempoolDetails.ancestors, mempoolDetails.descendants ] = await Promise.all([
			getRpcDataWithParams({method:"getmempoolancestors", parameters:[txid]}),
			getRpcDataWithParams({method:"getmempooldescendants", parameters:[txid]})
		]);
	}

	return mempoolDetails;
}

function getTxOut(txid, vout) {
	return getRpcDataWithParams({method:"gettxout", parameters:[txid, vout]});
}

function getHelp() {
	return getRpcData("help");
}

function getRpcMethodHelp(methodName) {
	return getRpcDataWithParams({method:"help", parameters:[methodName]});
}

// Needs addressindex=1. The node returns an error (here: null) when it has no such index.
function getAddressBalance(address) {
	return getRpcDataWithParams({method:"getaddressbalance", parameters:[{"addresses": [address]}]});
}

function getAddressTxids(address) {
	return getRpcDataWithParams({method:"getaddresstxids", parameters:[{"addresses": [address]}]});
}

function getAddressMempool(address) {
	return getRpcDataWithParams({method:"getaddressmempool", parameters:[{"addresses": [address]}]});
}

// keyed by collateral ("txid-index")
function getMasternodeList() {
	return getRpcDataWithParams({method:"masternodelist", parameters:["json"]});
}

function getMasternodeCount() {
	return getRpcDataWithParams({method:"masternode", parameters:["count"]});
}

async function getMasternode(proTxHash) {
	const masternode = await getRpcDataWithParams({method:"protx", parameters:["info", proTxHash]});

	if (masternode) {
		// says which of the keys are in the node's own wallet
		delete masternode.wallet;
	}

	return masternode;
}

function getGovernanceInfo() {
	return getRpcData("getgovernanceinfo");
}

function getSuperblockBudget(height) {
	return getRpcDataWithParams({method:"getsuperblockbudget", parameters:[height]});
}

function getGovernanceProposals() {
	return getRpcDataWithParams({method:"gobject", parameters:["list", "all", "proposals"]});
}

function getSporks() {
	return getRpcDataWithParams({method:"spork", parameters:["active"]});
}

// null as long as no block has been locked
async function getBestChainLock() {
	try {
		return await getRpcData("getbestchainlock");

	} catch (err) {
		if (err.message && err.message.includes("Unable to find any chainlock")) {
			return null;
		}

		throw err;
	}
}



function getRpcData(cmd, verifyingConnection=false) {
	let startTime = new Date().getTime();

	if (!verifyingConnection && !global.rpcConnected) {
		return Promise.reject(new Error("No RPC connection available. Check your connection/authentication parameters."));
	}

	return new Promise(function(resolve, reject) {
		debugLog(`RPC: ${cmd}`);

		let rpcCall = async function(callback) {
			let client = (cmd == "gettxoutsetinfo" ? global.rpcClientNoTimeout : global.rpcClient);

			try {
				const rpcResult = await client.request(cmd, []);
				const result = rpcResult.result;

				//console.log(`RPC: request=${cmd}, result=${JSON.stringify(result)}`);

				if (Array.isArray(result) && result.length == 1) {
					let result0 = result[0];
					
					if (result0 && result0.name && result0.name == "RpcError") {
						logStats(cmd, false, new Date().getTime() - startTime, false);

						debugLog("RpcErrorResult-01: " + JSON.stringify(result0));

						throw new Error(`RpcError: type=errorResponse-01`);
					}
				}

				if (result && result.name && result.name == "RpcError") {
					logStats(cmd, false, new Date().getTime() - startTime, false);

					debugLog("RpcErrorResult-02: " + JSON.stringify(result));

					throw new Error(`RpcError: type=errorResponse-02`);
				}

				resolve(result);

				logStats(cmd, false, new Date().getTime() - startTime, true);

				callback();

			} catch (err) {
				err.userData = {request:cmd};

				utils.logError("RpcError-001", err, {request:cmd});

				logStats(cmd, false, new Date().getTime() - startTime, false);

				reject(err);

				callback();
			}
		};
		
		rpcQueue.push({rpcCall:rpcCall});
	});
}

function getRpcDataWithParams(request, verifyingConnection=false) {
	let startTime = new Date().getTime();

	if (!verifyingConnection && !global.rpcConnected) {
		return Promise.reject(new Error("No RPC connection available. Check your connection/authentication parameters."));
	}

	return new Promise(function(resolve, reject) {
		debugLog(`RPC: ${JSON.stringify(request)}`);

		let rpcCall = async function(callback) {
			let client = (request.method == "gettxoutsetinfo" ? global.rpcClientNoTimeout : global.rpcClient);
			
			try {
				const rpcResult = await client.request(request.method, request.parameters);
				const result = rpcResult.result;

				//console.log(`RPC: request=${request}, result=${JSON.stringify(result)}`);

				if (Array.isArray(result) && result.length == 1) {
					let result0 = result[0];

					if (result0 && result0.name && result0.name == "RpcError") {
						logStats(request.method, true, new Date().getTime() - startTime, false);

						debugLog("RpcErrorResult-03: request=" + JSON.stringify(request) + ", result=" + JSON.stringify(result0));

						throw new Error(`RpcError: type=errorResponse-03`);
					}
				}

				if (result && result.name && result.name == "RpcError") {
					logStats(request.method, true, new Date().getTime() - startTime, false);

					debugLog("RpcErrorResult-04: " + JSON.stringify(result));

					throw new Error(`RpcError: type=errorResponse-04`);
				}

				resolve(result);

				logStats(request.method, true, new Date().getTime() - startTime, true);

				callback();

			} catch (err) {
				err.userData = {request:request};

				utils.logError("RpcError-002", err, {request:`${request.method}${request.parameters ? ("(" + JSON.stringify(request.parameters) + ")") : ""}`});

				logStats(request.method, true, new Date().getTime() - startTime, false);

				reject(err);

				callback();
			}
		};
		
		rpcQueue.push({rpcCall:rpcCall});
	});
}

function logStats(cmd, hasParams, dt, success) {
	if (!global.rpcStats[cmd]) {
		global.rpcStats[cmd] = {count:0, withParams:0, time:0, successes:0, failures:0};
	}

	global.rpcStats[cmd].count++;
	global.rpcStats[cmd].time += dt;

	statTracker.trackPerformance(`rpc.${cmd}`, dt);
	statTracker.trackPerformance(`rpc.*`, dt);

	if (hasParams) {
		global.rpcStats[cmd].withParams++;
	}

	if (success) {
		global.rpcStats[cmd].successes++;
		statTracker.trackEvent(`rpc-result.${cmd}.success`);
		statTracker.trackEvent(`rpc-result.*.success`);

	} else {
		global.rpcStats[cmd].failures++;
		statTracker.trackEvent(`rpc-result.${cmd}.failure`);
		statTracker.trackEvent(`rpc-result.*.failure`);
	}
}


module.exports = {
	getRpcData: getRpcData,
	getRpcDataWithParams: getRpcDataWithParams,

	getBlockchainInfo: getBlockchainInfo,
	getBlockCount: getBlockCount,
	getNetworkInfo: getNetworkInfo,
	getNetTotals: getNetTotals,
	getMempoolInfo: getMempoolInfo,
	getAllMempoolTxids: getAllMempoolTxids,
	getMiningInfo: getMiningInfo,
	getBlockByHeight: getBlockByHeight,
	getBlockByHash: getBlockByHash,
	getRawTransaction: getRawTransaction,
	getUtxo: getUtxo,
	getMempoolTxDetails: getMempoolTxDetails,
	getUptimeSeconds: getUptimeSeconds,
	getHelp: getHelp,
	getRpcMethodHelp: getRpcMethodHelp,
	getAddress: getAddress,
	getPeerInfo: getPeerInfo,
	getChainTxStats: getChainTxStats,
	getSmartFeeEstimate: getSmartFeeEstimate,
	getUtxoSetSummary: getUtxoSetSummary,
	getNetworkHashrate: getNetworkHashrate,
	getBlockStats: getBlockStats,
	getBlockStatsByHeight: getBlockStatsByHeight,
	getBlockHeaderByHash: getBlockHeaderByHash,
	getBlockHeaderByHeight: getBlockHeaderByHeight,
	getBlockHashByHeight: getBlockHashByHeight,
	getTxOut: getTxOut,
	getBlockTemplate: getBlockTemplate,

	getAddressBalance: getAddressBalance,
	getAddressTxids: getAddressTxids,
	getAddressMempool: getAddressMempool,
	getMasternodeList: getMasternodeList,
	getMasternodeCount: getMasternodeCount,
	getMasternode: getMasternode,
	getGovernanceInfo: getGovernanceInfo,
	getSuperblockBudget: getSuperblockBudget,
	getGovernanceProposals: getGovernanceProposals,
	getSporks: getSporks,
	getBestChainLock: getBestChainLock,
	getBlockTotalFees: getBlockTotalFees
};