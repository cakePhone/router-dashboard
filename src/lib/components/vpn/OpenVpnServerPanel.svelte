<script lang="ts">
  import { untrack } from 'svelte';
  import KeyRound from 'lucide-svelte/icons/key-round';
  import ShieldCheck from 'lucide-svelte/icons/shield-check';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Banner from '../Banner.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import FormGrid from '../ui/FormGrid.svelte';
  import Input from '../ui/Input.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import RadioField from '../ui/RadioField.svelte';
  import type { OpenVpnServerConfig } from '../../server/features/vpn';
  import ConfirmButton from '../ui/ConfirmButton.svelte';

  let { server }: { server: OpenVpnServerConfig } = $props();

  let enabled = $state(untrack(() => server.enabled));
  let proto = $state<'UDP' | 'TCP'>(untrack(() => server.proto));
  let port = $state<string | number>(untrack(() => String(server.port)));
  let subnetAddress = $state(untrack(() => server.subnetAddress));
  let subnetMask = $state(untrack(() => server.subnetMask));
  let access = $state<1 | 2>(untrack(() => server.access));
  const seen = {
    enabled: untrack(() => server.enabled),
    proto: untrack(() => server.proto),
    port: untrack(() => server.port),
    subnetAddress: untrack(() => server.subnetAddress),
    subnetMask: untrack(() => server.subnetMask),
    access: untrack(() => server.access),
  };

  $effect(() => {
    const next = {
      enabled: server.enabled,
      proto: server.proto,
      port: server.port,
      subnetAddress: server.subnetAddress,
      subnetMask: server.subnetMask,
      access: server.access,
    };
    if (next.enabled !== seen.enabled) {
      seen.enabled = next.enabled;
      enabled = next.enabled;
    }
    if (next.proto !== seen.proto) {
      seen.proto = next.proto;
      proto = next.proto;
    }
    if (next.port !== seen.port) {
      seen.port = next.port;
      port = String(next.port);
    }
    if (next.subnetAddress !== seen.subnetAddress) {
      seen.subnetAddress = next.subnetAddress;
      subnetAddress = next.subnetAddress;
    }
    if (next.subnetMask !== seen.subnetMask) {
      seen.subnetMask = next.subnetMask;
      subnetMask = next.subnetMask;
    }
    if (next.access !== seen.access) {
      seen.access = next.access;
      access = next.access;
    }
  });

  const certTone: 'success' | 'warn' | 'danger' = $derived(
    server.certificateReady ? 'success' : server.certificateGenerating ? 'warn' : 'danger',
  );
  const certLabel: string = $derived(
    server.certificateReady
      ? 'Certificate ready'
      : server.certificateGenerating
        ? 'Generating certificate…'
        : 'Certificate missing',
  );
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="VPN server" title="OpenVPN server">
    {#snippet actions()}
      <Badge tone={server.enabled ? 'accent' : 'neutral'} dot>
        {server.enabled ? 'Enabled' : 'Disabled'}
      </Badge>
      <Badge tone={certTone} dot>{certLabel}</Badge>
    {/snippet}
    {#snippet icon()}<ShieldCheck size={18} />{/snippet}
  </PanelHeader>

  <Note class="mb-3.5">
    Configure the router's OpenVPN server endpoint. The router's private key and certificate
    contents are never read back or displayed here.
  </Note>

  {#if server.enabled && !server.certificateReady && !server.certificateGenerating}
    <Banner tone="warn">
      <strong>No server certificate is present.</strong>
      <span>Generate a certificate before clients try to connect.</span>
    </Banner>
  {/if}

  <form class="grid gap-3.5" method="POST" action="?/saveOpenVpn" {@attach enhanceAction}>
    <CheckboxField
      name="enabled"
      value="1"
      bind:checked={enabled}
      label="Enable VPN server"
      class="min-h-0"
    />

    <FormGrid columns={2}>
      <fieldset class="m-0 grid gap-1.5 border-0 p-0">
        <legend class="mb-1.5 w-full p-0 font-mono text-[0.6875rem] uppercase tracking-[0.06em] text-dim">
          Service type
        </legend>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <RadioField
            name="proto"
            value="UDP"
            label="UDP"
            checked={proto === 'UDP'}
            onchange={() => (proto = 'UDP')}
            class="min-h-0 text-[0.82rem]"
          />
          <RadioField
            name="proto"
            value="TCP"
            label="TCP"
            checked={proto === 'TCP'}
            onchange={() => (proto = 'TCP')}
            class="min-h-0 text-[0.82rem]"
          />
        </div>
      </fieldset>

      <Field label="Service port" hint="1024–65534; ports used by other router services are rejected.">
        <Input
          class="font-mono"
          type="number"
          name="port"
          min="1024"
          max="65534"
          step="1"
          required
          bind:value={port}
        />
      </Field>
    </FormGrid>

    <FormGrid columns={2}>
      <Field label="VPN subnet">
        <Input
          class="font-mono"
          type="text"
          name="subnetAddress"
          required
          bind:value={subnetAddress}
          placeholder="10.8.0.0"
          inputmode="decimal"
          autocomplete="off"
        />
      </Field>
      <Field label="VPN netmask" hint="Allowed range: 255.255.0.0 to 255.255.255.240.">
        <Input
          class="font-mono"
          type="text"
          name="subnetMask"
          required
          bind:value={subnetMask}
          placeholder="255.255.255.0"
          inputmode="decimal"
          autocomplete="off"
        />
      </Field>
    </FormGrid>

    <fieldset class="m-0 grid gap-1.5 border-0 p-0">
      <legend class="mb-1.5 w-full p-0 font-mono text-[0.6875rem] uppercase tracking-[0.06em] text-dim">
        Client access
      </legend>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <RadioField
          name="access"
          value="1"
          label="Home network only"
          checked={access === 1}
          onchange={() => (access = 1)}
          class="min-h-0 text-[0.82rem]"
        />
        <RadioField
          name="access"
          value="2"
          label="Internet and home network"
          checked={access === 2}
          onchange={() => (access = 2)}
          class="min-h-0 text-[0.82rem]"
        />
      </div>
    </fieldset>

    <FormFooter>
      <span class="text-[0.72rem] text-dim">
        Server currently {server.enabled ? 'enabled' : 'disabled'} on {server.proto}/{server.port}.
      </span>
      <Button variant="primary" type="submit">Save OpenVPN settings</Button>
    </FormFooter>
  </form>

  <div
    class="mt-4.5 flex flex-wrap items-center justify-between gap-3.5 border-t border-border pt-4"
  >
    <div class="max-w-[62ch]">
      <span class="font-mono text-[0.68rem] font-bold uppercase tracking-[0.12em] text-brand">Certificate</span>
      <h3 class="mt-0.5 mb-1.5 text-[0.95rem]">Server certificate</h3>
      <Note>
        {#if server.certificateGenerating}
          The router is generating a certificate and key. This can take a while; the status updates
          automatically.
        {:else if server.certificateReady}
          A certificate is present on the router. Regenerating it may require clients to import a
          fresh configuration.
        {:else}
          No certificate is present. Generate one before enabling VPN clients.
        {/if}
      </Note>
    </div>
    <form method="POST" action="?/generateCertificate" {@attach enhanceAction}>
      <ConfirmButton
        variant="soft"
        size="md"
        title="Generate a new server certificate?"
        message="Generate a new OpenVPN server certificate? Existing client configurations may need to be re-imported."
        confirmLabel="Generate certificate"
        disabled={server.certificateGenerating}
      >
        <KeyRound size={16} />
        {server.certificateGenerating ? 'Generating…' : 'Generate certificate'}
      </ConfirmButton>
    </form>
  </div>

  <Note class="mt-3.5 border-t border-border/60 pt-3.5">
    Exporting the OpenVPN configuration file is not offered by this dashboard because the download
    contains the server's private key material and client credentials. Use the router's own web UI
    if you need to export a client profile.
  </Note>
</GlassPanel>
