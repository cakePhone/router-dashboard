<script lang="ts">
  let { panels = 4, label = 'Loading dashboard data…' } = $props();
</script>

<div class="grid gap-4" role="status" aria-busy="true" aria-label={label}>
  <div class="h-[7.5rem] w-full animate-pulse rounded-lg bg-white/10" aria-hidden="true"></div>
  <div class="grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-4" aria-hidden="true">
    {#each Array.from({ length: panels }, (_, index) => index) as item (item)}
      <div class="glass grid min-h-[7.25rem] gap-3 p-5">
        <span class="block h-3 w-[38%] animate-pulse rounded bg-white/10"></span>
        <span class="block h-3 w-full animate-pulse rounded bg-white/10"></span>
        <span class="block h-3 w-[58%] animate-pulse rounded bg-white/10"></span>
      </div>
    {/each}
  </div>
</div>
