<script lang="ts">
  import Gauge from 'lucide-svelte/icons/gauge';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import DetailList from '../ui/DetailList.svelte';
  import DetailRow from '../ui/DetailRow.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import Input from '../ui/Input.svelte';
  import LoadError from '../ui/LoadError.svelte';
  import LoadingBlock from '../ui/LoadingBlock.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import Select from '../ui/Select.svelte';
  import { formatBytes } from '../../format';
  import type { PromiseResource } from '../../promise-resource.svelte';
  import type { LteDataSettings } from './types';

  let { data }: { data: PromiseResource<LteDataSettings> } = $props();
  const config = $derived(data.value);

  const MB = 1_048_576;
  const GB = 1_073_741_824;

  function splitBytes(bytes: number | null): { value: string; unit: 'MB' | 'GB' } {
    if (!bytes || bytes <= 0) return { value: '', unit: 'GB' };
    if (bytes >= GB) {
      return { value: String(Number((bytes / GB).toFixed(3))), unit: 'GB' };
    }
    return { value: String(Number((bytes / MB).toFixed(3))), unit: 'MB' };
  }

  function usagePercent(used: number | null, limit: number | null): number | null {
    if (!used || !limit || limit <= 0) return null;
    return Math.max(0, Math.min(100, (used / limit) * 100));
  }
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="LTE usage" title="Data limit &amp; plan">
    {#snippet icon()}<Gauge size={18} />{/snippet}
  </PanelHeader>

  {#if data.loading && !config}
    <LoadingBlock class="min-h-24 rounded-[0.8rem]" />
  {:else if data.error && !config}
    <LoadError message="Could not load data settings." error={data.error} />
  {:else if config}
    <div class="mb-2.5 flex flex-wrap items-center gap-2.5">
      <Badge tone={config.enabled ? 'success' : 'neutral'} dot>
        {config.enabled ? 'Data limit on' : 'Data limit off'}
      </Badge>
      <Badge tone={config.monthlyReset ? 'accent' : 'neutral'}>
        {config.monthlyReset ? `Resets day ${config.resetDay}` : 'Total statistics'}
      </Badge>
    </div>

    <DetailList>
      <DetailRow
        label={config.monthlyReset ? 'Monthly used' : 'Total used'}
        value={formatBytes(config.usedBytes)}
      />
      <DetailRow
        label="Data allowance"
        value={config.limitBytes ? formatBytes(config.limitBytes) : 'Not set'}
      />
      <DetailRow label="Usage alert" value={`${config.warningPercent}% of allowance`} />
      <DetailRow label="SMS alert number" mono value={config.smsAlertNumber || 'Not set'} />
    </DetailList>

    {#if usagePercent(config.usedBytes, config.limitBytes) !== null}
      <div
        class="mt-1.5 mb-1 h-[0.45rem] overflow-hidden rounded-full border border-border bg-black/35"
        aria-label={`Data usage ${(usagePercent(config.usedBytes, config.limitBytes) ?? 0).toFixed(0)}% of allowance`}
      >
        <div
          class="h-full rounded-full bg-[linear-gradient(90deg,var(--accent),var(--accent-2))]"
          style={`width: ${usagePercent(config.usedBytes, config.limitBytes) ?? 0}%`}
        ></div>
      </div>
      <span class="text-[0.72rem] text-dim">
        {(usagePercent(config.usedBytes, config.limitBytes) ?? 0).toFixed(0)}% of the configured
        allowance used.
      </span>
    {/if}

    <Note class="mt-2.5 mb-3.5">
      The router disconnects mobile data when usage reaches the limit. Saving writes the data
      limit, usage alert, optional SMS alert number and monthly statistics reset day to the LTE
      interface; correcting usage resets the router counter.
    </Note>

    <form class="grid gap-2.5 border-t border-border pt-3.5" method="POST" action="?/dataSettings" {@attach enhanceAction}>
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <h3 class="text-[0.88rem]">Data limit</h3>
        <CheckboxField
          name="enabled"
          value="1"
          checked={config.enabled}
          label="Enable data limit"
          class="min-h-0 text-[0.78rem]"
        />
      </div>

      <div class="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] items-end gap-2.5">
        <Field label="Total allowance">
          <Input
            class="font-mono"
            type="text"
            name="allowance"
            value={splitBytes(config.limitBytes).value}
            placeholder="e.g. 50"
            inputmode="decimal"
            autocomplete="off"
          />
        </Field>
        <Field label="Allowance unit">
          <Select name="allowanceUnit" value={splitBytes(config.limitBytes).unit}>
            <option value="MB" selected={splitBytes(config.limitBytes).unit === 'MB'}>MB</option>
            <option value="GB" selected={splitBytes(config.limitBytes).unit === 'GB'}>GB</option>
          </Select>
        </Field>
        <Field label="Usage alert (%)">
          <Input
            class="font-mono"
            type="number"
            name="warningPercent"
            min="1"
            max="99"
            step="1"
            required
            value={config.warningPercent}
          />
        </Field>
        <Field label="SMS alert number (optional)">
          <Input
            class="font-mono"
            type="text"
            name="smsAlert"
            value={config.smsAlertNumber}
            maxlength={20}
            placeholder="+351..."
            autocomplete="off"
          />
        </Field>
      </div>

      <div class="mt-1.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-border/55 pt-3">
        <h3 class="text-[0.88rem]">Monthly statistics</h3>
        <CheckboxField
          name="monthlyReset"
          value="1"
          checked={config.monthlyReset}
          label="Reset monthly statistics"
          class="min-h-0 text-[0.78rem]"
        />
      </div>
      <div class="grid grid-cols-[minmax(8rem,12rem)] items-end gap-2.5">
        <Field label="Start day (1-31)">
          <Input
            class="font-mono"
            type="number"
            name="resetDay"
            min="1"
            max="31"
            step="1"
            value={config.resetDay}
          />
        </Field>
      </div>

      <div class="mt-1.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-border/55 pt-3">
        <h3 class="text-[0.88rem]">Correct used data</h3>
        <span class="text-[0.72rem] text-dim">Current: {formatBytes(config.usedBytes)}</span>
      </div>
      <div class="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] items-end gap-2.5">
        <Field label="Set used total (optional)">
          <Input
            class="font-mono"
            type="text"
            name="adjust"
            placeholder="Leave blank to keep current usage"
            inputmode="decimal"
            autocomplete="off"
          />
        </Field>
        <Field label="Correction unit">
          <Select name="adjustUnit" value={splitBytes(config.usedBytes).unit}>
            <option value="MB" selected={splitBytes(config.usedBytes).unit === 'MB'}>MB</option>
            <option value="GB" selected={splitBytes(config.usedBytes).unit === 'GB'}>GB</option>
          </Select>
        </Field>
      </div>

      <FormFooter class="mt-1.5">
        <span class="text-[0.72rem] text-dim">Values are validated before reaching the router.</span>
        <Button variant="primary" type="submit">Save data settings</Button>
      </FormFooter>
    </form>
  {/if}
</GlassPanel>
