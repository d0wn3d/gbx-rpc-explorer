#!/usr/bin/env node

var debug = require("debug");
var debugLog = debug("btcexp:config");

// to debug arg settings, enable the below line:
//debug.enable("btcexp:*");

const args = require('meow')(`
	Usage
	  $ gbx-rpc-explorer [options]

	Options
	  -p, --port <port>			  port to bind http server [default: 3002]
	  -i, --host <host>			  host to bind http server [default: 127.0.0.1]
	  -a, --basic-auth-password <..> protect web interface with a password [default: no password]

	  -b, --bitcoind-uri <uri>	   connection URI for gobyted rpc (overrides the options below)
	  -H, --bitcoind-host <host>	 hostname for gobyted rpc [default: 127.0.0.1]
	  -P, --bitcoind-port <port>	 port for gobyted rpc [default: 12454]
	  -c, --bitcoind-cookie <path>   path to gobyted cookie file [default: ~/.gobytecore/.cookie]
	  -u, --bitcoind-user <user>	 username for gobyted rpc [default: none]
	  -w, --bitcoind-pass <pass>	 password for gobyted rpc [default: none]

	  --rpc-allowall				 allow all rpc commands, not only the read-only ones [default: false]
	  --cookie-secret <secret>	   secret key for signed cookie hmac generation [default: hmac derive from gobyted pass]
	  --demo						 settings for a public site: read-only rpc pages, no admin pages [default: disabled]
	  --no-rates					 disable fetching of currency exchange rates [default: enabled]
	  --slow-device-mode			 disable performance-intensive tasks (e.g. UTXO set fetching) [default: enabled]
	  --privacy-mode				 enable privacyMode to disable external data requests [default: disabled]
	  --max-mem <bytes>			  value for max_old_space_size [default: 1024 (1 GB)]

	  --ganalytics-tracking <tid>	tracking id for google analytics [default: disabled]
	  --sentry-url <sentry-url>	  sentry url [default: disabled]

	  -e, --node-env <env>		   nodejs environment mode [default: production]
	  -h, --help					 output usage information
	  -v, --version				  output version number

	Examples
	  $ gbx-rpc-explorer --port 8080 --bitcoind-port 13564 --bitcoind-cookie ~/.gobytecore/regtest/.cookie
	  $ gbx-rpc-explorer -p 8080 -P 13564 -c ~/.gobytecore/regtest/.cookie

	Or using connection URIs
	  $ gbx-rpc-explorer -b gobyte://bob:myPassword@127.0.0.1:13564/
	  $ gbx-rpc-explorer -b gobyte://127.0.0.1:13564/?cookie=$HOME/.gobytecore/regtest/.cookie

	All options may also be specified as environment variables
	  $ BTCEXP_PORT=8080 BTCEXP_BITCOIND_PORT=13564 BTCEXP_BITCOIND_COOKIE=~/.gobytecore/regtest/.cookie gbx-rpc-explorer


`, {
		flags: {
			port: {alias:'p'},
			host: {alias:'i'},
			basicAuthPassword: {alias:'a'},
			bitcoindUri: {alias:'b'},
			bitcoindHost: {alias:'H'},
			bitcoindPort: {alias:'P'},
			bitcoindCookie: {alias:'c'},
			bitcoindUser: {alias:'u'},
			bitcoindPass: {alias:'w'},
			demo: {},
			rpcAllowall: {},
			nodeEnv: {alias:'e', default:'production'},
			privacyMode: {},
			slowDeviceMode: {}
		}
	}
).flags;

const envify = k => k.replace(/([A-Z])/g, '_$1').toUpperCase();

Object.keys(args).filter(k => k.length > 1).forEach(k => {
	if (args[k] === false) {
		debugLog(`Config(arg): BTCEXP_NO_${envify(k)}=true`);

		process.env[`BTCEXP_NO_${envify(k)}`] = true;

	} else {
		debugLog(`Config(arg): BTCEXP_${envify(k)}=${args[k]}`);

		process.env[`BTCEXP_${envify(k)}`] = args[k];
	}
});

require('./www');
