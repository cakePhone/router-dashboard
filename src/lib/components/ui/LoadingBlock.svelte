<script lang="ts">
  import { cn } from '../../utils/cn';

  let { class: className = '' }: { class?: string } = $props();
</script>

<div class={cn('min-h-24 animate-pulse rounded-lg bg-white/10', className)} aria-busy="true"></div>
