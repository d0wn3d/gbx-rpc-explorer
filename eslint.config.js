"use strict";

const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
	js.configs.recommended,
	{
		files: [ "**/*.js" ],
		languageOptions: {
			ecmaVersion: "latest",
			sourceType: "commonjs",
			globals: {
				...globals.node,

				// set on "global" at startup, see app.js, app/currencies.js
				coinConfig: "readonly",
				networkVolume: "readonly",
				SATS_PER_GBX: "readonly"
			}
		},
		rules: {
			"no-unused-vars": [ "error", { args: "none", caughtErrors: "none" } ],

			// patterns that btc-rpc-explorer uses throughout
			"no-async-promise-executor": "off",
			"no-prototype-builtins": "off"
		}
	}
];
