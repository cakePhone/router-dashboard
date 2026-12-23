<script lang="ts">
  import Lock from 'lucide-svelte/icons/lock';
  import LockOpen from 'lucide-svelte/icons/lock-open';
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
  import type { ServingCell } from '../../types';
  import type { PromiseResource } from '../../promise-resource.svelte';
  import type { CellLockConfiguration } from './types';

  let {
    cellLock,
    servingCell = null,
  }: {
    cellLock: PromiseResource<CellLockConfiguration>;
    servingCell?: ServingCell | null;
  } = $props();
  const config = $derived(cellLock.value);
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="Serving cell" title="Cell lock">
    {#snippet icon()}<Lock size={18} />{/snippet}
  </PanelHeader>

  {#if cellLock.loading && !config}
    <LoadingBlock class="min-h-24 rounded-[0.8rem]" />
  {:else if cellLock.error && !config}
    <LoadError message="Could not load cell lock state." error={cellLock.error} />
  {:else if config}
    <div class="mb-2.5 flex flex-wrap items-center gap-2.5">
      <Badge tone={config.locked ? 'warn' : 'neutral'} dot>
        {config.locked ? 'Locked to cell' : 'Unlocked'}
      </Badge>
      {#if servingCell}
        <span class="text-[0.72rem] text-dim">
          Serving: B{servingCell.band ?? '-'} · EARFCN {servingCell.arfcn ?? '-'} · PCI
          {servingCell.pci ?? '-'}
        </span>
      {/if}
    </div>

    {#if config.locked}
      <DetailList>
        <DetailRow label="CID" mono value={config.cid || '—'} />
        <DetailRow label="EARFCN" mono value={config.earfcn ?? '—'} />
        <DetailRow label="PCI" mono value={config.pci ?? '—'} />
      </DetailList>
    {/if}

    <Note class="mb-3">
      Locking the router to a single LTE cell can improve stability for a fixed installation, but
      can drop the connection if the cell becomes unavailable. Unlock to let the modem choose the
      best cell.
    </Note>

    <form class="grid gap-2.5 border-t border-border pt-3" method="POST" action="?/cellLock" {@attach enhanceAction}>
      <input type="hidden" name="lock" value="1" />
      <div class="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2.5">
        <Field label="CID (optional, hex)">
          <Input
            class="font-mono"
            type="text"
            name="cid"
            value={config.cid}
            maxlength={32}
            placeholder="e.g. 12D687"
            disabled={config.locked}
            autocomplete="off"
          />
        </Field>
        <Field label="EARFCN">
          <Input
            class="font-mono"
            type="text"
            name="earfcn"
            value={config.earfcn ?? servingCell?.arfcn ?? ''}
            maxlength={5}
            inputmode="numeric"
            required
            disabled={config.locked}
            placeholder="1-65535"
            autocomplete="off"
          />
        </Field>
        <Field label="PCI">
          <Input
            class="font-mono"
            type="text"
            name="pci"
            value={config.pci ?? servingCell?.pci ?? ''}
            maxlength={3}
            inputmode="numeric"
            required
            disabled={config.locked}
            placeholder="0-512"
            autocomplete="off"
          />
        </Field>
      </div>
      <FormFooter>
        <span class="text-[0.72rem] text-dim">
          {config.locked
            ? 'Unlock the cell before applying new EARFCN/PCI values.'
            : 'EARFCN and PCI are required; CID is optional.'}
        </span>
        <Button variant="primary" type="submit" disabled={config.locked}>
          <Lock size={15} /> Lock cell
        </Button>
      </FormFooter>
    </form>

    {#if config.locked}
      <form class="mt-2 grid gap-2.5" method="POST" action="?/cellLock" {@attach enhanceAction}>
        <input type="hidden" name="lock" value="0" />
        <FormFooter>
          <span class="text-[0.72rem] text-dim">Release the current serving-cell lock.</span>
          <Button variant="soft" type="submit">
            <LockOpen size={15} /> Unlock cell
          </Button>
        </FormFooter>
      </form>
    {/if}
  {/if}
</GlassPanel>
