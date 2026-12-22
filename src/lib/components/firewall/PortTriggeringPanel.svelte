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
  import RuleRow from './RuleRow.svelte';
  import type { ActionData, FirewallExtraData, WanInterface } from './types';

  let {
    data,
    interfaces,
    interfacesError,
    actionResult,
  }: {
    data: FirewallExtraData['portTriggers'];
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
    if (result.success && (result.action === 'ptSave' || result.action === 'ptDelete')) {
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
  <SubPanelHeader eyebrow="Dynamic NAT" title="Port triggering">
    {#snippet actions()}
      <Badge tone="neutral">{data.items.length} rule{data.items.length === 1 ? '' : 's'}</Badge>
      <Button variant="primary" size="sm" onclick={startAdd}>Add port trigger</Button>
    {/snippet}
  </SubPanelHeader>

  <p class="text-[0.75rem] leading-normal text-dim">
    Triggering opens the listed incoming ports when an outbound connection uses the trigger port.
    The open port field accepts a port, ranges, or a comma-separated list.
  </p>

  {#if data.error}
    <Banner tone="warn">Could not read port triggering rules: {data.error}</Banner>
  {/if}
  {#if interfacesError}
    <Banner tone="warn">WAN interfaces could not be read: {interfacesError}</Banner>
  {/if}
  {#if interfaceOptions.length === 0}
    <Banner tone="warn">
      No enabled NAT WAN interface is available, so new port triggering rules cannot be added.
    </Banner>
  {/if}

  {#if showEditor}
    {#key editorKey}
      <form
        class="grid gap-3 rounded-[0.75rem] border border-brand/30 bg-surface-soft/70 p-3.5"
        method="POST"
        action="?/ptSave"
        {@attach enhanceAction}
      >
        {#if editing}
          <input type="hidden" name="id" value={editing.id} />
        {/if}
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="text-[0.9rem]">{editing ? 'Edit port trigger' : 'Add port trigger'}</h4>
          <span class="text-[0.75rem] leading-normal text-dim">
            Open ports: 6112, 2000-2038, 51200-51201,51210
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
          <Field label="Application name">
            <Input
              type="text"
              name="applicationName"
              maxlength={15}
              required
              value={editing?.applicationName ?? ''}
              placeholder="Battle.net"
              autocomplete="off"
            />
          </Field>
          <Field label="Trigger port">
            <Input
              class="font-mono"
              type="text"
              name="triggerPort"
              required
              value={editing?.triggerPort ? String(editing.triggerPort) : ''}
              placeholder="6112"
              inputmode="numeric"
              autocomplete="off"
            />
          </Field>
          <Field label="Trigger protocol">
            <Select name="triggerProtocol" required>
              {#each ['TCP', 'UDP', 'TCP or UDP'] as protocol}
                <option
                  value={protocol}
                  selected={(editing?.triggerProtocol || 'TCP or UDP') === protocol}
                >
                  {protocol}
                </option>
              {/each}
            </Select>
          </Field>
          <Field label="Open port(s)">
            <Input
              class="font-mono"
              type="text"
              name="openPort"
              required
              value={editing?.openPort ?? ''}
              placeholder="6112 or 51200-51201,51210"
              autocomplete="off"
            />
          </Field>
          <Field label="Open protocol">
            <Select name="openProtocol" required>
              {#each ['TCP', 'UDP', 'TCP or UDP'] as protocol}
                <option
                  value={protocol}
                  selected={(editing?.openProtocol || 'TCP or UDP') === protocol}
                >
                  {protocol}
                </option>
              {/each}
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
          <Button
            variant="primary"
            size="sm"
            type="submit"
            disabled={interfaceOptions.length === 0}
          >
            {editing ? 'Save changes' : 'Add port trigger'}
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
            <strong class="text-[0.86rem]">{item.applicationName || 'Unnamed application'}</strong>
            <Badge tone={item.enabled ? 'success' : 'neutral'}>
              {item.enabled ? 'Enabled' : 'Disabled'}
            </Badge>
          </div>
          <div class="break-anywhere font-mono text-[0.72rem] text-muted">
            {item.interfaceName} · trigger {item.triggerProtocol} {item.triggerPort}
            <span class="mx-1 text-brand">→</span>
            open {item.openProtocol} {item.openPort}
          </div>
          {#snippet actions()}
            <Button variant="soft" size="sm" onclick={() => startEdit(item.id)}>Edit</Button>
            <form method="POST" action="?/ptToggle" {@attach enhanceAction}>
              <input type="hidden" name="id" value={item.id} />
              <input type="hidden" name="enabled" value={item.enabled ? '0' : '1'} />
              <Button variant="ghost" size="sm" type="submit">
                {item.enabled ? 'Disable' : 'Enable'}
              </Button>
            </form>
            <form method="POST" action="?/ptDelete" {@attach enhanceAction}>
                <input type="hidden" name="id" value={item.id} />
                <ConfirmButton
                  variant="danger"
                  size="sm"
                  title="Delete port trigger?"
                  message={`Delete port trigger "${item.applicationName || 'Unnamed application'}"?`}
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
    <EmptyState compact dashed description="No port triggering rules configured." />
  {/if}
</div>
