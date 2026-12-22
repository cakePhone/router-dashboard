<script lang="ts">
  import { cn } from '../../utils/cn';

  let { message, error, class: className = '' }: { message: string; error?: unknown; class?: string } =
    $props();
  const detail = $derived(
    error instanceof Error ? ` ${error.message}` : typeof error === 'string' ? ` ${error}` : '',
  );
</script>

<p class={cn('text-[0.8rem] text-danger', className)} role="alert">{message}{detail}</p>
