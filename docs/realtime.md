# Realtime topics (SSE) — route migration guide

The dashboard now uses one topic-based SSE stream (`/api/stream`) instead of
per-page refresh buttons and full-route invalidations. The framework is in
place; route pages only need to subscribe to the topics they display and publish
the state topics their actions change.

## What changed in the framework

### Server

- `src/lib/server/realtime/hub.ts`
  - `getRealtimeHub()` is a process-wide singleton.
  - The hub runs **one** shared `3s` router snapshot poller while any client is
    connected and broadcasts it as the retained `snapshot` topic
    (`Result<RouterSnapshot>`).
  - `publishState(topic, data)` broadcasts a full state snapshot and retains it
    so new/reconnected clients receive it.
  - `publishEvent(topic, data)` broadcasts a transient event/delta without
    retention.
  - Clients receive envelopes `{ topic, data, at }`.
- `src/lib/server/realtime/bridge.ts`
  - Attached in `hooks.server.ts`. Every mutation through `TelemetryStore`
    automatically publishes:
    - `signal.sample` — new `SignalSample` event
    - `traffic.sample` — new `TrafficSample` event
    - `telemetry.event` — new `RouterEvent` event
    - `telemetry.alerts` — retained full `TelemetryAlert[]`
    - `telemetry.thresholds` — retained full `TelemetryThresholds`
    - `telemetry.device` — `DeviceMetadata` event
  - Actions that call `getTelemetryStore()` get these updates for free; do not
    republish them.
- `src/routes/api/stream/+server.ts`
  - Sends topic envelopes plus `: ping` heartbeats. Optional `?topics=a,b`.

### Client

- `src/lib/live.svelte.ts` — `liveStore` keeps `snapshot`, `error`,
  `connected`, `lastUpdated` in sync and adds:
  - `liveStore.onTopic<T>(topic, handler)` — call inside `$effect`; the returned
    unsubscribe runs automatically. Handlers are only called for that topic.
  - `liveStore.onReconnect(handler)` and `liveStore.resyncEpoch` — fire when
    the SSE connection re-opens after an initial connection (reconnect or tab
    becoming visible again).
- `src/lib/realtime.svelte.ts` — `createTopicResource<T>(topic, getInitial)`
  returns a `PromiseResource<T>` whose initial value is the SSR/deferred prop
  (or a derived slice of it) and whose live value is replaced by each topic
  message. A topic push supersedes a pending initial promise.
  ```ts
  // page script
  const wifi = createTopicResource<WifiConfiguration>(
    REALTIME_TOPICS.settingsWifi,
    () => data.wifiConfig,
  );
  // template: wifi.value ?? ... ; wifi.loading ; wifi.error
  ```
  For full-state topics, always publish with `publishState`, never `publishEvent`.
- `src/lib/snapshot-resource.svelte.ts` — existing `createSnapshotResource`
  keeps working and is the easiest way to overlay live snapshot updates onto a
  route's SSR snapshot. `liveStore.snapshot` is also directly reactive.

### Forms and actions

- `src/lib/attachments.ts` (`enhanceAction`, `enhanceAttachment`) now applies
  the action result (`page.form` updates, toasts, redirects, loading callbacks)
  with `refreshAll: false` and `reset: false`. **Submitting a form no longer
  re-runs any route load or resets state-backed inputs; password fields are
  cleared after a successful submit.** Live topic updates keep submitted values
  in sync instead.
- Therefore every mutation action must publish the route topic(s) it changed
  from its server file before returning success. Example:
  ```ts
  import { publishState } from '../../lib/server/realtime/hub';
  import { REALTIME_TOPICS } from '../../lib/realtime/protocol';

  // after the router mutation succeeds:
  const next = await getCellLockConfiguration(getRouterClient());
  publishState(REALTIME_TOPICS.cellularCellLock, next);
  return { success: '...', action: 'cellLock' };
  ```
  - Use `publishState` for complete state (one row/panel/config/slice).
  - Use `publishEvent` only for append/delta topics.
  - Publish only on success (inside the `try` after the mutation).
  - Don't call `invalidateAll`/`refreshAll` after normal actions.
- To remove refresh buttons:
  - Remove `createRefresher` imports/usages, `Refreshing` state, `RefreshCw`
    imports, and the `Refresh` button markup in the route page and its
    route-owned components.
  - Remove the PageHeader `{#snippet actions()}` block if it only contained
    Refresh. Keep other action buttons/forms.
  - Keep fallback error retry working with
    `onRetry={() => { void refreshAll(); }}` (import `refreshAll` from
    `$app/navigation`) or drop `onRetry` if unavailable. This is only for a
    failed initial load, not normal updates.
  - Leave `Sample now` / other action submit buttons alone.
- Reconnect/resync:
  - Retained state topics (`publishState`) automatically replay on reconnect.
  - For append-only views (signal history, event log, traffic chart), events
    missed while disconnected are not replayed. Register a reconnect resync if
    continuity matters:
    ```ts
    import { refreshAll } from '$app/navigation';
    $effect(() =>
      liveStore.onReconnect(() => {
        void refreshAll();
      }),
    );
    ```
    Use this only for connection recovery, never on normal action submits.

## Core retained topics and payloads

| Topic constant                        | Payload                     | Producer         |
| ------------------------------------- | --------------------------- | ---------------- |
| `REALTIME_TOPICS.snapshot`            | `Result<RouterSnapshot>`    | hub poller (3s)  |
| `REALTIME_TOPICS.signalSample`        | `SignalSample` event        | telemetry bridge |
| `REALTIME_TOPICS.trafficSample`       | `TrafficSample` event       | telemetry bridge |
| `REALTIME_TOPICS.telemetryEvent`      | `RouterEvent` event         | telemetry bridge |
| `REALTIME_TOPICS.telemetryAlerts`     | `TelemetryAlert[]` state    | telemetry bridge |
| `REALTIME_TOPICS.telemetryThresholds` | `TelemetryThresholds` state | telemetry bridge |
| `REALTIME_TOPICS.telemetryDevice`     | `DeviceMetadata` event      | telemetry bridge |

## Route-owned topics

Use these constants (from `src/lib/realtime/protocol.ts`); payload should be the
same shape the route already loads.

| Route    | Topic constant          | Payload state                                                                                      |
| -------- | ----------------------- | -------------------------------------------------------------------------------------------------- |
| Cellular | `cellularApn`           | `ApnConfiguration`                                                                                 |
| Cellular | `cellularNetwork`       | `NetworkConfiguration`                                                                             |
| Cellular | `cellularCellLock`      | `CellLockConfiguration`                                                                            |
| Cellular | `cellularSimPin`        | `SimPinState`                                                                                      |
| Cellular | `cellularDataSettings`  | `LteDataSettings`                                                                                  |
| Network  | `networkDdns`           | `NetworkExtraData['ddns']` (`DdnsConfigData \| null`)                                              |
| Network  | `networkLan`            | `LanEditData \| null`                                                                              |
| Network  | `networkLeases`         | `DhcpLease[]`                                                                                      |
| Network  | `networkReservations`   | `DhcpReservation[]`                                                                                |
| Wi-Fi    | `wifiExtra`             | `WifiExtraData` (or split per panel with route-local topics)                                       |
| Devices  | `devicesList`           | `StoredDevice[]`                                                                                   |
| System   | `systemExtra`           | `SystemExtraData` (or split route-local `system.led` / `system.management` / `system.logs` slices) |
| Firewall | `firewallExtra`         | `FirewallExtraData` (or split per panel with route-local topics)                                   |
| VPN      | `vpnData`               | `VpnData`                                                                                          |
| Settings | `settingsWifi`          | `WifiConfiguration`                                                                                |
| Settings | `settingsDhcp`          | `DhcpConfiguration`                                                                                |
| Settings | `settingsLte`           | `LteSettings`                                                                                      |
| Settings | `settingsFirewall`      | `FirewallSettings`                                                                                 |
| Settings | `settingsCloud`         | `CloudAccountStatus`                                                                               |
| SMS      | `smsMessages`           | `SmsMessage[]`                                                                                     |
| SMS      | `smsSent` / `smsDrafts` | page data shape used by sent/drafts load                                                           |
| SMS      | `smsSettings`           | `SmsConfig \| null`                                                                                |

If a route needs an extra topic (for example a route-local panel), use a
`<route>.<slice>` string consistently on server and client. Prefer finer panel
topics when a route has independent panels, so changing one setting only
replaces state for the affected panel. You may add a pure
`src/routes/<route>/topics.ts` exporting route-local topic name constants, or
use a single route-local constant object; do not edit the shared protocol file.
Prefer publishing a complete latest state with `publishState`.

## Per-route migration checklist

1. Find every `createRefresher` / `RefreshCw` / `Refresh` usage in the route and
   its owned components; remove those buttons/imports and unused `Button`
   imports.
2. Route data that should update without navigation:
   - snapshot-derived values → use `createSnapshotResource` or
     `liveStore.snapshot`.
   - state slices returned by load and changed by actions → wrap with
     `createTopicResource(...)` and replace template/prop references with the
     resource value (keep loading/error states).
   - append/event data → subscribe with `liveStore.onTopic<T>(...)` inside
     `$effect`, merge into local state/resources; dedupe by timestamp/id; trim
     range where appropriate.
3. Every action that mutates router/server state: after the mutation succeeds,
   re-read the affected state through the existing getter/loader and publish the
   topic with `publishState`. Make sure sibling panels subscribed to other
   topics are unaffected (no full-route reload).
4. Keep page-specific UI state (open tabs, filters, form inputs, toasts) local;
   do not reset it on live updates.
5. Do not edit shared framework files (`src/lib/live.svelte.ts`,
   `src/lib/realtime*`, `src/lib/server/realtime/*`, `src/lib/types.ts`,
   `src/lib/attachments.ts`, `src/lib/promise-resource.svelte.ts`,
   `src/lib/snapshot-resource.svelte.ts`, `src/routes/+layout.*`, `src/lib/components/Topbar.svelte`,
   `src/lib/components/ui/*`). Report if something there appears broken.
6. Do not run `bun run check`, `bun run test`, `bun run build`, or deploy while
   other route migrations are in progress; the lead validates all routes
   together. Match existing formatting (tabs, single quotes, semicolons) and
   keep changes inside your assigned files.
