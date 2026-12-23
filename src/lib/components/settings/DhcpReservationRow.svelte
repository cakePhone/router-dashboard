<script lang="ts">
  import { untrack } from 'svelte';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import { enhanceAction } from '../../attachments';
  import Button from '../Button.svelte';
  import Toggle from '../Toggle.svelte';
  import ConfirmButton from '../ui/ConfirmButton.svelte';
  import Field from '../ui/Field.svelte';
  import Input from '../ui/Input.svelte';
  import HostMacField from './HostMacField.svelte';
  import type { Device, DhcpReservation } from '../../types';

  let {
    reservation,
    hosts,
    index,
  }: {
    reservation: DhcpReservation;
    hosts: Device[];
    index: number;
  } = $props();

  let mac = $state(untrack(() => reservation.mac));
  let ip = $state(untrack(() => reservation.ip));
  let enabled = $state(untrack(() => reservation.enabled));
  let previousReservation = untrack(() => reservation);

  const dirty = $derived(
    mac.trim().toUpperCase() !== reservation.mac.trim().toUpperCase() ||
      ip.trim() !== reservation.ip.trim() ||
      enabled !== reservation.enabled,
  );

  $effect(() => {
    const next = reservation;
    if (next === previousReservation) return;
    const draft = untrack(() => ({
      mac,
      ip,
      enabled,
      dirty,
    }));
    const matches =
      draft.mac.trim().toUpperCase() === next.mac.trim().toUpperCase() &&
      draft.ip.trim() === next.ip.trim() &&
      draft.enabled === next.enabled;
    previousReservation = next;
    if (!draft.dirty || matches) {
      mac = next.mac;
      ip = next.ip;
      enabled = next.enabled;
    }
  });
</script>

<div class="rounded-[0.7rem] border border-border bg-surface-soft/55 px-3 py-[0.7rem]">
  {#if reservation.description}
    <div class="mb-2 flex items-center gap-2.5 text-[0.72rem] text-dim">
      <span>{reservation.description}</span>
    </div>
  {/if}
  <div class="flex items-end gap-2.5 max-[760px]:flex-col max-[760px]:items-stretch">
    <form
      class="grid min-w-0 flex-1 grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_auto_auto] items-end gap-x-2.5 gap-y-2 max-[900px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] max-[620px]:grid-cols-1"
      method="POST"
      action="?/reservationSave"
      {@attach enhanceAction}
    >
      <input type="hidden" name="originalMac" value={reservation.mac} />
      <HostMacField
        hosts={hosts}
        value={mac}
        name="mac"
        id={`reservation-mac-${index}`}
        fillIpId={`reservation-ip-${index}`}
        onValueChange={(next) => (mac = next)}
      />
      <Field label="Reserved IP">
        <Input
          class="font-mono"
          type="text"
          name="ip"
          id={`reservation-ip-${index}`}
          bind:value={ip}
          required
          inputmode="decimal"
          placeholder="192.168.1.50"
          autocomplete="off"
        />
      </Field>
      <div class="grid content-start gap-1.5">
        <span class="font-mono text-[0.6875rem] uppercase tracking-[0.06em] text-dim">Enabled</span>
        <div class="flex h-[38px] items-center">
          <Toggle
            bind:checked={enabled}
            label={`${reservation.mac} reservation enabled`}
            type="button"
          />
        </div>
        <input type="hidden" name="enabled" value={enabled ? '1' : '0'} />
      </div>
      <div class="flex h-[38px] items-center">
        {#if dirty}
          <Button variant="soft" size="sm" type="submit">Save</Button>
        {/if}
      </div>
    </form>
    <form
      class="flex h-[38px] shrink-0 items-center max-[760px]:justify-end"
      method="POST"
      action="?/reservationDelete"
      {@attach enhanceAction}
    >
      <input type="hidden" name="mac" value={reservation.mac} />
      <ConfirmButton
        variant="danger"
        size="sm"
        ariaLabel={`Delete reservation for ${reservation.mac}`}
        title="Delete reservation?"
        message={`Delete reservation for ${reservation.mac}?`}
        confirmLabel="Delete"
      >
        <Trash2 size={15} />
      </ConfirmButton>
    </form>
  </div>
</div>
