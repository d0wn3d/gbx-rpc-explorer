"use strict";

// Address balances and histories come from the address index of the node itself
// (addressindex=1), so no third party gets to see which addresses are looked up.

const Decimal = require("decimal.js");

const rpcApi = require("./rpcApi.js");

const NO_INDEX_ERROR = "The node has no address index";

async function getAddressDetails(address, sort="desc", limit=10, offset=0) {
	const [ balance, confirmedTxids, mempoolDeltas ] = await Promise.all([
		rpcApi.getAddressBalance(address),
		rpcApi.getAddressTxids(address),
		rpcApi.getAddressMempool(address)
	]);

	if (!balance || !confirmedTxids) {
		return { addressDetails: null, errors: [ NO_INDEX_ERROR ] };
	}

	const unconfirmedDeltas = mempoolDeltas || [];
	const unconfirmedTxids = [ ...new Set(unconfirmedDeltas.map(delta => delta.txid)) ];

	// the node returns the confirmed ones from the oldest to the newest
	const txids = [ ...confirmedTxids, ...unconfirmedTxids ];
	if (sort == "desc") {
		txids.reverse();
	}

	const received = new Decimal(balance.received);

	return {
		addressDetails: {
			balanceSat: balance.balance,
			totalReceivedSat: balance.received,
			totalSentSat: received.minus(balance.balance).toNumber(),
			unconfirmedBalanceSat: unconfirmedDeltas.reduce((sum, delta) => sum + delta.satoshis, 0),
			txCount: txids.length,
			txids: txids.slice(offset, offset + limit)
		},
		errors: null
	};
}

module.exports = {
	NO_INDEX_ERROR: NO_INDEX_ERROR,
	getAddressDetails: getAddressDetails
};
