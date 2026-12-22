# Reconnaissance and feature-availability matrix

Captured on 2026-12-20 before extending the dashboard. Device: **Mercusys
MB115-4G** (300 Mbps Wireless N 4G LTE Router), TP-Link-derived firmware 1.10.0.

## Stack

| Layer            | Implementation                                                                                                                                            |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend         | SvelteKit 3.4, Svelte 5 runes, TailwindCSS v4 + BitsUI primitives, self-hosted Geist/Geist Mono, Nothing OS 5 frosted shell                               |
| Backend          | SvelteKit server routes/load/actions + adapter-node (`build/index.js`)                                                                                    |
| Runtime          | Bun 1.5, Vitest via `vite-plus/test`                                                                                                                      |
| Database         | None originally. New persistent telemetry is a file-backed JSON store under `data/` (configurable with `DASHBOARD_DATA_DIR`)                              |
| Deployment       | Docker Compose, secret-mounted `.env`, listens on loopback + tailnet address                                                                              |
| Router transport | Server-side HTTPS client (`RouterClient`) with encrypted TP-Link `act` protocol, cookie jar, TokenID, serialized queue, 2.5s snapshot cache and mock mode |

## Router authentication flow (verified)

1. `POST /cgi/getParm` -> RSA `nn`/`ee` + `seq` (JSON or legacy JS vars).
2. Generate two 16-digit numeric AES session keys.
3. Login payload = AES-128-CBC(`username\npassword`), signed with raw block RSA over `key=...&iv=...&h=MD5(user+pass)&s=seq+data.length`.
4. `POST /cgi/login?data=...&sign=...&Action=1&LoginStatus=0&isMobile=0&_=...` -> `JSESSIONID`.
5. `GET /` -> extract `var token="..."`; send `JSESSIONID` cookie and `TokenID` header on `/cgi_gdpr`.
6. Act batches are AES-encrypted and signed over `h=...&s=seq+data.length`; act types `GET=1, SET=2, ADD=3, DEL=4, GL=5, GS=6, OP=7, CGI=8`.
7. One management session only; wrong passwords are cached for 120s to avoid burning the router's lockout budget.

All router communication stays server-side. Browser receives only normalized data and same-origin form/API endpoints.

## Reconnaissance additions

- `/js/oid_str.js` is fetchable without login when the router `Referer` and
  browser User-Agent headers are sent. It exposes 341 OID names and the firmware
  feature flags (LTE, USSD, SMS, LAN/WLAN, DHCP static leases, IPv6, ACL,
  firewall/DMZ/UPnP, diagnostics OIDs, etc.).
- `/js/lib.js` shows the authenticated UI loads pages from `./main/<page>.htm`
  and uses `act` batches plus `DIAG_TOOL` / `ACT_OP_DIAG_STARTDIAG`.
- The firmware is a shared TP-Link/Mercusys image, so the OID inventory contains
  many objects that may not have a verified attribute schema on this model.
  Presence of an OID is not treated as proof that a writable control works.
- Attribute schemas for extra LTE cell fields, IPv6, DHCP static addresses and
  firmware/device details were cross-checked against `tplinkrouterc6u`'s
  `TPLinkMRClient` (the reference documented in `docs/router-api.md`). Those
  reads degrade cleanly (latch off) if the MB115 rejects them.
- Live login was not attempted during reconnaissance to avoid kicking the one
  management session or triggering the account lockout; existing verified
  screens/networks are marked as verified from the earlier live probe and docs.

## Architecture added

1. `src/lib/server/router/protocol.ts` - pure wire parsers, validators, OID maps.
2. `src/lib/server/router/api.ts` - `MercusysApi`, a fully typed wrapper around
   every act payload/response used by the dashboard, with `ActTransport`
   injection for unit tests.
3. `src/lib/server/router/client.ts` - session/auth/transport/queue/cache and
   mock orchestration; delegates all endpoint logic to `MercusysApi`.
4. `src/lib/server/router/capabilities.ts` - feature-availability matrix.
5. `src/lib/server/telemetry/store.ts` - persistent JSON telemetry/events/
   device metadata/thresholds store.
6. `src/lib/server/telemetry/collector.ts` - periodic background sampler.
7. `src/lib/server/diagnostics.ts` - server-side diagnostics toolkit.
8. New pages: `/system`, `/cellular`, `/wifi`, `/firewall`, `/capabilities`,
   `/devices`, `/diagnostics`, `/traffic`; existing Overview/Network/Messages/Settings
   are extended.
9. New JSON endpoints: `/api/capabilities`, `/api/traffic`, `/api/events`.

## Settings expansion and Mercusys ID (2026-12-22)

Live read-only verification against the MB115 (firmware 1.10.0) confirmed the
following schemas and stack ids used by the Settings page:

- Wi-Fi host: `LAN_WLAN` stack `1,1,0,0,0,0` (single 2.4 GHz band), attributes
  `enable,SSID,SSIDAdvertisementEnabled,standard,X_TP_Bandwidth,autoChannelEnable,channel,transmitPower,beaconType,basicEncryptionModes,basicAuthenticationMode,WPAEncryptionModes,WPAAuthenticationMode,IEEE11iEncryptionModes,IEEE11iAuthenticationMode,X_TP_PreSharedKey`. Guest VAP:
  `LAN_WLAN_MSSIDENTRY` stack `1,1,1,0,0,0` with attrs
  `enable,SSID,SSIDAdvertisementEnable,preSharedKey,beaconType,IEEE11iAuthenticationMode,IEEE11iEncryptionModes,isolateClients` (plus `LAN_WLAN_GUESTNET` access
  flags in the original UI; not edited here). Current Wi-Fi passwords are never
  returned to the browser.
- DHCP server: `LAN_HOST_CFG` stack `1,0,0,0,0,0` (`DHCPServerEnable,DHCPRelay,minAddress,maxAddress,DHCPLeaseTime,IPRouters,domainName,DNSServers`).
  Static reservations: `LAN_DHCP_STATIC_ADDR` stack `1,1,0,0,0,0`; add uses
  `ACT_ADD` with pstack `1,0,0,0,0,0` from `L2_BRIDGING_ENTRY` Default, update
  uses `ACT_SET` with `chaddr,yiaddr,enable`, toggle uses `enable`, delete uses
  `ACT_DEL` with the row stack.
- LTE: `LTE_WAN_CFG` stack `2,1,0,0,0,0`; mobile data and roaming toggles write
  `dataSwitchStatusBackup` / `roamingEnabled` plus `profileAction=0`. APN
  profiles and network selection remain read-only.
- Security: `DMZ_HOST_CFG` stack `0,0,0,0,0,0` (`enable,IPAddress`) and
  `UPNP_CFG` stack `0,0,0,0,0,0` (`Enable`). Other firewall rules remain
  read-only.
- Mercusys ID: `CURRENT_USER`, `CURRENT_USER_INFO` and `CLOUD_SERVICE` are read
  individually or batched as ID-less `ACT_GET`; `CURRENT_USER_INFO` reports
  `bindStatus`, `role`, `nickname` and `ewebURL`. `POST /cgi/getTokenc`
  returns the encrypted device `Token` and `EwebURL`; the dashboard validates
  the HTTPS cloud origin before embedding the Mercusys cloud page. Cloud
  flows use `/cgi/getBindStatus` (AES `email&token` + request signature),
  `/cgi/login?Action=5` (AES `email\ntoken`) and `ACT_SET CURRENT_USER_INFO`
  for unbind polling. These write/cloud-login actions were implemented from
  the router's own UI and schemas; no live bind/unbind was performed without a
  Mercusys ID login.

The act batch builder now omits the empty attribute line for acts with no
attributes. Previously a blank line between headers caused `71011` format errors
when batching ID-less `ACT_GET` calls.

## Information architecture cleanup

After the settings expansion the pages were separated by responsibility:

- **Network** keeps WAN/LAN/IPv6, DHCP leases, static reservation editing and IP-conflict detection; Wi-Fi and client tables were removed.
- **Cellular** owns LTE registration, serving cell and 24-hour signal history (previously repeated on Network and Diagnostics).
- **Wi-Fi** owns radio toggles, radio status and clients; SSID/password/channel editing stays in Settings.
- **Devices** keeps identities, aliases, presence and per-device traffic; DHCP tables moved out.
- **Diagnostics** keeps connectivity checks and ping/traceroute/DNS tools only; interface and signal panels moved out.
- **System** owns hardware/resources, the full event history and reboot (the only reboot control).
- **Firewall** keeps security-relevant posture observations and boundary notes.
- **Capabilities** is now the single home for the full feature matrix; per-page matrices/counts were removed.
- **Settings** owns router configuration, Mercusys ID and dashboard session controls; read-only summaries and duplicate event/health/capability panels were removed.

## Hardware telemetry probe (2026-12-22)

The MB115 firmware does not expose CPU or memory statistics. Authenticated
read-only `ACT_GET` probes for `DAILY_PROC_STAT` (`CPUUsage`) and
`DAILY_MEM_STAT` (`total`, `free`) both return act error `9804`
(`CMM_OBJECT_NOT_FOUND`), with or without attributes. `SYS_CFG` also has no
CPU/memory fields. No verified system or WAN uptime is reported either.

The Overview "System" and "Router health" cards and the System page resources
panel were therefore removed, the System page now focuses on hardware/firmware,
event history and reboot, and the capability matrix marks CPU/memory and uptime
as unsupported. The client no longer requests those unsupported OIDs during
snapshot polling.

## Route feature expansion (2026-12-22)

Eight route-scoped implementation passes extended the app using the router’s
downloaded original pages and OIDs, with raw act batches routed through
`RouterClient.actBatch` and per-module mock state:

- **Network**: DDNS (DynDNS/No-IP) configuration and LAN IPv4/subnet-mask
  editing with confirmation. Static routes/RIP and IPv6 LAN/tunnel were not
  implemented because exact payload schemas were not available.
- **Cellular**: APN profile CRUD/activation, preferred network mode, band
  selection, operator selection, serving-cell lock, SIM PIN/PUK actions and
  LTE data-limit/alert settings. Stored passwords are never returned to the
  browser.
- **Wi-Fi**: WPS enable/status, security/encryption/mode/width/transmit-power
  editing, advanced radio timing/AP-isolation, guest access/isolation flags and
  wireless schedules. WPS pairing wizard and guest bandwidth controls remain
  unexposed.
- **SMS**: Sent and Drafts folders, draft edit/save/send/delete, pagination and
  message-center settings. Per-message delivery reports and validity settings
  were not exposed.
- **Firewall**: virtual servers, port triggering, access-control rules and
  parental controls/URL filtering with schedules and block/allow lists. Other
  firewall/DoS, ALG, port-filtering, ARP-binding and IPv6-firewall schemas were
  not captured.
- **System**: LED controls/schedule, local/remote management/Telnet settings and
  syslog configuration. Live router log viewing, admin password/certificate
  changes, clock/NTP, backup/restore and firmware upgrade remain unexposed.
- **VPN**: OpenVPN server config/certificate generation, VPN client master
  switch/profiles/connect/delete, PPTP/L2TP profile add/edit/delete and VPN
  client device access list. `.ovpn` upload/export and PPTP/L2TP servers are
  omitted; WireGuard/IPSec are disabled by firmware flags.
- **Diagnostics**: router-side Internet/NCSI diagnostic flow and per-client
  router traffic statistics. Target-based router ping/traceroute payloads were
  not available, so those remain host-side.

The shared client exposes `actBatch()` for feature modules; all live writes use
validated server actions and mock modes return demo state without network calls.

## Feature-availability summary

The authoritative list (with methods, OID sources and notes) is exported as
`FEATURE_MATRIX` from `src/lib/server/router/capabilities.ts` and rendered on
the dashboard. Summary:

| Area        | Supported (verified / server)                                                                                                                                                                                 | Read-only                                     | Unverified OID (no editor)                                                  | Unsupported                                                    |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------- |
| System      | Model, hardware, firmware, reboot, LED schedule, local/remote management, syslog config                                                                                                                       | Event history (server), live logs not exposed | Firmware update info, TIME/NTP, backup/restore, admin password/cert changes | CPU/memory utilisation, uptime, load avg, storage, temperature |
| Network     | WAN/LAN/IPv6 status, DHCP leases/server/reservations + autocomplete, DDNS, LAN IPv4/subnet edit, LTE status/signal/data, APN profiles, network mode/bands/operator, cell lock, SIM PIN/PUK, LTE data settings | IPv6 status, serving cell                     | Static routes/RIP, IPv6 LAN/tunnel, ARP table, per-interface counters       | -                                                              |
| Wi-Fi       | Radio toggles, host/guest SSID/password/channel/hidden, security/mode/width/transmit power, advanced radio, WPS toggle, guest access/isolation, wireless schedule                                             | -                                             | WPS pairing wizard, guest bandwidth controls                                | 5 GHz, WPA3, WDS/QoS hardware absent/disabled                  |
| Security    | CGNAT/WAN classification, DMZ, UPnP, virtual servers, port triggering, ACL, parental controls/URL filtering                                                                                                   | -                                             | Firewall/DoS, ALG, port filtering, IP/MAC binding, IPv6 firewall            | Connection tracking table                                      |
| VPN         | OpenVPN server config/cert generation, OpenVPN/PPTP/L2TP client profiles & connect, client device access list                                                                                                 | -                                             | PPTP/L2TP servers, `.ovpn` upload/export                                    | WireGuard/IPSec                                                |
| Cloud       | Mercusys ID status, cloud panel sign-in proxy, account binding/login/unbind event handling                                                                                                                    | -                                             | -                                                                           | -                                                              |
| Devices     | Connected list, alias/group/vendor/presence history (server)                                                                                                                                                  | Per-device traffic STAT_ENTRY                 | Blocking / access restrictions                                              | Router-reported connection duration                            |
| Diagnostics | Host connectivity/ping/traceroute/DNS, router Internet/NCSI diagnostic, router per-client traffic stats                                                                                                       | -                                             | Router target ping/traceroute                                               | -                                                              |
| SMS         | Inbox/sent/drafts pagination, read/unread/delete/send, draft edit/save/send, message-center settings, USSD                                                                                                    | Delivery field `smsSendResult`                | Per-message delivery reports, validity settings                             | -                                                              |
| Traffic     | Persistent history, daily/weekly/monthly, thresholds/alerts                                                                                                                                                   | -                                             | Per-interface history                                                       | -                                                              |

No non-functional router write control is exposed for unverified or unsupported
features. Mercusys ID sign-in itself depends on the user's Mercusys cloud
account, and the cross-origin cloud iframe talks directly to Mercusys over
HTTPS.
