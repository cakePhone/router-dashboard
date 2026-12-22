<script lang="ts">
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
  import Select from '../ui/Select.svelte';
  import SubPanelHeader from '../ui/SubPanelHeader.svelte';
  import { formatPortRange } from './format';
  import RuleRow from './RuleRow.svelte';
  import type { ActionData, FirewallExtraData, WanInterface } from './types';

  let {
    data,
    interfaces,
    interfacesError,
    actionResult,
  }: {
    data: FirewallExtraData['virtualServers'];
    interfaces: WanInterface[];
    interfacesError: string | null;
    actionResult: ActionData | null;
  } = $props();

  let adding = $state(false);
  let editingId = $state<string | null>(null);
  let handledResult = $state<ActionData | null>(null);

  const editing = $derived(
    editingId ? (data.items.find((item) => item.id === editingId) ?? null) : null,
  );
  const showEditor = $derived(adding || editing !== null);
  const editorKey = $derived(adding ? 'new' : (editing?.id ?? 'none'));
  const interfaceOptions = $derived.by(() => {
    const options = interfaces
      .filter((item) => item.eligible || item.id === editing?.interfaceId)
      .map((item) => ({ id: item.id, label: `${item.name} (${item.kind.toUpperCase()})` }));
    if (editing && !options.some((item) => item.id === editing.interfaceId)) {
      options.unshift({
        id: editing.interfaceId,
        label: editing.interfaceName || `${editing.kind.toUpperCase()} WAN`,
      });
    }
    return options;
  });
  const defaultInterfaceId = $derived(interfaceOptions[0]?.id ?? '');

  $effect(() => {
    const result = actionResult;
    if (!result || result === handledResult) return;
    handledResult = result;
    if (result.success && (result.action === 'vsSave' || result.action === 'vsDelete')) {
      adding = false;
      editingId = null;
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
  <SubPanelHeader eyebrow="Port forwarding" title="Virtual servers">
    {#snippet actions()}
      <Badge tone="neutral">{data.items.length} rule{data.items.length === 1 ? '' : 's'}</Badge>
      <Button variant="primary" size="sm" onclick={startAdd}>Add port forward</Button>
    {/snippet}
  </SubPanelHeader>

  <p class="text-[0.75rem] leading-normal text-dim">
    Forward an external WAN port or range to a LAN host. Changes are written to the router's NAT
    mapping table and take effect immediately.
  </p>

  {#if data.error}
    <Banner tone="warn">Could not read port forwarding rules: {data.error}</Banner>
  {/if}
  {#if interfacesError}
    <Banner tone="warn">WAN interfaces could not be read: {interfacesError}</Banner>
  {/if}
  {#if interfaceOptions.length === 0}
    <Banner tone="warn">
      No enabled NAT WAN interface is available, so new port forwarding rules cannot be added.
    </Banner>
  {/if}

  {#if showEditor}
    {#key editorKey}
      <form
        class="grid gap-3 rounded-[0.75rem] border border-brand/30 bg-surface-soft/70 p-3.5"
        method="POST"
        action="?/vsSave"
        {@attach enhanceAction}
      >
        {#if editing}
          <input type="hidden" name="id" value={editing.id} />
        {/if}
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="text-[0.9rem]">{editing ? 'Edit port forward' : 'Add port forward'}</h4>
          <span class="text-[0.75rem] leading-normal text-dim">
            Ports 1-65535, single port or start-end range.
          </span>
        </div>
        <FormGrid columns={3}>
          <Field label="Interface">
            <Select name="interfaceId" required>
              {#each interfaceOptions as option (option.id)}
                <option
                  value={option.id}
                  selected={option.id === (editing?.interfaceId ?? defaultInterfaceId)}
                >
                  {option.label}
                </option>
              {/each}
            </Select>
          </Field>
          <Field label="Service name">
            <Input
              type="text"
              name="serviceName"
              maxlength={15}
              required
              value={editing?.serviceName ?? ''}
              placeholder="HTTPS"
              autocomplete="off"
            />
          </Field>
          <Field label="Protocol">
            <Select name="protocol" required>
              {#each ['TCP', 'UDP', 'TCP or UDP'] as protocol}
                <option value={protocol} selected={(editing?.protocol ?? 'TCP') === protocol}>
                  {protocol}
                </option>
              {/each}
            </Select>
          </Field>
          <Field label="External port">
            <Input
              class="font-mono"
              type="text"
              name="externalPort"
              required
              value={editing ? formatPortRange(editing.externalPort, editing.externalPortEnd) : ''}
              placeholder="443 or 8000-8010"
              inputmode="numeric"
              autocomplete="off"
            />
          </Field>
          <Field label="Internal port">
            <Input
              class="font-mono"
              type="text"
              name="internalPort"
              value={editing ? formatPortRange(editing.internalPort, editing.internalPortEnd) : ''}
              placeholder="Same as external"
              inputmode="numeric"
              autocomplete="off"
            />
          </Field>
          <Field label="Internal IP">
            <Input
              class="font-mono"
              type="text"
              name="internalClient"
              required
              value={editing?.internalClient ?? ''}
              placeholder="192.168.1.50"
              inputmode="decimal"
              autocomplete="off"
            />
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
          <Button
            variant="primary"
            size="sm"
            type="submit"
            disabled={interfaceOptions.length === 0}
          >
            {editing ? 'Save changes' : 'Add port forward'}
          </Button>
        </div>
      </form>
    {/key}
  {/if}

  {#if data.items.length > 0}
    <div class="grid gap-[0.55rem]">
      {#each data.items as item (item.id)}
        <RuleRow>
          <div class="flex flex-wrap items-center gap-[0.55rem]">
            <strong class="text-[0.86rem]">{item.serviceName || 'Unnamed service'}</strong>
            <Badge tone={item.enabled ? 'success' : 'neutral'}>
              {item.enabled ? 'Enabled' : 'Disabled'}
            </Badge>
          </div>
          <div class="break-anywhere font-mono text-[0.72rem] text-muted">
            {item.interfaceName} · {item.protocol}
            {formatPortRange(item.externalPort, item.externalPortEnd)}
            <span class="mx-1 text-brand">→</span>
            {item.internalClient}:{formatPortRange(item.internalPort, item.internalPortEnd)}
          </div>
          {#snippet actions()}
            <Button variant="soft" size="sm" onclick={() => startEdit(item.id)}>Edit</Button>
            <form method="POST" action="?/vsToggle" {@attach enhanceAction}>
              <input type="hidden" name="id" value={item.id} />
              <input type="hidden" name="enabled" value={item.enabled ? '0' : '1'} />
              <Button variant="ghost" size="sm" type="submit">
                {item.enabled ? 'Disable' : 'Enable'}
              </Button>
            </form>
            <form method="POST" action="?/vsDelete" {@attach enhanceAction}>
                <input type="hidden" name="id" value={item.id} />
                <ConfirmButton
                  variant="danger"
                  size="sm"
                  title="Delete port forward?"
                  message={`Delete port forward "${item.serviceName || 'Unnamed service'}"?`}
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
    <EmptyState compact dashed description="No port forwarding rules configured." />
  {/if}
</div>
