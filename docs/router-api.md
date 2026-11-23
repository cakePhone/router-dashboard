# Mercusys MB115-4G router API notes

Research captured while building the dashboard. Device: **Mercusys MB115-4G**, 300 Mbps
Wireless N 4G LTE Router. The firmware is TP-Link-derived and serves an old jQuery UI.

## Transport

- Base URL: `https://192.168.1.1` by default. HTTP redirects to an HTTPS welcome page.
- The certificate is self-signed, so the server must connect with `rejectUnauthorized: false`
  (configurable, and pinned to the router host only).
- `/cgi/*` requests require a `Referer: https://<host>/` header and a browser-like `User-Agent`.
  Without them the router answers `403`.
- The web UI is tiny and CPU-bound. All router work should be done by the SvelteKit server,
  never by the browser.

## Authentication

The login flow is the TP-Link "GDPR encrypt" scheme (`INCLUDE_LOGIN_GDPR_ENCRYPT=1`).

1. `POST /cgi/getParm` returns a fresh 512-bit RSA key and a sequence number:

   ```json
   { "ee": "010001", "nn": "<128 hex chars>", "userSetting": 2, "seq": "658304271", "ret": 0 }
   ```

2. Build the credentials:
   - `hash = MD5(username + password)` as 32 lowercase hex chars.
   - `key` and `iv` are 16 ASCII characters each.
   - `data = base64(AES-128-CBC-PKCS7(key, iv, username + "\n" + password))`.
   - `sigInput = "key=<key>&iv=<iv>&h=<hash>&s=<seq + data.length>"`.
   - `sign = rawRsa(sigInput)`.

3. `rawRsa` is **not** PKCS#1. It splits the input into 64-byte blocks and computes
   `m^e mod n` for each block, concatenating 128-char hex results.
   The last block is zero-padded **on the right** (least-significant bytes), matching the
   router's `nopadding()` helper. Getting this padding direction wrong changes the signature.

4. Login request:

   ```
   POST /cgi/login?data=<urlencoded data>&sign=<sign>&Action=1&LoginStatus=0
   ```

   `Action=1` is a normal login. `Action=4` is used for cloud account binding.

5. A successful login returns `{"ret":0}` and a `JSESSIONID` cookie. A failure returns
   `{"ret":71234}` (invalid credentials, or the account is locked after repeated failures).
   The lock policy is 10 failures for 120 minutes.

6. `POST /cgi/getBusy` reports the single-session state:

   ```json
   { "isLogined": 0, "isBusy": 1, "ret": 0 }
   ```

   The router allows one management session. The dashboard must serialize its own requests,
   re-login when the session expires, and treat `isBusy` carefully. `POST /cgi/clearBusy` is
   called by the UI after page loads.

7. `POST /cgi/logout` ends the session. It returns `500` when there is no session.

The server-side client must keep the cookie jar and reuse the session across requests. There is
no benefit in exposing the router session to the browser.

## Known endpoints

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/cgi/getParm` | POST | RSA public key, sequence number, user setting |
| `/cgi/login` | POST | Login with encrypted credentials |
| `/cgi/getBusy` | POST | Session/busy state |
| `/cgi/clearBusy` | POST | Clear the busy flag |
| `/cgi/logout` | POST | End the session |
| `/cgi/info` | POST | Device info batch (part of the `act` layer) |
| `/cgi/getTokenc` | POST | Cloud token, not needed locally |
| `/cgi/checkCloudConn` | POST | Cloud connectivity |
| `/cgi/ispinfo` | POST | ISP info |
| `/cgi/log` | POST | Logging |

## Post-login `act` layer

The authenticated UI uses a batched RPC layer:

```js
$.act(ACT_GET, IGD_DEV_INFO, null, null, ["modelName", "description", "X_TP_IsFD"]);
$.act(ACT_CGI, "/cgi/info");
$.exe();
```

`$.act` and the `ACT_*` constants are defined in the post-login bundle, not in the login
bundle. The exact batch endpoint and payload shape still need to be confirmed against a live
session (or a known-good implementation such as `tplinkrouterc6u`).

OIDs relevant to the dashboard, from `/js/oid_str.js`:

- Device/status: `IGD_DEV_INFO`, `CURRENT_USER`, `CURRENT_USER_INFO`, `SYS_MODE`, `ETH_SWITCH`
- LTE: `LTE_NET_STATUS`, `LTE_BANDINFO`, `LTE_NET_SEL`, `LTE_PROFILE`, `LTE_WAN_CFG`,
  `LTE_TIME`, `LTE_USSD`, `LTE_SIMLOCK`
- SMS: `LTE_SMS`, `LTE_SMS_CONFIG`, `LTE_SMS_RECVMSGBOX`, `LTE_SMS_RECVMSGENTRY`,
  `LTE_SMS_UNREADMSGBOX`, `LTE_SMS_UNREADMSGENTRY`, `LTE_SMS_SENDMSGBOX`,
  `LTE_SMS_SENDMSGENTRY`, `LTE_SMS_DRAFTMSGBOX`, `LTE_SMS_DRAFTMSGENTRY`,
  `LTE_SMS_SENDNEWMSG`
- Network: `WAN_DEV`, `WAN_CONN_DEVICE`, `LAN_HOST_LIST`, `ARP_ENTRY`, `DHCP_CFG`
- Wireless: `WLAN_CFG`, `WLAN_ENTRY`, `WLAN_WPS`, `WLAN_GUEST_CFG`

The full list is in the router's `/js/oid_str.js` (about 16 KB of `var OID = "..."` entries).

## Local credential issue

The local `.env` contains `ROUTER_PASSWORD` wrapped in double quotes, and the password itself
contains double quotes. Bun/dotenv stops at the first inner quote, so
`process.env.ROUTER_PASSWORD` has length 1. The raw line has 23 characters and quotes at
positions 1, 3, 21 and 23. The server should parse the raw line, strip only the outer quotes,
and keep the inner characters. The login probe still returns `71234` for every de-quoted
variant, so the stored password may be stale or the account may be in a locked state. Confirm
the password before relying on live data.

## Diagnostic scripts

- `scripts/router-probe.ts` - logs in, prints session state and the authenticated page surface.
- `scripts/login-candidates.ts` - tries raw `.env` password interpretations without printing them.
- `scripts/verify-crypto.ts` - compares the TypeScript crypto against the router's own
  `encrypt.js`/`tpEncrypt.js` for a fixed test input. All three outputs match.

Run them with `NODE_TLS_REJECT_UNAUTHORIZED=0 bun scripts/<name>.ts`.
