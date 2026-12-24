"use strict";

// Expected values were taken from getblockstats and getsuperblockbudget of GoByte Core, and from
// GetBlockSubsidy() for the heights that a test chain can't reach.

const assert = require("node:assert");
const { test } = require("node:test");

const gbx = require("../../app/coins/gbx.js");

const reward = (height, chain) => gbx.blockRewardFunction(height, chain).toFixed(8);

test("the first blocks", () => {
	assert.strictEqual(reward(0, "main"), "50.00000000");
	assert.strictEqual(reward(1, "main"), "850000.00000000");
	assert.strictEqual(reward(2, "main"), "15.00000000");
});

test("the budget takes 10% from the block after its start", () => {
	assert.strictEqual(reward(158561, "main"), "15.00000000");
	assert.strictEqual(reward(158562, "main"), "13.50000000");
	assert.strictEqual(gbx.budgetShareFunction(158561, "main").toFixed(8), "0.00000000");
	assert.strictEqual(gbx.budgetShareFunction(158562, "main").toFixed(8), "1.50000000");
});

test("the subsidy goes down by 1/12 after every 210,240 blocks", () => {
	assert.strictEqual(reward(210240, "main"), "13.50000000");
	assert.strictEqual(reward(210241, "main"), "12.37500000");
	assert.strictEqual(gbx.nextRewardReductionHeight(210240, "main"), 210241);
	assert.strictEqual(gbx.nextRewardReductionHeight(210241, "main"), 420481);
});

test("regtest has its own schedule", () => {
	assert.strictEqual(reward(150, "regtest"), "15.00000000");
	assert.strictEqual(reward(151, "regtest"), "13.75000000");
	assert.strictEqual(reward(1050, "regtest"), "8.00944464");
	assert.strictEqual(gbx.budgetShareFunction(1050, "regtest").toFixed(8), "0.88993829");
});

test("the minted supply is the sum of all block rewards", () => {
	for (const chain of ["main", "test", "regtest"]) {
		let sum = gbx.blockRewardFunction(0, chain).times(0);
		for (let height = 1; height <= 5000; height++) {
			sum = sum.plus(gbx.blockRewardFunction(height, chain));
			if (height % 97 == 0 || height == 1 || height == 5000) {
				assert.strictEqual(gbx.mintedSupply(height, chain).toFixed(8), sum.toFixed(8), `${chain} ${height}`);
			}
		}
	}
});

test("the minted supply stays below the maximum", () => {
	assert.strictEqual(gbx.maxSupplyByNetwork["main"].toFixed(0), "38693187");
	assert.ok(gbx.mintedSupply(50000000, "main").lessThan(gbx.maxSupplyByNetwork["main"]));
});

test("superblocks", () => {
	assert.strictEqual(gbx.isSuperblock(162592, "main"), false);
	assert.strictEqual(gbx.isSuperblock(172800, "main"), true);
	assert.strictEqual(gbx.isSuperblock(155520, "main"), false);
	assert.strictEqual(gbx.isSuperblock(1500, "regtest"), true);
});
