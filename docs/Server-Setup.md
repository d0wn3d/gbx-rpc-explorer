# Running a public explorer

An example for Ubuntu or Debian: the explorer runs as a systemd service of its own user, and nginx serves it with HTTPS. Replace `explorer.example.com` with your domain.


## The node

See the [README](../README.md#prerequisites) for the settings of GoByte Core. Its RPC port must not be reachable from outside: keep `rpcbind` and `rpcallowip` at their defaults when both run on the same machine.

Give the explorer an RPC user of its own. `share/rpcauth/rpcauth.py` in the GoByte Core sources creates the `rpcauth=` line for `gobyte.conf` and the password that belongs to it.


## The explorer

Install Node.js 22, nginx and certbot, then:

```bash
sudo useradd --system --create-home --home-dir /opt/gbx-rpc-explorer --shell /usr/sbin/nologin explorer
sudo -u explorer git clone https://github.com/d0wn3d/gbx-rpc-explorer /opt/gbx-rpc-explorer/app
cd /opt/gbx-rpc-explorer/app
sudo -u explorer npm ci --omit=dev
```

Write the settings to `/etc/gbx-rpc-explorer/.env`. The file holds a password, so only the explorer may read it:

```bash
sudo mkdir -p /etc/gbx-rpc-explorer
sudo install -o explorer -m 600 /dev/null /etc/gbx-rpc-explorer/.env
sudoedit /etc/gbx-rpc-explorer/.env
```

```
BTCEXP_BITCOIND_USER=explorer
BTCEXP_BITCOIND_PASS=the-password-from-rpcauth.py
BTCEXP_DEMO=true
BTCEXP_SECURE_SITE=true
BTCEXP_SLOW_DEVICE_MODE=false
```

`BTCEXP_SECURE_SITE=true` also makes the explorer read the visitor's address from the proxy. Without it, the rate limit counts all visitors as one.

Create `/etc/systemd/system/gbx-rpc-explorer.service`:

```ini
[Unit]
Description=GBX RPC Explorer
After=network-online.target
Wants=network-online.target

[Service]
User=explorer
WorkingDirectory=/opt/gbx-rpc-explorer/app
ExecStart=/usr/bin/node bin/www
Restart=on-failure
RestartSec=10
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now gbx-rpc-explorer
journalctl -u gbx-rpc-explorer -f
```


## nginx

Create `/etc/nginx/sites-available/explorer.example.com`, link it into `sites-enabled`, and reload nginx:

```nginx
server {
	listen 80;
	listen [::]:80;
	server_name explorer.example.com;

	location / {
		proxy_pass http://127.0.0.1:3002;
		proxy_http_version 1.1;
		proxy_set_header Host $host;
		proxy_set_header X-Forwarded-For $remote_addr;
		proxy_set_header X-Forwarded-Proto $scheme;
	}
}
```

Then get a certificate. certbot adds the HTTPS part to this file:

```bash
sudo certbot --nginx -d explorer.example.com
```

If the site is behind Cloudflare or another CDN, set up nginx's `real_ip` module for it. Otherwise the rate limit counts all visitors who come through the same CDN server as one.


## Updates

```bash
cd /opt/gbx-rpc-explorer/app
sudo -u explorer git pull
sudo -u explorer npm ci --omit=dev
sudo systemctl restart gbx-rpc-explorer
```
