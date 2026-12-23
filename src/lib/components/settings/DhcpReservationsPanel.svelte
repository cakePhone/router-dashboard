<script lang="ts">
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import HostMacField from './HostMacField.svelte';
  import Toggle from '../Toggle.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import Input from '../ui/Input.svelte';
  import LoadingBlock from '../ui/LoadingBlock.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import DhcpReservationRow from './DhcpReservationRow.svelte';
  import type { Device, DhcpReservation } from '../../types';

  let {
    reservations,
    hosts,
    loading = false,
  }: { reservations: DhcpReservation[]; hosts: Device[]; loading?: boolean } = $props();

  const availableHostCount = $derived(
    new Set(
      hosts
        .filter((host) => host.active !== false && host.mac)
        .map((host) => host.mac.trim().toUpperCase()),
    ).size,
  );

  let newEnabled = $state(true);
</script>

<GlassPanel padding="lg" class="relative z-[5] overflow-visible">
  <PanelHeader eyebrow="DHCP" title="Static reservations">
    {#snippet actions()}
      {#if loading && reservations.length === 0}
        <Badge tone="neutral">
          <span class="inline-block h-[0.7rem] w-16 animate-pulse rounded bg-white/10" aria-hidden="true"></span>
        </Badge>
      {:else}
        <Badge tone="neutral">{reservations.length} total</Badge>
      {/if}
    {/snippet}
  </PanelHeader>

  <Note class="mb-1">
    Edit the MAC address, reserved IP or enabled state of a reservation, or add a new one. Start
    typing on a MAC field to pick from currently connected hosts by MAC or hostname; custom MAC
    addresses remain valid. Changes are written to the router and apply to the Default LAN bridge.
  </Note>
  <p class="mb-3.5 text-[0.7rem] leading-[1.4] text-dim">
    {#if availableHostCount > 0}
      {availableHostCount} connected host{availableHostCount === 1 ? '' : 's'} available for
      autocomplete.
    {:else}
      No connected hosts are currently reported; enter a MAC address manually.
    {/if}
  </p>

  {#if loading && reservations.length === 0}
    <LoadingBlock class="mb-4 min-h-40" />
  {:else}
    {#if reservations.length > 0}
      <div class="mb-4 grid gap-[0.55rem]">
        {#each reservations as reservation, index (reservation.mac)}
          <DhcpReservationRow {reservation} {hosts} {index} />
        {/each}
      </div>
    {:else}
      <p class="text-[0.72rem] text-dim">No static reservations configured.</p>
    {/if}
  {/if}

  {#key reservations.length}
    <form class="grid gap-3 border-t border-border pt-3.5" method="POST" action="?/reservationSave" {@attach enhanceAction}>
      <div class="mb-2 flex flex-wrap items-center justify-between gap-2.5">
        <h3 class="text-[0.9rem]">Add reservation</h3>
      </div>
      <div class="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_auto] items-end gap-3 max-[760px]:grid-cols-1">
        <HostMacField
          hosts={hosts}
          name="mac"
          id="new-reservation-mac"
          fillIpId="new-reservation-ip"
        />
        <Field label="IP address">
          <Input
            class="font-mono"
            type="text"
            name="ip"
            id="new-reservation-ip"
            required
            placeholder="192.168.1.50"
            inputmode="decimal"
            autocomplete="off"
          />
        </Field>
        <div class="grid content-start gap-1.5">
          <span class="font-mono text-[0.6875rem] uppercase tracking-[0.06em] text-dim">Enabled</span>
          <div class="flex h-[38px] items-center">
            <Toggle
              bind:checked={newEnabled}
              label="New reservation enabled"
              type="button"
            />
            <input type="hidden" name="enabled" value={newEnabled ? '1' : '0'} />
          </div>
        </div>
      </div>
      <FormFooter>
        <span class="text-[0.72rem] text-dim">Reservations apply to the Default LAN bridge.</span>
        <Button variant="primary" type="submit">Add reservation</Button>
      </FormFooter>
    </form>
  {/key}
</GlassPanel>
