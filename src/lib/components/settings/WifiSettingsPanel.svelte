<script lang="ts">
  import Wifi from 'lucide-svelte/icons/wifi';
  import WifiOff from 'lucide-svelte/icons/wifi-off';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import Input from '../ui/Input.svelte';
  import LoadError from '../ui/LoadError.svelte';
  import LoadingBlock from '../ui/LoadingBlock.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import Select from '../ui/Select.svelte';
  import { cn } from '../../utils/cn';
  import type { GuestWifiConfiguration, RouterMode, WifiConfiguration } from '../../types';

  let {
    wifiConfig,
    mode,
  }: {
    wifiConfig: Promise<{ host: WifiConfiguration; guest: GuestWifiConfiguration | null }>;
    mode: RouterMode;
  } = $props();
</script>

{#await wifiConfig}
  <GlassPanel padding="lg">
    <PanelHeader eyebrow="Wireless" title="Wi-Fi configuration" />
    <div class="grid grid-cols-2 gap-3 max-[760px]:grid-cols-1" aria-busy="true">
      <LoadingBlock class="min-h-32 rounded-[0.8rem]" />
      <LoadingBlock class="min-h-32 rounded-[0.8rem]" />
    </div>
  </GlassPanel>
{:then config}
  <GlassPanel padding="lg">
    <PanelHeader eyebrow="Wireless" title="Wi-Fi configuration">
      {#snippet actions()}
        <Badge tone={mode === 'mock' ? 'violet' : 'neutral'}>
          {mode === 'mock' ? 'Demo data' : 'Router settings'}
        </Badge>
      {/snippet}
    </PanelHeader>

    <Note class="mb-4">
      Changes are written to the router and can disconnect wireless clients. Radio enable/disable
      and connected clients are on the <a class="text-brand underline underline-offset-2" href="/wifi">Wi-Fi page</a>. The 5 GHz band is not present
      on this model.
    </Note>

    <section class="grid gap-3.5 rounded-[0.8rem] border border-border bg-surface-soft/55 px-3.5 py-3.5">
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex min-w-0 items-center gap-2.5">
          <span
            class={cn(
              'grid size-[34px] flex-none place-items-center rounded-[0.65rem] border',
              config.host.enabled
                ? 'border-brand/25 bg-brand/10 text-brand'
                : 'border-border bg-surface-soft text-dim',
            )}
          >
            {#if config.host.enabled}<Wifi size={18} />{:else}<WifiOff size={18} />{/if}
          </span>
          <div class="grid min-w-0 gap-0.5">
            <strong class="text-[0.9rem]">{config.host.band} host network</strong>
            <span class="text-[0.72rem] text-dim">
              {config.host.security ?? 'Wi-Fi'} · channel {config.host.autoChannel ? 'auto' : config.host.channel}
            </span>
          </div>
        </div>
        <Badge tone={config.host.enabled ? 'success' : 'neutral'}>
          {config.host.enabled ? 'Enabled' : 'Disabled'}
        </Badge>
      </div>

      <form class="grid gap-3" method="POST" action="?/wifiConfig" {@attach enhanceAction}>
        <input type="hidden" name="kind" value="host" />
        <input type="hidden" name="enabled" value={config.host.enabled ? '1' : '0'} />
        <div class="flex flex-wrap gap-x-4 gap-y-2">
          <CheckboxField
            name="hideSsid"
            value="1"
            checked={config.host.hideSsid}
            label="Hide SSID broadcast"
            class="min-h-0"
          />
          <CheckboxField
            name="autoChannel"
            value="1"
            checked={config.host.autoChannel}
            label="Auto channel"
            class="min-h-0"
          />
        </div>

        <div class="grid grid-cols-[minmax(0,1.4fr)_minmax(140px,0.6fr)] gap-3 max-[760px]:grid-cols-1">
          <Field label="SSID">
            <Input
              type="text"
              name="ssid"
              required
              maxlength={32}
              value={config.host.ssid}
              autocomplete="off"
            />
          </Field>
          <Field label="Channel (when auto is off)">
            <Select name="channel">
              {#each config.host.possibleChannels.length ? config.host.possibleChannels : [config.host.channel] as channel}
                <option value={channel} selected={channel === config.host.channel}>{channel}</option>
              {/each}
            </Select>
          </Field>
        </div>

        <Field
          label="Wi-Fi password"
          hint="8–63 printable ASCII characters. Current password is never sent to the browser."
        >
          <Input
            type="password"
            name="password"
            minlength={8}
            maxlength={63}
            placeholder="Leave blank to keep current password"
            autocomplete="new-password"
          />
        </Field>

        <FormFooter>
          <span class="text-[0.72rem] text-dim">
            Security: {config.host.security ?? 'Unknown'} · bandwidth {config.host.bandwidth ?? '-'} ·
            TX power {config.host.transmitPower ?? '-'}
          </span>
          <Button variant="primary" type="submit">Save host Wi-Fi</Button>
        </FormFooter>
      </form>
    </section>

    {#if config.guest}
      <section class="mt-4 grid gap-3.5 rounded-[0.8rem] border border-border bg-surface-soft/55 px-3.5 py-3.5">
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex min-w-0 items-center gap-2.5">
            <span
              class={cn(
                'grid size-[34px] flex-none place-items-center rounded-[0.65rem] border',
                config.guest.enabled
                  ? 'border-brand/25 bg-brand/10 text-brand'
                  : 'border-border bg-surface-soft text-dim',
              )}
            >
              <Wifi size={18} />
            </span>
            <div class="grid min-w-0 gap-0.5">
              <strong class="text-[0.9rem]">{config.guest.band} guest network</strong>
              <span class="text-[0.72rem] text-dim">{config.guest.ssid || 'Guest network'}</span>
            </div>
          </div>
          <Badge tone={config.guest.enabled ? 'success' : 'neutral'}>
            {config.guest.enabled ? 'Enabled' : 'Disabled'}
          </Badge>
        </div>

        <form class="grid gap-3" method="POST" action="?/wifiConfig" {@attach enhanceAction}>
          <input type="hidden" name="kind" value="guest" />
          <input type="hidden" name="enabled" value={config.guest.enabled ? '1' : '0'} />
          <div class="flex flex-wrap gap-x-4 gap-y-2">
            <CheckboxField
              name="hideSsid"
              value="1"
              checked={config.guest.hideSsid}
              label="Hide guest SSID"
              class="min-h-0"
            />
          </div>

          <div class="grid grid-cols-[minmax(0,1.4fr)_minmax(140px,0.6fr)] gap-3 max-[760px]:grid-cols-1">
            <Field label="Guest SSID">
              <Input
                type="text"
                name="ssid"
                required
                maxlength={32}
                value={config.guest.ssid}
                autocomplete="off"
              />
            </Field>
            <Field label="Guest password">
              <Input
                type="password"
                name="password"
                minlength={8}
                maxlength={63}
                placeholder="Leave blank to keep current password"
                autocomplete="new-password"
              />
            </Field>
          </div>

          <FormFooter>
            <span class="text-[0.72rem] text-dim">Guest passwords use the same 8–63 character rules.</span>
            <Button variant="primary" type="submit">Save guest Wi-Fi</Button>
          </FormFooter>
        </form>
      </section>
    {/if}
  </GlassPanel>
{:catch error}
  <GlassPanel padding="lg">
    <PanelHeader eyebrow="Wireless" title="Wi-Fi configuration" />
    <LoadError message="Could not load Wi-Fi configuration." {error} />
  </GlassPanel>
{/await}
