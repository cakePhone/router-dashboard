<script lang="ts">
  import { refreshAll } from '$app/navigation';
  import { enhanceAction } from '../../lib/attachments';
  import Activity from 'lucide-svelte/icons/activity';
  import RotateCcw from 'lucide-svelte/icons/rotate-ccw';
  import ShieldCheck from 'lucide-svelte/icons/shield-check';
  import Terminal from 'lucide-svelte/icons/terminal';
  import Badge from '../../lib/components/Badge.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import Button from '../../lib/components/Button.svelte';
  import ErrorState from '../../lib/components/ErrorState.svelte';
  import GlassPanel from '../../lib/components/GlassPanel.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import PageLoading from '../../lib/components/PageLoading.svelte';
  import RelativeTime from '../../lib/components/RelativeTime.svelte';
  import DetailList from '../../lib/components/ui/DetailList.svelte';
  import DetailRow from '../../lib/components/ui/DetailRow.svelte';
  import PageFootnote from '../../lib/components/ui/PageFootnote.svelte';
  import PanelHeader from '../../lib/components/ui/PanelHeader.svelte';
  import CloudSettingsPanel from '../../lib/components/settings/CloudSettingsPanel.svelte';
  import DhcpSettingsPanel from '../../lib/components/settings/DhcpSettingsPanel.svelte';
  import FirewallSettingsPanel from '../../lib/components/settings/FirewallSettingsPanel.svelte';
  import LteSettingsPanel from '../../lib/components/settings/LteSettingsPanel.svelte';
  import WifiSettingsPanel from '../../lib/components/settings/WifiSettingsPanel.svelte';
  import type {
    ApiError,
    CloudAccountStatus,
    DhcpConfiguration,
    FirewallSettings,
    GuestWifiConfiguration,
    LteSettings,
    WifiConfiguration,
  } from '../../lib/types';
  import type { PageProps } from './$types';
  import { useActionToast } from '../../lib/action-feedback.svelte';
  import { createSnapshotResource } from '../../lib/snapshot-resource.svelte';
  import { createTopicResource } from '../../lib/realtime.svelte';
  import { REALTIME_TOPICS } from '../../lib/realtime/protocol';

  let { data, form }: PageProps = $props();

  type ActionData = { success?: string; error?: ApiError; action?: string };
  type Health = {
    ok: boolean;
    mode: string;
    latencyMs: number;
    error?: ApiError | null;
    firmware?: { model: string; softwareVersion: string } | null;
    fetchedAt?: string | null;
  };

  let health = $state<Health | null>(null);
  let healthLoading = $state(false);
  let healthError = $state<string | null>(null);

  const snapshotSource = createSnapshotResource(() => data.snapshot);
  const dataError = $derived(snapshotSource.dataError);

  const snapshot = $derived(snapshotSource.snapshot);

  const wifiSource = createTopicResource<{
    host: WifiConfiguration;
    guest: GuestWifiConfiguration | null;
  }>(REALTIME_TOPICS.settingsWifi, () => data.wifiConfig);
  const dhcpSource = createTopicResource<DhcpConfiguration>(
    REALTIME_TOPICS.settingsDhcp,
    () => data.dhcpConfig,
  );
  const lteSource = createTopicResource<LteSettings>(
    REALTIME_TOPICS.settingsLte,
    () => data.lteSettings,
  );
  const firewallSource = createTopicResource<FirewallSettings>(
    REALTIME_TOPICS.settingsFirewall,
    () => data.firewallSettings,
  );
  const cloudSource = createTopicResource<CloudAccountStatus>(
    REALTIME_TOPICS.settingsCloud,
    () => data.cloudStatus,
  );

  useActionToast(() => form as ActionData | null);

  async function runHealthCheck() {
    healthLoading = true;
    healthError = null;

    try {
      const response = await fetch('/api/health', { headers: { Accept: 'application/json' } });
      const payload = (await response.json()) as Health;
      health = payload;
      if (!payload.ok) healthError = payload.error?.message ?? 'Health check failed.';
    } catch {
      healthError = 'Could not reach the dashboard.';
    } finally {
      healthLoading = false;
    }
  }
</script>

<svelte:head>
  <title>Settings · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="Router"
  title="Settings"
  description="Router configuration, Mercusys ID binding and dashboard session tools."
>
  {#snippet meta()}
    {#if snapshot?.mode === 'mock'}
      <Badge tone="violet" dot>Demo data</Badge>
    {/if}
    <span class="text-[0.74rem] text-dim">Updated <RelativeTime iso={snapshot?.fetchedAt} /></span>
  {/snippet}
</PageHeader>

{#if dataError && !snapshot}
  <ErrorState error={dataError} onRetry={() => { void refreshAll(); }} />
{:else if snapshot}
  {#if snapshot.warnings.length}
    <Banner tone="warn">{snapshot.warnings.join(' ')}</Banner>
  {/if}

  <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
    <div class="min-w-0 lg:col-span-2">
      <WifiSettingsPanel
        wifiConfig={wifiSource.value}
        loading={wifiSource.loading}
        error={wifiSource.error}
        mode={snapshot.mode}
      />
    </div>
    <div class="min-w-0 lg:col-span-2">
      <DhcpSettingsPanel
        dhcpConfig={dhcpSource.value}
        loading={dhcpSource.loading}
        error={dhcpSource.error}
      />
    </div>

    <LteSettingsPanel
      lteSettings={lteSource.value}
      loading={lteSource.loading}
      error={lteSource.error}
    />
    <FirewallSettingsPanel
      firewallSettings={firewallSource.value}
      loading={firewallSource.loading}
      error={firewallSource.error}
    />

    <div class="min-w-0 lg:col-span-2">
      <CloudSettingsPanel
        cloudStatus={cloudSource.value}
        loading={cloudSource.loading}
        error={cloudSource.error}
      />
    </div>

    <div class="min-w-0 lg:col-span-2">
      <GlassPanel padding="lg">
        <PanelHeader eyebrow="Dashboard" title="Connection &amp; session" class="mb-4">
          {#snippet icon()}<Terminal size={18} />{/snippet}
        </PanelHeader>

        <DetailList>
          <DetailRow label="Router host" mono>{snapshot.routerHost}</DetailRow>
          <DetailRow label="Session" value="Managed automatically" />
        </DetailList>

        <div class="mt-4 flex flex-wrap gap-2">
          <Button variant="soft" onclick={runHealthCheck} loading={healthLoading}>
            <Activity size={16} /> Run health check
          </Button>
          <form method="POST" action="?/resetSession" {@attach enhanceAction}>
            <Button variant="ghost" type="submit">
              <RotateCcw size={16} /> Reset session
            </Button>
          </form>
        </div>

        {#if health}
          <div
            class="mt-3 flex flex-wrap items-center gap-2.5 rounded-xl border p-2.5 text-[0.8rem] {health.ok
              ? 'border-white/25 bg-white/5'
              : 'border-danger/30 bg-danger/8'}"
          >
            <Badge tone={health.ok ? 'success' : 'danger'} dot>
              {health.ok ? 'Healthy' : 'Error'}
            </Badge>
            <span class="text-dim">{health.latencyMs} ms</span>
            {#if health.fetchedAt}
              <span class="text-dim">Updated <RelativeTime iso={health.fetchedAt} /></span>
            {/if}
          </div>
        {/if}

        {#if healthError}<p class="mt-2 text-[0.8rem] text-danger">{healthError}</p>{/if}

        <p class="mt-3 text-[0.75rem] leading-relaxed text-dim">
          Reset if the router session gets stuck; the next request signs in again. Router reboot and
          event history live on <a class="text-brand underline underline-offset-2" href="/system">System</a>;
          connectivity tools are on <a class="text-brand underline underline-offset-2" href="/diagnostics">Diagnostics</a>;
          full feature availability is on <a class="text-brand underline underline-offset-2" href="/capabilities">Capabilities</a>.
        </p>
      </GlassPanel>
    </div>
  </div>

  <PageFootnote>
    <ShieldCheck size={14} />
    Router credentials stay private. Changes are validated before reaching the router.
  </PageFootnote>
{:else}
  <PageLoading label="Loading settings…" panels={4} />
{/if}
