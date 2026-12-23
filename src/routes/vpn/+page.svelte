<script lang="ts">
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import Badge from '../../lib/components/Badge.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import Button from '../../lib/components/Button.svelte';
  import ErrorState from '../../lib/components/ErrorState.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import PageLoading from '../../lib/components/PageLoading.svelte';
  import PageFootnote from '../../lib/components/ui/PageFootnote.svelte';
  import RelativeTime from '../../lib/components/RelativeTime.svelte';
  import OpenVpnServerPanel from '../../lib/components/vpn/OpenVpnServerPanel.svelte';
  import VpnClientPanel from '../../lib/components/vpn/VpnClientPanel.svelte';
  import VpnDevicesPanel from '../../lib/components/vpn/VpnDevicesPanel.svelte';
  import { PromiseResource } from '../../lib/promise-resource.svelte';
  import type { ApiError } from '../../lib/types';
  import type { PageProps } from './$types';
  import { createRefresher } from '../../lib/refresh.svelte';
  import { useActionToast } from '../../lib/action-feedback.svelte';

  let { data, form }: PageProps = $props();

  type ActionData = { success?: string; error?: ApiError; action?: string };

  const refresher = createRefresher();
  const refreshing = $derived(refresher.refreshing);

  useActionToast(() => form as ActionData | null);

  const vpnResource = new PromiseResource<Awaited<PageProps['data']['vpn']>>();
  $effect(() => vpnResource.track(data.vpn));
  const vpnResult = $derived(vpnResource.value);
  const vpn = $derived(vpnResult?.data ?? null);
  const vpnError = $derived.by((): ApiError | null => {
    if (vpnResult?.error) return vpnResult.error;
    if (vpnResource.error) {
      return {
        code: 'network',
        message:
          vpnResource.error instanceof Error ? vpnResource.error.message : 'VPN data unavailable.',
      };
    }
    return null;
  });

  const refresh = refresher.refresh;
</script>

<svelte:head>
  <title>VPN · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="Remote access"
  title="VPN"
  description="OpenVPN server settings, VPN client profiles and VPN client device access."
>
  {#snippet meta()}
    {#if vpn?.mode === 'mock'}
      <Badge tone="violet" dot>Demo data</Badge>
    {/if}
    {#if vpn}
      <span class="text-[0.74rem] text-dim">Updated <RelativeTime iso={vpn.fetchedAt} /></span>
    {/if}
  {/snippet}
  {#snippet actions()}
    <Button variant="ghost" onclick={refresh} loading={refreshing} class="max-sm:hidden">
      {#if !refreshing}<RefreshCw size={16} />{/if}
      Refresh
    </Button>
  {/snippet}
</PageHeader>

{#if vpnResource.loading && !vpnResult}
  <PageLoading label="Loading VPN…" panels={3} />
{:else if vpnError && !vpn}
  <ErrorState error={vpnError} onRetry={refresh} />
{:else if vpn}
  {#if vpn.warnings.length}
    <Banner tone="warn">{vpn.warnings.join(' ')}</Banner>
  {/if}

  <div class="grid gap-4">
    <OpenVpnServerPanel server={vpn.openVpnServer} />
    <VpnClientPanel enabled={vpn.clientEnabled} clients={vpn.clients} />
    <VpnDevicesPanel devices={vpn.devices} />
  </div>

  <PageFootnote>
    OpenVPN server, OpenVPN/PPTP/L2TPv2 client profiles and VPN client device access are managed
    through the router's VPN endpoints. WireGuard client support is disabled on this firmware and is
    not exposed. PPTP and L2TPv2 server pages are present on the router, but their payloads could
    not be verified from the available pages, so their server controls are intentionally omitted.
    IPSec is not enabled on this router.
  </PageFootnote>
{:else}
  <PageLoading label="Loading VPN…" panels={3} />
{/if}
