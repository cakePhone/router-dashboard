<script lang="ts">
  import Pencil from 'lucide-svelte/icons/pencil';
  import Plus from 'lucide-svelte/icons/plus';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Banner from '../Banner.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import Toggle from '../Toggle.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import EmptyState from '../ui/EmptyState.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import Input from '../ui/Input.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import Select from '../ui/Select.svelte';
  import type { VpnClientEntry } from '../../server/features/vpn';
  import ConfirmButton from '../ui/ConfirmButton.svelte';

  let { enabled, clients }: { enabled: boolean; clients: VpnClientEntry[] } = $props();

  let editingId = $state<string | null>(null);
  let newType = $state('pptp');

  let editDescription = $state('');
  let editServer = $state('');
  let editUsername = $state('');
  let editPassword = $state('');
  let editEncryption = $state('auto');
  let editEnabled = $state(false);
  let editKillSwitch = $state(false);
  let editSeen = {
    description: '',
    server: '',
    username: '',
    encryption: 'auto',
    enabled: false,
    killSwitch: false,
  };

  const editingClient = $derived(
    editingId ? (clients.find((client) => client.id === editingId) ?? null) : null,
  );

  function resetEditDraft(client: VpnClientEntry): void {
    editDescription = client.description;
    editServer = client.server ?? '';
    editUsername = client.username;
    editPassword = '';
    editEncryption = client.encryption ?? 'auto';
    editEnabled = client.enabled;
    editKillSwitch = client.killSwitch;
    editSeen = {
      description: client.description,
      server: client.server ?? '',
      username: client.username,
      encryption: client.encryption ?? 'auto',
      enabled: client.enabled,
      killSwitch: client.killSwitch,
    };
  }

  function toggleEdit(client: VpnClientEntry): void {
    if (editingId === client.id) {
      editingId = null;
      return;
    }
    editingId = client.id;
    resetEditDraft(client);
  }

  $effect(() => {
    if (!editingId) return;
    const current = editingClient;
    if (!current) {
      editingId = null;
      return;
    }
    const next = {
      description: current.description,
      server: current.server ?? '',
      username: current.username,
      encryption: current.encryption ?? 'auto',
      enabled: current.enabled,
      killSwitch: current.killSwitch,
    };
    if (next.description !== editSeen.description) {
      editSeen.description = next.description;
      editDescription = next.description;
    }
    if (next.server !== editSeen.server) {
      editSeen.server = next.server;
      editServer = next.server;
    }
    if (next.username !== editSeen.username) {
      editSeen.username = next.username;
      editUsername = next.username;
    }
    if (next.encryption !== editSeen.encryption) {
      editSeen.encryption = next.encryption;
      editEncryption = next.encryption;
    }
    if (next.enabled !== editSeen.enabled) {
      editSeen.enabled = next.enabled;
      editEnabled = next.enabled;
    }
    if (next.killSwitch !== editSeen.killSwitch) {
      editSeen.killSwitch = next.killSwitch;
      editKillSwitch = next.killSwitch;
    }
  });

  function typeLabel(type: VpnClientEntry['type']): string {
    if (type === 'openvpn') return 'OpenVPN';
    if (type === 'pptp') return 'PPTP';
    return 'L2TPv2';
  }

  function typeTone(type: VpnClientEntry['type']): 'accent' | 'neutral' | 'violet' {
    if (type === 'openvpn') return 'accent';
    if (type === 'l2tp') return 'violet';
    return 'neutral';
  }

  function statusTone(status: string): 'success' | 'warn' | 'neutral' {
    if (status === 'Connected') return 'success';
    if (status === 'Connecting') return 'warn';
    return 'neutral';
  }
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="VPN client" title="Client profiles">
    {#snippet actions()}
      <Badge tone={enabled ? 'accent' : 'neutral'} dot>
        {enabled ? 'VPN client on' : 'VPN client off'}
      </Badge>
      <form method="POST" action="?/toggleVpnClient" {@attach enhanceAction}>
        <input type="hidden" name="enabled" value={enabled ? '0' : '1'} />
        <Toggle checked={enabled} label={enabled ? 'Disable VPN client' : 'Enable VPN client'} />
      </form>
    {/snippet}
  </PanelHeader>

  <Note class="mb-3.5">
    Manage VPN client profiles for OpenVPN, PPTP and L2TPv2. Only one profile is connected at a
    time; connecting a profile disconnects the previously active one. Passwords are never sent back
    to the browser.
  </Note>

  {#if !enabled}
    <Banner tone="warn">
      <strong>VPN client is turned off.</strong>
      <span>Turn it on to connect a profile.</span>
    </Banner>
  {/if}

  {#if clients.length === 0}
    <EmptyState description="No VPN client profiles are configured on the router." />
  {:else}
    <div class="grid gap-[0.65rem]">
      {#each clients as client (client.id)}
        <article class="grid gap-[0.7rem] rounded-[0.75rem] border border-border bg-surface-soft/55 px-3.5 py-3">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="grid min-w-0 gap-[0.35rem]">
              <div class="flex flex-wrap gap-[0.35rem]">
                <Badge tone={typeTone(client.type)}>{typeLabel(client.type)}</Badge>
                <Badge tone={statusTone(client.status)} dot>{client.status}</Badge>
                {#if client.killSwitch}<Badge tone="neutral">Kill switch</Badge>{/if}
                {#if client.type === 'openvpn' && client.manual}
                  <Badge tone="neutral">Manual CA</Badge>
                {/if}
              </div>
              <h3 class="break-anywhere text-[0.96rem]">{client.description || 'Unnamed profile'}</h3>
              <div class="flex flex-wrap gap-x-[0.8rem] gap-y-[0.3rem] text-[0.72rem] text-dim">
                {#if client.type === 'openvpn'}
                  <span>{client.username ? `User ${client.username}` : 'No username'}</span>
                  <span>{client.hasPassword ? 'Password stored' : 'No password'}</span>
                {:else}
                  <span class="font-mono">{client.server || 'No server'}</span>
                  <span>User {client.username || '—'}</span>
                  {#if client.type === 'pptp'}
                    <span>
                      Encryption {client.encryption === 'max'
                        ? 'Max (MPPE)'
                        : client.encryption === 'none'
                          ? 'None'
                          : 'Auto'}
                    </span>
                  {/if}
                {/if}
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-end gap-[0.35rem]">
              <form method="POST" action="?/toggleEntry" {@attach enhanceAction}>
                <input type="hidden" name="type" value={client.type} />
                <input type="hidden" name="stack" value={client.stack} />
                <input type="hidden" name="enabled" value={client.enabled ? '0' : '1'} />
                <Button
                  variant={client.enabled ? 'soft' : 'primary'}
                  size="sm"
                  type="submit"
                  disabled={!enabled}
                >
                  {client.enabled ? 'Disconnect' : 'Connect'}
                </Button>
              </form>
              <Button
                variant="ghost"
                size="sm"
                type="button"
                onclick={() => toggleEdit(client)}
              >
                <Pencil size={15} />
                {editingId === client.id ? 'Cancel' : 'Edit'}
              </Button>
              <form method="POST" action="?/deleteClient" {@attach enhanceAction}>
                <input type="hidden" name="type" value={client.type} />
                <input type="hidden" name="stack" value={client.stack} />
                <ConfirmButton
                  variant="danger"
                  size="sm"
                  title="Delete VPN profile?"
                  message={`Delete VPN profile "${client.description || 'Unnamed profile'}"?`}
                  confirmLabel="Delete"
                >
                  Delete
                </ConfirmButton>
              </form>
            </div>
          </div>

          {#if editingId === client.id}
            <form
              class="grid gap-3 border-t border-border/60 pt-3"
              method="POST"
              action="?/saveClient"
              {@attach enhanceAction}
            >
              <input type="hidden" name="mode" value="edit" />
              <input type="hidden" name="type" value={client.type} />
              <input type="hidden" name="stack" value={client.stack} />

              <div class="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-[0.7rem]">
                <Field label="Description">
                  <Input
                    type="text"
                    name="description"
                    maxlength={64}
                    required
                    bind:value={editDescription}
                    autocomplete="off"
                  />
                </Field>

                {#if client.type !== 'openvpn'}
                  <Field label="VPN server">
                    <Input
                      class="font-mono"
                      type="text"
                      name="server"
                      required
                      bind:value={editServer}
                      placeholder="vpn.example.net"
                      autocomplete="off"
                    />
                  </Field>
                {/if}

                <Field label="Username">
                  <Input
                    type="text"
                    name="username"
                    maxlength={64}
                    required={client.type !== 'openvpn'}
                    bind:value={editUsername}
                    autocomplete="off"
                  />
                </Field>

                <Field
                  label="Password"
                  hint={client.hasPassword
                    ? 'Leave blank to keep the stored password.'
                    : 'No password is currently stored.'}
                >
                  <Input
                    type="password"
                    name="password"
                    maxlength={64}
                    bind:value={editPassword}
                    placeholder={client.hasPassword
                      ? 'Leave blank to keep the current password'
                      : client.type === 'openvpn'
                        ? 'Optional'
                        : 'Enter password'}
                    autocomplete="new-password"
                  />
                </Field>

                {#if client.type === 'pptp'}
                  <Field label="Encryption">
                    <Select name="encryption" bind:value={editEncryption}>
                      <option value="auto">Auto</option>
                      <option value="max">Max (MPPE)</option>
                      <option value="none">None</option>
                    </Select>
                  </Field>
                {:else}
                  <input type="hidden" name="encryption" value="auto" />
                {/if}
              </div>

              <FormFooter>
                <div class="flex flex-wrap gap-x-4 gap-y-1.5">
                  <CheckboxField
                    name="enabled"
                    value="1"
                    bind:checked={editEnabled}
                    label="Enable this profile"
                    class="min-h-0"
                  />
                  <CheckboxField
                    name="killSwitch"
                    value="1"
                    bind:checked={editKillSwitch}
                    label="VPN kill switch"
                    class="min-h-0"
                  />
                </div>
                <div class="flex flex-wrap gap-[0.4rem]">
                  <Button variant="ghost" size="sm" type="button" onclick={() => (editingId = null)}>
                    Cancel
                  </Button>
                  <Button variant="primary" size="sm" type="submit">Save changes</Button>
                </div>
              </FormFooter>
            </form>
          {/if}
        </article>
      {/each}
    </div>
  {/if}

  <div class="mt-4.5 border-t border-border pt-4">
    <div class="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
      <h3 class="text-[0.92rem]">Add VPN profile</h3>
      <span class="text-[0.72rem] text-dim">
        PPTP and L2TPv2 can be added here. OpenVPN requires an .ovpn import in the router UI.
      </span>
    </div>
    {#key clients.length}
      <form class="grid gap-3" method="POST" action="?/saveClient" {@attach enhanceAction}>
        <input type="hidden" name="mode" value="add" />
        <div class="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-[0.7rem]">
          <Field label="VPN type">
            <Select name="type" bind:value={newType}>
              <option value="pptp">PPTP</option>
              <option value="l2tp">L2TPv2</option>
            </Select>
          </Field>
          <Field label="Description">
            <Input
              type="text"
              name="description"
              maxlength={64}
              required
              placeholder="Office VPN"
              autocomplete="off"
            />
          </Field>
          <Field label="VPN server">
            <Input
              class="font-mono"
              type="text"
              name="server"
              required
              placeholder="vpn.example.net"
              autocomplete="off"
            />
          </Field>
          <Field label="Username">
            <Input type="text" name="username" maxlength={64} required autocomplete="off" />
          </Field>
          <Field label="Password">
            <Input
              type="password"
              name="password"
              maxlength={64}
              required
              autocomplete="new-password"
            />
          </Field>
          {#if newType === 'pptp'}
            <Field label="Encryption">
              <Select name="encryption">
                <option value="auto">Auto</option>
                <option value="max">Max (MPPE)</option>
                <option value="none">None</option>
              </Select>
            </Field>
          {:else}
            <input type="hidden" name="encryption" value="auto" />
          {/if}
        </div>
        <FormFooter>
          <div class="flex flex-wrap gap-x-4 gap-y-1.5">
            <CheckboxField
              name="enabled"
              value="1"
              checked={true}
              label="Enable this profile"
              class="min-h-0"
            />
            <CheckboxField
              name="killSwitch"
              value="1"
              label="VPN kill switch"
              class="min-h-0"
            />
          </div>
          <Button variant="primary" type="submit">
            <Plus size={16} />
            Add profile
          </Button>
        </FormFooter>
      </form>
    {/key}
  </div>
</GlassPanel>
