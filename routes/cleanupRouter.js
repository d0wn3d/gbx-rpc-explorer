"use strict";

const express = require('express');
const router = express.Router();
const asyncHandler = require("express-async-handler");

const utils = require('./../app/utils.js');
const config = require("./../app/config.js");



function logUrlError(req, type) {
	let userAgent = req.headers['user-agent'];

	utils.logError(`DoubleUrl`, null, {"type": "block/block", "userAgent":userAgent}, false);
}



router.get("/block/block/:blockHash", asyncHandler(async (req, res, next) => {
	logUrlError(req, "block/block");

	res.redirect(301, `${config.baseUrl}block/${req.params.blockHash}`);

	return;
}));

router.get("/block/address/:address", asyncHandler(async (req, res, next) => {
	logUrlError(req, "block/address");

	res.redirect(301, `${config.baseUrl}address/${req.params.address}`);

	return;
}));

router.get("/block/tx/:txid", asyncHandler(async (req, res, next) => {
	logUrlError(req, "block/tx");

	res.redirect(301, `${config.baseUrl}tx/${req.params.txid}`);

	return;
}));





router.get("/tx/tx/:transactionId", asyncHandler(async (req, res, next) => {
	logUrlError(req, "tx/tx");

	res.redirect(301, `${config.baseUrl}tx/${req.params.transactionId}`);

	return;
}));

router.get("/tx/block/:blockHash", asyncHandler(async (req, res, next) => {
	logUrlError(req, "block/tx");

	res.redirect(301, `${config.baseUrl}block/${req.params.blockHash}`);

	return;
}));






router.get("/block-height/address/:address", asyncHandler(async (req, res, next) => {
	logUrlError(req, "block-height/address");

	res.redirect(301, `${config.baseUrl}address/${req.params.address}`);

	return;
}));

router.get("/block-height/tx/:txid", asyncHandler(async (req, res, next) => {
	logUrlError(req, "block-height/tx");

	res.redirect(301, `${config.baseUrl}tx/${req.params.txid}`);

	return;
}));

router.get("/block-height/block-height/:blockHeight", asyncHandler(async (req, res, next) => {
	logUrlError(req, "block-height/block-height");

	res.redirect(301, `${config.baseUrl}block-height/${req.params.blockHeight}`);

	return;
}));



module.exports = router;
