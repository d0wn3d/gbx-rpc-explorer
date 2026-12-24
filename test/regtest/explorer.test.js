"use strict";

// Runs against the explorer and the node that regtest.sh starts.

const assert = require("node:assert");
const fs = require("node:fs");
const { before, describe, test } = require("node:test");

const gbx = require("../../app/coins/gbx.js");

const EXPLORER_URL = process.env.EXPLORER_URL;
const ids = JSON.parse(fs.readFileSync(process.env.CHAIN_IDS));

const rpc = async (method, ...params) => {
	const credentials = `${process.env.GOBYTE_RPC_USER}:${process.env.GOBYTE_RPC_PASSWORD}`;
	const response = await fetch(process.env.GOBYTE_RPC_URL, {
		method: "POST",
		headers: { "Authorization": "Basic " + Buffer.from(credentials).toString("base64") },
		body: JSON.stringify({ method: method, params: params })
	});
	const { result, error } = await response.json();
	assert.strictEqual(error, null, `${method}: ${JSON.stringify(error)}`);

	return result;
};

const get = (path, options) => fetch(EXPLORER_URL + path, options);
const getWithSession = async (path) => {
	const response = await get(path);
	const cookies = response.headers.getSetCookie().map(x => x.split(";")[0]);

	return { headers: { "Cookie": cookies.join("; ") }, html: await response.text() };
};
const getJson = async (path) => (await get(path)).json();

// what a visitor gets to read
const visibleText = (html) => html
	.replace(/<(script|style|pre)[\s\S]*?<\/\1>/g, " ")
	.replace(/<[^>]+>/g, " ")
	.replace(/\s+/g, " ");

const getPageText = async (path) => {
	const response = await get(path);
	const html = await response.text();
	const text = visibleText(html);

	assert.strictEqual(response.status, 200, path);
	assert.doesNotMatch(html, /class="[^"]*alert-danger/, `${path} reports an error`);
	assert.doesNotMatch(text, /\b(undefined|NaN)\b|\[object |Invalid date/, path);

	return text;
};

let height;
let tipHash;

before(async () => {
	height = await rpc("getblockcount");
	tipHash = await rpc("getbestblockhash");
});

describe("pages", () => {
	const pages = [
		"/", "/node-details", "/peers", "/blocks", "/blocks?sort=asc", "/mempool-summary", "/mempool-transactions", "/next-block",
		"/mining-summary", "/block-stats", "/block-analysis", "/difficulty-history", "/tx-stats", "/utxo-set", "/block-rewards",
		"/masternodes", "/governance", "/rpc-terminal", "/rpc-browser", "/rpc-browser?method=getblock", "/tools", "/about", "/changelog",
		"/user-settings", "/api/docs", "/api/changelog", "/block-height/0", "/block-height/1", "/block-height/1001",
		`/block/${ids.block}`, `/block-analysis/${ids.block}`, `/masternode/${ids.proRegTx}`, `/address/${ids.multisig}`,
		`/address/${ids.miner}`, `/address/${ids.miner}?sort=asc&limit=10&offset=20`
	];

	for (const path of pages) {
		test(path, () => getPageText(path));
	}

	for (const name in ids) {
		if (/^[0-9a-f]{64}$/.test(ids[name]) && name != "block") {
			test(`transaction: ${name}`, () => getPageText(`/tx/${ids[name]}`));
		}
	}

	test("special transactions show what they do", async () => {
		assert.match(await getPageText(`/tx/${ids.proRegTx}`), /Masternode Registration/);
		assert.match(await getPageText(`/tx/${ids.proUpServTx}`), /Masternode Service Update/);
		assert.match(await getPageText(`/tx/${ids.proUpRegTx}`), /Masternode Registrar Update/);
		assert.match(await getPageText(`/tx/${ids.proUpRevTx}`), /Masternode Revocation/);
	});

	test("the search finds blocks, transactions and addresses", async () => {
		const search = async (query) => {
			const { headers, html } = await getWithSession("/");
			const token = html.match(/name="_csrf" value="([^"]+)"/)[1];
			const response = await get("/search", {
				method: "POST",
				headers: headers,
				body: new URLSearchParams({ query: query, _csrf: token })
			});

			return new URL(response.url).pathname;
		};

		assert.strictEqual(await search("1037"), "/block-height/1037");
		assert.strictEqual(await search(ids.block), `/block/${ids.block}`);
		assert.strictEqual(await search(ids.payment), `/tx/${ids.payment}`);
		assert.strictEqual(await search(ids.receiver), `/address/${ids.receiver}`);
	});
});

describe("API", () => {
	test("the tip", async () => {
		assert.deepStrictEqual(await getJson("/api/blocks/tip"), { height: height, hash: tipHash });
	});

	test("block rewards are what the node says, at every height", async () => {
		for (let i = 1; i <= height; i++) {
			const { subsidy } = await rpc("getblockstats", i, ["subsidy"]);
			assert.strictEqual(gbx.blockRewardFunction(i, "regtest").times(100000000).toNumber(), subsidy, `height ${i}`);
		}
	});

	test("the supply is what the node counts", async () => {
		const { total_amount: amount } = await rpc("gettxoutsetinfo");
		const minted = gbx.mintedSupply(height, "regtest");

		// miners may claim less than they could, and OP_RETURN outputs are not counted, but both don't happen here
		assert.strictEqual(minted.toFixed(8), amount.toFixed(8));
	});

	test("masternodes", async () => {
		const count = await rpc("masternode", "count");
		const masternodes = await getJson("/api/masternodes");
		assert.strictEqual(masternodes.length, count.total);

		const masternode = await getJson(`/api/masternode/${ids.proRegTx}`);
		assert.strictEqual(masternode.proTxHash, ids.proRegTx);
	});

	test("an address with its transactions", async () => {
		const { txHistory } = await getJson(`/api/address/${ids.receiver}`);
		assert.ok(txHistory.txids.includes(ids.payment));
		assert.strictEqual(txHistory.balanceSat, 1250000000);
	});

	test("every example of the docs works", async () => {
		const html = await (await get("/api/docs")).text();
		const examples = [...html.matchAll(/href="\.?(\/api\/[^"]+)"/g)].map(x => x[1].replaceAll("&amp;", "&"));
		assert.ok(examples.length > 20);

		for (const path of examples) {
			const response = await get(path);
			assert.strictEqual(response.status, 200, path);

			// there are no exchange rates in this test
			if (!path.startsWith("/api/price")) {
				assert.doesNotMatch(await response.text(), /"success":\s*false/, path);
			}
		}
	});

	test("one request can't make the server derive any number of addresses", async () => {
		const html = await (await get("/api/docs")).text();
		const xpub = html.match(/\/api\/xyzpub\/addresses\/(tpub\w+)/)[1];
		assert.strictEqual((await getJson(`/api/xyzpub/addresses/${xpub}?limit=1000000000`)).length, 100);
	});
});

// The explorer runs with BTCEXP_DEMO=true, the setting of a public site, and with BTCEXP_RPC_ALLOWALL=true,
// which must not have an effect then.
describe("RPC access on a public site", () => {
	let headers;
	let csrfToken;

	before(async () => {
		const session = await getWithSession("/rpc-terminal");
		headers = session.headers;
		csrfToken = session.html.match(/name="csrf-token" content="([^"]+)"/)[1];
	});

	const terminal = async (command) => {
		const response = await get("/rpc-terminal", {
			method: "POST",
			headers: headers,
			body: new URLSearchParams({ cmd: command, _csrf: csrfToken })
		});

		return response.text();
	};

	const browser = async (method, ...args) => {
		const query = new URLSearchParams({ method: method, execute: "Execute", _csrf: csrfToken });
		args.forEach((arg, i) => query.append(`args[${i}]`, arg));

		return (await get(`/rpc-browser?${query}`, { headers: headers })).text();
	};

	test("read-only commands work", async () => {
		assert.strictEqual(await terminal("getblockcount"), String(height));
		assert.strictEqual(JSON.parse(await terminal("masternode count")).total, 2);
		assert.ok((await browser("getblockhash", "1")).includes(await rpc("getblockhash", 1)));
	});

	for (const command of ["stop", "getnewaddress", "getwalletinfo", "listunspent", "dumpprivkey " + ids.receiver,
		"sendtoaddress " + ids.receiver + " 1", "protx revoke " + ids.proRegTx, "bls generate", "setban 127.0.0.1 add",
		"invalidateblock " + ids.block, "spork SPORK_2_INSTANTSEND_ENABLED 0", "quorum info"]) {

		test(`"${command}" is refused`, async () => {
			assert.match(await terminal(command), /only read-only RPC commands/);

			const [ method, ...args ] = command.split(" ");
			assert.match(await browser(method, ...args), /only read-only RPC commands/);
		});
	}

	test("the node is still there and unchanged", async () => {
		assert.strictEqual(await rpc("getbestblockhash"), tipHash);
	});

	test("the admin pages are closed", async () => {
		for (const path of ["/admin/dashboard", "/admin/perf-log", "/admin/os-stats", "/admin/app-stats"]) {
			const response = await get(path);
			assert.strictEqual(response.status, 404, path);
		}
	});
});
