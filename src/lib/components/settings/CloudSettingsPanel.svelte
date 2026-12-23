<script lang="ts">
  import Cloud from 'lucide-svelte/icons/cloud';
  import ExternalLink from 'lucide-svelte/icons/external-link';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import LoadError from '../ui/LoadError.svelte';
  import LoadingBlock from '../ui/LoadingBlock.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import { pushToast } from '../../toasts.svelte';
  import type { CloudAccountStatus, CloudBootstrap } from '../../types';

  let {
    cloudStatus,
    loading,
    error,
  }: {
    cloudStatus: CloudAccountStatus | null;
    loading: boolean;
    error: unknown;
  } = $props();

  type VerifyResult = { bindStatus: number; role: number; ret: number };

  let localAccount = $state<CloudAccountStatus | null>(null);
  let cloudOrigin = $state('');
  let deviceToken = $state('');
  let deviceModel = $state('MB115-4G');
  let iframeSrc = $state<string | null>(null);
  let iframe: HTMLIFrameElement | undefined = $state();
  let busy = $state<string | null>(null);
  let cloudError = $state<string | null>(null);
  let cloudUser = $state<{ username: string; token: string } | null>(null);

  const account = $derived(localAccount ?? cloudStatus);

  $effect(() => {
    // A settingsCloud topic push is authoritative; drop any local API override.
    void cloudStatus;
    localAccount = null;
  });

  const mockMode = $derived(account !== null && !account.available);
  const bound = $derived(
    account?.bindStatus === 1 || (account?.bindStatus === 3 && account?.role === 1),
  );
  const bindLabel = $derived.by(() => {
    if (!account) return 'Unknown';
    if (account.bindStatus === 1) return 'Bound';
    if (account.bindStatus === 2) return 'Not bound';
    if (account.bindStatus === 3) return 'Bound to another ID';
    return 'Unknown';
  });

  async function apiRequest<T>(init?: RequestInit): Promise<T> {
    const headers = new Headers(init?.headers);
    headers.set('Accept', 'application/json');
    const response = await fetch('/api/cloud', {
      cache: 'no-store',
      ...init,
      headers,
    });
    const payload = (await response.json().catch(() => null)) as
      | (T & { error?: { message?: string } })
      | null;
    if (!response.ok || payload?.error) {
      throw new Error(payload?.error?.message ?? 'The cloud request failed.');
    }
    return payload as T;
  }

  async function refreshStatus(): Promise<CloudAccountStatus | null> {
    busy = 'status';
    cloudError = null;
    try {
      const payload = await apiRequest<{
        status: CloudAccountStatus | null;
        bootstrap: CloudBootstrap | null;
      }>();
      if (payload.status) localAccount = payload.status;
      return payload.status;
    } catch (error) {
      cloudError = error instanceof Error ? error.message : 'Could not refresh cloud status.';
      return null;
    } finally {
      busy = null;
    }
  }

  function moduleUrl(module: string): string | null {
    if (!cloudOrigin || !/^[A-Za-z0-9_&=-]+$/.test(module)) return null;
    return `${cloudOrigin}/cloud_ui_v2_mercusys/pages/device/index.html?module=${module}&_=${Date.now()}`;
  }

  async function openCloud() {
    busy = 'connect';
    cloudError = null;
    try {
      const payload = await apiRequest<{
        status: CloudAccountStatus | null;
        bootstrap: CloudBootstrap | null;
      }>();
      if (payload.status) localAccount = payload.status;
      if (!payload.bootstrap) {
        cloudError = 'Mercusys ID requires a live router connection.';
        return;
      }
      cloudOrigin = payload.bootstrap.cloudOrigin.replace(/\/+$/, '');
      deviceToken = payload.bootstrap.deviceToken;
      deviceModel = payload.bootstrap.model || 'MB115-4G';
      const status = payload.status;
      const initialModule =
        status && status.loggedIn && status.userSetting === 2 && status.loginStatus === 2
          ? 'devicePages&page=account'
          : 'login&page=spfBasicLogin';
      const src = moduleUrl(initialModule);
      if (!src) throw new Error('The router returned an invalid cloud address.');
      iframeSrc = src;
    } catch (error) {
      cloudError = error instanceof Error ? error.message : 'Could not start Mercusys ID.';
    } finally {
      busy = null;
    }
  }

  function closeCloud() {
    iframeSrc = null;
    cloudError = null;
    cloudUser = null;
  }

  function postToCloud(payload: Record<string, unknown>) {
    const target = iframe?.contentWindow;
    if (!target || !cloudOrigin) return;
    target.postMessage(JSON.stringify(payload), cloudOrigin);
  }

  function sendDeviceInfo() {
    const role = account?.role === 1 ? 0 : account?.role === 2 ? 1 : undefined;
    const payload: Record<string, unknown> = {
      eType: 'ev_deviceInfo',
      model: deviceModel,
      mercuryUI: true,
      windowHeight: window.innerHeight - 90,
      windowWidth: window.innerWidth,
      iframeTop: iframe?.getBoundingClientRect().top ?? 0,
    };
    if (account?.userSetting === 2) {
      payload.cloudUserName = cloudUser?.username ?? '';
      if (role !== undefined) payload.role = role;
    }
    postToCloud(payload);
  }

  function sendInitMessages() {
    postToCloud({
      eType: 'ev_init',
      locale: 'en_US',
      force: true,
      model: deviceModel,
    });
    postToCloud({
      eType: 'ev_token',
      token: deviceToken,
      deviceToken,
    });
    if (cloudUser) {
      const role = account?.role === 1 ? 0 : account?.role === 2 ? 1 : undefined;
      postToCloud({
        eType: 'ev_user_info',
        ...cloudUser,
        ...(role !== undefined ? { role } : {}),
      });
    }
    sendDeviceInfo();
  }

  async function handleCloudLogin(email: string, token: string) {
    busy = 'login';
    cloudError = null;
    try {
      const verify = await apiRequest<VerifyResult>({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', email, token }),
      });

      let status: CloudAccountStatus | null = null;
      if (verify.bindStatus === 2) {
        const login = await apiRequest<{
          ok: boolean;
          email?: string;
          status?: CloudAccountStatus | null;
        }>({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'login', email, token }),
        });
        status = login.status ?? null;
      } else if (verify.bindStatus === 3 && verify.role !== 1) {
        throw new Error('This router is bound to a different Mercusys ID.');
      } else if (verify.bindStatus !== 1 && verify.bindStatus !== 3) {
        throw new Error('The router returned an unknown Mercusys ID bind state.');
      }

      cloudUser = { username: email, token };
      const next = moduleUrl('devicePages&page=account');
      if (next) iframeSrc = next;
      if (status) {
        localAccount = status;
      } else if (account) {
        localAccount = {
          ...account,
          loggedIn: true,
          bindStatus: verify.bindStatus === 2 ? 1 : verify.bindStatus,
        };
      }
      pushToast('success', 'Mercusys ID signed in.');
    } catch (error) {
      cloudError = error instanceof Error ? error.message : 'Mercusys ID sign-in failed.';
    } finally {
      busy = null;
    }
  }

  async function handleUnbind() {
    busy = 'unbind';
    cloudError = null;
    try {
      const result = await apiRequest<{ ok: boolean; status?: CloudAccountStatus | null }>({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unbind' }),
      });
      closeCloud();
      if (result.status) localAccount = result.status;
      pushToast('success', 'Mercusys ID unbound from the router.');
      if (!result.status) await refreshStatus();
    } catch (error) {
      cloudError = error instanceof Error ? error.message : 'Could not unbind Mercusys ID.';
    } finally {
      busy = null;
    }
  }

  function onMessage(event: MessageEvent) {
    if (!iframeSrc || !cloudOrigin) return;
    if (event.origin !== cloudOrigin) return;
    if (iframe?.contentWindow && event.source !== iframe.contentWindow) return;

    let data: Record<string, unknown> | null = null;
    try {
      const parsed = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      if (parsed && typeof parsed === 'object') data = parsed as Record<string, unknown>;
    } catch {
      return;
    }
    if (!data || typeof data.eType !== 'string') return;

    switch (data.eType) {
      case 'load':
        sendInitMessages();
        break;
      case 'ev_goto': {
        const url = typeof data.url === 'string' ? data.url : '';
        if (!url) break;
        const next = moduleUrl(url);
        if (next) iframeSrc = next;
        break;
      }
      case 'ev_reset': {
        const height = Number(data.height);
        if (Number.isFinite(height) && height >= 260 && height <= 1400) {
          if (iframe) iframe.style.height = `${Math.round(height)}px`;
        }
        break;
      }
      case 'ev_error':
        cloudError = 'Mercusys cloud could not be loaded by the router.';
        break;
      case 'ev_login': {
        if (!data.validate) break;
        const email = typeof data.email === 'string' ? data.email.trim() : '';
        const token = typeof data.token === 'string' ? data.token.trim() : '';
        if (!email || !token) {
          cloudError = 'Mercusys ID login returned incomplete credentials.';
          break;
        }
        void handleCloudLogin(email, token);
        break;
      }
      case 'ev_unbind':
        void handleUnbind();
        break;
      case 'ev_cloud_logout':
        cloudUser = null;
        cloudError = null;
        pushToast('info', 'Mercusys Cloud session signed out.');
        void refreshStatus();
        break;
      default:
        break;
    }
  }
</script>

<svelte:window onmessage={onMessage} />

<GlassPanel padding="lg">
  <PanelHeader eyebrow="Cloud" title="Mercusys ID">
    {#snippet icon()}<Cloud size={18} />{/snippet}
  </PanelHeader>

  {#if !account}
    {#if loading}
      <LoadingBlock class="min-h-24 rounded-[0.8rem]" />
    {:else}
      <LoadError message="Could not load Mercusys ID status." {error} />
    {/if}
  {:else}
    {#if account.nickname}
      <p class="mb-2 text-[0.85rem] font-semibold">{account.nickname}</p>
    {/if}

    <div class="mb-3 grid grid-cols-2 gap-3 max-[640px]:grid-cols-1">
      <div class="grid gap-1 rounded-[0.7rem] border border-border bg-surface-soft/55 px-3 py-2.5">
        <span class="text-[0.7rem] uppercase tracking-[0.08em] text-dim">Account binding</span>
        <strong class="text-[0.8rem]"><Badge tone={bound ? 'success' : 'neutral'}>{bindLabel}</Badge></strong>
      </div>
      <div class="grid gap-1 rounded-[0.7rem] border border-border bg-surface-soft/55 px-3 py-2.5">
        <span class="text-[0.7rem] uppercase tracking-[0.08em] text-dim">Cloud session</span>
        <strong class="text-[0.8rem]">
          <Badge tone={account.loggedIn ? 'success' : 'neutral'}>
            {account.loggedIn ? 'Signed in' : 'Not signed in'}
          </Badge>
        </strong>
      </div>
    </div>

    {#if account.cloudOrigin}
      <p class="mb-2.5 break-anywhere font-mono text-[0.68rem] text-dim">{account.cloudOrigin}</p>
    {/if}

    {#if mockMode}
      <Note>Mercusys ID requires a live router connection and is disabled in demo mode.</Note>
    {:else}
      <Note>
        Sign in to Mercusys ID in the cloud panel below. The dashboard proxies the router's
        bind-status, cloud login and unbind requests; cloud traffic goes directly between your
        browser and Mercusys.
      </Note>

      <div class="my-3.5 flex flex-wrap gap-2.5">
        {#if !iframeSrc}
          <Button variant="primary" onclick={openCloud} loading={busy === 'connect'}>
            <ExternalLink size={16} /> Open Mercusys ID
          </Button>
        {:else}
          <Button variant="ghost" onclick={closeCloud}>Close cloud panel</Button>
        {/if}
      </div>

      {#if cloudError}
        <p class="my-2 text-[0.78rem] text-danger" role="alert">{cloudError}</p>
      {/if}

      {#if iframeSrc}
        <div class="mt-3 overflow-hidden rounded-[0.8rem] border border-border bg-surface-soft">
          <iframe bind:this={iframe} title="Mercusys ID" src={iframeSrc} frameborder="0" class="block h-[560px] w-full border-0"></iframe>
        </div>
      {/if}

      {#if busy === 'unbind'}
        <Note class="my-2">Unbinding Mercusys ID from the router…</Note>
      {/if}
    {/if}
  {/if}
</GlassPanel>
