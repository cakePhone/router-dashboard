<script lang="ts">
  import type { Snippet } from 'svelte';
  import CircleAlert from 'lucide-svelte/icons/circle-alert';
  import Info from 'lucide-svelte/icons/info';
  import { cn } from '../utils/cn';

  let {
    tone = 'danger',
    children,
    class: className = '',
  }: { tone?: 'danger' | 'warn' | 'info'; children: Snippet; class?: string } = $props();

  const Icon = $derived(tone === 'info' ? Info : CircleAlert);
  const tones = {
    danger: 'border-danger/30 bg-danger/10 [--banner-fg:var(--danger)]',
    warn: 'border-warn/30 bg-warn/10 [--banner-fg:var(--warn)]',
    info: 'border-brand/30 bg-brand/10 [--banner-fg:var(--brand)]',
  };
</script>

<div
  class={cn(
    'mb-4 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[0.84rem] text-muted',
    tones[tone],
    className,
  )}
  role="status"
>
  <Icon size={16} class="mt-0.5 shrink-0 text-[var(--banner-fg)]" />
  <div class="flex flex-wrap items-center gap-1.5 [&_strong]:font-semibold [&_strong]:text-fg">
    {@render children()}
  </div>
</div>
