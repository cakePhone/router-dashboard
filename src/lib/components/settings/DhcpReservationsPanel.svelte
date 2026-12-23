<script lang="ts">
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import HostMacField from './HostMacField.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import Input from '../ui/Input.svelte';
  import LoadingBlock from '../ui/LoadingBlock.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import type { Device, DhcpReservation } from '../../types';
  import ConfirmButton from '../ui/ConfirmButton.svelte';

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
        <div class="grid gap-[0.55rem] rounded-[0.7rem] border border-border bg-surface-soft/55 px-3 py-[0.7rem]">
          <form class="grid min-w-0 gap-[0.45rem]" method="POST" action="?/reservationSave" {@attach enhanceAction}>
            <input type="hidden" name="originalMac" value={reservation.mac} />
            {#if reservation.description}
              <div class="flex items-center gap-2.5 text-[0.72rem] text-dim">
                <span>{reservation.description}</span>
              </div>
            {/if}
            <div
              class="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_auto_auto] items-end gap-x-2.5 gap-y-2 max-[760px]:grid-cols-1"
            >
              <HostMacField
                hosts={hosts}
                value={reservation.mac}
                name="mac"
                id={`reservation-mac-${index}`}
                fillIpId={`reservation-ip-${index}`}
              />
              <Field label="Reserved IP">
                <Input
                  class="font-mono"
                  type="text"
                  name="ip"
                  id={`reservation-ip-${index}`}
                  value={reservation.ip}
                  required
                  inputmode="decimal"
                  placeholder="192.168.1.50"
                  autocomplete="off"
                />
              </Field>
              <CheckboxField
                name="enabled"
                value="1"
                checked={reservation.enabled}
                label="Enabled"
                class="h-[38px] min-h-0 max-[760px]:h-auto"
              />
              <Button variant="soft" size="sm" type="submit">Save</Button>
            </div>
          </form>
          <div class="flex flex-wrap items-center justify-end gap-[0.35rem]">
            <form method="POST" action="?/reservationToggle" {@attach enhanceAction}>
              <input type="hidden" name="mac" value={reservation.mac} />
              <input type="hidden" name="enabled" value={reservation.enabled ? '0' : '1'} />
              <Button variant="ghost" size="sm" type="submit">
                {reservation.enabled ? 'Disable' : 'Enable'}
              </Button>
            </form>
            <form method="POST" action="?/reservationDelete" {@attach enhanceAction}>
              <input type="hidden" name="mac" value={reservation.mac} />
              <ConfirmButton
                variant="danger"
                size="sm"
                title="Delete reservation?"
                message={`Delete reservation for ${reservation.mac}?`}
                confirmLabel="Delete"
              >
                Delete
              </ConfirmButton>
            </form>
          </div>
        </div>
      {/each}
    </div>
  {:else}
    <p class="text-[0.72rem] text-dim">No static reservations configured.</p>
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
        <CheckboxField
          name="enabled"
          value="1"
          checked={true}
          label="Enabled"
          class="h-[38px] min-h-0 self-end max-[760px]:h-auto"
        />
      </div>
      <FormFooter>
        <span class="text-[0.72rem] text-dim">Reservations apply to the Default LAN bridge.</span>
        <Button variant="primary" type="submit">Add reservation</Button>
      </FormFooter>
    </form>
  {/key}
  {/if}
</GlassPanel>
