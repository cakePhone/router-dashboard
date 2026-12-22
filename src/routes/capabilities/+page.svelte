<script lang="ts">
  import ListChecks from 'lucide-svelte/icons/list-checks';
  import Badge from '../../lib/components/Badge.svelte';
  import GlassPanel from '../../lib/components/GlassPanel.svelte';
  import PanelHeader from '../../lib/components/ui/PanelHeader.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import type { CapabilityStatus } from '../../lib/types';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  function statusTone(status: CapabilityStatus): 'success' | 'accent' | 'warn' | 'neutral' {
    switch (status) {
      case 'supported':
        return 'success';
      case 'read-only':
        return 'accent';
      case 'unverified':
        return 'warn';
      case 'unsupported':
        return 'neutral';
    }
  }
</script>

<svelte:head>
  <title>Capabilities · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="Reference"
  title="Capabilities"
  description="What the MB115-4G exposes to this dashboard, what is read-only, and what remains unavailable."
>
  {#snippet meta()}
    <Badge tone="neutral">{data.counts.reduce((sum, item) => sum + item.count, 0)} features</Badge>
  {/snippet}
</PageHeader>

<div class="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
  {#each data.counts as item (item.status)}
    <GlassPanel padding="md" class="grid gap-1">
      <strong class="font-mono text-[1.45rem] leading-none font-medium">{item.count}</strong>
      <span class="font-mono text-[0.64rem] uppercase tracking-[0.08em] text-dim">{item.label}</span>
    </GlassPanel>
  {/each}
</div>

<p class="mb-4 text-[0.78rem] leading-relaxed text-dim">
  <strong class="text-muted">Supported</strong> is available and exercised on the router.
  <strong class="text-muted">Read only</strong> is displayed without change controls.
  <strong class="text-muted">Unverified</strong> exists in the router firmware but is not exposed as a
  control. <strong class="text-muted">Unsupported</strong> is not available on this router. The
  same matrix is available as JSON at
  <a class="text-brand underline underline-offset-2" href="/api/capabilities">/api/capabilities</a>.
</p>

<div class="grid gap-4">
  {#each data.groups as group (group.area)}
    <GlassPanel padding="lg">
      <PanelHeader eyebrow={group.label} title={`${group.entries.length} feature${group.entries.length === 1 ? '' : 's'}`}>
        {#snippet icon()}<ListChecks size={18} />{/snippet}
      </PanelHeader>

      <div class="grid">
        {#each group.entries as entry (entry.id)}
          <div class="flex items-start justify-between gap-4 border-b border-border/60 py-3 last:border-b-0">
            <div class="grid min-w-0 gap-1">
              <strong class="text-[0.84rem] font-semibold">{entry.label}</strong>
              <p class="text-[0.76rem] leading-relaxed text-muted">{entry.detail}</p>
              <span class="text-[0.66rem] text-dim">
                Source · {entry.source} · <span class="font-mono">{entry.id}</span>
              </span>
            </div>
            <Badge tone={statusTone(entry.status)}>{entry.statusLabel}</Badge>
          </div>
        {/each}
      </div>
    </GlassPanel>
  {/each}
</div>
