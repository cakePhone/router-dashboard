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
  import { cn } from '../utils/cn';
  import EmptyState from './ui/EmptyState.svelte';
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
  <EmptyState title={emptyLabel} compact={compact} class="[&_svg]:size-7" />
{:else}
  <div class="grid gap-1.5">
    {#each devices as device (device.mac)}
      {const Icon = $derived(iconFor(device))}
      <div
        class={cn(
          'grid items-center gap-2.5 rounded-[0.8rem] border border-transparent px-2.5 py-2 transition hover:border-border hover:bg-brand/5',
          compact
            ? 'grid-cols-[auto_minmax(0,1fr)_auto_auto]'
            : 'grid-cols-[auto_minmax(0,1fr)_auto_auto_auto_auto] max-[900px]:grid-cols-[auto_minmax(0,1fr)_auto_auto]',
        )}
      >
        <span
          class={cn(
            'grid size-[34px] place-items-center rounded-[0.7rem] border bg-surface-soft text-muted',
            device.connection === 'wired' && 'border-success/25 bg-success/10 text-success',
            (device.connection === 'host-2g' || device.connection === 'host-5g') &&
              'border-brand/25 bg-brand/10 text-brand',
            (device.connection === 'guest-2g' || device.connection === 'guest-5g') &&
              'border-accent/25 bg-accent/10 text-accent',
          )}
        >
          <Icon size={18} />
        </span>
        <div class="grid min-w-0">
          <strong class="truncate text-[0.88rem] font-semibold">{deviceName(device)}</strong>
          <span class="truncate font-mono text-[0.68rem] text-dim">{device.mac}</span>
        </div>
        <Badge tone={connectionTone(device.connection)}>
          {connectionLabel(device.connection)}
        </Badge>
        {#if !compact}
          <div class="font-mono text-[0.78rem] text-muted max-[900px]:hidden">{device.ip}</div>
          <div
            class="grid justify-items-end whitespace-nowrap text-[0.78rem] tabular-nums text-muted max-[900px]:hidden"
          >
            <span>{formatBytes(device.trafficUsage)}</span>
            {#if device.downSpeed || device.upSpeed}
              <small class="text-[0.66rem] text-dim">{formatBytes(device.downSpeed)}/s down</small>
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
