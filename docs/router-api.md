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
   - `key` and `iv` are 16 digit strings each, built from the current timestamp
     plus a random numeric suffix. This matches the router's `genKey`; the login
     handler expects that numeric shape, so hex values containing letters are
     rejected.
   - `data = base64(AES-128-CBC-PKCS7(key, iv, username + "\n" + password))`.
   - `sigInput = "key=<key>&iv=<iv>&h=<hash>&s=<seq + data.length>"`.
   - `sign = rawRsa(sigInput)`.

3. `rawRsa` is **not** PKCS#1. It splits the input into 64-byte blocks and computes
   `m^e mod n` for each block, concatenating 128-char hex results.
   The last block is zero-padded **on the right** (least-significant bytes), matching the
   router's `nopadding()` helper. Getting this padding direction wrong changes the signature.

4. Login request:

   ```
   POST /cgi/login?data=<urlencoded data>&sign=<sign>&Action=1&LoginStatus=0&isMobile=0&_=<ms>
   ```

   `Action=1` is a normal login. `Action=4` is used for cloud account binding.
   `isMobile=0` and the `_` cache-buster are required; omitting them returns `71234`
   (bad request) instead of a login result.

5. A successful login returns `{"ret":0}` and a `JSESSIONID` cookie. Error codes:
   - `71233`: wrong username or password. The body also carries `currAuthTimes` and
     `currForbidTime`. The web UI locks the account after 10 failures for 120 minutes;
     the Python client documents 5 attempts. Do not probe this endpoint blindly.
   - `71234`: malformed request.

6. After login, `GET /` returns the authenticated shell. It contains the per-session
   token used by the encrypted RPC layer:

   ```html
   <script type="text/javascript">
   	var token = '...';
   </script>
   ```

   Send it as the `TokenID` header on `/cgi_gdpr` requests, together with the
   `JSESSIONID` cookie.

7. `POST /cgi/getBusy` reports the single-session state:

   ```json
   { "isLogined": 0, "isBusy": 1, "ret": 0 }
   ```

   The router allows one management session. The dashboard must serialize its own requests,
   re-login when the session expires, and treat `isBusy` carefully. `POST /cgi/clearBusy` is
   called by the UI after page loads.

8. `POST /cgi/logout` ends the session. It returns `500` when there is no session. The
   authenticated UI logs out through the act layer (`CGI /cgi/logout`).

The server-side client must keep the cookie jar and reuse the session across requests. There is
no benefit in exposing the router session to the browser.

## Known endpoints

| Endpoint              | Method | Purpose                                          |
| --------------------- | ------ | ------------------------------------------------ |
| `/cgi/getParm`        | POST   | RSA public key, sequence number, user setting    |
| `/cgi/login`          | POST   | Login with encrypted credentials                 |
| `/cgi/getBusy`        | POST   | Session/busy state                               |
| `/cgi/clearBusy`      | POST   | Clear the busy flag                              |
| `/cgi/logout`         | POST   | End the session                                  |
| `/cgi/info`           | POST   | Device info batch (part of the `act` layer)      |
| `/cgi/getTokenc`      | GET    | Cloud device token and `EwebURL` for Mercusys ID |
| `/cgi/checkCloudConn` | POST   | Cloud connectivity                               |
| `/cgi/getBindStatus`  | GET    | Mercusys ID bind status for email/token          |
| `/cgi/ispinfo`        | POST   | ISP info                                         |
| `/cgi/log`            | POST   | Logging                                          |

## Post-login `act` layer

The authenticated UI uses a batched RPC layer. Requests are AES-encrypted and
RSA-signed, then posted to `/cgi_gdpr` as a form body:

```
sign=<raw RSA signature>\r\ndata=<base64 AES ciphertext>\r\n
```

The signature input for non-login requests is `h=<md5>&s=<seq + data.length>`.
The AES key and IV are the ones sent during login, and the response is AES-encrypted
with the same pair.

Act types: `GET=1`, `SET=2`, `ADD=3`, `DEL=4`, `GL=5`, `GS=6`, `OP=7`, `CGI=8`.

A batch body is built as:

```
1&6\r
[OID#stack#pstack]0,3\r\nattr1\r\nattr2\r\nattr3\r\n[OID2#stack#pstack]1,1\r\nattr\r\n
```

The response is decrypted text made of `[slot]` headers followed by `key=value`
lines. Slots map to the order of the acts in the request; repeated slots become arrays.

Example calls:

```js
$.act(ACT_GET, IGD_DEV_INFO, null, null, ['modelName', 'description', 'X_TP_IsFD']);
$.act(ACT_CGI, '/cgi/info');
$.exe();
```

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

`WAN_LTE_LINK_CFG.connectStatus` is `4` when the LTE link is established on the MB115. The
dashboard maps that value to `connected`.

The full list is in the router's `/js/oid_str.js` (about 16 KB of `var OID = "..."` entries).

Reference implementation: [`tplinkrouterc6u`](https://github.com/AlexandrErohin/TP-Link-Archer-C6U),
class `TPLinkMRClient` in `tplinkrouterc6u/client/mr.py`. It supports Mercusys 4G models
(MB118-4G is listed; MB115-4G is not, but the firmware matches).

## Session key format

The login handler expects the AES key and IV to be 16 digit strings built from the current
timestamp plus a random numeric suffix. The router's `genKey` and the `tplinkrouterc6u` reference
both do this.

An earlier version of this client generated 16 hex characters instead. Those almost always
contain letters, and the login returned `71233` even with the correct password. The client and
the probe now generate the numeric format. The stored password contains a literal backslash and
double quote; the raw parser preserves both, so no `.env` unescaping is required.

Verified live on MB115-4G firmware 1.10.0: `bun run probe` returns `{"ret":0}` and
`RouterClient.getSnapshotSafe()` loads a live snapshot. If the account was locked by earlier
failures, wait for `currForbidTime` before trying again.

## Additional read paths and OID inventory

The dashboard's typed wrapper lives in `src/lib/server/router/api.ts`. Additional
read-only paths are derived from the OID map and cross-checked against the
`tplinkrouterc6u` `TPLinkMRClient` reference; they latch off cleanly if the
MB115 rejects them:

| Resource                     | OID / acts                                                                                                                                                                                                                              | Notes                                                                                                                             |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Device details               | GET `IGD_DEV_INFO` attrs `description`, `X_TP_IsFD`; GET `ETH_SWITCH` attr `numberOfVirtualPorts`                                                                                                                                       | Model, firmware, hardware, description, factory-default flag, port count                                                          |
| IPv6 WAN                     | GS `WAN_IP_CONN` attrs `X_TP_IPv6Enabled`, `X_TP_IPv6ConnStatus`, `X_TP_IPv6AddressingType`, `connectionType`, `X_TP_ExternalIPv6Address`, `X_TP_DefaultIPv6Gateway`, `X_TP_IPv6DNSServers`, `X_TP_SitePrefix`, `X_TP_SitePrefixLength` | Probed once and latched off on failure                                                                                            |
| Serving cell                 | GET `WAN_LTE_LINK_CFG` (`networkType`) + GET `LTE_NET_STATUS` attrs `rfInfoBand`, `rfInfoChannel`, `rfInfoRssi`, `rfInfoRsrp`, `rfInfoRsrq`; GET `LTE_CELL_LOCK` attrs `rfInfoCellIDLock`, `rfInfoEARFCN`, `rfInfoPCI`, `rfInfoCellID`  | `rfInfoBand` uses QMI NAS active-band values (122 = LTE B3), not 3GPP numbers; cell ID is hex                                     |
| Static reservations          | GL `LAN_DHCP_STATIC_ADDR`; ADD/SET/DEL with row stacks and Default bridge pstack                                                                                                                                                        | Reads `chaddr`, `yiaddr`, `description`, `enable`; MAC/IP/enabled editing from Network                                            |
| SMS inbox pages              | SET `LTE_SMS_RECVMSGBOX` `PageNumber=N` then GL `LTE_SMS_RECVMSGENTRY`                                                                                                                                                                  | Stops on an empty/repeated page; id uses the router `index` attribute when present                                                |
| WAN DNS/netmask + DHCP state | GS `WAN_IP_CONN` (`subnetMask`, `DNSServers`) + GET `LAN_HOST_CFG` (`DHCPServerEnable`)                                                                                                                                                 | Included in the snapshot status batch                                                                                             |
| LTE SNR                      | GET `LTE_NET_STATUS` (`rfInfoSnr`)                                                                                                                                                                                                      | Live MB115 firmware reports tenths of a dB (e.g. 140 -> 14 dB); values above the plausible dB range are normalised to one decimal |
| IPv6 placeholders            | GS `WAN_IP_CONN` IPv6 attrs                                                                                                                                                                                                             | Unspecified `::` / `0:0:0:0:0:0:0:0` values are filtered to unavailable instead of displayed                                      |

## Settings write paths (verified against router UI, live reads confirmed)

All writes are built server-side, validated before dispatch and sent through the
serialized encrypted act queue. Changing Wi-Fi, DHCP, LTE or unbind actions can
interrupt clients or the dashboard session; the Settings UI warns before use.

| Feature               | OID / endpoint                                                                                                                                       | Payload / notes                                                                                                                                                                                                                                                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host Wi-Fi            | GET/SET `LAN_WLAN` stack `1,1,0,0,0,0`                                                                                                               | `enable,SSID,SSIDAdvertisementEnabled,standard,X_TP_Bandwidth,autoChannelEnable,channel,transmitPower,beaconType,basicEncryptionModes,basicAuthenticationMode,WPAEncryptionModes,WPAAuthenticationMode,IEEE11iEncryptionModes,IEEE11iAuthenticationMode,X_TP_PreSharedKey`. Channel omitted when auto; password sent only when changed |
| Guest Wi-Fi           | GET `LAN_WLAN_GUESTNET` + GS `LAN_WLAN_MSSIDENTRY`; SET `LAN_WLAN_MSSIDENTRY` row stack                                                              | `enable,SSID,SSIDAdvertisementEnable,preSharedKey,beaconType,IEEE11iAuthenticationMode,IEEE11iEncryptionModes,isolateClients`; password omitted when unchanged                                                                                                                                                                         |
| DHCP server           | GET/SET `LAN_HOST_CFG` stack `1,0,0,0,0,0`                                                                                                           | `DHCPServerEnable,DHCPRelay,minAddress,maxAddress,DHCPLeaseTime,IPRouters,domainName,DNSServers`; LAN IP/mask intentionally not writable                                                                                                                                                                                               |
| Static reservations   | GL `LAN_DHCP_STATIC_ADDR`; ADD with pstack from `L2_BRIDGING_ENTRY` Default (`1,0,0,0,0,0`); SET/DEL with row `__stack`                              | `chaddr,yiaddr,enable`; edit can change MAC, IP and enabled state; toggle sends `enable=1/0`                                                                                                                                                                                                                                           |
| LTE toggles           | GET/SET `LTE_WAN_CFG` stack `2,1,0,0,0,0`                                                                                                            | `dataSwitchStatusBackup=1/0` or `roamingEnabled=1/0`, with `profileAction=0`                                                                                                                                                                                                                                                           |
| DMZ                   | GET/SET `DMZ_HOST_CFG` stack `0,0,0,0,0,0`                                                                                                           | `enable=1/0,IPAddress=<ipv4>`                                                                                                                                                                                                                                                                                                          |
| UPnP                  | GET/SET `UPNP_CFG` stack `0,0,0,0,0,0`                                                                                                               | `Enable=1/0`                                                                                                                                                                                                                                                                                                                           |
| Mercusys cloud status | GET `CURRENT_USER`, `CURRENT_USER_INFO`, `CLOUD_SERVICE`; POST `/cgi/getTokenc`                                                                      | ID-less `ACT_GET` may be batched; `getTokenc` returns encrypted `Token`/`EwebURL` (validated HTTPS origin)                                                                                                                                                                                                                             |
| Mercusys cloud flow   | GET `/cgi/getBindStatus?data=...&sign=...`; GET `/cgi/login?Action=5&data=...&sign=...&LoginStatus=0`; SET `CURRENT_USER_INFO` `action=1/6,status=0` | `data` is AES(`email&token`) for bind status and AES(`email\ntoken`) for cloud login; unbind polls GET `CURRENT_USER_INFO` for status 6/10                                                                                                                                                                                             |

`/api/cloud` proxies status/bootstrap (`GET`) and verify/login/bind/unbind
(`POST`). It never returns local router credentials. The Mercusys cloud iframe
loads directly from the router-reported HTTPS origin in the browser; the cloud
device token is posted only to that origin. Local admin login credentials are
used only server-side for the router's `Action=4` bind payload.

Note: 71xx/9xxx errors are router act errors; `71011` is `HTTP_ERR_FORMAT`.
When building an act batch, an act with no attributes must not emit an extra
blank attribute line.

`/js/oid_str.js` is readable without login when the router `Referer` and browser
User-Agent headers are sent. It contains 341 OID names plus shared firmware
feature flags. Presence in that map does not imply a verified writable schema:
firewall port forwarding/ACL/filtering, APN/network selection/SIM PIN, WPS,
sent/draft SMS, router syslog, router clock/NTP, firmware upgrade info and
router-side diagnostics OIDs are documented in `docs/recon.md` as unverified and
not exposed as editors.

## Diagnostic scripts

- `scripts/router-probe.ts` - full flow: getParm, login, token, firmware, LTE, SMS. Prints
  summaries and never prints the password or session token.
- `scripts/verify-crypto.ts` - compares the TypeScript crypto against the router's own
  `encrypt.js`/`tpEncrypt.js` for a fixed test input. All three outputs match.

Run them with `NODE_TLS_REJECT_UNAUTHORIZED=0 bun scripts/<name>.ts`.
