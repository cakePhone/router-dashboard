<script lang="ts">
  import { untrack } from 'svelte';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import EmptyState from '../ui/EmptyState.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import FormGrid from '../ui/FormGrid.svelte';
  import Input from '../ui/Input.svelte';
  import LoadingBlock from '../ui/LoadingBlock.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import RadioField from '../ui/RadioField.svelte';
  import { cn } from '../../utils/cn';

  type Provider = 'dyndns' | 'noip';

  interface ProviderConfig {
    provider: Provider;
    enabled: boolean;
    state: number | null;
    status: string;
    userName: string;
    userDomain: string;
    hasPassword: boolean;
  }

  interface DdnsConfig {
    provider: Provider;
    dyndns: ProviderConfig;
    noip: ProviderConfig;
  }

  let { ddns, loading = false }: { ddns: DdnsConfig | null; loading?: boolean } = $props();

  let selectedProvider = $state<Provider>(untrack(() => ddns?.provider ?? 'dyndns'));
  let providerInitialized = untrack(() => ddns !== null);

  $effect(() => {
    if (providerInitialized || !ddns) return;
    providerInitialized = true;
    selectedProvider = ddns.provider;
  });

  const current = $derived(ddns ? ddns[selectedProvider] : null);

  function statusTone(config: ProviderConfig | null): 'success' | 'warn' | 'danger' | 'neutral' {
    if (!config || !config.enabled) return 'neutral';
    if (config.status === 'Success') return 'success';
    if (config.status === 'Connecting') return 'warn';
    if (config.status === 'Authentication failed' || config.status === 'Invalid domain') {
      return 'danger';
    }
    return 'neutral';
  }
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="DDNS" title="Dynamic DNS">
    {#snippet actions()}
      {#if current}
        <Badge tone={statusTone(current)} dot>{current.status}</Badge>
      {:else}
        <Badge tone="neutral">Unavailable</Badge>
      {/if}
    {/snippet}
  </PanelHeader>

  {#if loading && !ddns}
    <LoadingBlock class="min-h-64" />
  {:else if ddns && current}
    <Note class="mb-3.5">
      Keep a hostname pointed at the router's WAN address with DynDNS or No-IP. Only one provider
      is enabled at a time; saving an enabled provider disables the other. Saved passwords are
      never sent back to the browser—leave the field blank to keep the current password.
    </Note>

    <form class="grid gap-3" method="POST" action="?/ddnsSave" {@attach enhanceAction}>
      <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="Dynamic DNS provider">
        <RadioField
          name="provider"
          value="dyndns"
          label="DynDNS"
          checked={selectedProvider === 'dyndns'}
          onchange={() => (selectedProvider = 'dyndns')}
          class={cn(
            'min-h-0 rounded-[0.6rem] border border-border px-2.5 py-1.5 text-[0.8rem] text-muted',
            selectedProvider === 'dyndns' && 'border-brand/45 bg-brand/10 text-fg',
          )}
        />
        <RadioField
          name="provider"
          value="noip"
          label="No-IP"
          checked={selectedProvider === 'noip'}
          onchange={() => (selectedProvider = 'noip')}
          class={cn(
            'min-h-0 rounded-[0.6rem] border border-border px-2.5 py-1.5 text-[0.8rem] text-muted',
            selectedProvider === 'noip' && 'border-brand/45 bg-brand/10 text-fg',
          )}
        />
      </div>

      {#key selectedProvider}
        <div class="flex flex-wrap gap-x-4 gap-y-[0.4rem]">
          <CheckboxField
            name="enabled"
            value="1"
            checked={current.enabled}
            label={`Enable ${selectedProvider === 'dyndns' ? 'DynDNS' : 'No-IP'} updates`}
            class="min-h-0"
          />
          <CheckboxField name="connect" value="1" label="Log in after saving" class="min-h-0" />
        </div>

        <FormGrid columns={3}>
          <Field label="Username">
            <Input
              type="text"
              name="userName"
              maxlength={64}
              value={current.userName}
              autocomplete="off"
              placeholder="Account username"
            />
          </Field>
          <Field label="Domain name">
            <Input
              type="text"
              name="userDomain"
              maxlength={64}
              value={current.userDomain}
              autocomplete="off"
              placeholder={selectedProvider === 'dyndns'
                ? 'myhost.dyndns.org'
                : 'myhost.ddns.net'}
            />
          </Field>
          <Field label="Password">
            <Input
              type="password"
              name="password"
              maxlength={64}
              autocomplete="new-password"
              placeholder={current.hasPassword
                ? 'Leave blank to keep saved password'
                : 'Enter DDNS password'}
            />
          </Field>
        </FormGrid>

        <FormFooter>
          <span class="text-[0.72rem] text-dim">
            {#if current.enabled}
              {selectedProvider === 'dyndns' ? 'DynDNS' : 'No-IP'} is currently enabled
              ({current.status}).
            {:else}
              {selectedProvider === 'dyndns' ? 'DynDNS' : 'No-IP'} is currently disabled.
            {/if}
          </span>
          <Button variant="primary" type="submit">Save DDNS</Button>
        </FormFooter>
      {/key}
    </form>

    {#if current.enabled}
      <form
        class="mt-3.5 flex flex-wrap items-center gap-2.5 border-t border-border pt-3.5"
        method="POST"
        action="?/ddnsLogout"
        {@attach enhanceAction}
      >
        <input type="hidden" name="provider" value={selectedProvider} />
        <Button variant="ghost" size="sm" type="submit">
          Disconnect {selectedProvider === 'dyndns' ? 'DynDNS' : 'No-IP'}
        </Button>
        <span class="text-[0.72rem] text-dim">
          Sends logout (login=0) without deleting the saved account.
        </span>
      </form>
    {/if}
  {:else}
    <EmptyState description="Dynamic DNS settings are unavailable." />
  {/if}
</GlassPanel>
