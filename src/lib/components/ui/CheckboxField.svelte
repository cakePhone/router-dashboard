<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../utils/cn';

  let {
    label,
    name,
    value = '1',
    checked = $bindable(false),
    disabled = false,
    required = false,
    class: className = '',
    children,
  }: {
    label?: string;
    name: string;
    value?: string;
    checked?: boolean;
    disabled?: boolean;
    required?: boolean;
    class?: string;
    children?: Snippet;
  } = $props();
</script>

<label
  class={cn(
    'inline-flex min-h-[40px] sm:min-h-[38px] items-center gap-2 text-[0.8rem] text-muted has-[:disabled]:opacity-55',
    className,
  )}
>
  <input
    type="checkbox"
    class="size-4 shrink-0 accent-[var(--accent)]"
    {name}
    {value}
    bind:checked
    {disabled}
    {required}
  />
  <span>{label}{@render children?.()}</span>
</label>
