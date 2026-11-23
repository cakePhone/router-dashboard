<script lang="ts">
  import Circle from 'lucide-svelte/icons/circle';
  import HardDrive from 'lucide-svelte/icons/hard-drive';
  import Laptop from 'lucide-svelte/icons/laptop';
  import Plug from 'lucide-svelte/icons/plug';
  import Printer from 'lucide-svelte/icons/printer';
  import Smartphone from 'lucide-svelte/icons/smartphone';
  import Tv from 'lucide-svelte/icons/tv';
  import { connectionLabel, deviceName, formatBytes } from '../format';
  import type { Device } from '../types';
  import Badge from './Badge.svelte';
  import SignalMeter from './SignalMeter.svelte';

  let {
    devices,
    compact = false,
    emptyLabel = 'No clients connected.',
  }: { devices: Device[]; compact?: boolean; emptyLabel?: string } = $props();

  function iconFor(device: Device) {
    const name = device.hostname.toLowerCase();
    if (/iphone|phone|pixel|galaxy|android|ipad|tablet/.test(name)) return Smartphone;
    if (/tv|television|chromecast|appletv|roku/.test(name)) return Tv;
    if (/print|epson|canon|brother/.test(name)) return Printer;
    if (/plug|tomada|socket|sonoff|shelly|tuya/.test(name)) return Plug;
    if (/nas|server|storage|disk|synology|qnap/.test(name)) return HardDrive;
    if (/macbook|laptop|portatil|notebook|desktop/.test(name)) return Laptop;
    if (device.connection === 'wired') return Laptop;
    return Circle;
  }

  function connectionTone(
    kind: Device['connection'],
  ): 'accent' | 'success' | 'violet' | 'neutral' {
    if (kind === 'wired') return 'success';
    if (kind === 'guest-2g' || kind === 'guest-5g') return 'violet';
    if (kind === 'host-2g' || kind === 'host-5g') return 'accent';
    return 'neutral';
  }
</script>

{#if devices.length === 0}
  <div class="empty">
    <Circle size={28} />
    <p>{emptyLabel}</p>
  </div>
{:else}
  <div class="device-list" class:compact>
    {#each devices as device (device.mac)}
      {@const Icon = iconFor(device)}
      <div class="device-row">
        <span class="device-icon" data-connection={device.connection}>
          <Icon size={18} />
        </span>
        <div class="device-copy">
          <strong>{deviceName(device)}</strong>
          <span class="mono">{device.mac}</span>
        </div>
        <Badge tone={connectionTone(device.connection)}>
          {connectionLabel(device.connection)}
        </Badge>
        {#if !compact}
          <div class="device-ip mono">{device.ip}</div>
          <div class="device-traffic">
            <span>{formatBytes(device.trafficUsage)}</span>
            {#if device.downSpeed || device.upSpeed}
              <small>{formatBytes(device.downSpeed)}/s down</small>
            {/if}
          </div>
        {/if}
        {#if device.signal !== undefined && device.connection !== 'wired'}
          <SignalMeter level={device.signal} showLabel={false} size="sm" />
        {/if}
      </div>
    {/each}
  </div>
{/if}

<style>
  .device-list {
    display: grid;
    gap: 0.35rem;
  }

  .device-row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto auto auto;
    align-items: center;
    gap: 0.7rem;
    padding: 0.55rem 0.6rem;
    border: 1px solid transparent;
    border-radius: 0.8rem;
    transition:
      background 0.15s ease,
      border-color 0.15s ease;
  }

  .device-row:hover {
    border-color: var(--border);
    background: color-mix(in oklch, var(--accent) 5%, transparent);
  }

  .compact .device-row {
    grid-template-columns: auto minmax(0, 1fr) auto auto;
  }

  .device-icon {
    display: grid;
    width: 34px;
    height: 34px;
    place-items: center;
    border: 1px solid var(--border);
    border-radius: 0.7rem;
    background: var(--surface-soft);
    color: var(--text-muted);
  }

  .device-icon[data-connection='host-2g'],
  .device-icon[data-connection='host-5g'] {
    border-color: color-mix(in oklch, var(--accent) 25%, transparent);
    background: color-mix(in oklch, var(--accent) 10%, transparent);
    color: var(--accent);
  }

  .device-icon[data-connection='guest-2g'],
  .device-icon[data-connection='guest-5g'] {
    border-color: color-mix(in oklch, var(--accent-2) 25%, transparent);
    background: color-mix(in oklch, var(--accent-2) 10%, transparent);
    color: var(--accent-2);
  }

  .device-icon[data-connection='wired'] {
    border-color: color-mix(in oklch, var(--success) 25%, transparent);
    background: color-mix(in oklch, var(--success) 10%, transparent);
    color: var(--success);
  }

  .device-copy {
    display: grid;
    min-width: 0;
  }

  .device-copy strong {
    overflow: hidden;
    font-size: 0.88rem;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .device-copy span {
    overflow: hidden;
    color: var(--text-dim);
    font-size: 0.68rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .device-ip {
    color: var(--text-muted);
    font-size: 0.78rem;
  }

  .device-traffic {
    display: grid;
    justify-items: end;
    color: var(--text-muted);
    font-size: 0.78rem;
    white-space: nowrap;
  }

  .device-traffic small {
    color: var(--text-dim);
    font-size: 0.66rem;
  }

  @media (max-width: 900px) {
    .device-row {
      grid-template-columns: auto minmax(0, 1fr) auto auto;
    }

    .device-ip,
    .device-traffic {
      display: none;
    }
  }
</style>
