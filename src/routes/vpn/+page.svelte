<script lang="ts">
  import { refreshAll } from '$app/navigation';
  import Badge from '../../lib/components/Badge.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import ErrorState from '../../lib/components/ErrorState.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import PageLoading from '../../lib/components/PageLoading.svelte';
  import PageFootnote from '../../lib/components/ui/PageFootnote.svelte';
  import RelativeTime from '../../lib/components/RelativeTime.svelte';
  import OpenVpnServerPanel from '../../lib/components/vpn/OpenVpnServerPanel.svelte';
  import VpnClientPanel from '../../lib/components/vpn/VpnClientPanel.svelte';
  import VpnDevicesPanel from '../../lib/components/vpn/VpnDevicesPanel.svelte';
  import { liveStore } from '../../lib/live.svelte';
  import { createTopicResource } from '../../lib/realtime.svelte';
  import { REALTIME_TOPICS } from '../../lib/realtime/protocol';
  import type { ApiError } from '../../lib/types';
  import type { VpnData } from '../../lib/server/features/vpn';
  import type { PageProps } from './$types';
  import { useActionToast } from '../../lib/action-feedback.svelte';

  let { data, form }: PageProps = $props();

  type ActionData = { success?: string; error?: ApiError; action?: string };

  useActionToast(() => form as ActionData | null);

  const vpnResource = createTopicResource<VpnData>(REALTIME_TOPICS.vpnData, () =>
    data.vpn.then((result) => {
      if (result.error) throw result.error;
      if (!result.data) {
        const error: ApiError = { code: 'network', message: 'VPN data unavailable.' };
        throw error;
      }
      return result.data;
    }),
  );
  const vpn = $derived(vpnResource.value);
  const vpnError = $derived.by((): ApiError | null => {
    const error = vpnResource.error;
    if (!error) return null;
    if (
      typeof error === 'object' &&
      'code' in error &&
      'message' in error &&
      typeof (error as ApiError).code === 'string' &&
      typeof (error as ApiError).message === 'string'
    ) {
      return error as ApiError;
    }
    return {
      code: 'network',
      message: error instanceof Error ? error.message : 'VPN data unavailable.',
    };
  });

  $effect(() => liveStore.onReconnect(() => { void refreshAll(); }));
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
</PageHeader>

{#if vpnResource.loading && !vpn}
  <PageLoading label="Loading VPN…" panels={3} />
{:else if vpnError && !vpn}
  <ErrorState error={vpnError} onRetry={() => { void refreshAll(); }} />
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
