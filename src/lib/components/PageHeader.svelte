<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    eyebrow,
    title,
    description,
    actions,
    meta,
  }: {
    eyebrow?: string;
    title: string;
    description?: string;
    actions?: Snippet;
    meta?: Snippet;
  } = $props();
</script>

<header class="page-header">
  <div class="page-heading">
    {#if eyebrow}<span class="eyebrow">{eyebrow}</span>{/if}
    <h1 style="view-transition-name: page-title">{title}</h1>
    {#if description}<p class="description">{description}</p>{/if}
    {#if meta}<div class="meta">{@render meta()}</div>{/if}
  </div>
  {#if actions}<div class="actions">{@render actions()}</div>{/if}
</header>

<style>
  .page-header {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1.5rem;
    margin-bottom: 1.4rem;
  }

  .page-heading {
    display: grid;
    gap: 0.35rem;
    max-width: 760px;
  }

  .eyebrow {
    color: var(--accent);
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    font-weight: 400;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .description {
    max-width: 68ch;
    color: var(--text-muted);
    font-size: 0.875rem;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.35rem;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  @media (max-width: 640px) {
    .actions {
      width: 100%;
    }
  }
</style>
