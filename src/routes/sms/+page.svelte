<script lang="ts">
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import CheckCheck from 'lucide-svelte/icons/check-check';
  import Inbox from 'lucide-svelte/icons/inbox';
  import Phone from 'lucide-svelte/icons/phone';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import Search from 'lucide-svelte/icons/search';
  import Send from 'lucide-svelte/icons/send';
  import Signal from 'lucide-svelte/icons/signal';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import User from 'lucide-svelte/icons/user';
  import Badge from '../../lib/components/Badge.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import Button from '../../lib/components/Button.svelte';
  import ErrorState from '../../lib/components/ErrorState.svelte';
  import GlassPanel from '../../lib/components/GlassPanel.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import RelativeTime from '../../lib/components/RelativeTime.svelte';
  import SignalMeter from '../../lib/components/SignalMeter.svelte';
  import { pushToast } from '../../lib/toasts.svelte';
  import type { ApiError } from '../../lib/types';
  import type { PageProps } from './$types';

  let { data, form }: PageProps = $props();

  type ActionData = { success?: string; error?: ApiError; action?: string; ussd?: string };
  type Filter = 'all' | 'unread';

  let query = $state('');
  let filter = $state<Filter>('all');
  let phone = $state('');
  let draft = $state('');
  let command = $state('*#100#');
  let sending = $state(false);
  let ussdPending = $state(false);
  let ussdResponse = $state<string | null>(null);
  let refreshing = $state(false);
  let handledForm: ActionData | null = null;

  const templates = ['On my way', 'Call me when you can', 'Thank you!'];
  const messages = $derived(data.messages);
  const unread = $derived(messages.filter((message) => message.unread).length);
  const snapshot = $derived(data.snapshot);
  const signalLevel = $derived(snapshot?.lte.signalLevel ?? 0);
  const charCount = $derived(draft.length);
  const segments = $derived(Math.max(1, Math.ceil(draft.length / 160)));

  const filtered = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return messages.filter((message) => {
      const matchesFilter = filter === 'all' || message.unread;
      const matchesQuery =
        !q || `${message.from} ${message.content}`.toLowerCase().includes(q);
      return matchesFilter && matchesQuery;
    });
  });

  $effect(() => {
    const action = form as ActionData | null;
    if (!action || action === handledForm) return;
    handledForm = action;
    if (action.success) pushToast('success', action.success);
    if (action.error) pushToast('error', action.error.message, action.error.hint);
    if (action.ussd) ussdResponse = action.ussd;
    if (action.action === 'send' && action.success) {
      draft = '';
      phone = '';
    }
  });

  async function refresh() {
    refreshing = true;
    try {
      await invalidateAll();
    } finally {
      refreshing = false;
    }
  }
</script>

<svelte:head>
  <title>Messages · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="LTE"
  title="Messages"
  description="Read, send and manage SMS over the router's LTE modem, plus a USSD console for carrier services."
>
  {#snippet meta()}
    <Badge tone={unread > 0 ? 'warn' : 'neutral'} dot>{unread} unread</Badge>
    <SignalMeter level={signalLevel} size="sm" />
    <Badge tone={snapshot?.mode === 'mock' ? 'violet' : snapshot ? 'success' : 'neutral'}>
      {snapshot?.mode === 'mock' ? 'Demo data' : snapshot ? 'Live' : 'Offline'}
    </Badge>
  {/snippet}

  {#snippet actions()}
    <Button variant="ghost" onclick={refresh} loading={refreshing}>
      {#if !refreshing}<RefreshCw size={16} />{/if}
      Refresh
    </Button>
  {/snippet}
</PageHeader>

{#if data.error && messages.length === 0}
  <ErrorState error={data.error} onRetry={refresh} />
{:else}
  {#if data.error}
    <Banner tone="danger">
      <strong>{data.error.message}</strong>
      {#if data.error.hint}<span class="dim">{data.error.hint}</span>{/if}
    </Banner>
  {/if}

  <div class="sms-grid">
    <GlassPanel padding="lg">
      <div class="panel-head">
        <div>
          <span class="eyebrow">Inbox</span>
          <h2>Received messages</h2>
        </div>

      </div>

      <div class="toolbar">
        <label class="search">
          <Search size={16} />
          <input
            class="input"
            type="search"
            placeholder="Search sender or content"
            bind:value={query}
            aria-label="Search messages"
          />
        </label>

        <div class="tabs" role="group" aria-label="Filter messages">
          <button
            class="tab"
            class:active={filter === 'all'}
            aria-pressed={filter === 'all'}
            onclick={() => (filter = 'all')}
          >
            All
          </button>
          <button
            class="tab"
            class:active={filter === 'unread'}
            aria-pressed={filter === 'unread'}
            onclick={() => (filter = 'unread')}
          >
            Unread
          </button>
        </div>
      </div>

      {#if filtered.length === 0}
        <div class="empty">
          <Inbox size={28} />
          <p>
            {query
              ? 'No messages match this search.'
              : filter === 'unread'
                ? 'No unread messages.'
                : 'The SIM inbox is empty.'}
          </p>
        </div>
      {:else}
        <div class="message-list">
          {#each filtered as message (message.id)}
            <article class="message" class:unread={message.unread}>
              <div class="message-head">
                <div class="message-from">
                  <span class="message-icon">
                    {#if /^\+?\d/.test(message.from)}
                      <Phone size={15} />
                    {:else}
                      <User size={15} />
                    {/if}
                  </span>
                  <div class="message-meta">
                    <strong>{message.from}</strong>
                    <span><RelativeTime iso={message.receivedAt} /></span>
                  </div>
                </div>
                {#if message.unread}<Badge tone="accent" dot>Unread</Badge>{/if}
              </div>

              <p class="message-content">{message.content}</p>

              <div class="message-actions">
                {#if message.unread}
                  <form method="POST" action="?/markRead" use:enhance>
                    <input type="hidden" name="id" value={message.id} />
                    <Button variant="ghost" size="sm" type="submit" ariaLabel="Mark as read">
                      <CheckCheck size={14} /> Read
                    </Button>
                  </form>
                {/if}
                <form method="POST" action="?/delete" use:enhance>
                  <input type="hidden" name="id" value={message.id} />
                  <Button variant="ghost" size="sm" type="submit" ariaLabel="Delete message">
                    <Trash2 size={14} /> Delete
                  </Button>
                </form>
              </div>
            </article>
          {/each}
        </div>
      {/if}
    </GlassPanel>

    <div class="right-column">
      <GlassPanel padding="md">
        <div class="modem-row">
          <SignalMeter level={signalLevel} />
          <div class="modem-copy">
            <strong>{snapshot?.lte.networkTypeLabel ?? 'Mobile network'}</strong>
            <span class="dim">{snapshot?.lte.isp || 'Unknown ISP'}</span>
          </div>
        </div>
        <div class="modem-meta">
          <span>SIM</span>
          <strong>{snapshot?.lte.simStatusLabel ?? '-'}</strong>
        </div>
      </GlassPanel>

      <GlassPanel padding="lg">
        <div class="panel-head">
          <div>
            <span class="eyebrow">Compose</span>
            <h2>New message</h2>
          </div>
        </div>

        <form
          method="POST"
          action="?/send"
          class="composer"
          use:enhance={() => {
            sending = true;
            return async ({ update }) => {
              await update();
              sending = false;
            };
          }}
        >
          <label class="field">
            <span class="field-label">Phone number</span>
            <input
              class="input"
              name="phone"
              bind:value={phone}
              placeholder="+351 912 345 678"
              autocomplete="tel"
              inputmode="tel"
            />
          </label>

          <label class="field">
            <span class="field-label">Message</span>
            <textarea
              class="textarea"
              name="message"
              bind:value={draft}
              maxlength="480"
              placeholder="Write a message..."
            ></textarea>
          </label>

          <div class="char-count">
            <span>{charCount} / 480 characters</span>
            <span>{segments} SMS segment{segments === 1 ? '' : 's'}</span>
          </div>

          <div class="chips">
            {#each templates as template}
              <button type="button" class="chip" onclick={() => (draft = template)}>
                {template}
              </button>
            {/each}
          </div>

          <Button
            variant="primary"
            type="submit"
            loading={sending}
            disabled={!phone.trim() || !draft.trim()}
          >
            <Send size={16} /> Send message
          </Button>
        </form>

        <p class="note">The router sends the message over its LTE modem.</p>
      </GlassPanel>

      <GlassPanel padding="lg">
        <div class="panel-head">
          <div>
            <span class="eyebrow">Carrier</span>
            <h2>USSD console</h2>
          </div>
          <Badge tone="warn">Experimental</Badge>
        </div>

        <form
          method="POST"
          action="?/ussd"
          class="composer"
          use:enhance={() => {
            ussdPending = true;
            return async ({ update }) => {
              await update();
              ussdPending = false;
            };
          }}
        >
          <label class="field">
            <span class="field-label">USSD command</span>
            <input
              class="input mono"
              name="command"
              bind:value={command}
              placeholder="*#100#"
            />
          </label>

          <Button variant="soft" type="submit" loading={ussdPending}>
            <Signal size={16} /> Send USSD
          </Button>
        </form>

        {#if ussdResponse}
          <pre class="console">{ussdResponse}</pre>
        {:else}
          <p class="note">
            USSD runs on the router's modem and can take up to 15 seconds. It may interrupt data
            briefly.
          </p>
        {/if}
      </GlassPanel>
    </div>
  </div>
{/if}

<style>
  .sms-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr);
    gap: 1rem;
    align-items: start;
  }

  .right-column {
    display: grid;
    gap: 1rem;
  }

  .panel-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 0.9rem;
  }

  .panel-head h2 {
    margin-top: 0.15rem;
    font-size: 1.1rem;
  }

  .eyebrow {
    color: var(--accent);
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-bottom: 0.9rem;
  }

  .search {
    position: relative;
    flex: 1;
    min-width: 200px;
  }

  .search :global(svg) {
    position: absolute;
    top: 50%;
    left: 0.75rem;
    color: var(--text-dim);
    pointer-events: none;
    transform: translateY(-50%);
  }

  .search .input {
    padding-left: 2.2rem;
  }

  .tabs {
    display: inline-flex;
    gap: 0.2rem;
    padding: 0.2rem;
    border: 1px solid var(--border);
    border-radius: 0.7rem;
    background: color-mix(in oklch, var(--surface-soft) 70%, transparent);
  }

  .tab {
    padding: 0.35rem 0.7rem;
    border: none;
    border-radius: 0.5rem;
    background: transparent;
    color: var(--text-dim);
    font-size: 0.78rem;
    font-weight: 600;
    transition:
      background 0.15s ease,
      color 0.15s ease;
  }

  .tab.active {
    background: color-mix(in oklch, var(--accent) 12%, transparent);
    color: var(--text);
  }

  .message-list {
    display: grid;
    gap: 0.6rem;
  }

  .message {
    padding: 0.8rem 0.85rem;
    border: 1px solid var(--border);
    border-left: 3px solid transparent;
    border-radius: 0.9rem;
    background: color-mix(in oklch, var(--surface-soft) 55%, transparent);
  }

  .message.unread {
    border-left-color: var(--accent);
    background: color-mix(in oklch, var(--accent) 6%, transparent);
  }

  .message-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .message-from {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    min-width: 0;
  }

  .message-icon {
    display: grid;
    width: 30px;
    height: 30px;
    flex: none;
    place-items: center;
    border: 1px solid var(--border);
    border-radius: 0.6rem;
    background: var(--surface);
    color: var(--text-muted);
  }

  .message-meta {
    display: grid;
    min-width: 0;
  }

  .message-meta strong {
    overflow: hidden;
    font-size: 0.88rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .message-meta span {
    color: var(--text-dim);
    font-size: 0.7rem;
  }

  .message-content {
    margin: 0.55rem 0 0.65rem;
    color: var(--text-muted);
    font-size: 0.88rem;
    white-space: pre-wrap;
  }

  .message-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .composer {
    display: grid;
    gap: 0.75rem;
  }

  .char-count {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    color: var(--text-dim);
    font-size: 0.72rem;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .chip {
    padding: 0.3rem 0.55rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: color-mix(in oklch, var(--surface-soft) 70%, transparent);
    color: var(--text-muted);
    font-size: 0.72rem;
    transition:
      border-color 0.15s ease,
      color 0.15s ease;
  }

  .chip:hover {
    border-color: color-mix(in oklch, var(--accent) 35%, transparent);
    color: var(--accent);
  }

  .modem-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .modem-copy {
    display: grid;
    min-width: 0;
  }

  .modem-copy strong {
    font-size: 0.92rem;
  }

  .modem-copy span {
    font-size: 0.76rem;
  }

  .modem-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-top: 0.7rem;
    padding-top: 0.6rem;
    border-top: 1px solid var(--border);
    font-size: 0.76rem;
  }

  .modem-meta span {
    color: var(--text-dim);
    font-size: 0.68rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .modem-meta strong {
    text-align: right;
    font-weight: 600;
  }

  .note {
    margin-top: 0.75rem;
    color: var(--text-dim);
    font-size: 0.74rem;
    line-height: 1.5;
  }

  .console {
    margin: 0.8rem 0 0;
    padding: 0.8rem;
    overflow: auto;
    border: 1px solid var(--border);
    border-radius: 0.8rem;
    background: color-mix(in oklch, var(--bg-deep) 70%, transparent);
    color: var(--accent);
    font-family: var(--font-mono);
    font-size: 0.8rem;
    white-space: pre-wrap;
  }

  @media (max-width: 1000px) {
    .sms-grid {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 640px) {
    .toolbar {
      align-items: stretch;
      flex-direction: column;
    }

    .tabs {
      justify-content: space-between;
    }

    .tab {
      flex: 1;
    }
  }
</style>
