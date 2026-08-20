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

## Exporting

- PNG and WebP export the current frame; GIF and WebM export animation.
- WebM produces a seamless loop whose frame plan excludes the duplicated endpoint. `Loop seconds` sets the loop duration, and animated formats expose 24, 30, or 60 fps controls.
- WebM prefers WebCodecs and falls back to `MediaRecorder`. Browser WebM codec and canvas-recording support varies; unsupported browsers show an explicit status instead of downloading an invalid file. MP4 is not a reliable browser-native target and is not offered.
- `shader-studio.json` is a versioned project document containing canvas, media metadata, export settings, and typed layer parameters. Browser-session object URLs and unsupported non-finite numeric values are omitted; uploaded media bytes are not embedded.
- The output dimension lock captures the currently displayed width-to-height ratio. While locked, changing either dimension updates the other proportionally; unlocking allows independent width and height edits, and relocking captures the new ratio.
