# GBX RPC Explorer

A self-hosted explorer for the [GoByte](https://github.com/gobytecoin/gobyte) blockchain, driven by RPC calls to your own GoByte Core node. It needs no database of its own.

It is a port of [btc-rpc-explorer](https://github.com/janoside/btc-rpc-explorer) 3.5.1 by [janoside](https://github.com/janoside).

![homepage](./public/img/screenshots/homepage.png)


# Supported nodes

| GoByte Core | |
| --- | --- |
| 0.16.2.2 | tested |
| 0.17.x | tested with 0.17.0.3 |

The explorer knows mainnet, testnet and regtest, and finds out from the node which one it is on. The automated tests run on regtest chains.


# Features

* Network summary with hashrate, masternodes, coins in circulation, and the next reward reduction
* Blocks, transactions and addresses, with InstantSend and ChainLocks status
* Special transactions: masternode registrations, updates and revocations, coinbase payloads, and quorum commitments
* Masternode list with status, PoSe penalty and last payment
* Governance: budget proposals with their votes, and the next superblock
* Block rewards: how a block's reward is split, and when it goes down next
* Mempool summary, with fee, size and age breakdowns, and a prediction of the next block
* Analysis of mining, difficulty, block and transaction statistics
* JSON REST API, documented at `/api/docs`
* Browser and terminal for read-only RPC commands


# Getting started

## Prerequisites

1. GoByte Core with these settings in `gobyte.conf`:

   ```
   server=1
   addressindex=1
   spentindex=1
   disablewallet=1
   ```

   * `addressindex` gives the balance and the transactions of an address, `spentindex` tells where an output was spent. Everything else works without them. When you add them to a node that has already synced, start it once with `-reindex`.
   * `txindex=1` is GoByte Core's default. Leave it on, since otherwise most transactions can't be looked up. For the same reason the node shouldn't be pruned.
   * The explorer never uses the wallet, so don't keep one on its node.

2. Node.js 20.14 or later (22 recommended).


## Install and run

```bash
git clone https://github.com/d0wn3d/gbx-rpc-explorer
cd gbx-rpc-explorer
npm ci --omit=dev
npm start
```

With a mainnet node on the same machine, in the default data directory, that is all. The explorer is then at [http://127.0.0.1:3002/](http://127.0.0.1:3002/).


## Configuration

Set options as environment variables, or in one of these files:

1. `~/.config/gbx-rpc-explorer.env`
2. `/etc/gbx-rpc-explorer/.env`
3. `.env` in the working directory

[.env-sample](.env-sample) lists all options. Their names begin with `BTCEXP_`, as in btc-rpc-explorer, so that changes from there stay easy to merge.

Most options also exist as command line arguments, see `node bin/cli.js --help`. For example, for a regtest node:

```bash
node bin/cli.js --port 8080 --bitcoind-port 13564 --bitcoind-cookie ~/.gobytecore/regtest/.cookie
```


## Public sites

Set at least these options for an explorer that others can reach:

```
BTCEXP_DEMO=true                # read-only RPC pages for visitors, no admin pages, hides the node's address
BTCEXP_SECURE_SITE=true         # behind a reverse proxy with HTTPS
BTCEXP_SLOW_DEVICE_MODE=false   # UTXO set and 24 hour volume, needs a reasonably fast server
```

See [docs/Server-Setup.md](docs/Server-Setup.md) for a complete example.

### Which RPC commands visitors can run

The RPC browser and terminal are closed by default. They open to everybody with `BTCEXP_DEMO=true`, or to those who know the password with `BTCEXP_BASIC_AUTH_PASSWORD`.

Even then they only run the commands listed in [app/rpcAccess.js](app/rpcAccess.js). It is a list of what is allowed, so commands that a later GoByte Core version adds are refused until someone adds them. Nothing on it can change the node or touch a wallet or a key. `BTCEXP_RPC_ALLOWALL=true` lifts the limit for private explorers, and has no effect with `BTCEXP_DEMO=true`.


## Single sign-on

To use an SSO provider, leave `BTCEXP_BASIC_AUTH_PASSWORD` unset and let `BTCEXP_SSO_TOKEN_FILE` point to a file that the explorer can write. The provider reads the token from this file and passes it in the URL parameter `token`. The token changes with each login. `BTCEXP_SSO_LOGIN_REDIRECT_URL` sends visitors to the provider's login page.


## Docker

```bash
docker build -t gbx-rpc-explorer .
docker run -p 127.0.0.1:3002:3002 -e BTCEXP_HOST=0.0.0.0 -e BTCEXP_BITCOIND_URI=gobyte://user:password@node-address:12454 gbx-rpc-explorer
```

or with [docker-compose.yml](docker-compose.yml).


# Development

```bash
npm ci
npm run lint
npm test
```

`npm run test:regtest` tests all pages, the API and the RPC limits against a real node. It builds a small regtest chain with masternodes and transactions, and needs the path of a `gobyted` binary and the Python module [gobyte_hash](https://github.com/d0wn3d/gobyte_hash):

```bash
GOBYTED=/path/to/gobyted npm run test:regtest
```

After changes to `public/scss` or `public/js`, run `npm run css`, which also updates the integrity hashes.


# Changes

See [CHANGELOG.md](CHANGELOG.md) and, for the API, [CHANGELOG-API.md](CHANGELOG-API.md).


# License

[MIT](LICENSE), like btc-rpc-explorer.
