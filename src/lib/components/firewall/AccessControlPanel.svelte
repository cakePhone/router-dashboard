<script lang="ts">
  import type { Device } from '../../types';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Banner from '../Banner.svelte';
  import Button from '../Button.svelte';
  import ConfirmButton from '../ui/ConfirmButton.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import EmptyState from '../ui/EmptyState.svelte';
  import Field from '../ui/Field.svelte';
  import FormGrid from '../ui/FormGrid.svelte';
  import Input from '../ui/Input.svelte';
  import RadioField from '../ui/RadioField.svelte';
  import Select from '../ui/Select.svelte';
  import SubPanelHeader from '../ui/SubPanelHeader.svelte';
  import RuleRow from './RuleRow.svelte';
  import HostMacField from '../settings/HostMacField.svelte';
  import type { ActionData, FirewallExtraData } from './types';

  let {
    data,
    hosts,
    actionResult,
  }: {
    data: FirewallExtraData['acl'];
    hosts: Device[];
    actionResult: ActionData | null;
  } = $props();

  let adding = $state(false);
  let editingId = $state<string | null>(null);
  let handledResult = $state<ActionData | null>(null);

  const editing = $derived(
    editingId ? (data.rules.find((item) => item.id === editingId) ?? null) : null,
  );
  const showEditor = $derived(adding || editing !== null);
  const editorKey = $derived(adding ? 'new' : (editing?.id ?? 'none'));

  $effect(() => {
    const result = actionResult;
    if (!result || result === handledResult) return;
    handledResult = result;
    if (
      result.success &&
      (result.action === 'aclSave' || result.action === 'aclDelete' || result.action === 'aclSettings')
    ) {
      if (result.action === 'aclSave' || result.action === 'aclDelete') {
        adding = false;
        editingId = null;
      }
    }
  });

  function startAdd() {
    editingId = null;
    adding = true;
  }

  function startEdit(id: string) {
    adding = false;
    editingId = id;
  }

  function cancel() {
    adding = false;
    editingId = null;
  }
</script>

<div class="grid gap-3.5">
  <SubPanelHeader eyebrow="Device filtering" title="Access control">
    {#snippet actions()}
      <Badge tone={data.enabled ? 'success' : 'neutral'}>
        Firewall {data.enabled ? 'on' : 'off'}
      </Badge>
      <Badge tone={data.mode === 'black' ? 'danger' : 'success'}>
        {data.mode === 'black' ? 'Blacklist' : 'Whitelist'} mode
      </Badge>
      <Button variant="primary" size="sm" onclick={startAdd}>Add device rule</Button>
    {/snippet}
  </SubPanelHeader>

  <p class="text-[0.75rem] leading-normal text-dim">
    Access control filters LAN devices by MAC address using the router firewall. Blacklist blocks
    listed devices; whitelist blocks everything except listed devices.
  </p>

  {#if data.error}
    <Banner tone="warn">Could not read access control rules: {data.error}</Banner>
  {/if}

  {#key `${data.enabled}-${data.mode}`}
    <form
      class="rounded-[0.75rem] border border-border bg-surface-soft/55 px-3.5 py-3"
      method="POST"
      action="?/aclSettings"
      {@attach enhanceAction}
    >
      <div class="flex flex-wrap items-center gap-2.5">
        <CheckboxField
          name="enabled"
          value="1"
          checked={data.enabled}
          label="Enable firewall"
          class="h-[38px] min-h-0 text-[0.8rem]"
        />
        <RadioField
          name="mode"
          value="black"
          label="Blacklist"
          checked={data.mode === 'black'}
          class="h-[38px] min-h-0 text-[0.8rem]"
        />
        <RadioField
          name="mode"
          value="white"
          label="Whitelist"
          checked={data.mode === 'white'}
          class="h-[38px] min-h-0 text-[0.8rem]"
        />
        <Button variant="soft" size="sm" type="submit">Save firewall mode</Button>
      </div>
    </form>
  {/key}

  {#if showEditor}
    {#key editorKey}
      <form
        class="grid gap-3 rounded-[0.75rem] border border-brand/30 bg-surface-soft/70 p-3.5"
        method="POST"
        action="?/aclSave"
        {@attach enhanceAction}
      >
        {#if editing}
          <input type="hidden" name="originalId" value={editing.id} />
        {/if}
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="text-[0.9rem]">{editing ? 'Edit device rule' : 'Add device rule'}</h4>
          <span class="text-[0.75rem] leading-normal text-dim">The router stores this rule as name#MAC.</span>
        </div>
        <FormGrid columns={4}>
          <Field label="Device name">
            <Input
              type="text"
              name="name"
              maxlength={32}
              required
              value={editing?.name ?? ''}
              placeholder="Kids tablet"
              autocomplete="off"
            />
          </Field>
          <HostMacField
            hosts={hosts}
            value={editing?.mac ?? ''}
            name="mac"
            id="acl-rule-mac"
            label="MAC address"
            placeholder="AA:BB:CC:DD:EE:FF"
          />
          <Field label="List">
            <Select name="kind" required>
              <option value="black" selected={(editing?.kind ?? data.mode) === 'black'}>
                Blacklist (block device)
              </option>
              <option value="white" selected={(editing?.kind ?? data.mode) === 'white'}>
                Whitelist (allow device)
              </option>
            </Select>
          </Field>
          <CheckboxField
            name="enabled"
            value="1"
            checked={editing ? editing.enabled : true}
            label="Enabled"
            class="h-[38px] min-h-0 self-end text-[0.8rem]"
          />
        </FormGrid>
        <div class="flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onclick={cancel}>Cancel</Button>
          <Button variant="primary" size="sm" type="submit">
            {editing ? 'Save changes' : 'Add device rule'}
          </Button>
        </div>
      </form>
    {/key}
  {/if}

  {#if data.rules.length > 0}
    <div class="grid gap-[0.55rem]">
      {#each data.rules as item (item.id)}
        <RuleRow>
          <div class="flex flex-wrap items-center gap-[0.55rem]">
            <strong class="text-[0.86rem]">{item.name || 'Unnamed device'}</strong>
            <Badge tone={item.kind === 'black' ? 'danger' : 'success'}>
              {item.kind === 'black' ? 'Blacklist' : 'Whitelist'}
            </Badge>
            <Badge tone={item.enabled ? 'success' : 'neutral'}>
              {item.enabled ? 'Enabled' : 'Disabled'}
            </Badge>
          </div>
          <div class="break-anywhere font-mono text-[0.72rem] text-muted">{item.mac}</div>
          {#snippet actions()}
            <Button variant="soft" size="sm" onclick={() => startEdit(item.id)}>Edit</Button>
            <form method="POST" action="?/aclToggle" {@attach enhanceAction}>
              <input type="hidden" name="id" value={item.id} />
              <input type="hidden" name="enabled" value={item.enabled ? '0' : '1'} />
              <Button variant="ghost" size="sm" type="submit">
                {item.enabled ? 'Disable' : 'Enable'}
              </Button>
            </form>
            <form method="POST" action="?/aclDelete" {@attach enhanceAction}>
                <input type="hidden" name="id" value={item.id} />
                <ConfirmButton
                  variant="danger"
                  size="sm"
                  title="Delete access control rule?"
                  message={`Delete access control rule for ${item.name || item.mac}?`}
                  confirmLabel="Delete"
                >
                  Delete
                </ConfirmButton>
              </form>
          {/snippet}
        </RuleRow>
      {/each}
    </div>
  {:else}
    <EmptyState compact dashed description="No access control device rules configured." />
  {/if}
</div>
