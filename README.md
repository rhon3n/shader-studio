# Shader Studio

Client-side shader animation studio built with Next.js App Router. Uploaded media stays local in the browser.

## Local Development

```bash
npm run dev
```

Open `http://localhost:3000`.

## Tailscale Development

Run the dev server on all network interfaces:

```bash
npm run dev:tailscale
```

By default this listens on port `3002`. From another device on your tailnet, open:

```text
http://<tailscale-device-name>:3002
http://<device>.<tailnet>.ts.net:3002
http://<tailscale-ip>:3002
```

To use a different port:

```bash
PORT=3003 npm run dev:tailscale
```

Next.js dev cross-origin protection is configured for loopback, `100.*.*.*` Tailscale IPv4 addresses, and `*.ts.net` / `**.ts.net` MagicDNS names. If your tailnet uses another hostname pattern, add it before starting:

```bash
NEXT_ALLOWED_DEV_ORIGINS=studio.example.internal npm run dev:tailscale
```

For a production-style Tailscale server:

```bash
npm run build
npm run start:tailscale
```
