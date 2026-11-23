<script lang="ts">
  import { formatDateTime, formatRelativeTime } from '../format';

  let { iso, class: className = '' }: { iso: string | null | undefined; class?: string } = $props();

  const absolute = $derived(formatDateTime(iso));
  let relative = $state('');

  $effect(() => {
    relative = formatRelativeTime(iso);
    const timer = setInterval(() => {
      relative = formatRelativeTime(iso);
    }, 30_000);
    return () => clearInterval(timer);
  });
</script>

<time datetime={iso ?? undefined} title={absolute} class={className}>{relative || absolute}</time>
