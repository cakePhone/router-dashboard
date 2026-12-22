<script lang="ts">
  import CircleAlert from 'lucide-svelte/icons/circle-alert';
  import { cn } from '../../utils/cn';

  let {
    title,
    message,
    class: className = '',
  }: { title: string; message: string; class?: string } = $props();
</script>

<div
  class={cn(
    'grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5 rounded-[0.8rem] border border-danger/30 bg-danger/[0.07] px-3.5 py-2.5 text-[0.79rem] leading-[1.45] text-muted',
    className,
  )}
  role="alert"
>
  <CircleAlert size={16} class="mt-0.5 shrink-0 text-danger" />
  <div>
    <strong class="mb-0.5 block font-semibold text-fg">{title}</strong>
    <p class="break-anywhere">{message}</p>
  </div>
</div>
