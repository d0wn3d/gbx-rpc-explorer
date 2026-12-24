"use strict";

const express = require('express');
const router = express.Router();
const Decimal = require("decimal.js");
const asyncHandler = require("express-async-handler");
const markdown = require("markdown-it")();

const config = require("./../app/config.js");
const utils = require('./../app/utils.js');
const coreApi = require("./../app/api/coreApi.js");
const addressApi = require("./../app/api/addressApi.js");
const xyzpubApi = require("./../app/api/xyzpubApi.js");
const apiDocs = require("./../docs/api.js");




// The examples in the API docs should work on every network, so they are taken from the node's own chain.
async function getDocsExamples() {
	const { blocks: tipHeight } = await coreApi.getBlockchainInfo();
	const tipBlock = await coreApi.getBlockByHeight(tipHeight);
	const coinbaseTx = await coreApi.getRawTransaction(tipBlock.tx[0], tipBlock.hash);
	const masternodes = await coreApi.getMasternodes();

	return {
		$TIP_HEIGHT: tipHeight,
		$TIP_HASH: tipBlock.hash,
		$TXID: coinbaseTx.txid,
		$ADDRESS: coinbaseTx.vout.flatMap(utils.getVoutAddresses)[0],
		$PROTXHASH: (masternodes.length > 0 ? masternodes[0].proTxHash : null),
		$XPUB: coinConfig.exampleXpubByNetwork[global.activeBlockchain]
	};
}

router.get("/docs", asyncHandler(async (req, res, next) => {
	res.locals.apiDocs = apiDocs;
	res.locals.apiBaseUrl = apiDocs.baseUrl;
	res.locals.route = req.query.route;

	res.locals.categories = [];
	let examples = {};
	try {
		examples = await getDocsExamples();

	} catch (err) {
		utils.logError("docs7f6d5s4", err);
	}

	apiDocs.routes.forEach(x => {
		let category = x.category;

		if (!res.locals.categories.find(y => (y.name == category))) {
			res.locals.categories.push({name:category, items:[]});
		}

		res.locals.categories.find(x => (x.name == category)).items.push({
			...x,
			testUrl: x.testUrl && x.testUrl.replace(/\$[A-Z_]+/g, (name) => examples[name] || name)
		});
	});

	res.render("api-docs");

	next();
}));

router.get("/changelog", function(req, res, next) {
	res.locals.changelogHtml = markdown.render(global.apiChangelogMarkdown);

	res.render("api-changelog");

	next();
});

router.get("/version", function(req, res, next) {
	res.send(apiDocs.version);

	next();
});






/// BLOCKS

router.get("/blocks/tip", asyncHandler(async (req, res, next) => {
	try {
		const getblockchaininfo = await coreApi.getBlockchainInfo();

		res.send({
			height: getblockchaininfo.blocks,
			hash: getblockchaininfo.bestblockhash
		});

	} catch (e) {
		utils.logError("a39gfoeuew", e);

		res.json({success: false});
	}

	next();
}));

// undocumented, old url
router.get("/blocks/tip/height", asyncHandler(async (req, res, next) => {
	try {
		const getblockchaininfo = await coreApi.getBlockchainInfo();

		res.send(String(getblockchaininfo.blocks));

	} catch (e) {
		utils.logError("234508ehede", e);

		res.json({success: false});
	}

	next();
}));

router.get("/block/:hashOrHeight", asyncHandler(async (req, res, next) => {
	const hashOrHeight = req.params.hashOrHeight;
	let hash = (hashOrHeight.length == 64 ? hashOrHeight : null);

	try {

		if (hash == null) {
			hash = await coreApi.getBlockHashByHeight(parseInt(hashOrHeight));
		}

		const block = await coreApi.getBlockByHash(hash);

		res.json(block);

	} catch (e) {
		utils.logError("w9fgeddsuos", e);

		res.json({success: false});
	}

	next();
}));

router.get("/block/header/:hashOrHeight", asyncHandler(async (req, res, next) => {
	const hashOrHeight = req.params.hashOrHeight;
	let hash = (hashOrHeight.length == 64 ? hashOrHeight : null);

	try {
		if (hash == null) {
			hash = await coreApi.getBlockHashByHeight(parseInt(hashOrHeight));
		}

		const block = await coreApi.getBlockHeaderByHash(hash);

		res.json(block);

	} catch (e) {
		utils.logError("w8kwqpoauns", e);

		res.json({success: false});
	}

	next();
}));




/// TRANSACTIONS

router.get("/tx/:txid", asyncHandler(async (req, res, next) => {
	let txid = utils.asHash(req.params.txid);
	let txInputLimit = (res.locals.crawlerBot) ? 3 : -1;

	try {
		let results = await coreApi.getRawTransactionsWithInputs([txid], txInputLimit);
		let outJson = results.transactions[0];
		let txInputs = results.txInputsByTransaction[txid] || {};
		
		let inputValue = new Decimal(0);
		for (let key in txInputs) {
			let item = txInputs[key];
			inputValue = inputValue.plus(item.value);
			outJson.vin[key].scriptSig.address = utils.getVoutAddress(item);
			outJson.vin[key].scriptSig.type = item.scriptPubKey.type;
			outJson.vin[key].value = item.value;
		}

		// a transaction without inputs creates its coins and pays no fee
		if (Object.keys(txInputs).length > 0) {
			const outputValue = outJson.vout.reduce((sum, item) => sum.plus(item.value), new Decimal(0));

			outJson.fee = {
				"amount": inputValue.minus(outputValue).toNumber(),
				"unit": coinConfig.ticker
			};
		}

		if (outJson.confirmations == null) {
			outJson.mempool = await coreApi.getMempoolTxDetails(txid, false);		
		} 

		res.json(outJson);
		
	} catch(err) {
		utils.logError("10328fwgdaqw", err);
		res.json({success:false, error:err});
	}
	
	next();

}));

router.get("/tx/volume/24h", function(req, res, next) {
	try {
		if (networkVolume && networkVolume.d1 && networkVolume.d1.amt) {
			let currencyValue = parseInt(networkVolume.d1.amt);

			res.json({"24h": currencyValue});

		} else {
			res.json({success:false, error: "Volume data not yet loaded."});
		}

		next();

	} catch (err) {
		utils.logError("39024y484", err);

		res.json({success:false, error:err});
		
		next();
	}
});


/// BLOCKCHAIN

router.get("/blockchain/coins", asyncHandler(async (req, res, next) => {
	if (global.utxoSetSummary) {
		let supply = parseFloat(global.utxoSetSummary.total_amount).toString();

		res.send({
			supply: supply.toString(),
			type: "calculated"
		});

		next();

	} else {
		// estimated supply

		let getblockchaininfo = await coreApi.getBlockchainInfo();
		let estimatedSupply = utils.estimatedSupply(getblockchaininfo.blocks);

		res.send({
			supply: estimatedSupply.toString(),
			type: "estimated"
		})

		next();
	}
}));

router.get("/blockchain/utxo-set", asyncHandler(async (req, res, next) => {
	const utxoSetSummary = await coreApi.getUtxoSetSummary();
	
	res.json(utxoSetSummary);

	next();
}));

router.get("/blockchain/next-reward-reduction", asyncHandler(async (req, res, next) => {
	try {
		const getblockchaininfo = await coreApi.getBlockchainInfo();
		const rewardReduction = utils.nextRewardReductionEstimates(getblockchaininfo.blocks);

		res.json({
			height: rewardReduction.reductionHeight,
			blocksLeft: rewardReduction.blocksLeft,
			estimatedDate: rewardReduction.estimatedDate,
			currentReward: rewardReduction.currentReward,
			nextReward: rewardReduction.nextReward
		});

	} catch (e) {
		utils.logError("013923hege3", e);

		res.json({success:false});
	}

	next();
}));







/// MASTERNODES AND GOVERNANCE

router.get("/masternodes", asyncHandler(async (req, res, next) => {
	try {
		res.json(await coreApi.getMasternodes());

	} catch (e) {
		utils.logError("api8d7f6g5h", e);

		res.json({success:false});
	}

	next();
}));

router.get("/masternodes/count", asyncHandler(async (req, res, next) => {
	try {
		res.json(await coreApi.getMasternodeCount());

	} catch (e) {
		utils.logError("api1q2w3e4r", e);

		res.json({success:false});
	}

	next();
}));

router.get("/masternode/:proTxHash", asyncHandler(async (req, res, next) => {
	try {
		const masternode = await coreApi.getMasternode(utils.asHash(req.params.proTxHash));

		res.json(masternode || {success:false, error:"Not found"});

	} catch (e) {
		utils.logError("api5t6y7u8i", e);

		res.json({success:false});
	}

	next();
}));

router.get("/governance", asyncHandler(async (req, res, next) => {
	try {
		res.json(await coreApi.getGovernanceSummary());

	} catch (e) {
		utils.logError("api9o0p1a2s", e);

		res.json({success:false});
	}

	next();
}));







/// ADDRESSES

router.get("/address/:address", asyncHandler(async (req, res, next) => {
	try {
		const address = utils.asAddress(req.params.address);

		const { perfId, perfResults } = utils.perfLogNewItem({action:"api.address"});
		res.locals.perfId = perfId;

		let limit = config.site.addressTxPageSize;
		let offset = 0;
		let sort = "desc";

		if (req.query.limit) {
			limit = parseInt(req.query.limit);
		}

		if (req.query.offset) {
			offset = parseInt(req.query.offset);
		}

		if (req.query.sort) {
			sort = req.query.sort;
		}


		const addressObj = utils.tryParseAddress(address);
		if (!addressObj) {
			res.json({success:false, error:"Invalid address"});

			next();

			return;
		}

		const result = {
			type: addressObj.type,
			base58: {hash:addressObj.hash, version:addressObj.version},
			notes: []
		};

		if (global.miningPoolsConfigs) {
			for (let i = 0; i < global.miningPoolsConfigs.length; i++) {
				if (global.miningPoolsConfigs[i].payout_addresses[address]) {
					result.notes.push({
						...global.miningPoolsConfigs[i].payout_addresses[address],
						type: "payout address for miner"
					});

					break;
				}
			}
		}

		if (result.notes.length == 0) {
			delete result.notes;
		}



		const validateaddressResult = await coreApi.getAddress(address);
		result.validateaddress = validateaddressResult;

		const addressDetailsResult = await utils.timePromise("address.getAddressDetails", async () => {
			return await addressApi.getAddressDetails(address, sort, limit, offset);
		}, perfResults);

		result.txHistory = {
			...addressDetailsResult.addressDetails,
			request: {limit:limit, offset:offset, sort:sort}
		};

		if (addressDetailsResult.errors) {
			result.txHistory.errors = addressDetailsResult.errors;
		}

		res.json(result);

		next();

	} catch (e) {
		utils.logError("a39ehudsudese", e);

		res.json({success:false});

		next();
	}
}));





/// XYZ PUBS

// redirect for an old path
router.get("/util/xyzpub/:extendedPubkey", asyncHandler(async (req, res, next) => {
	const extendedPubkey = req.params.extendedPubkey;
	
	res.redirect(`${req.baseUrl}/xyzpub/${extendedPubkey}`);
}));

router.get("/xyzpub/:extendedPubkey", asyncHandler(async (req, res, next) => {
	try {
		const extendedPubkey = req.params.extendedPubkey;
		res.locals.extendedPubkey = extendedPubkey;

		
		let limit = 20;
		if (req.query.limit) {
			limit = parseInt(req.query.limit);
		}
		
		let offset = 0;
		if (req.query.offset) {
			offset = parseInt(req.query.offset);
		}

		
		if (!xyzpubApi.isExtendedPubkey(extendedPubkey)) {
			res.json({success:false, error:"Invalid extended public key"});

			next();

			return;
		}

		const keyDetails = xyzpubApi.getKeyDetails(extendedPubkey);
		keyDetails.receiveAddresses = xyzpubApi.getXpubAddresses(extendedPubkey, 0, limit, offset);
		keyDetails.changeAddresses = xyzpubApi.getXpubAddresses(extendedPubkey, 1, limit, offset);


		res.json(keyDetails);

		next();

	} catch (err) {
		utils.logError("0923tygdusde", err);

		res.json({success:false});

		next();
	}
}));

router.get("/xyzpub/txids/:extendedPubkey", asyncHandler(async (req, res, next) => {
	try {
		const extendedPubkey = req.params.extendedPubkey;

		let gapLimit = 20;
		if (req.query.gapLimit) {
			gapLimit = parseInt(req.query.gapLimit);
		}

		let limit = -1;
		if (req.query.limit) {
			limit = parseInt(req.query.limit);
		}
		
		const searchResult = await xyzpubApi.searchXpubTxids(extendedPubkey, gapLimit, limit);

		let result = {
			txids: [],
			txCount: 0
		};

		searchResult.usedAddresses.forEach(addrResult => {
			addrResult.txids.forEach(txid => {
				if (!result.txids.includes(txid)) {
					result.txids.push(txid);
					result.txCount++;
				}
			});
		})
		
		if (searchResult) {
			res.json(result);

		} else {
			res.json({success:false});
		}

		next();

	} catch (e) {
		utils.logError("382rdere", e);

		res.json({success:false, error: e.toString()});

		next();
	}
}));

router.get("/xyzpub/addresses/:extendedPubkey", asyncHandler(async (req, res, next) => {
	try {
		const extendedPubkey = req.params.extendedPubkey;

		let receiveOrChange = 0;
		if (req.query.receiveOrChange) {
			receiveOrChange = parseInt(req.query.receiveOrChange);
		}

		let limit = 10;
		if (req.query.limit) {
			limit = parseInt(req.query.limit);
		}

		let offset = 0;
		if (req.query.offset) {
			offset = parseInt(req.query.offset);
		}
		
		const xyzpubResult = await xyzpubApi.getXpubAddresses(extendedPubkey, receiveOrChange, limit, offset);
		
		if (xyzpubResult){
			res.json(xyzpubResult);

		} else {
			res.json({success:false});
		}

		next();
		
	} catch (e) {
		utils.logError("3297rwegee", e);

		res.json({success:false, error: e.toString()});

		next();
	}
}));





/// MINING

router.get("/mining/hashrate", asyncHandler(async (req, res, next) => {
	try {
		let decimals = 3;

		if (req.query.decimals) {
			decimals = parseInt(req.query.decimals);
		}

		let blocksPerDay = 24 * 60 * 60 / coinConfig.targetBlockTimeSeconds;
		let rates = [];

		let timePeriods = [
			1 * blocksPerDay,
			7 * blocksPerDay,
			30 * blocksPerDay,
			90 * blocksPerDay,
			365 * blocksPerDay,
		];

		let promises = [];

		for (let i = 0; i < timePeriods.length; i++) {
			const index = i;
			const x = timePeriods[i];

			promises.push(new Promise(async (resolve, reject) => {
				try {
					const hashrate = await coreApi.getNetworkHashrate(x);
					let summary = utils.formatLargeNumber(hashrate, decimals);
					
					rates[index] = {
						val: parseFloat(summary[0]),

						unit: `${summary[1].name}hash`,
						unitAbbreviation: `${summary[1].abbreviation}H`,
						unitExponent: summary[1].exponent,
						unitMultiplier: summary[1].val,

						raw: summary[0] * summary[1].val,
						
						string1: `${summary[0]}x10^${summary[1].exponent}`,
						string2: `${summary[0]}e${summary[1].exponent}`,
						string3: `${(summary[0] * summary[1].val).toLocaleString()}`
					};

					resolve();

				} catch (ex) {
					utils.logError("8ehfwe8ehe", ex);

					resolve();
				}
			}));
		}

		await Promise.all(promises);

		res.json({
			"1Day": rates[0],
			"7Day": rates[1],
			"30Day": rates[2],
			"90day": rates[3],
			"365Day": rates[4]
		});

	} catch (e) {
		utils.logError("23reuhd8uw92D", e);

		res.json({
			error: typeof(e) == "string" ? e : utils.stringifySimple(e)
		});
	}
}));

router.get("/mining/next-block", asyncHandler(async (req, res, next) => {
	const promises = [];

	const result = {};

	promises.push(utils.timePromise("api/next-block/getblocktemplate", async () => {
		let nextBlockEstimate = await utils.timePromise("api/next-block/getNextBlockEstimate", async () => {
			return await coreApi.getNextBlockEstimate();
		});


		//result.blockTemplate = nextBlockEstimate.blockTemplate;
		//result.feeRateGroups = nextBlockEstimate.feeRateGroups;
		result.txCount = nextBlockEstimate.blockTemplate.transactions.length;

		result.minFeeRate = nextBlockEstimate.minFeeRate;
		result.maxFeeRate = nextBlockEstimate.maxFeeRate;
		result.minFeeTxid = nextBlockEstimate.minFeeTxid;
		result.maxFeeTxid = nextBlockEstimate.maxFeeTxid;

		result.totalFees = nextBlockEstimate.totalFees.toNumber();
	}));

	await utils.awaitPromises(promises);

	res.json(result);
}));

router.get("/mining/next-block/txids", asyncHandler(async (req, res, next) => {
	const promises = [];

	const txids = [];

	promises.push(utils.timePromise("api/next-block/getblocktemplate", async () => {
		let nextBlockEstimate = await utils.timePromise("api/next-block/getNextBlockEstimate", async () => {
			return await coreApi.getNextBlockEstimate();
		});

		nextBlockEstimate.blockTemplate.transactions.forEach(x => {
			txids.push(x.txid);
		});
	}));

	await utils.awaitPromises(promises);

	res.json(txids);
}));

router.get("/mining/next-block/includes/:txid", asyncHandler(async (req, res, next) => {
	const txid = req.params.txid;

	const promises = [];

	let txidIndex = -1;
	let txCount = -1;

	promises.push(utils.timePromise("api/next-block/getblocktemplate", async () => {
		let nextBlockEstimate = await utils.timePromise("api/next-block/getNextBlockEstimate", async () => {
			return await coreApi.getNextBlockEstimate();
		});

		txCount = nextBlockEstimate.blockTemplate.transactions.length;

		for (let i = 0; i < nextBlockEstimate.blockTemplate.transactions.length; i++) {
			if (nextBlockEstimate.blockTemplate.transactions[i].txid == txid) {
				txidIndex = i;

				return;
			}
		}
	}));

	await utils.awaitPromises(promises);

	let response = {included:(txidIndex >= 0)};
	if (txidIndex >= 0) {
		response.index = txidIndex;
		response.txCount = txCount;
	}

	res.json(response);
}));

router.get("/mining/miner-summary", asyncHandler(async (req, res, next) => {
	let startHeight = -1;
	let endHeight = -1;

	if (req.query.since) {
		const regex = /^([0-9]+)d$/;
		const match = req.query.since.match(regex);

		if (match) {
			let days = parseInt(match[1]);
			let getblockchaininfo = await coreApi.getBlockchainInfo();

			startHeight = getblockchaininfo.blocks - coinConfig.blocksPerDay * days;
			endHeight = getblockchaininfo.blocks;
		}
	} else if (req.query.startHeight && req.query.endHeight) {
		startHeight = parseInt(req.query.startHeight);
		endHeight = parseInt(req.query.endHeight);
	}

	if (startHeight == -1 || endHeight == -1) {
		res.json({success:false, error:"Unknown start or end height - use either 'since' (e.g. 'since=7d') or 'startHeight'+'endHeight' parameters to specify the blocks to analyze."});

		return;
	}

	const summary = await coreApi.buildMiningSummary(null, startHeight, endHeight, null);

	res.json(summary);
}));





/// MEMPOOL

router.get("/mempool/count", asyncHandler(async (req, res, next) => {
	const mempoolInfo = await coreApi.getMempoolInfo();

	res.json(mempoolInfo.size);

	next();
}));

router.get("/mempool/summary", function(req, res, next) {
	coreApi.getMempoolInfo().then(function(info){
		res.json(info);
	}).catch(next);
});

router.get("/mempool/fees", asyncHandler(async (req, res, next) => {
	// next block, 30 minutes, 1 hour, 1 day
	let feeConfTargets = [1, 12, 24, 576];
	let rawSmartFeeEstimates = await coreApi.getSmartFeeEstimates("CONSERVATIVE", feeConfTargets);
	let smartFeeEstimates = {};
	
	for (let i = 0; i < feeConfTargets.length; i++) {
		let rawSmartFeeEstimate = rawSmartFeeEstimates[i];
		if (rawSmartFeeEstimate.errors) {
			smartFeeEstimates[feeConfTargets[i]] = "?";
		} else {
			smartFeeEstimates[feeConfTargets[i]] = parseInt(new Decimal(rawSmartFeeEstimate.feerate).times(coinConfig.baseCurrencyUnit.multiplier).dividedBy(1000));
		}
	}		
		
	let results = {
		"nextBlock":{"smart":smartFeeEstimates[1]},
		"30min":smartFeeEstimates[12],
		"60min":smartFeeEstimates[24],
		"1day":smartFeeEstimates[576]
	};

	try {
		const nextBlockEstimate = await coreApi.getNextBlockEstimate();
		if (nextBlockEstimate.minFeeRate != null) {
			results.nextBlock.min = parseInt(nextBlockEstimate.minFeeRate);
			results.nextBlock.max = parseInt(nextBlockEstimate.maxFeeRate);
			results.nextBlock.median = parseInt(nextBlockEstimate.medianFeeRate);
		}
	} catch (err) {
		// the node gives no template while it is still syncing, or without peers
		utils.logError("fee3e4r5t6y", err);
	}

	res.json(results);
}));







/// PRICE

const noRatesError = {
	success: false,
	error: "There are no exchange rates. Requests for them are disabled by default; to enable them, BTCEXP_NO_RATES must be set to 'false' in the server configuration, and BTCEXP_PRIVACY_MODE must not be set to 'true'."
};

router.get("/price", function(req, res, next) {
	if (global.exchangeRates) {
		const result = {};
		for (const currency of Object.keys(global.exchangeRates)) {
			const formatData = utils.formatExchangedCurrency(1, currency);

			result[currency] = (req.query.format == "true" ? formatData.val : formatData.valRaw);
		}

		res.json(result);

	} else {
		res.json(noRatesError);
	}

	next();
});

router.get("/price/marketcap", asyncHandler(async (req, res, next) => {
	if (global.exchangeRates) {
		const getblockchaininfo = await coreApi.getBlockchainInfo();
		const supply = new Decimal(utils.estimatedSupply(getblockchaininfo.blocks));

		const result = {};
		for (const [currency, rate] of Object.entries(global.exchangeRates)) {
			result[currency] = supply.times(rate).toDP(2).toNumber();
		}

		res.json(result);

	} else {
		res.json(noRatesError);
	}

	next();
}));


module.exports = router;
