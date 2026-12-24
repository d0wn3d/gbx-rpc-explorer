"use strict";

const express = require('express');
const router = express.Router();
const asyncHandler = require("express-async-handler");

const utils = require('./../app/utils.js');
const coreApi = require("./../app/api/coreApi.js");





router.get("/formatCurrencyAmount/:amt", function(req, res, next) {
	res.locals.currencyValue = req.params.amt;

	res.render("includes/value-display");

	next();
});

router.get("/next-block", asyncHandler(async (req, res, next) => {
	try {
		res.locals.nextBlock = await coreApi.getNextBlockEstimate();

	} catch (err) {
		// the node gives no template while it is still syncing, or without peers
		utils.logError("nb7f6d5s4a", err);
	}

	res.render("snippets/index-next-block");
}));

router.get("/utxo-set", asyncHandler(async (req, res, next) => {
	const promises = [];

	promises.push(utils.timePromise("api/utxo-set", async () => {
		if (global.utxoSetSummary) {
			res.locals.utxoSetSummary = global.utxoSetSummary;

		} else {
			res.locals.utxoSetSummary = await coreApi.getUtxoSetSummary();
		}
	}));

	await utils.awaitPromises(promises);

	res.render("snippets/utxo-set");
}));

router.get("/timezone-refresh-toast", asyncHandler(async (req, res, next) => {
	res.render("snippets/tz-update-toast");
}));


router.get("/timestamp", asyncHandler(async (req, res, next) => {
	res.locals.timestamp = req.query.timestamp;
	res.locals.includeAgo = req.query.includeAgo ? (req.query.includeAgo == "true") : true;
	res.locals.formatString = req.query.formatString;

	res.render("snippets/timestamp");
}));




module.exports = router;
