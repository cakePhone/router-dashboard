<script lang="ts">
  import type { Device } from '../../types';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Banner from '../Banner.svelte';
  import Button from '../Button.svelte';
  import ConfirmButton from '../ui/ConfirmButton.svelte';
  import HostMacField from '../settings/HostMacField.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import EmptyState from '../ui/EmptyState.svelte';
  import Field from '../ui/Field.svelte';
  import FormGrid from '../ui/FormGrid.svelte';
  import Input from '../ui/Input.svelte';
  import RadioField from '../ui/RadioField.svelte';
  import SubPanelHeader from '../ui/SubPanelHeader.svelte';
  import Textarea from '../ui/Textarea.svelte';
  import { cn } from '../../utils/cn';
  import { DAY_NAMES, formatScheduleSummary, HOURS } from './format';
  import RuleRow from './RuleRow.svelte';
  import type { ActionData, FirewallExtraData } from './types';

  let {
    data,
    hosts,
    actionResult,
  }: {
    data: FirewallExtraData['parental'];
    hosts: Device[];
    actionResult: ActionData | null;
  } = $props();

  let adding = $state(false);
  let editingId = $state<string | null>(null);
  let handledResult = $state<ActionData | null>(null);
  let schedule = $state<number[]>([0, 0, 0, 0, 0, 0, 0]);
  let scheduleKey = $state<string | null>(null);

  const editing = $derived(
    editingId ? (data.rules.find((item) => item.id === editingId) ?? null) : null,
  );
  const showEditor = $derived(adding || editing !== null);
  const editorKey = $derived(adding ? 'new' : (editing?.id ?? null));

  $effect(() => {
    const result = actionResult;
    if (!result || result === handledResult) return;
    handledResult = result;
    if (result.success && (result.action === 'parentalSave' || result.action === 'parentalDelete')) {
      adding = false;
      editingId = null;
    }
  });

  $effect(() => {
    const key = editorKey;
    if (key === scheduleKey) return;
    scheduleKey = key;
    if (key === 'new') schedule = [0, 0, 0, 0, 0, 0, 0];
    else if (key && editing) schedule = [...editing.schedule];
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

  function isHourSelected(day: number, hour: number): boolean {
    return ((schedule[day] ?? 0) & (1 << hour)) !== 0;
  }

  function toggleHour(day: number, hour: number) {
    const next = [...schedule];
    next[day] = (next[day] ?? 0) ^ (1 << hour);
    schedule = next;
  }

  function clearSchedule() {
    schedule = [0, 0, 0, 0, 0, 0, 0];
  }
</script>

<div class="grid gap-3.5">
  <SubPanelHeader eyebrow="Time controls" title="Parental controls">
    {#snippet actions()}
      <Badge tone={data.enabled ? 'success' : 'neutral'}>
        Parental {data.enabled ? 'on' : 'off'}
      </Badge>
      <Badge tone={data.urlFilterEnabled ? 'accent' : 'neutral'}>
        URL filter {data.urlFilterEnabled ? 'on' : 'off'}
      </Badge>
      <Button variant="primary" size="sm" onclick={startAdd}>Add device schedule</Button>
    {/snippet}
  </SubPanelHeader>

  <p class="text-[0.75rem] leading-normal text-dim">
    Schedule when parental restrictions are effective for a device, using the router clock. URL
    filtering blocks or allows keywords/domains depending on the selected mode.
  </p>

  {#if data.error}
    <Banner tone="warn">Could not read parental control rules: {data.error}</Banner>
  {/if}

  {#key `${data.enabled}-${data.urlFilterEnabled}`}
    <form
      class="rounded-[0.75rem] border border-border bg-surface-soft/55 px-3.5 py-3"
      method="POST"
      action="?/parentalSettings"
      {@attach enhanceAction}
    >
      <div class="flex flex-wrap items-center gap-2.5">
        <CheckboxField
          name="parentalEnabled"
          value="1"
          checked={data.enabled}
          label="Enable parental controls"
          class="h-[38px] min-h-0 text-[0.8rem]"
        />
        <CheckboxField
          name="urlFilterEnabled"
          value="1"
          checked={data.urlFilterEnabled}
          label="Enable URL filtering"
          class="h-[38px] min-h-0 text-[0.8rem]"
        />
        <Button variant="soft" size="sm" type="submit">Save settings</Button>
      </div>
    </form>
  {/key}

  {#if showEditor}
    {#key editorKey}
      <form
        class="grid gap-3 rounded-[0.75rem] border border-brand/30 bg-surface-soft/70 p-3.5"
        method="POST"
        action="?/parentalSave"
        {@attach enhanceAction}
      >
        {#if editing}
          <input type="hidden" name="originalId" value={editing.id} />
        {/if}
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="text-[0.9rem]">{editing ? 'Edit device schedule' : 'Add device schedule'}</h4>
          <span class="text-[0.75rem] leading-normal text-dim">
            Effective hours: selected blocks restrict access.
          </span>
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
            id="parental-rule-mac"
            label="MAC address"
            placeholder="AA:BB:CC:DD:EE:FF"
          />
          <Field label="Description">
            <Input
              type="text"
              name="description"
              maxlength={15}
              required
              value={editing?.description ?? ''}
              placeholder="Homework"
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

        <div class="grid gap-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="grid gap-0.5">
              <span class="font-mono text-[0.6875rem] uppercase tracking-[0.06em] text-dim">
                Effective time schedule
              </span>
              <span class="text-[0.75rem] leading-normal text-dim">
                Click hour blocks to toggle; 00:00-24:00 router time.
              </span>
            </div>
            <Button variant="ghost" size="sm" onclick={clearSchedule}>Clear schedule</Button>
          </div>
          <div class="overflow-x-auto pb-0.5">
            <div class="grid min-w-[500px] gap-1">
              <div class="grid grid-cols-[2.4rem_repeat(24,minmax(14px,1fr))] items-center gap-[0.15rem]">
                <span class="font-mono text-[0.68rem] text-muted">Day</span>
                {#each HOURS as hour}
                  <span class="text-center font-mono text-[0.56rem] text-dim">{hour}</span>
                {/each}
              </div>
              {#each DAY_NAMES as day, dayIndex}
                <div class="grid grid-cols-[2.4rem_repeat(24,minmax(14px,1fr))] items-center gap-[0.15rem]">
                  <span class="font-mono text-[0.68rem] text-muted">{day}</span>
                  {#each HOURS as hour}
                    <button
                      type="button"
                      class={cn(
                        'grid h-[18px] place-items-center rounded-[3px] border border-border bg-black/35 p-0 transition',
                        isHourSelected(dayIndex, hour) && 'border-brand/60 bg-brand/35',
                      )}
                      aria-pressed={isHourSelected(dayIndex, hour)}
                      aria-label={`${day} ${String(hour).padStart(2, '0')}:00 to ${String(hour + 1).padStart(2, '0')}:00`}
                      title={`${day} ${String(hour).padStart(2, '0')}:00-${String(hour + 1).padStart(2, '0')}:00`}
                      onclick={() => toggleHour(dayIndex, hour)}
                    >
                      <span
                        class={cn(
                          'size-1.5 rounded-full',
                          isHourSelected(dayIndex, hour) && 'bg-white',
                        )}
                        aria-hidden="true"
                      ></span>
                    </button>
                  {/each}
                </div>
              {/each}
            </div>
          </div>
          <input type="hidden" name="schedule" value={JSON.stringify(schedule)} />
        </div>

        <div class="flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onclick={cancel}>Cancel</Button>
          <Button variant="primary" size="sm" type="submit">
            {editing ? 'Save changes' : 'Add device schedule'}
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
            <Badge tone={item.enabled ? 'success' : 'neutral'}>
              {item.enabled ? 'Enabled' : 'Disabled'}
            </Badge>
            {#if item.description}
              <span class="text-[0.72rem] text-dim">{item.description}</span>
            {/if}
          </div>
          <div class="break-anywhere font-mono text-[0.72rem] text-muted">{item.mac}</div>
          <div class="text-[0.7rem] leading-[1.45] text-dim">
            {formatScheduleSummary(item.schedule)}
          </div>
          {#snippet actions()}
            <Button variant="soft" size="sm" onclick={() => startEdit(item.id)}>Edit</Button>
            <form method="POST" action="?/parentalToggle" {@attach enhanceAction}>
              <input type="hidden" name="id" value={item.id} />
              <input type="hidden" name="enabled" value={item.enabled ? '0' : '1'} />
              <Button variant="ghost" size="sm" type="submit">
                {item.enabled ? 'Disable' : 'Enable'}
              </Button>
            </form>
            <form method="POST" action="?/parentalDelete" {@attach enhanceAction}>
                <input type="hidden" name="id" value={item.id} />
                <ConfirmButton
                  variant="danger"
                  size="sm"
                  title="Delete parental control rule?"
                  message={`Delete parental control rule for ${item.name || item.mac}?`}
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
    <EmptyState compact dashed description="No parental control schedules configured." />
  {/if}

  <div class="grid gap-2.5 border-t border-border pt-3.5">
    <div class="flex flex-wrap items-end justify-between gap-2">
      <div class="grid gap-0.5">
        <span class="font-mono text-[0.68rem] font-bold uppercase tracking-[0.12em] text-brand">Content restriction</span>
        <h4 class="text-base font-medium">URL filtering</h4>
      </div>
      {#if !data.urlFilterEnabled}
        <Badge tone="warn">URL filter is off</Badge>
      {/if}
    </div>
    <p class="text-[0.75rem] leading-normal text-dim">
      Enter one keyword or domain per line. Schemes, paths, trailing slashes, spaces and commas are
      stripped or rejected before saving to the router.
    </p>

    {#key data.urlMode}
      <form
        class="rounded-[0.75rem] border border-border bg-surface-soft/55 px-3.5 py-2.5"
        method="POST"
        action="?/parentalUrlMode"
        {@attach enhanceAction}
      >
        <div class="flex flex-wrap items-center gap-2.5">
          <span class="text-[0.75rem] leading-normal text-dim">Mode:</span>
          <RadioField
            name="mode"
            value="black"
            label="Blocklist"
            checked={data.urlMode === 'black'}
            class="h-[38px] min-h-0 text-[0.8rem]"
          />
          <RadioField
            name="mode"
            value="white"
            label="Allowlist"
            checked={data.urlMode === 'white'}
            class="h-[38px] min-h-0 text-[0.8rem]"
          />
          <Button variant="soft" size="sm" type="submit">Save mode</Button>
        </div>
      </form>
    {/key}

    <div class="grid grid-cols-2 gap-[0.7rem] max-[900px]:grid-cols-1">
      {#key data.urls.black.join('\n')}
        <form
          class="grid gap-2.5 rounded-[0.75rem] border border-border bg-surface-soft/55 p-3.5"
          method="POST"
          action="?/parentalUrls"
          {@attach enhanceAction}
        >
          <input type="hidden" name="mode" value="black" />
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h5 class="text-[0.82rem] font-medium">Blocked keywords</h5>
            <Badge tone="danger">{data.urls.black.length} entr{data.urls.black.length === 1 ? 'y' : 'ies'}</Badge>
          </div>
          <Field label="One keyword or domain per line">
            <Textarea
              class="min-h-28 font-mono"
              name="urls"
              rows={4}
              placeholder="social.example"
              value={data.urls.black.join('\n')}
            />
          </Field>
          <div class="flex flex-wrap items-center justify-end gap-2">
            <Button variant="soft" size="sm" type="submit">Save blocked list</Button>
          </div>
        </form>
      {/key}

      {#key data.urls.white.join('\n')}
        <form
          class="grid gap-2.5 rounded-[0.75rem] border border-border bg-surface-soft/55 p-3.5"
          method="POST"
          action="?/parentalUrls"
          {@attach enhanceAction}
        >
          <input type="hidden" name="mode" value="white" />
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h5 class="text-[0.82rem] font-medium">Allowed keywords</h5>
            <Badge tone="success">{data.urls.white.length} entr{data.urls.white.length === 1 ? 'y' : 'ies'}</Badge>
          </div>
          <Field label="One keyword or domain per line">
            <Textarea
              class="min-h-28 font-mono"
              name="urls"
              rows={4}
              placeholder="school.example"
              value={data.urls.white.join('\n')}
            />
          </Field>
          <div class="flex flex-wrap items-center justify-end gap-2">
            <Button variant="soft" size="sm" type="submit">Save allowed list</Button>
          </div>
        </form>
      {/key}
    </div>
  </div>
</div>
