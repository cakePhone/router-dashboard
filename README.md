# Router Dashboard

An OpenWrt LuCI-inspired management suite for the **Mercusys MB115-4G** router, built with SvelteKit and Bun. Everything talks to the router directly through its native, encrypted TP-Link-derived act API from the server; router credentials never reach the browser.

## Features

- **Overview** with connection, LTE serving cell, data usage, Wi-Fi, clients, SMS and quick links, plus automatic updates and an operational summary.
- **Network** with WAN/LAN/IPv6 details, DHCP leases, static reservation editing with connected-host autocomplete, IP conflict detection, DDNS configuration, LAN IPv4/subnet editing and links to dedicated views.
- **Cellular** with LTE registration, serving cell and 24-hour signal history, APN profile CRUD, network mode/band/operator controls, cell lock, SIM PIN/PUK management and LTE data limits/alerts.
- **Wi-Fi** with host/guest radio controls, connected clients, WPS toggle/status, advanced radio settings, security/mode/width/transmit-power editing, guest access/isolation and wireless schedules.
- **Devices** with MAC OUI vendor identification, custom aliases and groups, online/offline presence history, per-device traffic and DHCP context.
- **Traffic** analytics with current router speeds, selectable 24h/7d/30d/90d/1y download/upload history, router-reported data counter and limit, data-limit warning threshold and alerts.
- **Diagnostics** with layered router/gateway/DNS/internet connectivity checks (CGNAT-aware), host-side ICMP ping, traceroute and DNS lookups, plus the router-side Internet/NCSI diagnostic flow and per-client router traffic statistics.
- **System** with model/hardware/firmware, event history, reboot, LED controls/schedule, local/remote management and Telnet settings, and syslog configuration.
- **Firewall & security** with security posture/boundaries, port forwarding (virtual servers), port triggering, access-control rules, parental-control schedules and URL block/allow lists.
- **Messages** with paginated Inbox, Sent and Drafts folders, draft editing/saving/sending, unread/read state, deletion, sending with GSM-7/UCS-2 segment counting, SMS message-center settings and USSD console.
- **VPN** with OpenVPN server configuration/certificate generation and OpenVPN/PPTP/L2TP client profiles, connect/disconnect, PPTP/L2TP add/edit/delete and VPN client device access list.
- **Settings** with host/guest Wi-Fi SSID, password, channel and hidden-network editing, DHCP server configuration, LTE mobile data/roaming toggles, DMZ/UPnP controls, a Mercusys ID cloud sign-in/binding panel and dashboard session tools. Unsupported write schemas are omitted rather than guessed.
- **Typed router API wrapper** (`MercusysApi`) with protocol parsers, validation, injected transport and unit tests.
- **Capabilities** page (`docs/recon.md` + `capabilities.ts`) documenting what the MB115 truly exposes, grouped by area with counts. Unverified OID schemas are read-only or omitted, never faked.
- **Saved history** under `DASHBOARD_DATA_DIR` (volume-backed in Docker) surviving restarts, with router samples, activity history, aliases and alerts.
- **Live updates** over one topic-based SSE stream: router snapshots, signal/traffic samples, events, alerts and per-panel settings update open pages automatically, and saving one panel does not reload unrelated panels.
- **Demo mode** (`ROUTER_MOCK=1`) with realistic mutable mock state and clearly marked simulated diagnostics/history.
- **Nothing OS 5 inspired frosted shell** with Geist and Geist Mono, 45px blur, 60% dark tint, brand tokens and daily Unsplash background.

## Stack

| Layer                     | Choice                                                                |
| ------------------------- | --------------------------------------------------------------------- |
| Framework                 | SvelteKit 3.4 with Svelte 5 runes                                     |
| UI                        | TailwindCSS v4 + BitsUI accessible primitives, shared `ui` components |
| Toolchain                 | Vite+ 1.7 (`vp`)                                                      |
| Package manager / runtime | Bun 1.5                                                               |
| Server adapter            | `@sveltejs/adapter-node`                                              |
| Tests                     | Vitest 5 via `vite-plus/test`                                         |
| Icons                     | `lucide-svelte`                                                       |
| Persistence               | Saved history in `DASHBOARD_DATA_DIR`                                 |
| Glass effect              | CSS frost, 45px blur, 60% dark                                        |
| Design language           | Nothing OS 5 inspired, Geist and Geist Mono                           |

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

`bun run build` builds SvelteKit with adapter-node and then compiles
`scripts/serve.ts` with `bun compile` (Bun 1.5's AOT compiler) into the
standalone `dist/router-dashboard` executable. The client build under
`build/client` is embedded in the executable, so `dist/router-dashboard` can
run without Bun or `node_modules`. Start it directly or via `bun run start`.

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
# DASHBOARD_DATA_DIR=./data
# TELEMETRY_INTERVAL_MS=1000
# TELEMETRY_DB_FLUSH_MS=60000
# UNSPLASH_ACCESS_KEY=your-unsplash-access-key
# UNSPLASH_QUERY=abstract
```

`ROUTER_PASSWORD` is parsed from the raw line, not through a dotenv parser. Only
matching outer quotes are stripped, so inner quotes, backslashes and `#`
characters survive. This matters because the router password may contain those
characters and dotenv-style parsers truncate at the first inner quote.

`DASHBOARD_DATA_DIR` holds saved settings, device aliases/groups, presence
history, events, alerts and traffic history. `TELEMETRY_INTERVAL_MS` controls
how often the router is sampled for history (default 1s, minimum 1s).
`TELEMETRY_DB_FLUSH_MS` controls how often saved history is written to disk
(default 60s; set `0` to save after each change). Sampling starts on the first
request.

History keeps 1-second samples for 30 minutes, then rolls them up into
30-minute averages for 12 hours, 12-hour averages for 24 hours, and 24-hour
averages for 7 days. Data older than 7 days is discarded, including samples,
rollups, events, presence history, device samples and alerts. Older saved data
is imported once on first start; the original file is left untouched.

### Demo mode

Set `ROUTER_MOCK=1` in `.env.local` or in the environment to start with
realistic demo data. Demo actions mutate in-memory state, the Settings page can
reset it, and diagnostics/traffic history are clearly labelled as simulated.
Remove `ROUTER_MOCK` or set it to `0`, then set the correct `ROUTER_PASSWORD` to
connect to the router. Router login is verified against firmware 1.10.0. See
`docs/router-api.md` and `docs/recon.md` for protocol details and the feature
matrix.

### Daily background

Set `UNSPLASH_ACCESS_KEY` in `.env` or `.env.local` to show one Unsplash
landscape photo per UTC day. The server fetches the photo once, downloads the
image into the persistent `DASHBOARD_DATA_DIR/background/` cache, and serves it
same-origin through `/api/background` (with ETag and long cache headers). The
browser no longer hotlinks `images.unsplash.com`, so the background still loads
on tailnet clients without external image access and survives container
restarts. If Unsplash is unavailable, the last cached photo is reused; with no
key or cache, the dashboard uses a static gradient. The photographer and
Unsplash are credited in the bottom-right corner. The key stays server-side and
is never sent to the browser.

## Docker Compose

The compose file builds a production image around the Bun AOT standalone
executable, installs `iputils-ping` and `traceroute` for diagnostics, and
persists saved history, cached background and other dashboard data in the
`dashboard-data` named volume.

```bash
# 1. Create the env file used as the container secret.
cp .env.example .env
# edit ROUTER_PASSWORD

# 2. Run with demo data.
ROUTER_MOCK=1 bun run deploy

# Or run against the router.
bun run deploy
```

`bun run deploy` builds the image, recreates the container and waits up to
180 seconds for Docker's healthcheck. `ROUTER_MOCK=1 bun run deploy` deploys
demo mode; extra arguments are forwarded to `docker compose up`.

Open `http://127.0.0.1:3000` for a local check. Useful commands:

```bash
docker compose ps
docker compose logs -f dashboard
docker compose down
```

### How the env secret works

Compose mounts `./.env` as the `router_env` secret at
`/run/secrets/router_env`. The container entrypoint starts as root just long
enough to copy that file to `/app/.env` with mode `0400`, owned by the
unprivileged `bun` user, make `/app/data` writable, then uses `setpriv` to drop
to `bun` before starting the server. The host file can therefore be owned by any
uid and mode `0600`; Docker Compose bind-mounts secrets without changing
ownership.

The app reads `ROUTER_PASSWORD` from the raw file, not through a dotenv parser,
so inner quotes, backslashes and `#` characters survive. `.env.local` is not
copied into the image; compose passes `ROUTER_MOCK` through the environment
instead.

### Network and security

- The container publishes port 3000 on `127.0.0.1`. To publish it on your
  tailnet as well, add a local `compose.override.yaml` mapping port 3000 on your
  `tailscale ip -4` address (for example `http://100.64.0.1:3000`). The tailnet
  address is reachable only by devices in the tailnet, and the dashboard has no
  login of its own, so ACLs are the only access control. Change the mapping
  only if you trust every host on those networks.
- The container uses the default bridge network, which can reach
  `192.168.1.1` through the host. If your Docker setup cannot route to the LAN,
  use `network_mode: host` (Linux only) and remove the `ports` mapping.
- `GET /api/ping` backs the healthcheck. It never contacts the router, so a
  router outage does not mark the container unhealthy.
- A container restart clears the in-memory wrong-password cooldown. Do not
  restart the container repeatedly with an incorrect password: the router
  locks the admin account after repeated failures.

## Routes and API endpoints

| Path                | Purpose                                                            |
| ------------------- | ------------------------------------------------------------------ |
| `/`                 | Overview summary with automatic updates                            |
| `/network`          | WAN/LAN/IPv6, DHCP leases/reservations, DDNS and LAN IP edit       |
| `/cellular`         | LTE status/signal, APN profiles, network/band/cell lock, SIM/data  |
| `/wifi`             | Radios, clients, WPS, advanced radio, guest access, schedules      |
| `/devices`          | Device identities, aliases, groups, presence, vendor lookup        |
| `/traffic`          | Current speeds, router data counter, history and alerts            |
| `/diagnostics`      | Host connectivity/ping/traceroute/DNS + router diagnostic/stats    |
| `/sms`              | Inbox, sent, drafts, compose/send, SMS settings and USSD           |
| `/system`           | Hardware/firmware, events, LED/admin/syslog settings, reboot       |
| `/firewall`         | Port forwarding/triggering, ACL, parental controls/URL filters     |
| `/vpn`              | OpenVPN server, VPN client profiles/connect and client devices     |
| `/capabilities`     | Full feature-availability matrix grouped by area                   |
| `/settings`         | Router configuration, Mercusys ID and session controls             |
| `/api/snapshot`     | JSON snapshot result                                               |
| `/api/stream`       | Snapshot update stream                                             |
| `/api/health`       | Health check with router latency/firmware                          |
| `/api/traffic`      | Traffic summary, samples and history series (`?hours=` up to 8760) |
| `/api/events`       | Event history (`?limit=`)                                          |
| `/api/capabilities` | Full feature-availability matrix                                   |
| `/api/cloud`        | Mercusys ID status/bootstrap and bind-status/login/unbind proxy    |
| `/api/background`   | Same-origin cached daily Unsplash image (ETag, immutable cache)    |
| `/api/ping`         | Container liveness, never contacts the router                      |

## Scripts

| Command                | Purpose                                                           |
| ---------------------- | ----------------------------------------------------------------- |
| `bun run dev`          | Vite+ dev server on `127.0.0.1:5173`                              |
| `bun run build`        | Production build plus Bun AOT standalone executable in `dist/`    |
| `bun run build:web`    | SvelteKit adapter-node build only (`build/`)                      |
| `bun run build:aot`    | Compile `dist/router-dashboard` from an existing `build/`         |
| `bun run deploy`       | Build and deploy the Docker Compose container, waiting for health |
| `bun run start`        | Run the compiled `dist/router-dashboard` standalone executable    |
| `bun run start:source` | Run the built server with Bun via `scripts/serve.ts`              |
| `bun run check`        | Svelte type check                                                 |
| `bun run lint`         | Oxlint                                                            |
| `bun run fmt`          | Oxfmt                                                             |
| `bun run test`         | Vitest                                                            |
| `bun run probe`        | Router login/act probe, without printing secrets                  |

## Architecture

```mermaid
graph LR
  Browser[Browser] -->|HTML, forms, SSE, JSON API| Kit[SvelteKit server]
  Kit --> Api[MercusysApi typed wrapper]
  Api --> Client[RouterClient session + queue]
  Client -->|HTTPS + AES/RSA act batches| Router[MB115-4G]
  Kit --> Telemetry[TelemetryStore]
  Collector[Background collector] --> Client
  Collector --> Telemetry
  Kit --> Diagnostics[Server diagnostics]
```

- `src/lib/server/config.ts` loads router and app configuration, including data dir and telemetry interval.
- `src/lib/server/router/protocol.ts` pure wire parsers, validators, OID maps and connection/address classifiers.
- `src/lib/server/router/api.ts` `MercusysApi`: fully typed endpoint wrapper over an injected `ActTransport`.
- `src/lib/server/router/client.ts` owns login, session, cookie jar, request queue, snapshot caching, mock mode and action orchestration.
- `src/lib/server/router/capabilities.ts` feature-availability source of truth.
- `src/lib/server/router/mock.ts` demo router state.
- `src/lib/server/telemetry/store.ts` saved time-series history: 1s raw router samples, 30m/12h/24h rollups (7-day cap), per-device samples/presence, events, alerts and thresholds.
- `src/lib/server/telemetry/collector.ts` background sampler started lazily from `hooks.server.ts`.
- `src/lib/server/realtime/hub.ts` and `bridge.ts` fan out router snapshots and telemetry/route topic updates over one shared SSE stream per browser tab (`/api/stream`).
- `src/lib/live.svelte.ts` and `realtime.svelte.ts` keep the client connection, snapshot and per-topic resources in sync without manual refresh buttons.
- `src/lib/attachments.ts`, `action-feedback.svelte.ts`, `snapshot-resource.svelte.ts` keep repeated route controller logic out of pages; enhanced forms apply action results without re-running route loads.
- `src/lib/server/diagnostics.ts` server-side connectivity/ping/traceroute/DNS toolkit.
- `src/lib/server/unsplash.ts` daily background fetch/cache.
- `src/lib/components/` frosted shell, feature panels and widgets.
- `src/lib/components/ui/` presentation primitives (TailwindCSS v4 + BitsUI: buttons, badges, panels, fields, inputs, tabs, segmented controls, confirm dialog/button, empty/loading/error states).
- `src/lib/utils/cn.ts` merges Tailwind classes (`clsx` + `tailwind-merge`).
- `src/lib/server/features/` route-scoped extra feature modules (Wi-Fi, cellular, SMS, firewall, network, system, VPN, diagnostics) using `RouterClient.actBatch` and per-module mock state.
- `src/routes/` Overview, Network, Cellular, Wi-Fi, Devices, Traffic, Diagnostics, Messages, System, Firewall, VPN, Capabilities and Settings pages.

The client keeps one management session, serializes every act batch, reuses a
2.5 second snapshot cache, caches slow-changing info (firmware, IPv6, serving
cell, port count) for 60 seconds, and re-authenticates when the router expires
the session. A wrong password is cached for 120 seconds so a polling loop cannot
burn the router's lockout budget.

## Feature availability

The authoritative feature matrix is in `src/lib/server/router/capabilities.ts`
and summarised in `docs/recon.md`. Key points:

- **Verified/implemented writes:** host/guest Wi-Fi radio/config plus WPS, security/mode/width/transmit power, advanced radio, guest access and wireless schedule; DHCP server/reservations; DDNS and LAN IPv4/subnet edit; LTE mobile data/roaming, APN profiles, network mode/bands/operator, cell lock, SIM PIN/PUK and LTE data limits; DMZ/UPnP, port forwarding, port triggering, ACL, parental controls and URL filtering; SMS send/read/delete/drafts/settings; LED/admin/syslog settings; OpenVPN server and VPN client profiles; reboot; Mercusys ID cloud flows.
- **Verified reads:** model/firmware, LAN/WAN IPv4, LTE status/signal/data/speeds, Wi-Fi state/config, clients, traffic stats, SMS inbox/sent/drafts, DHCP leases/config/reservations, DDNS/LAN, LTE settings/profiles/SIM state, firewall/parental rules, system LED/admin/syslog config, VPN config/status, cloud status/token, router-side diagnostic and traffic stats.
- **Unverified/not exposed schemas:** router clock/NTP, firmware upgrade, config backup/restore, live router log viewer/clear/download, static routes/RIP, IPv6 LAN/tunnel editing, firewall/DoS/ALG/port-filtering/IP-MAC-binding/IPv6-firewall pages, PPTP/L2TP VPN servers, admin password/certificate changes, router-side target ping/traceroute. These are left out rather than guessed.
- **Unsupported:** CPU/memory utilisation, uptime, load averages/storage/temperature, config backup/restore, per-device connection duration, WireGuard/IPSec, 5 GHz/WPA3/hardware absent features.

## Security notes

- The dashboard binds to `127.0.0.1` by default. It has no login of its own. If
  you also publish it on a tailnet address, that route is reachable by every
  device your Tailscale ACLs allow. Do not publish the port on an untrusted
  network.
- In Docker, the entrypoint starts as root only to copy the compose secret and
  fix the data volume permissions, then drops to the `bun` user with `setpriv`
  and `no-new-privs`. It keeps only `CAP_NET_RAW` as an ambient capability so
  server-side ping/traceroute can open ICMP sockets; remove that from
  `docker-entrypoint.sh` and `compose.yaml` if you prefer diagnostics to report
  ping/traceroute as unavailable.
- Router credentials never reach the browser. The client bundle only receives
  normalized dashboard data. The Mercusys ID panel is the sole exception to
  direct router token handling: `/api/cloud` returns the router cloud device
  token and validated cloud origin to the browser so the Mercusys cloud iframe
  can authenticate to Mercusys; the token is posted only to that origin.
- Diagnostics execute server-side with validated hostnames/ports; child processes
  use argument arrays, never a shell.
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

- Host/guest SSID, password, channel, hidden SSID, WPS toggle, security/encryption,
  wireless mode, width, transmit power, advanced radio timing, guest access and
  schedules are editable on Settings/Wi-Fi. WPS pairing wizard/PIN, guest
  bandwidth controls, 5 GHz and WPA3 remain unavailable on this MB115.
- Port forwarding, port triggering, ACL and parental/URL filtering are editable on
  Firewall; DMZ/UPnP remain on Settings. Firewall/DoS, ALG, port filtering,
  IP/MAC binding, IPv6 firewall, PPTP/L2TP VPN servers, static routes/RIP and
  IPv6 LAN/tunnel editing were not implemented because exact schemas were not
  captured; those screens remain unexposed.
- DHCP server configuration is editable on Settings; static reservations are
  added, edited (MAC, IP and enabled state), toggled and deleted on Network next
  to DHCP leases and IP-conflict detection. DDNS and LAN IPv4/subnet editing are
  on Network (LAN changes require confirmation/reboot). APN profiles, network
  mode/bands/operator, cell lock, SIM PIN/PUK and LTE data limits are editable on
  Cellular; mobile data/roaming toggles remain on Settings.
- Mercusys ID sign-in loads the router-reported Mercusys cloud page in an iframe
  and posts the router cloud token only to that HTTPS origin. The local router
  admin password stays server-side. A Mercusys cloud account is required to
  complete cloud sign-in or unbinding.
- Inbox, Sent and Drafts folders, draft editing/saving/sending and message-center
  settings are available on Messages; per-message delivery reports and validity
  settings are not exposed.
- The MB115 does not expose CPU or memory utilisation (`DAILY_PROC_STAT` and `DAILY_MEM_STAT` return Object not found 9804), uptime, load averages, storage or temperature; those cards and panels were removed and are marked unsupported in Capabilities.
- Syslog configuration (local/remote destinations, severities, server settings)
  is available on System, but live router syslog viewing/clear/download is not;
  router clock/NTP, config backup/restore, firmware upgrade and admin password
  changes are not exposed. The dashboard keeps its own event history.
- Ping/traceroute require `iputils-ping`/`traceroute` on the server (installed in Docker). Missing binaries are reported as unavailable, never simulated outside demo mode.
- The daily background requires `UNSPLASH_ACCESS_KEY` and server-side internet access to `api.unsplash.com`/`images.unsplash.com` on first fetch; once cached it loads same-origin from `/api/background`. Without a key, the static gradient is used.

## Development

```bash
bun run check
bun run lint
bun run test
bun run build
```

TypeScript 7 is the primary compiler. Its synchronous API relies on parent-end
child-process pipe fds that Bun 1.5 does not expose yet
([oven-sh/bun#39747](https://github.com/oven-sh/bun/issues/39747)), so
`patches/typescript@7.1.2.patch` provides a Bun socketpair transport, and
`patches/@sveltejs%2Fts-content-mapper@0.2.1.patch` runs the Svelte content
mapper with Bun. `bun run check` passes `tsconfig.check.json` (which enables the
content mapper) to `svelte-check`; type-aware linting keeps the root
`tsconfig.json` without content mappers because oxlint does not enable
`--runExternalCode`. Remove the patches once upstream Bun and the content mapper
support Bun directly.

Tests cover the router crypto against golden vectors from the router's own
JavaScript, the act payload/response format, raw `.env` parsing, the typed
`MercusysApi` endpoint payloads/parsers including SMS pagination, protocol
validators, mock state, called login request shape, saved telemetry
persistence, batching, rollups, legacy migration and alerts, collector
failure/recovery, diagnostics validation/parsing/layering,
OUI lookup and the Unsplash daily cache and attribution.

## Credits

- Protocol reference: [`tplinkrouterc6u`](https://github.com/AlexandrErohin/TP-Link-Archer-C6U).
- Typefaces: [Geist and Geist Mono](https://vercel.com/font) by Vercel, OFL. They are self-hosted under `static/fonts/`; the license is `static/fonts/OFL.txt`.
- Icons: [Lucide](https://lucide.dev), ISC.
- Background photos: [Unsplash](https://unsplash.com), with photographer attribution in the UI.
- Design reference: [Nothing OS 5.0](https://nothing.community/d/61730-nothing-os-50-new-features-explained) and the Nothing site's frost and brand tokens. This project is not affiliated with Nothing.
