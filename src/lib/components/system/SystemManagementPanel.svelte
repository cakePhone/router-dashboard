<script lang="ts">
  import Globe from 'lucide-svelte/icons/globe';
  import Lock from 'lucide-svelte/icons/lock';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import FormGrid from '../ui/FormGrid.svelte';
  import Input from '../ui/Input.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import type { SystemManagementState } from './types';
  import ConfirmButton from '../ui/ConfirmButton.svelte';

  let { management }: { management: SystemManagementState } = $props();
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="Access" title="Administration &amp; remote access">
    {#snippet actions()}
      {#if management.available}
        <Badge tone={management.remoteEnabled ? 'warn' : 'neutral'} dot>
          Remote {management.remoteEnabled ? 'on' : 'off'}
        </Badge>
        <Badge tone={management.localHttpsEnabled ? 'success' : 'neutral'}>
          Local HTTPS {management.localHttpsEnabled ? 'on' : 'off'}
        </Badge>
      {/if}
    {/snippet}
    {#snippet icon()}<Globe size={18} />{/snippet}
  </PanelHeader>

  {#if !management.available}
    <Note>
      Management settings are not available from this router connection.
      {#if management.error}<span class="mt-1.5 block text-danger">{management.error}</span>{/if}
    </Note>
  {:else}
    <Note class="mb-3.5">
      These values map to the router's HTTP, application and Telnet configuration objects. Admin
      passwords and TLS certificate fields are intentionally not exposed here; change those in the
      router's own administration page.
    </Note>

    <section class="grid gap-2.5">
      <div class="flex items-start justify-between gap-3 text-dim">
        <div>
          <h3 class="text-[0.9rem] font-semibold text-fg">Local management</h3>
          <Note>LAN-side web interface ports, HTTPS and optional allow-list.</Note>
        </div>
        <Lock size={16} class="mt-1 shrink-0" />
      </div>

      <form
        class="grid gap-3"
        method="POST"
        action="?/localManagement"
        {@attach enhanceAction}
      >
        <FormGrid columns={3}>
          <Field label="Local HTTP port">
            <Input
              type="number"
              name="localHttpPort"
              min="1"
              max="65535"
              required
              value={management.localHttpPort}
            />
          </Field>
          <Field label="Local HTTPS port">
            <Input
              type="number"
              name="localHttpsPort"
              min="1"
              max="65535"
              required
              value={management.localHttpsPort}
            />
          </Field>
          <Field label="Allowed local IP/MAC">
            <Input
              type="text"
              name="localHost"
              value={management.localHost}
              placeholder="Any (no restriction)"
              autocomplete="off"
            />
          </Field>
        </FormGrid>

        <CheckboxField
          name="localHttpsEnabled"
          value="1"
          checked={management.localHttpsEnabled}
          label="Enable local management over HTTPS"
          class="min-h-0"
        />

        <FormFooter>
          <span class="text-[0.72rem] leading-[1.45] text-dim">
            Port may be 80/443 or 1024–65535. Leave the allow-list blank to accept any local
            address.
          </span>
          <ConfirmButton
            variant="soft"
            size="md"
            title="Save local management settings?"
            message="Save local management settings? Changing the HTTP/HTTPS port or protocol can disconnect this dashboard; you may need to open the router on the new address."
            confirmLabel="Save local management"
          >
            Save local management
          </ConfirmButton>
        </FormFooter>
      </form>
    </section>

    <div class="my-4 h-px bg-border"></div>

    <section class="grid gap-2.5">
      <div class="flex items-start justify-between gap-3 text-dim">
        <div>
          <h3 class="text-[0.9rem] font-semibold text-fg">Remote management</h3>
          <Note>WAN-side web administration, HTTPS and source allow-list.</Note>
        </div>
        <Badge tone={management.remoteEnabled ? 'warn' : 'neutral'}>
          {management.remoteEnabled ? 'Exposed' : 'Disabled'}
        </Badge>
      </div>

      <form
        class="grid gap-3"
        method="POST"
        action="?/remoteManagement"
        {@attach enhanceAction}
      >
        <div class="flex flex-wrap gap-x-4 gap-y-2">
          <CheckboxField
            name="remoteEnabled"
            value="1"
            checked={management.remoteEnabled}
            label="Enable remote management"
            class="min-h-0"
          />
          <CheckboxField
            name="remoteHttpsEnabled"
            value="1"
            checked={management.remoteHttpsEnabled}
            label="Use HTTPS for remote management"
            class="min-h-0"
          />
        </div>

        <FormGrid columns={2}>
          <Field label="Remote management port">
            <Input
              type="number"
              name="remotePort"
              min="1"
              max="65535"
              required
              value={management.remotePort}
            />
          </Field>
          <Field label="Allowed remote IP/MAC">
            <Input
              type="text"
              name="remoteHost"
              value={management.remoteHost}
              placeholder="Everyone (no restriction)"
              autocomplete="off"
            />
          </Field>
        </FormGrid>

        <Note>
          Select HTTPS for encrypted remote access. Leave the allow-list blank to allow everyone;
          enter one IP or MAC address to restrict remote management to that source.
        </Note>

        <FormFooter>
          <span class="text-[0.72rem] leading-[1.45] text-dim">
            Changes take effect immediately when saved.
          </span>
          <ConfirmButton
            variant={management.remoteEnabled ? 'soft' : 'primary'}
            size="md"
            confirmTone={management.remoteEnabled ? 'primary' : 'danger'}
            title="Save remote management settings?"
            message={management.remoteEnabled
              ? 'Save remote management settings? Changing remote management can expose the router administration page to the internet or lock you out of it.'
              : 'Save remote management settings? Enabling remote management exposes the router administration page to the internet.'}
            confirmLabel="Save remote management"
          >
            Save remote management
          </ConfirmButton>
        </FormFooter>
      </form>
    </section>

    {#if management.telnetEnabled !== undefined}
      <div class="my-4 h-px bg-border"></div>

      <section class="grid gap-2.5">
        <div class="flex items-start justify-between gap-3 text-dim">
          <div>
            <h3 class="text-[0.9rem] font-semibold text-fg">Telnet</h3>
            <Note>Plaintext command-line access on the LAN.</Note>
          </div>
          <Badge tone={management.telnetEnabled ? 'warn' : 'neutral'} dot>
            {management.telnetEnabled ? 'Enabled' : 'Disabled'}
          </Badge>
        </div>

        <form method="POST" action="?/telnet" {@attach enhanceAction}>
          <input type="hidden" name="enabled" value={management.telnetEnabled ? '0' : '1'} />
          <ConfirmButton
            variant={management.telnetEnabled ? 'ghost' : 'danger'}
            size="md"
            confirmTone={management.telnetEnabled ? 'danger' : 'danger'}
            title={management.telnetEnabled ? 'Disable Telnet access?' : 'Enable Telnet access?'}
            message={management.telnetEnabled
              ? 'Disable Telnet access?'
              : 'Enable Telnet access? Telnet is unencrypted and should only be used temporarily.'}
            confirmLabel={management.telnetEnabled ? 'Disable Telnet' : 'Enable Telnet'}
          >
            {management.telnetEnabled ? 'Disable Telnet' : 'Enable Telnet'}
          </ConfirmButton>
        </form>
      </section>
    {/if}
  {/if}
</GlassPanel>
