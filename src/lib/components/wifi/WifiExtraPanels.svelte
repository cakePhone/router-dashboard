<script lang="ts">
  import { untrack } from 'svelte';
  import Lock from 'lucide-svelte/icons/lock';
  import RadioTower from 'lucide-svelte/icons/radio-tower';
  import SlidersHorizontal from 'lucide-svelte/icons/sliders-horizontal';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Banner from '../Banner.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import Toggle from '../Toggle.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import FormGrid from '../ui/FormGrid.svelte';
  import Input from '../ui/Input.svelte';
  import LoadError from '../ui/LoadError.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import Select from '../ui/Select.svelte';
  import type {
    AdvancedRadioSettings,
    GuestAccessSettings,
    RadioSettings,
    WpsInfo,
  } from '../../server/features/wifi-extra';

  let {
    wps,
    guestAccess,
    radio,
    advanced,
  }: {
    wps: WpsInfo;
    guestAccess: GuestAccessSettings;
    radio: RadioSettings;
    advanced: AdvancedRadioSettings;
  } = $props();

  let standard = $state(untrack(() => radio.standard));
  let bandwidth = $state(untrack(() => radio.bandwidth));
  let transmitPower = $state(untrack(() => radio.transmitPower));
  let security = $state(untrack(() => radio.security));
  let encryption = $state(untrack(() => radio.encryption));

  $effect(() => {
    standard = radio.standard;
    bandwidth = radio.bandwidth;
    transmitPower = radio.transmitPower;
    security = radio.security;
    encryption = radio.encryption;
  });

  const encryptionChoices = $derived.by(() => {
    const options = [
      { value: 'aes', label: 'AES (recommended)' },
      { value: 'tkip-aes', label: 'TKIP + AES (auto)' },
      { value: 'tkip', label: 'TKIP' },
      { value: 'none', label: 'None' },
      { value: 'keep', label: 'Keep current' },
    ];
    const current = String(encryption);
    if (current && !options.some((option) => option.value === current)) {
      options.push({ value: current, label: current });
    }
    return options;
  });

  const encryptionLocked = $derived(security === 'open' || security === 'keep');
  const passwordLocked = $derived(security === 'open' || security === 'keep');

  function handleSecurityChange(event: Event) {
    const value = (event.currentTarget as HTMLSelectElement).value;
    if (value === 'open') encryption = 'none';
    else if (value === 'keep') encryption = 'keep';
    else if (encryption === 'none' || encryption === 'keep' || !encryption) encryption = 'aes';
  }
</script>

<div class="grid gap-4">
  <div class="grid grid-cols-[repeat(auto-fit,minmax(320px,1fr))] gap-4">
    <GlassPanel padding="lg">
      <PanelHeader eyebrow="Wireless" title="WPS">
        {#snippet icon()}<Lock size={18} />{/snippet}
      </PanelHeader>

      {#if !wps.available}
        <LoadError message="WPS settings are unavailable." error={wps.error} />
      {:else}
        <Note class="mb-3.5">
          Wi-Fi Protected Setup lets compatible clients join without typing the password. The
          push-button and PIN pairing wizards are not exposed here. Enabling WPS requires SSID
          broadcast, so hidden SSID may be turned off.
        </Note>

        <div
          class="flex items-center justify-between gap-4 rounded-[0.8rem] border border-border bg-surface-soft/65 px-3 py-2.5"
        >
          <div class="grid gap-0.5">
            <strong class="text-[0.84rem]">WPS</strong>
            <span class="text-[0.72rem] text-dim">
              {wps.enabled ? 'Enabled' : 'Disabled'}
              {#if wps.state} · state {wps.state}{/if}
            </span>
          </div>
          <form method="POST" action="?/toggleWps" {@attach enhanceAction}>
            <input type="hidden" name="enabled" value={wps.enabled ? '0' : '1'} />
            <Toggle
              checked={wps.enabled}
              label={`${wps.enabled ? 'Disable' : 'Enable'} WPS`}
            />
          </form>
        </div>

        {#if wps.setupLocked}
          <Banner tone="warn" class="mt-3.5 mb-0">
            WPS setup is locked after repeated failed setup attempts. Disabling WPS is always safe.
          </Banner>
        {/if}
      {/if}
    </GlassPanel>

    <GlassPanel padding="lg">
      <PanelHeader eyebrow="Guest network" title="Guest access &amp; isolation">
        {#snippet actions()}
          <Badge tone={guestAccess.eachOtherAccess ? 'warn' : 'success'}>
            {guestAccess.eachOtherAccess ? 'Clients see each other' : 'Isolated'}
          </Badge>
        {/snippet}
      </PanelHeader>

      {#if !guestAccess.available}
        <LoadError message="Guest access settings are unavailable." error={guestAccess.error} />
      {:else}
        <Note class="mb-3.5">
          Controls what devices on the guest network can reach. Leaving guests unable to see each
          other also enables AP isolation on the guest VAP.
        </Note>

        <form class="grid gap-3" method="POST" action="?/saveGuestAccess" {@attach enhanceAction}>
          <div class="grid gap-2">
            <CheckboxField
              name="eachOtherAccess"
              value="1"
              checked={guestAccess.eachOtherAccess}
              label="Allow guests to see each other"
              class="min-h-0"
            />
            <CheckboxField
              name="lanAccess"
              value="1"
              checked={guestAccess.lanAccess}
              label="Allow guests to access the local network"
              class="min-h-0"
            />
            <CheckboxField
              name="usbAccess"
              value="1"
              checked={guestAccess.usbAccess}
              label="Allow guests to access USB storage sharing"
              class="min-h-0"
            />
          </div>

          <FormFooter>
            <span class="text-[0.72rem] text-dim">
              Guest network {(guestAccess.guestName ?? 'VAP')} · AP isolation
              {guestAccess.isolateClients ? 'on' : 'off'}
            </span>
            <Button variant="primary" type="submit">Save guest access</Button>
          </FormFooter>
        </form>
      {/if}
    </GlassPanel>
  </div>

  <GlassPanel padding="lg">
    <PanelHeader eyebrow="Host 2.4 GHz" title="Radio mode, width &amp; security">
      {#snippet icon()}<RadioTower size={18} />{/snippet}
    </PanelHeader>

    {#if !radio.available}
      <LoadError message="Radio settings are unavailable." error={radio.error} />
    {:else}
      <Banner tone="warn">
        <strong>Changing radio mode, width or security can disconnect wireless clients.</strong>
        <span>Current Wi-Fi passwords are never sent to the browser.</span>
      </Banner>

      <form class="grid gap-3" method="POST" action="?/saveRadio" {@attach enhanceAction}>
        <FormGrid columns={3}>
          <Field label="Wireless mode">
            <Select name="standard" bind:value={standard}>
              {#each radio.standardOptions as option (option.value)}
                <option value={option.value}>{option.label}</option>
              {/each}
            </Select>
          </Field>

          <Field label="Channel width">
            <Select name="bandwidth" bind:value={bandwidth}>
              {#each radio.bandwidthOptions as option (option.value)}
                <option value={option.value}>{option.label}</option>
              {/each}
            </Select>
          </Field>

          <Field label="Transmit power">
            <Select name="transmitPower" bind:value={transmitPower}>
              {#each radio.powerOptions as option (option.value)}
                <option value={option.value}>{option.label}</option>
              {/each}
            </Select>
          </Field>
        </FormGrid>

        <div class="mt-0.5 flex items-center justify-between gap-3 border-t border-border/65 pt-2.5 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-brand">
          <span>Security</span>
          <span class="font-medium normal-case tracking-normal text-dim">
            Current: {radio.currentSecurityLabel}
          </span>
        </div>

        <FormGrid columns={2}>
          <Field label="Security mode">
            <Select
              name="security"
              bind:value={security}
              onchange={handleSecurityChange}
            >
              {#each radio.securityOptions as option (option.value)}
                <option value={option.value}>{option.label}</option>
              {/each}
            </Select>
          </Field>

          <Field label="Encryption">
            <Select name="encryption" bind:value={encryption} disabled={encryptionLocked}>
              {#each encryptionChoices as option (option.value)}
                <option value={option.value}>{option.label}</option>
              {/each}
            </Select>
          </Field>
        </FormGrid>

        <Field
          label="New Wi-Fi password"
          hint="8–63 printable ASCII characters (or 64 hex). The current password is read only on the server when this field is left blank."
        >
          <Input
            type="password"
            name="password"
            minlength={8}
            maxlength={64}
            placeholder={radio.hasPassword
              ? 'Leave blank to keep the current password'
              : 'Enter a password (8–63 characters)'}
            autocomplete="new-password"
            disabled={passwordLocked}
          />
        </Field>

        <FormFooter>
          <span class="text-[0.72rem] text-dim">
            Security changes are sent with the existing password when left blank.
          </span>
          <Button variant="primary" type="submit">Save radio &amp; security</Button>
        </FormFooter>
      </form>
    {/if}
  </GlassPanel>

  <GlassPanel padding="lg">
    <PanelHeader eyebrow="Host 2.4 GHz" title="Advanced radio settings">
      {#snippet icon()}<SlidersHorizontal size={18} />{/snippet}
    </PanelHeader>

    {#if !advanced.available}
      <LoadError message="Advanced radio settings are unavailable." error={advanced.error} />
    {:else}
      <form class="grid gap-3" method="POST" action="?/saveAdvanced" {@attach enhanceAction}>
        <FormGrid columns={3}>
          <Field label="Beacon interval (ms)" hint="25–1000 ms">
            <Input
              type="number"
              name="beaconInterval"
              min="25"
              max="1000"
              step="1"
              required
              value={advanced.beaconInterval}
            />
          </Field>

          <Field label="RTS threshold" hint="1–2346 bytes">
            <Input
              type="number"
              name="rtsThreshold"
              min="1"
              max="2346"
              step="1"
              required
              value={advanced.rtsThreshold}
            />
          </Field>

          <Field label="Fragmentation threshold" hint="256–2346 bytes">
            <Input
              type="number"
              name="fragmentThreshold"
              min="256"
              max="2346"
              step="1"
              required
              value={advanced.fragmentThreshold}
            />
          </Field>

          <Field label="DTIM interval" hint="1–255 beacons">
            <Input
              type="number"
              name="dtimInterval"
              min="1"
              max="255"
              step="1"
              required
              value={advanced.dtimInterval}
            />
          </Field>

          <Field
            label="Group key update interval (s)"
            hint="0 disables periodic rotation; otherwise 10–10000 s"
          >
            <Input
              type="number"
              name="groupKeyUpdateInterval"
              min="0"
              max="10000"
              step="1"
              required
              value={advanced.groupKeyUpdateInterval}
            />
          </Field>
        </FormGrid>

        <div class="flex flex-wrap gap-x-5 gap-y-2">
          <CheckboxField
            name="wmm"
            value="1"
            checked={advanced.wmm}
            label="Enable WMM"
            class="min-h-0"
          />
          <CheckboxField
            name="shortGi"
            value="1"
            checked={advanced.shortGi}
            label="Enable Short GI"
            class="min-h-0"
          />
          <CheckboxField
            name="isolateClients"
            value="1"
            checked={advanced.isolateClients}
            label="Enable AP isolation (isolate wireless clients)"
            class="min-h-0"
          />
        </div>

        <FormFooter>
          <span class="text-[0.72rem] text-dim">
            AP isolation is mirrored to host VAP rows where supported.
          </span>
          <Button variant="primary" type="submit">Save advanced settings</Button>
        </FormFooter>
      </form>
    {/if}
  </GlassPanel>
</div>
