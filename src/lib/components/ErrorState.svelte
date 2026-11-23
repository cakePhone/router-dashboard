<script lang="ts">
  import CircleAlert from 'lucide-svelte/icons/circle-alert';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import Terminal from 'lucide-svelte/icons/terminal';
  import type { ApiError } from '../types';
  import Button from './Button.svelte';
  import GlassPanel from './GlassPanel.svelte';

  let { error, onRetry }: { error: ApiError; onRetry?: () => void } = $props();

  const setupError = $derived(error.code === 'auth' || error.code === 'config');
</script>

<GlassPanel class="error-state" padding="lg">
  <div class="icon"><CircleAlert size={28} /></div>
  <div class="copy">
    <div class="eyebrow-row">
      <span class="badge badge-danger">Router unavailable</span>
      <span class="code mono">{error.code}{error.ret ? ` / ${error.ret}` : ''}</span>
    </div>
    <h2>{error.message}</h2>
    {#if error.hint}<p class="hint">{error.hint}</p>{/if}

    {#if setupError}
      <div class="steps">
        <div class="step">
          <span>1</span>
          <p>
            Set <code>ROUTER_PASSWORD</code> in <code>.env</code> to the router's local admin password.
          </p>
        </div>
        <div class="step">
          <span>2</span>
          <p>
            Or set <code>ROUTER_MOCK=1</code> in <code>.env.local</code> to explore the dashboard with
            demo data.
          </p>
        </div>
        <div class="step">
          <span>3</span>
          <p>
            Run <code>bun run probe</code> to test the router login without printing the password.
          </p>
        </div>
      </div>
    {/if}

    <div class="actions">
      {#if onRetry}
        <Button variant="primary" onclick={onRetry}>
          <RefreshCw size={16} />
          Try again
        </Button>
      {/if}
      <a class="btn btn-ghost" href="/settings">
        <Terminal size={16} />
        Diagnostics
      </a>
    </div>
  </div>
</GlassPanel>

<style>
  :global(.error-state) {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 1.2rem;
    align-items: start;
    max-width: 860px;
  }

  .icon {
    display: grid;
    width: 54px;
    height: 54px;
    place-items: center;
    border: 1px solid color-mix(in oklch, var(--danger) 30%, transparent);
    border-radius: 1rem;
    background: color-mix(in oklch, var(--danger) 12%, transparent);
    color: var(--danger);
  }

  .copy {
    display: grid;
    gap: 0.7rem;
  }

  .eyebrow-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .code {
    color: var(--text-dim);
    font-size: 0.72rem;
  }

  .hint {
    max-width: 68ch;
    color: var(--text-muted);
  }

  .steps {
    display: grid;
    gap: 0.5rem;
    margin-top: 0.25rem;
  }

  .step {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.6rem;
    align-items: start;
    padding: 0.6rem 0.7rem;
    border: 1px solid var(--border);
    border-radius: 0.8rem;
    background: color-mix(in oklch, var(--surface-soft) 65%, transparent);
  }

  .step > span {
    display: grid;
    width: 22px;
    height: 22px;
    place-items: center;
    border-radius: 50%;
    background: color-mix(in oklch, var(--accent) 14%, transparent);
    color: var(--accent);
    font-size: 0.7rem;
    font-weight: 700;
  }

  .step p {
    color: var(--text-muted);
    font-size: 0.86rem;
  }

  code {
    padding: 0.05rem 0.3rem;
    border: 1px solid var(--border);
    border-radius: 0.35rem;
    background: color-mix(in oklch, var(--bg-deep) 55%, transparent);
    font-family: var(--font-mono);
    font-size: 0.82em;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.35rem;
  }

  @media (max-width: 640px) {
    :global(.error-state) {
      grid-template-columns: 1fr;
    }
  }
</style>
