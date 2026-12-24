"use strict";

const Decimal = require("decimal.js");

const SATS_PER_GBX = 100000000;

// Reward rules, copied from chainparams.cpp and GetBlockSubsidy() of GoByte Core.
const rewardParamsByNetwork = {
	"main": { reductionInterval: 210240, budgetStartBlock: 158560, superblockStartBlock: 162592, superblockCycle: 17280 },
	"test": { reductionInterval: 210240, budgetStartBlock: 4100, superblockStartBlock: 4200, superblockCycle: 24 },
	"regtest": { reductionInterval: 150, budgetStartBlock: 1000, superblockStartBlock: 1500, superblockCycle: 10 }
};

const GENESIS_REWARD_SATS = 50 * SATS_PER_GBX; // unspendable
const PREMINE_SATS = 850000 * SATS_PER_GBX; // block 1
const INITIAL_SUBSIDY_SATS = 15 * SATS_PER_GBX;

const rewardParams = (chain) => (rewardParamsByNetwork[chain] || rewardParamsByNetwork["main"]);

// How many times the subsidy has been cut by 1/12 at this height. The node derives
// it from the height of the previous block, so the first cut applies to block 210,241.
const rewardReductionCount = (blockHeight, chain) => {
	return Math.floor(Math.max(blockHeight - 1, 0) / rewardParams(chain).reductionInterval);
};

// The subsidy before the budget share is taken off. All amounts are integers below 2^53,
// and the node uses integer division, so no rounding error can build up here.
const baseSubsidySats = (reductionCount) => {
	let subsidy = INITIAL_SUBSIDY_SATS;
	for (let i = 0; i < reductionCount; i++) {
		subsidy -= Math.floor(subsidy / 12);
	}

	return subsidy;
};

// The budget keeps 10% of the subsidy. It is not created with the block, but paid out
// by the superblocks, up to what the approved proposals ask for.
const budgetShareSats = (blockHeight, subsidySats, chain) => {
	return (blockHeight - 1 > rewardParams(chain).budgetStartBlock) ? Math.floor(subsidySats / 10) : 0;
};

const blockSubsidySats = (blockHeight, chain) => {
	if (blockHeight == 0) {
		return GENESIS_REWARD_SATS;
	}

	if (blockHeight == 1) {
		return PREMINE_SATS;
	}

	const subsidy = baseSubsidySats(rewardReductionCount(blockHeight, chain));

	return subsidy - budgetShareSats(blockHeight, subsidy, chain);
};

// Coins created up to and including this block, without the budget payouts (which only
// the coinbase transactions of the superblocks tell) and without the genesis output.
const mintedSats = (blockHeight, chain) => {
	if (blockHeight < 1) {
		return 0;
	}

	const { reductionInterval, budgetStartBlock } = rewardParams(chain);

	let total = PREMINE_SATS;
	let height = 2;
	while (height <= blockHeight) {
		// the subsidy is the same up to the next reduction or the start of the budget
		let lastHeight = (rewardReductionCount(height, chain) + 1) * reductionInterval;
		if (height <= budgetStartBlock + 1) {
			lastHeight = Math.min(lastHeight, budgetStartBlock + 1);
		}
		lastHeight = Math.min(lastHeight, blockHeight);

		total += (lastHeight - height + 1) * blockSubsidySats(height, chain);
		height = lastHeight + 1;
	}

	return total;
};

// All coins that can ever exist if every budget is paid out in full. The rounding of the node
// leaves a reward of 11 satoshis at the very end, after more than 200 years. That tail is left out.
const maxSupplySats = (chain) => {
	const { reductionInterval } = rewardParams(chain);

	// block 1 pays the premine instead of the normal subsidy
	let total = PREMINE_SATS - INITIAL_SUBSIDY_SATS;
	let subsidy = INITIAL_SUBSIDY_SATS;
	while (Math.floor(subsidy / 12) > 0) {
		total += reductionInterval * subsidy;
		subsidy -= Math.floor(subsidy / 12);
	}

	return total;
};

const satsToGbx = (sats) => new Decimal(sats).dividedBy(SATS_PER_GBX);

const currencyUnits = [
	{
		type:"native",
		name:"GBX",
		multiplier:1,
		default:true,
		values:["", "gbx", "GBX"],
		decimalPlaces:8
	},
	{
		type:"native",
		name:"sat",
		multiplier:SATS_PER_GBX,
		values:["sat", "satoshi"],
		decimalPlaces:0
	}
];

// Every GoByte network has the same genesis coinbase transaction. The node can't look it up by its id.
const genesisCoinbaseTransactionId = "dc9a719dc1bcda39107ea55424f00cab512170a1cb69efa08531f483f2399f21";
const genesisCoinbaseTransaction = (blockHash, time, address) => ({
	"txid": genesisCoinbaseTransactionId,
	"version": 1,
	"type": 0,
	"size": 193,
	"locktime": 0,
	"vin": [
		{
			"coinbase": "04ffff001d01043a5468652053746172204d616c61797369612031377468204e6f76656d626572203230313720476f427974652047656e65736973205265626f726e",
			"sequence": 4294967295
		}
	],
	"vout": [
		{
			"value": 50,
			"valueSat": GENESIS_REWARD_SATS,
			"n": 0,
			"scriptPubKey": {
				"asm": "043e5a5fbfbb2caa5f4b7c8fd24d890d6c244de254d579b5ba629f64c1b48275f59e0e1c834a60f6ffb4aaa022aaa4866434ca729a12465f80618fb2070045cb16 OP_CHECKSIG",
				"hex": "41043e5a5fbfbb2caa5f4b7c8fd24d890d6c244de254d579b5ba629f64c1b48275f59e0e1c834a60f6ffb4aaa022aaa4866434ca729a12465f80618fb2070045cb16ac",
				"reqSigs": 1,
				"type": "pubkey",
				"addresses": [ address ]
			}
		}
	],
	"hex": "01000000010000000000000000000000000000000000000000000000000000000000000000ffffffff4204ffff001d01043a5468652053746172204d616c61797369612031377468204e6f76656d626572203230313720476f427974652047656e65736973205265626f726effffffff0100f2052a010000004341043e5a5fbfbb2caa5f4b7c8fd24d890d6c244de254d579b5ba629f64c1b48275f59e0e1c834a60f6ffb4aaa022aaa4866434ca729a12465f80618fb2070045cb16ac00000000",
	"blockhash": blockHash,
	"time": time,
	"blocktime": time
});

const genesisBlockHashesByNetwork = {
	"main":	"0000033b01055cf8df90b01a14734cae92f7039b9b0e48887b4e33a469d7bc07",
	"test":	"00000b103faa9ba192192fa8905fc5b8a11bf79026fa089f8c0742cb79559b56",
	"regtest": "00000dbc9aa1686b4dfb177300185c6a3e0b13d1d4d346c5bccdd19fdf9ebc5a"
};

const testnetPrefixes = {
	pubKeyHash: 112,
	scriptHash: 20,
	wif: 240,
	bip32: { public: 0x043587cf, private: 0x04358394 }
};

module.exports = {
	name:"GoByte",
	ticker:"GBX",
	logoUrlsByNetwork:{
		"main":"./img/network-mainnet/logo.svg",
		"test":"./img/network-testnet/logo.svg",
		"regtest":"./img/network-regtest/logo.svg"
	},
	coinIconUrlsByNetwork:{
		"main":"./img/network-mainnet/coin-icon.svg",
		"test":"./img/network-testnet/coin-icon.svg",
		"regtest":"./img/network-regtest/coin-icon.svg"
	},
	siteTitlesByNetwork: {
		"main":"GoByte Explorer",
		"test":"GoByte Testnet Explorer",
		"regtest":"GoByte Regtest Explorer"
	},

	// address and key prefixes, in the form that bitcoinjs-lib expects
	networkPrefixesByNetwork: {
		"main": {
			pubKeyHash: 38,
			scriptHash: 10,
			wif: 198,
			bip32: { public: 0x0488b21e, private: 0x0488ade4 }
		},
		"test": testnetPrefixes,
		"regtest": testnetPrefixes
	},
	// BIP32 test vector 1, for the examples in the API docs
	exampleXpubByNetwork: {
		"main": "xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8",
		"test": "tpubD6NzVbkrYhZ4XgiXtGrdW5XDAPFCL9h7we1vwNCpn8tGbBcgfVYjXyhWo4E1xkh56hjod1RhGjxbaTLV3X4FyWuejifB9jusQ46QzG87VKp",
		"regtest": "tpubD6NzVbkrYhZ4XgiXtGrdW5XDAPFCL9h7we1vwNCpn8tGbBcgfVYjXyhWo4E1xkh56hjod1RhGjxbaTLV3X4FyWuejifB9jusQ46QzG87VKp"
	},
	bip44CoinTypeByNetwork: { "main": 176, "test": 1, "regtest": 1 },

	maxBlockSizeByNetwork: { "main": 2000000, "test": 2000000, "regtest": 1000000 },
	targetBlockTimeSeconds: 150,
	targetBlockTimeMinutes: 2.5,
	blocksPerDay: 576,
	baseCurrencyUnit:currencyUnits[1],
	defaultCurrencyUnit:currencyUnits[0],

	genesisBlockHashesByNetwork: genesisBlockHashesByNetwork,
	genesisCoinbaseTransactionIdsByNetwork: {
		"main":	genesisCoinbaseTransactionId,
		"test":	genesisCoinbaseTransactionId,
		"regtest": genesisCoinbaseTransactionId
	},
	genesisCoinbaseTransactionsByNetwork: {
		"main": genesisCoinbaseTransaction(genesisBlockHashesByNetwork["main"], 1510848000, "GgezBbQkoQJs5eCLBj9uDyzU1U5PWwVHPD"),
		"test": genesisCoinbaseTransaction(genesisBlockHashesByNetwork["test"], 1774483200, "nTfd3dU5LkbhbiWjzmoV7G8gao9C5cowCV"),
		"regtest": genesisCoinbaseTransaction(genesisBlockHashesByNetwork["regtest"], 1510727100, "nTfd3dU5LkbhbiWjzmoV7G8gao9C5cowCV")
	},

	exchangeRateData:{
		jsonUrl:"https://api.coingecko.com/api/v3/simple/price?ids=gobyte&vs_currencies=usd,eur,gbp&include_last_updated_at=true",
		responseBodySelectorFunction:function(responseBody) {
			const prices = responseBody && responseBody.gobyte;

			// CoinGecko keeps on serving the last known price when no exchange reports one any more
			const maxAgeSeconds = 24 * 60 * 60;
			if (!prices || !(prices.last_updated_at > Date.now() / 1000 - maxAgeSeconds)) {
				return null;
			}

			const exchangeRates = {};
			["usd", "eur", "gbp"].forEach((currency) => {
				if (prices[currency] > 0) {
					exchangeRates[currency] = prices[currency];
				}
			});

			return Object.keys(exchangeRates).length > 0 ? exchangeRates : null;
		}
	},

	// miner and masternode share of the block reward, in GBX
	blockRewardFunction: (blockHeight, chain) => satsToGbx(blockSubsidySats(blockHeight, chain)),

	// the part of this block's subsidy that is set aside for the budget, in GBX
	budgetShareFunction: (blockHeight, chain) => {
		if (blockHeight < 2) {
			return new Decimal(0);
		}

		return satsToGbx(budgetShareSats(blockHeight, baseSubsidySats(rewardReductionCount(blockHeight, chain)), chain));
	},

	// a superblock's coinbase transaction also pays the approved budget proposals
	isSuperblock: (blockHeight, chain) => {
		const { superblockStartBlock, superblockCycle } = rewardParams(chain);

		return blockHeight >= superblockStartBlock && blockHeight % superblockCycle == 0;
	},

	rewardReductionCount: rewardReductionCount,

	// first block of the next lower subsidy
	nextRewardReductionHeight: (blockHeight, chain) => {
		return (rewardReductionCount(blockHeight, chain) + 1) * rewardParams(chain).reductionInterval + 1;
	},
	rewardReductionInterval: (chain) => rewardParams(chain).reductionInterval,

	maxSupplyByNetwork: {
		"main": satsToGbx(maxSupplySats("main")),
		"test": satsToGbx(maxSupplySats("test")),
		"regtest": satsToGbx(maxSupplySats("regtest"))
	},

	// in GBX, without the budget payouts
	mintedSupply: (blockHeight, chain) => satsToGbx(mintedSats(blockHeight, chain))
};
