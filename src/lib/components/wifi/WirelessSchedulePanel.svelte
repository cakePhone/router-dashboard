<script lang="ts">
  import CalendarClock from 'lucide-svelte/icons/calendar-clock';
  import Pencil from 'lucide-svelte/icons/pencil';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import Toggle from '../Toggle.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import FormGrid from '../ui/FormGrid.svelte';
  import LoadError from '../ui/LoadError.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import Select from '../ui/Select.svelte';
  import { cn } from '../../utils/cn';
  import type { ScheduleDay, WirelessSchedule } from '../../server/features/wifi-extra';

  let { schedule }: { schedule: WirelessSchedule } = $props();

  const dayOptions: Array<{ value: ScheduleDay; label: string }> = [
    { value: 'sun', label: 'Sun' },
    { value: 'mon', label: 'Mon' },
    { value: 'tue', label: 'Tue' },
    { value: 'wed', label: 'Wed' },
    { value: 'thu', label: 'Thu' },
    { value: 'fri', label: 'Fri' },
    { value: 'sat', label: 'Sat' },
  ];
  const timeOptions = Array.from({ length: 49 }, (_, index) => index);

  let editingStack = $state<string | null>(null);
  let start = $state('12');
  let end = $state('24');
  let everyday = $state(true);
  let days = $state<string[]>([]);

  const editingItem = $derived(
    editingStack ? (schedule.items.find((item) => item.stack === editingStack) ?? null) : null,
  );

  function formatTime(index: number): string {
    if (index >= 48) return '24:00';
    const hour = Math.floor(index / 2);
    const minutes = index % 2 === 1 ? '30' : '00';
    return `${String(hour).padStart(2, '0')}:${minutes}`;
  }

  function repeatLabel(item: { everyday: boolean; days: ScheduleDay[] }): string {
    if (item.everyday) return 'Every day';
    const labels = dayOptions
      .filter((day) => item.days.includes(day.value))
      .map((day) => day.label);
    return labels.length ? labels.join(', ') : 'No days';
  }

  function resetForm() {
    editingStack = null;
    start = '12';
    end = '24';
    everyday = true;
    days = [];
  }

  function editItem(item: { stack: string; start: number; end: number; everyday: boolean; days: ScheduleDay[] }) {
    editingStack = item.stack;
    start = String(item.start);
    end = String(item.end === 0 ? 48 : item.end);
    everyday = item.everyday;
    days = [...item.days];
  }
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="Wireless" title="Wireless schedule">
    {#snippet icon()}<CalendarClock size={18} />{/snippet}
  </PanelHeader>

  {#if !schedule.available}
    <LoadError message="Wireless scheduling is unavailable." error={schedule.error} />
  {:else}
    <Note class="mb-3.5">
      Turn wireless radios off during scheduled hours. Up to {schedule.maxItems} schedules can be
      stored; each window applies to the whole 2.4 GHz wireless radio.
    </Note>

    <div
      class="flex items-center justify-between gap-4 rounded-[0.8rem] border border-border bg-surface-soft/65 px-3 py-2.5"
    >
      <div class="grid gap-0.5">
        <strong class="text-[0.84rem]">Schedule enabled</strong>
        <span class="text-[0.72rem] text-dim">
          {schedule.enabled ? 'Radios follow the off schedule' : 'Schedule is not active'}
        </span>
      </div>
      <div class="flex items-center gap-3">
        <Badge tone={schedule.enabled ? 'warn' : 'neutral'}>
          {schedule.enabled ? 'On' : 'Off'}
        </Badge>
        <form method="POST" action="?/toggleSchedule" {@attach enhanceAction}>
          <input type="hidden" name="enabled" value={schedule.enabled ? '0' : '1'} />
          <Toggle
            checked={schedule.enabled}
            label={`${schedule.enabled ? 'Disable' : 'Enable'} wireless schedule`}
          />
        </form>
      </div>
    </div>

    <div class="my-3.5 grid gap-2">
      {#if schedule.items.length === 0}
        <p class="text-[0.78rem] text-dim">No wireless off schedules are configured.</p>
      {:else}
        {#each schedule.items as item (item.stack)}
          <div
            class="flex items-center justify-between gap-3 rounded-[0.7rem] border border-border bg-surface-soft/45 px-3 py-2.5"
          >
            <div class="grid gap-0.5">
              <strong class="text-[0.82rem]">Off {item.label}</strong>
              <span class="text-[0.72rem] text-dim">{repeatLabel(item)}</span>
            </div>
            <div class="flex items-center gap-[0.4rem]">
              <Button variant="soft" size="sm" onclick={() => editItem(item)}>
                <Pencil size={14} /> Edit
              </Button>
              <form method="POST" action="?/deleteSchedule" {@attach enhanceAction}>
                <input type="hidden" name="stack" value={item.stack} />
                <Button
                  variant="ghost"
                  size="sm"
                  type="submit"
                  ariaLabel={`Delete schedule ${item.label}`}
                >
                  <Trash2 size={14} />
                </Button>
              </form>
            </div>
          </div>
        {/each}
      {/if}
    </div>

    <form
      class="grid gap-3 border-t border-border/65 pt-3.5"
      method="POST"
      action="?/saveSchedule"
      {@attach enhanceAction}
    >
      <div class="flex items-center justify-between gap-3 text-[0.8rem] font-semibold text-muted">
        <span>{editingItem ? `Editing ${editingItem.label}` : 'Add a schedule'}</span>
        {#if editingItem}
          <Button variant="ghost" size="sm" type="button" onclick={resetForm}>Cancel edit</Button>
        {/if}
      </div>

      <input type="hidden" name="stack" value={editingItem?.stack ?? ''} />

      <FormGrid columns={2}>
        <Field label="Turn off from">
          <Select name="start" bind:value={start}>
            {#each timeOptions as index (index)}
              <option value={String(index)}>{formatTime(index)}</option>
            {/each}
          </Select>
        </Field>

        <Field label="Turn off until">
          <Select name="end" bind:value={end}>
            {#each timeOptions as index (index)}
              <option value={String(index)}>{formatTime(index)}</option>
            {/each}
          </Select>
        </Field>
      </FormGrid>

      <div class="grid gap-2">
        <CheckboxField
          name="everyday"
          value="1"
          bind:checked={everyday}
          label="Every day"
          class="min-h-0"
        />

        <div class="flex flex-wrap gap-x-4 gap-y-2">
          {#each dayOptions as day (day.value)}
            <label
              class={cn(
                'inline-flex min-h-[38px] items-center gap-[0.45rem] text-[0.8rem] text-muted',
                everyday && 'opacity-45',
              )}
            >
              <input
                type="checkbox"
                class="size-4 shrink-0 accent-[var(--accent)]"
                name="days"
                value={day.value}
                bind:group={days}
                disabled={everyday}
              />
              <span>{day.label}</span>
            </label>
          {/each}
        </div>
      </div>

      <FormFooter>
        <span class="text-[0.72rem] text-dim">
          Times crossing midnight continue into the next day. The router accepts at most 4 schedules.
        </span>
        <Button
          variant="primary"
          type="submit"
          disabled={!editingItem && schedule.items.length >= schedule.maxItems}
        >
          {editingItem ? 'Update schedule' : 'Add schedule'}
        </Button>
      </FormFooter>
    </form>
  {/if}
</GlassPanel>
