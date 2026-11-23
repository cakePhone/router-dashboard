# Router Dashboard

A fast, server-rendered dashboard for the **Mercusys MB115-4G** router.

The stock web UI is slow, clunky and runs entirely on the router's tiny CPU. This
project moves all router work to a local SvelteKit server: the browser receives
normalized HTML and JSON, while the server handles login, encryption, session
management and polling. The router's UI never loads in your browser.

## Features

- **SSR dashboard** with connection, LTE, data usage, Wi-Fi, clients, SMS and system health.
- **Network page** with WAN/LAN details, topology, Wi-Fi toggles, client search and DHCP leases.
- **SMS page** with inbox, unread filter, search, send, mark read, delete and a USSD console.
- **Settings page** with safe Wi-Fi toggles, reboot, session reset, health checks and read-only router details.
- **Live updates** over Server-Sent Events, with the initial render fully server-side.
- **Demo mode** with realistic mock data for development and UI work.
- **Apple-inspired liquid glass** powered by [liquidGL](https://liquidgl.naughtyduk.com) on the navigation and panels, with a CSS glass fallback and automatic opt-out on narrow screens or reduced motion.
- **Daily Unsplash background** with per-day caching, photographer attribution and a static gradient fallback.
- **Typed router client** with a serialized request queue, cookie jar, re-login and a wrong-password cooldown.

## Stack

| Layer                     | Choice                                           |
| ------------------------- | ------------------------------------------------ |
| Framework                 | SvelteKit 3.4 with Svelte 5 runes                |
| Toolchain                 | Vite+ 1.7 (`vp`)                                 |
| Package manager / runtime | Bun 1.4                                          |
| Server adapter            | `@sveltejs/adapter-node`                         |
| Tests                     | Vitest 5 via `vite-plus/test`                    |
| Icons                     | `lucide-svelte`                                  |
| Glass effect              | liquidGL v3.0.0, vendored under `static/vendor/` |
| Design language           | Apple HIG inspired, SF system font stack         |

The dev server, type check, tests and production build all run under Bun. No
system Node installation is required.

## Quick start

```bash
bun install
bun run dev
```

Open `http://127.0.0.1:5173`.

For a production build:

```bash
bun run build
bun run start
```

The production server binds to `BIND_HOST` (default `127.0.0.1`) and `PORT`
(default `3000`). For remote access, use Tailscale Serve as described in
[Tailnet access](#tailnet-access).

### Configuration

The server reads `.env.local` and `.env` from the project root.

```dotenv
ROUTER_HOST=https://192.168.1.1
ROUTER_USER=admin
ROUTER_PASSWORD="your-local-admin-password"
BIND_HOST=127.0.0.1
PORT=3000

# Optional
# ROUTER_MOCK=1
# ROUTER_VERIFY_TLS=1
# ROUTER_TIMEOUT_MS=15000
# ROUTER_SESSION_TTL_MS=120000
# ROUTER_SNAPSHOT_TTL_MS=2500
# UNSPLASH_ACCESS_KEY=your-unsplash-access-key
# UNSPLASH_QUERY=abstract
```

`ROUTER_PASSWORD` is parsed from the raw line, not through a dotenv parser. Only
matching outer quotes are stripped, so inner quotes, backslashes and `#`
characters survive. This matters because the router password may contain those
characters and dotenv-style parsers truncate at the first inner quote.

### Demo mode

Set `ROUTER_MOCK=1` in `.env.local` or in the environment to start with
realistic demo data. Demo actions mutate in-memory state and the Settings page
can reset it.

To go live, remove `ROUTER_MOCK` or set it to `0`, then set the correct
`ROUTER_PASSWORD`. Live login is verified against firmware 1.10.0. See
`docs/router-api.md` for the protocol details.

### Daily background

Set `UNSPLASH_ACCESS_KEY` in `.env` or `.env.local` to show one Unsplash
landscape photo per UTC day. The server fetches the photo once, caches it for the
day, and the browser loads it from Unsplash's CDN. The photographer and Unsplash
are credited in the bottom-right corner.

Create an Unsplash developer app at https://unsplash.com/developers and copy the
Access Key. The key stays server-side and is never sent to the browser.
`UNSPLASH_QUERY` defaults to `abstract`; change it to steer the selection.

Without a key, or when the API is unavailable, the dashboard uses a static
gradient. The photo is hotlinked, so the browser needs access to
`images.unsplash.com`; tailnet clients need internet access for the photo. In
Docker, add the key to the `.env` secret and restart the container so the
entrypoint copies the updated file:

```bash
docker compose restart dashboard
```

## Docker Compose

The compose file builds a production image and runs the same SSR server. Docker
Engine with Compose v2 is the only requirement.

```bash
# 1. Create the env file used as the container secret.
cp .env.example .env
# edit ROUTER_PASSWORD

# 2. Run with demo data.
ROUTER_MOCK=1 docker compose up -d --build

# Or run against the live router.
docker compose up -d --build
```

Open `http://127.0.0.1:3000` for a local check. Useful commands:

```bash
docker compose ps
docker compose logs -f dashboard
docker compose down
```

The first build compiles the SvelteKit app and installs the full runtime
dependency set, so the image is roughly 700 MB. Later builds reuse the layer
cache.

### How the env secret works

Compose mounts `./.env` as the `router_env` secret at
`/run/secrets/router_env`. The container entrypoint starts as root just long
enough to copy that file to `/app/.env` with mode `0400`, owned by the
unprivileged `bun` user, then uses `setpriv` to drop to `bun` before starting
the server. The host file can therefore be owned by any uid and mode `0600`;
Docker Compose bind-mounts secrets without changing ownership.

The app reads `ROUTER_PASSWORD` from the raw file, not through a dotenv parser,
so inner quotes, backslashes and `#` characters survive. `.env.local` is not
copied into the image; compose passes `ROUTER_MOCK` through the environment
instead.

### Network and security

- The container publishes port 3000 on `127.0.0.1` and on the host's tailnet
  address (`100.64.0.1`). The tailnet address is reachable only by devices in
  the tailnet, and the dashboard has no login of its own, so ACLs are the only
  access control. Change the mapping only if you trust every host on those
  networks. The tailnet address must match `tailscale ip -4`; if Tailscale
  re-registers the node, update the mapping.
- The container uses the default bridge network, which can reach
  `192.168.1.1` through the host. If your Docker setup cannot route to the LAN,
  use `network_mode: host` (Linux only) and remove the `ports` mapping.
- `GET /api/ping` backs the healthcheck. It never contacts the router, so a
  router outage does not mark the container unhealthy.
- A container restart clears the in-memory wrong-password cooldown. Do not
  restart the container repeatedly with an incorrect password: the router
  locks the admin account after repeated failures.

## Tailnet access

Two routes reach the dashboard from the tailnet.

Plain HTTP on the tailnet address, which the port mapping in `compose.yaml`
publishes:

```text
http://100.64.0.1:3000/
```

HTTPS through Tailscale Serve, which proxies the loopback listener and
terminates TLS with the node certificate:

```text
https://dashboard.example.ts.net:8444/
```

Use the Serve URL for anything that submits a form: adapter-node rejects form
actions that arrive on the plain HTTP origin.

```bash
tailscale serve --bg --https=8444 http://127.0.0.1:3000
tailscale serve status
```

Run these commands on the host that runs Docker and Tailscale, not inside the
container.

This deployment uses port `8444` because port `443` already proxies another
service on this host. `tailscale serve status` prints the resulting URL, for
example:

```text
https://<machine>.<tailnet>.ts.net:8444/
```

The handler is tailnet-only, not Funnel, and persists across Tailscale restarts.
Do not run `tailscale serve reset`, because that removes every Serve handler on
the machine. Remove only this handler with:

```bash
tailscale serve --https=8444 off
```

Use the HTTPS tailnet URL for the dashboard. The loopback HTTP listener is the
upstream for Serve and the healthcheck; adapter-node rejects form actions on the
plain HTTP origin. Tailscale terminates HTTPS and preserves the original `Host`
header, so the default adapter-node origin handling keeps form actions working.

### Access control

The dashboard has no login of its own. Anyone who can reach the Serve port on the
tailnet can read router data and use actions such as Wi-Fi toggles, SMS sending
and reboot. Restrict the port to your own identity or a dedicated group with
Tailscale ACLs. The router password stays on the dashboard server and is never
sent to tailnet clients.

## Scripts

| Command         | Purpose                                          |
| --------------- | ------------------------------------------------ |
| `bun run dev`   | Vite+ dev server on `127.0.0.1:5173`             |
| `bun run build` | Production build with adapter-node               |
| `bun run start` | Run the built server with `BIND_HOST`/`PORT`     |
| `bun run check` | Svelte type check                                |
| `bun run lint`  | Oxlint                                           |
| `bun run fmt`   | Oxfmt                                            |
| `bun run test`  | Vitest                                           |
| `bun run probe` | Router login/act probe, without printing secrets |

## Architecture

```mermaid
graph LR
  Browser[Browser] -->|SSR HTML and SSE| Kit[SvelteKit server]
  Kit --> Client[RouterClient]
  Client -->|HTTPS + AES/RSA| Router[MB115-4G]
```

- `src/lib/server/config.ts` loads router and app configuration.
- `src/lib/server/router/crypto.ts` implements the router's MD5, AES-128-CBC and raw-RSA scheme.
- `src/lib/server/router/act.ts` builds and parses the `/cgi_gdpr` act batches.
- `src/lib/server/router/client.ts` owns the login flow, session, cookie jar, request queue, snapshot cache and actions.
- `src/lib/server/router/mock.ts` provides the demo router.
- `src/lib/server/unsplash.ts` fetches and caches the daily background.
- `src/routes/api/stream/+server.ts` streams snapshots over SSE.
- `src/routes/api/snapshot/+server.ts` and `/api/health` expose JSON diagnostics.
- `src/lib/components/` contains the glass design system and dashboard widgets.
- `src/lib/components/Background.svelte` renders the daily photo, scrim and attribution.
- `src/routes/` contains the Overview, Network, Messages and Settings pages.

The client keeps one management session, serializes every act batch, reuses a
2.5 second snapshot cache and re-authenticates when the router expires the
session. A wrong password is cached for 120 seconds so a polling loop cannot burn
the router's lockout budget.

The shell uses a translucent glass token set in `src/app.css`, the SF system
font stack on Apple devices, and liquidGL on the navigation and panels. The
ambient wash and rings were removed; the background is a static photo.

## Security notes

- The dashboard binds to `127.0.0.1` by default. It has no login of its own. The
  compose deployment also publishes it on the host's tailnet address; both
  routes are reachable by every device your Tailscale ACLs allow. Do not publish
  the port on an untrusted network.
- In Docker, the entrypoint starts as root only to copy the compose secret to
  `/app/.env`, then drops to the `bun` user with `setpriv` and `no-new-privs`.
- Router credentials never reach the browser. The client bundle only receives
  normalized dashboard data.
- The Unsplash access key is read server-side. The browser only receives the
  photo URL and attribution.
- The router uses a self-signed certificate. The client sets
  `rejectUnauthorized: false` by default. Set `ROUTER_VERIFY_TLS=1` if you have
  installed a trusted CA for the router.
- The MB115 allows one management session. Opening the stock router UI will kick
  the dashboard, and the dashboard will kick the stock UI on its next request.
- The router locks the admin account after repeated failed logins. Do not retry
  blindly. `bun run probe` reports the return code without printing the password.

## Known limitations

- SSID and Wi-Fi password editing are not implemented. The verified MB115 act
  path exposes enable/disable, not those fields. Use the router UI for them.
- Firmware updates and DHCP reservation editing are not implemented.
- SMS reads page 1 of the inbox.
- USSD is experimental, runs on the modem and can take up to 15 seconds.
- The daily background requires `UNSPLASH_ACCESS_KEY` and internet access to
  `images.unsplash.com`; without it, the static gradient is used.
- liquidGL is disabled on screens narrower than 900px and when reduced motion is
  requested. The CSS glass fallback is always available.

## Development

```bash
bun run check
bun run lint
bun run test
bun run build
```

Tests cover the router crypto against golden vectors from the router's own
JavaScript, the act payload/response format, raw `.env` parsing, mock state, the
corrected login request shape and the Unsplash daily cache and attribution.

## Credits

- Protocol reference: [`tplinkrouterc6u`](https://github.com/AlexandrErohin/TP-Link-Archer-C6U).
- Liquid glass: [liquidGL](https://liquidgl.naughtyduk.com) by NaughtyDuk, MIT.
- Icons: [Lucide](https://lucide.dev), ISC.
- Background photos: [Unsplash](https://unsplash.com), with photographer attribution in the UI.
- Design guidance: [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/), Liquid Glass and Materials.

The vendored liquidGL license is in `static/vendor/liquidGL.LICENSE`.

This project is not affiliated with Apple. It uses the system SF font stack on
Apple devices and does not bundle SF Pro or SF Symbols; the icons are Lucide.
