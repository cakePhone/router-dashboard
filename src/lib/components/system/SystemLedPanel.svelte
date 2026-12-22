<script lang="ts">
  import Lightbulb from 'lucide-svelte/icons/lightbulb';
  import Moon from 'lucide-svelte/icons/moon';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import DetailList from '../ui/DetailList.svelte';
  import DetailRow from '../ui/DetailRow.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import FormGrid from '../ui/FormGrid.svelte';
  import Input from '../ui/Input.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import type { SystemLedState } from './types';

  let { led }: { led: SystemLedState } = $props();

  function minutesToTime(minutes: number): string {
    const safe = Number.isFinite(minutes) ? Math.min(Math.max(Math.round(minutes), 0), 1439) : 0;
    return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
  }
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="Status lights" title="LED &amp; night mode">
    {#snippet actions()}
      {#if led.available}
        <Badge tone={led.enabled ? 'success' : 'neutral'} dot>
          LED {led.enabled ? 'on' : 'off'}
        </Badge>
        <Badge tone={led.nightMode ? 'accent' : 'neutral'}>
          Night mode {led.nightMode ? 'on' : 'off'}
        </Badge>
      {/if}
    {/snippet}
    {#snippet icon()}<Lightbulb size={18} />{/snippet}
  </PanelHeader>

  {#if !led.available}
    <Note>
      LED settings are not available from this router connection.
      {#if led.error}<span class="mt-1.5 block text-danger">{led.error}</span>{/if}
    </Note>
  {:else}
    <DetailList>
      <DetailRow label="Router clock" mono value={led.currentTime ?? 'Not reported'} />
      <DetailRow label="Time format" value={`${led.timeMode}-hour`} />
      <DetailRow
        label="Night mode window"
        mono
        value={`${minutesToTime(led.startTime)} – ${minutesToTime(led.endTime)}`}
      />
    </DetailList>

    <form class="mt-3.5 flex flex-wrap items-center gap-2.5" method="POST" action="?/ledPower" {@attach enhanceAction}>
      <input type="hidden" name="enabled" value={led.enabled ? '0' : '1'} />
      <Button variant={led.enabled ? 'ghost' : 'primary'} type="submit">
        <Lightbulb size={16} />
        {led.enabled ? 'Turn LED off' : 'Turn LED on'}
      </Button>
      <span class="text-[0.72rem] leading-[1.45] text-dim">
        Turning the LED off hides the status light until it is turned back on.
      </span>
    </form>

    <div class="my-4 h-px bg-border"></div>

    <form class="grid gap-3" method="POST" action="?/ledSchedule" {@attach enhanceAction}>
      <CheckboxField
        name="nightMode"
        value="1"
        checked={led.nightMode}
        label="Enable night mode"
        class="min-h-0"
      />

      <FormGrid columns={2}>
        <Field label="LED off time">
          <Input
            type="time"
            name="startTime"
            required
            value={minutesToTime(led.startTime)}
          />
        </Field>
        <Field label="LED on time">
          <Input
            type="time"
            name="endTime"
            required
            value={minutesToTime(led.endTime)}
          />
        </Field>
      </FormGrid>

      <Note>
        Night mode turns the router LEDs off between these times using the router's clock. Saving
        also turns the LED control on, matching the router's own page.
      </Note>

      <FormFooter>
        <span class="text-[0.72rem] leading-[1.45] text-dim">Uses the router's local time.</span>
        <Button variant="primary" type="submit">Save LED schedule</Button>
      </FormFooter>
    </form>
  {/if}
</GlassPanel>
