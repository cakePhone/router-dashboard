<script lang="ts">
  import RadioTower from 'lucide-svelte/icons/radio-tower';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import DetailList from '../ui/DetailList.svelte';
  import DetailRow from '../ui/DetailRow.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import Input from '../ui/Input.svelte';
  import LoadError from '../ui/LoadError.svelte';
  import LoadingBlock from '../ui/LoadingBlock.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import RadioField from '../ui/RadioField.svelte';
  import Select from '../ui/Select.svelte';
  import type { PromiseResource } from '../../promise-resource.svelte';
  import {
    PREFERRED_MODE_LABELS,
    type LteNetworkConfiguration,
    type PreferredNetworkMode,
  } from './types';

  let { network }: { network: PromiseResource<LteNetworkConfiguration> } = $props();
  const config = $derived(network.value);

  const PREFERRED_MODES: PreferredNetworkMode[] = [3, 2, 1];

  function availableBands(config: LteNetworkConfiguration): number[] {
    return [...new Set([...config.supportedBands, ...config.selectedBands])].sort((a, b) => a - b);
  }
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="LTE radio" title="Network mode, bands &amp; operator">
    {#snippet icon()}<RadioTower size={18} />{/snippet}
  </PanelHeader>

  {#if network.loading && !config}
    <LoadingBlock class="min-h-24 rounded-[0.8rem]" />
  {:else if network.error && !config}
    <LoadError message="Could not load network configuration." error={network.error} />
  {:else if config}
    <DetailList>
      <DetailRow label="Preferred mode" value={PREFERRED_MODE_LABELS[config.preferredMode]} />
      <DetailRow
        label="Bands"
        value={config.bandAuto
          ? 'Automatic'
          : config.selectedBands.length
            ? config.selectedBands.map((band) => `B${band}`).join(', ')
            : 'Manual (none selected)'}
      />
      <DetailRow
        label="Operator"
        value={config.operatorMode === 0
          ? 'Automatic'
          : `${config.operatorIsp || 'Manual'} (${config.operatorMcc}-${config.operatorMnc})`}
      />
    </DetailList>

    <Note class="mt-2.5 mb-3.5">
      Changing network mode or bands can interrupt the mobile connection. Network mode can only
      be changed while the SIM is ready or unlocked.
    </Note>

    <form class="grid gap-2.5 border-t border-border py-3.5" method="POST" action="?/networkMode" {@attach enhanceAction}>
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <h3 class="text-[0.88rem]">Preferred network mode</h3>
        <Badge tone={config.simStatus === '3' || config.simStatus === '5' ? 'success' : 'warn'}>
          {config.simStatus === '3' || config.simStatus === '5'
            ? 'SIM ready'
            : `SIM status ${config.simStatus || 'unknown'}`}
        </Badge>
      </div>
      <div class="flex flex-wrap items-end gap-2.5">
        <Field label="Mode" class="flex-[1_1_12rem]">
          <Select name="networkPreferredMode">
            {#each PREFERRED_MODES as mode}
              <option value={mode} selected={config.preferredMode === mode}>
                {PREFERRED_MODE_LABELS[mode]}
              </option>
            {/each}
          </Select>
        </Field>
        <Button variant="soft" type="submit">Save mode</Button>
      </div>
    </form>

    <form class="grid gap-2.5 border-t border-border py-3.5" method="POST" action="?/bands" {@attach enhanceAction}>
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <h3 class="text-[0.88rem]">Band selection</h3>
        <Badge tone={config.bandAuto ? 'neutral' : 'accent'}>
          {config.bandAuto ? 'Auto' : 'Manual'}
        </Badge>
      </div>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <RadioField
          name="bandMode"
          value="auto"
          label="Automatic"
          checked={config.bandAuto}
          class="min-h-0 text-[0.8rem]"
        />
        <RadioField
          name="bandMode"
          value="manual"
          label="Manual"
          checked={!config.bandAuto}
          class="min-h-0 text-[0.8rem]"
        />
      </div>
      {#if availableBands(config).length > 0}
        <div class="flex flex-wrap gap-[0.4rem]">
          {#each availableBands(config) as band (band)}
            <label
              class="inline-flex items-center gap-[0.35rem] rounded-full border border-border bg-surface-soft/55 px-2 py-1.5 font-mono text-[0.78rem]"
            >
              <input
                type="checkbox"
                class="size-4 accent-[var(--accent)]"
                name="bands"
                value={band}
                checked={config.selectedBands.includes(band)}
              />
              <span>B{band}</span>
            </label>
          {/each}
        </div>
        <span class="text-[0.78rem] text-dim">
          Select at least one band when Manual is enabled. Available bands come from the router's
          reported band support mask.
        </span>
      {:else}
        <p class="text-[0.72rem] text-dim">The router did not report a band support mask.</p>
      {/if}
      <FormFooter>
        <span class="text-[0.72rem] text-dim">4G+ carrier aggregation can use multiple selected bands.</span>
        <Button variant="soft" type="submit">Save bands</Button>
      </FormFooter>
    </form>

    <form class="grid gap-2.5 border-t border-border py-3.5" method="POST" action="?/operator" {@attach enhanceAction}>
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <h3 class="text-[0.88rem]">Network operator</h3>
        <Badge tone={config.operatorMode === 0 ? 'neutral' : 'warn'}>
          {config.operatorMode === 0 ? 'Auto' : 'Manual'}
        </Badge>
      </div>
      <div class="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] items-end gap-2.5">
        <Field label="Operator selection">
          <Select name="operatorMode">
            <option value="auto" selected={config.operatorMode === 0}>Automatic</option>
            <option value="manual" selected={config.operatorMode === 1}>Manual</option>
          </Select>
        </Field>
        <Field label="MCC">
          <Input
            class="font-mono"
            type="text"
            name="mcc"
            value={config.operatorMcc}
            maxlength={3}
            inputmode="numeric"
            placeholder="268"
          />
        </Field>
        <Field label="MNC">
          <Input
            class="font-mono"
            type="text"
            name="mnc"
            value={config.operatorMnc}
            maxlength={3}
            inputmode="numeric"
            placeholder="6"
          />
        </Field>
        <Field label="Operator name">
          <Input
            type="text"
            name="isp"
            value={config.operatorIsp}
            maxlength={64}
            placeholder="MEO"
          />
        </Field>
      </div>
      <span class="text-[0.78rem] text-dim">
        Automatic registration is recommended. Manual mode uses the router's reported MCC, MNC
        and operator name; wrong values fail registration.
      </span>
      <FormFooter>
        <span class="text-[0.72rem] text-dim">
          Manual operator selection can fail if the values are not broadcast.
        </span>
        <Button variant="soft" type="submit">Save operator</Button>
      </FormFooter>
    </form>
  {/if}
</GlassPanel>
