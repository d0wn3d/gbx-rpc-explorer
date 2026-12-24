"use strict";

const config = require("./../config.js");
const coins = require("../coins.js");
const utils = require("../utils.js");

const coinConfig = coins[config.coin];

const addressApi = require("./addressApi.js");

// Deriving addresses blocks the event loop, so one request can't ask for any number of them
const MAX_ADDRESSES_PER_REQUEST = 100;


// GoByte wallets derive P2PKH addresses only, so there is just one kind of extended public key per network
const extendedPubkeyRegex = () => (global.activeBlockchain == "main" ? /^xpub[a-zA-Z0-9]+$/ : /^tpub[a-zA-Z0-9]+$/);

function isExtendedPubkey(str) {
	return extendedPubkeyRegex().test(str);
}

function getKeyDetails(extendedPubkey) {
	return {
		keyType: extendedPubkey.substring(0, 4),
		outputType: "P2PKH",
		outputTypeDesc: "Pay to Public Key Hash",
		bip32Path: `m/44'/${coinConfig.bip44CoinTypeByNetwork[global.activeBlockchain]}'`
	};
}


// 0 is receive
// 1 is change
function getXpubAddresses(extendedPubkey, receiveOrChange=0, limit=20, offset=0) {
	return utils.bip32Addresses(extendedPubkey, receiveOrChange, Math.min(limit, MAX_ADDRESSES_PER_REQUEST), offset);
}


// gapLimit=20, default as per bip32
async function searchXpubTxids(extendedPubkey, gapLimit=20, addressLimit=-1) {
	// addressLimit == -1 means we get every address with a transaction and 20 addresses gap at the end. 	
	gapLimit = Math.min(gapLimit, MAX_ADDRESSES_PER_REQUEST);

	let sort = "desc";

	let txLimit = 20;
	let txOffset = 0;
	let addressCount = 0;
	let gapCounts = {"0": 0, "1": 0};
	let result = {
		usedAddresses: [],
		emptyAddresses: {
			receive: [],
			change: []
		}
	};

	while ((addressCount < addressLimit) || addressLimit == -1) {
		for (let receiveOrChange = 0; receiveOrChange <= 1; receiveOrChange++) {
			if (gapCounts[receiveOrChange] < gapLimit) {
				txOffset = 0;

				let address = getXpubAddresses(extendedPubkey, receiveOrChange, 1, addressCount)[0];
				let moreTx = true;

				while (moreTx) {
					let detailsResult = await addressApi.getAddressDetails(address, sort, txLimit, txOffset);
					if (!detailsResult.addressDetails) {
						throw new Error(detailsResult.errors[0]);
					}

					const txids = detailsResult.addressDetails.txids;
					if (txids.length > 0) {
						gapCounts[receiveOrChange] = 0;

						result.usedAddresses.push({
							addressIndex: addressCount,
							address: address,
							type: receiveOrChange == 0 ? "receive" : "change",
							txids: txids
						});

					} else if (txOffset == 0) {
						result.emptyAddresses[receiveOrChange == 0 ? "receive" : "change"].push(address);

						gapCounts[receiveOrChange]++;
					}

					moreTx = (txids.length == txLimit);
					txOffset += txLimit;
				}
			}
		}

		addressCount++;
		
		// gap of N (20) receive and change addresses found
		if (gapCounts[0] >= gapLimit && gapCounts[1] >= gapLimit) {
			break;
		}
	}
	

	return result;
}


module.exports = {
	isExtendedPubkey: isExtendedPubkey,
	getKeyDetails: getKeyDetails,
	getXpubAddresses: getXpubAddresses,
	searchXpubTxids: searchXpubTxids
};

