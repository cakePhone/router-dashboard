<script lang="ts">
  import { refreshAll } from '$app/navigation';
  import Globe from 'lucide-svelte/icons/globe';
  import ShieldCheck from 'lucide-svelte/icons/shield-check';
  import Badge from '../../lib/components/Badge.svelte';
  import Note from '../../lib/components/ui/Note.svelte';
  import PanelHeader from '../../lib/components/ui/PanelHeader.svelte';
  import Tabs from '../../lib/components/ui/Tabs.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import ErrorState from '../../lib/components/ErrorState.svelte';
  import GlassPanel from '../../lib/components/GlassPanel.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import PageLoading from '../../lib/components/PageLoading.svelte';
  import RelativeTime from '../../lib/components/RelativeTime.svelte';
  import AccessControlPanel from '../../lib/components/firewall/AccessControlPanel.svelte';
  import ParentalControlsPanel from '../../lib/components/firewall/ParentalControlsPanel.svelte';
  import PortTriggeringPanel from '../../lib/components/firewall/PortTriggeringPanel.svelte';
  import VirtualServersPanel from '../../lib/components/firewall/VirtualServersPanel.svelte';
  import type { ActionData, FirewallExtraData } from '../../lib/components/firewall/types';
  import { PromiseResource } from '../../lib/promise-resource.svelte';
  import type { PageProps } from './$types';
  import { useActionToast } from '../../lib/action-feedback.svelte';
  import { createSnapshotResource } from '../../lib/snapshot-resource.svelte';
  import { createTopicResource } from '../../lib/realtime.svelte';
  import { liveStore } from '../../lib/live.svelte';
  import { buildFacts } from './facts';
  import { FIREWALL_TOPICS } from './topics';

  let { data, form }: PageProps = $props();

  type Tone = 'neutral' | 'success' | 'warn' | 'danger' | 'accent' | 'violet';

  let activeTab = $state<'virtual' | 'trigger' | 'acl' | 'parental'>('virtual');

  useActionToast(() => form as ActionData | null);

  const snapshotSource = createSnapshotResource(() => data.snapshot);
  const snapshot = $derived(snapshotSource.snapshot);
  const error = $derived(snapshotSource.dataError);
  const facts = $derived(snapshot ? buildFacts(snapshot) : null);

  const extraResource = new PromiseResource<FirewallExtraData>();
  $effect(() => extraResource.track(data.extra));
  const interfaces = $derived(extraResource.value?.interfaces ?? []);
  const interfacesError = $derived(extraResource.value?.interfacesError ?? null);

  const virtualResource = createTopicResource<FirewallExtraData['virtualServers']>(
    FIREWALL_TOPICS.virtualServers,
    () => data.extra.then((extra) => extra.virtualServers),
  );
  const triggerResource = createTopicResource<FirewallExtraData['portTriggers']>(
    FIREWALL_TOPICS.portTriggers,
    () => data.extra.then((extra) => extra.portTriggers),
  );
  const aclResource = createTopicResource<FirewallExtraData['acl']>(
    FIREWALL_TOPICS.acl,
    () => data.extra.then((extra) => extra.acl),
  );
  const parentalResource = createTopicResource<FirewallExtraData['parental']>(
    FIREWALL_TOPICS.parental,
    () => data.extra.then((extra) => extra.parental),
  );

  const virtualData = $derived(virtualResource.value);
  const triggerData = $derived(triggerResource.value);
  const aclData = $derived(aclResource.value);
  const parentalData = $derived(parentalResource.value);
  const extraError = $derived(
    virtualResource.error ??
      triggerResource.error ??
      aclResource.error ??
      parentalResource.error ??
      null,
  );

  const actionData = $derived(form as ActionData | null);
  const hosts = $derived(snapshot?.devices ?? []);

  $effect(() =>
    liveStore.onReconnect(() => {
      void refreshAll();
    }),
  );

  function wanFact(classification: 'cgnat' | 'private' | 'public' | 'none' | undefined): {
    badge: string;
    tone: Tone;
    value: string;
    detail: string;
  } {
    switch (classification) {
      case 'cgnat':
        return {
          badge: 'CGNAT',
          tone: 'accent',
          value: 'Carrier-grade NAT',
          detail:
            'WAN IPv4 is in RFC 6598 100.64.0.0/10 space. Inbound services require a relay; router port forwarding or DMZ rules are not directly reachable from the public internet.',
        };
      case 'private':
        return {
          badge: 'Private',
          tone: 'warn',
          value: 'RFC 1918 private address',
          detail:
            'WAN IPv4 is in private address space (upstream NAT or an isolated lab uplink). Inbound exposure depends on the upstream network, which the dashboard cannot inspect.',
        };
      case 'public':
        return {
          badge: 'Public',
          tone: 'warn',
          value: 'Globally routable IPv4',
          detail:
            'WAN IPv4 is in public address space. Inbound exposure depends on the NAT, ACL and parental-control rules below, plus firewall rules not exposed here.',
        };
      default:
        return {
          badge: 'Unknown',
          tone: 'neutral',
          value: 'No valid IPv4 reported',
          detail:
            'The router did not report a valid WAN IPv4 address, so address classification is unavailable.',
        };
    }
  }

  const wan = $derived(wanFact(facts?.wan.classification));
</script>

<svelte:head>
  <title>Firewall &amp; security · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="Security"
  title="Firewall &amp; security"
  description="Observed security posture, router-managed boundaries, and NAT, access control and parental-control policy."
>
  {#snippet meta()}
    {#if snapshot?.mode === 'mock'}
      <Badge tone="violet" dot>Demo data</Badge>
    {/if}
    <span class="text-[0.74rem] text-dim">Updated <RelativeTime iso={snapshot?.fetchedAt} /></span>
  {/snippet}
</PageHeader>

{#if error && !snapshot}
  <ErrorState error={error} onRetry={() => { void refreshAll(); }} />
{:else if snapshot && facts}
  {#if snapshot.warnings.length}
    <Banner tone="warn">{snapshot.warnings.join(' ')}</Banner>
  {/if}

  <Banner tone="info">
    <strong>Policy controls are available below.</strong>
    <span>
      Port forwarding, port triggering, access control and parental controls are managed here.
      DMZ and UPnP remain in <a class="text-brand underline underline-offset-2" href="/settings">Settings</a>.
    </span>
  </Banner>

  <div class="grid gap-4">
    <GlassPanel padding="lg">
      <PanelHeader eyebrow="Monitored posture" title="Security posture facts">
        {#snippet icon()}<ShieldCheck size={18} />{/snippet}
      </PanelHeader>

      <Note class="mb-3">
        Observed from router status, not firewall rules. These are read-only observations and do
        not imply policy.
      </Note>

      <div class="grid gap-3 lg:grid-cols-3">
        <div class="grid min-w-0 content-start gap-1.5 rounded-xl border border-border bg-white/3 p-3.5">
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono text-[0.64rem] uppercase tracking-[0.06em] text-dim">WAN address class</span>
            <Badge tone={wan.tone}>{wan.badge}</Badge>
          </div>
          <strong class="text-[0.92rem] font-semibold">{wan.value}</strong>
          <p class="text-[0.75rem] leading-relaxed text-dim">{wan.detail}</p>
          {#if facts.wan.ipv4}<span class="font-mono text-[0.72rem] text-muted">{facts.wan.ipv4}</span>{/if}
        </div>

        <div class="grid min-w-0 content-start gap-1.5 rounded-xl border border-border bg-white/3 p-3.5">
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono text-[0.64rem] uppercase tracking-[0.06em] text-dim">Guest Wi-Fi</span>
            <Badge tone={facts.guest.enabled ? 'accent' : 'neutral'}>
              {facts.guest.reported ? (facts.guest.enabled ? 'On' : 'Off') : 'Not reported'}
            </Badge>
          </div>
          <strong class="text-[0.92rem] font-semibold">
            {facts.guest.reported
              ? facts.guest.enabled
                ? 'Guest network enabled'
                : 'Guest network off'
              : 'No guest bands reported'}
          </strong>
          <p class="text-[0.75rem] leading-relaxed text-dim">
            {#if facts.guest.reported}
              {facts.guest.enabledCount} of {facts.guest.total} guest band{facts.guest.total === 1
                ? ''
                : 's'} enabled · {facts.guest.clients} guest client{facts.guest.clients === 1
                ? ''
                : 's'}. Guest isolation status is not reported.
            {:else}
              The router did not report any guest Wi-Fi bands.
            {/if}
          </p>
        </div>

        <div class="grid min-w-0 content-start gap-1.5 rounded-xl border border-border bg-white/3 p-3.5">
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono text-[0.64rem] uppercase tracking-[0.06em] text-dim">IPv6</span>
            <Badge
              tone={facts.ipv6.enabled === true ? 'accent' : 'neutral'}
            >
              {facts.ipv6.enabled === true
                ? 'Enabled'
                : facts.ipv6.enabled === false
                  ? 'Disabled'
                  : 'Not reported'}
            </Badge>
          </div>
          <strong class="text-[0.92rem] font-semibold">
            {facts.ipv6.enabled === true
              ? facts.ipv6.connected === true
                ? 'IPv6 enabled and connected'
                : facts.ipv6.connected === false
                  ? 'IPv6 enabled, not connected'
                  : 'IPv6 enabled'
              : facts.ipv6.enabled === false
                ? 'IPv6 disabled'
                : 'IPv6 state unknown'}
          </strong>
          <p class="text-[0.75rem] leading-relaxed text-dim">
            {#if facts.ipv6.enabled === true}
              WAN IPv6 state comes from read-only status fields; IPv6 firewall rules are not exposed.
            {:else if facts.ipv6.enabled === false}
              Router reports WAN IPv6 disabled.
            {:else}
              Router did not report IPv6 enablement.
            {/if}
          </p>
          {#if facts.ipv6.address}
            <span class="font-mono text-[0.72rem] text-muted">{facts.ipv6.address}</span>
          {/if}
        </div>
      </div>

      <Note class="mt-3">
        These observations are not firewall rules; editable policy controls are in the panels
        below. DMZ and UPnP are managed in <a href="/settings">Settings</a>.
      </Note>
    </GlassPanel>

    <GlassPanel padding="lg">
      <PanelHeader eyebrow="Boundaries" title="Managed, monitored, not exposed">
        {#snippet icon()}<Globe size={18} />{/snippet}
      </PanelHeader>

      <div class="grid gap-3 lg:grid-cols-3">
        <div class="grid min-w-0 content-start gap-2 rounded-xl border border-border bg-white/3 p-3.5">
          <Badge tone="accent" dot>Managed by router</Badge>
          <h3 class="text-[0.95rem] font-medium">Router-side configuration</h3>
          <p class="text-[0.78rem] leading-relaxed text-dim">
            The router owns firewall, NAT, port forwarding, port triggering, ACL and URL filtering
            policy. Port forwarding, port triggering, access control and parental controls are
            editable below; DMZ and UPnP toggles are on
            <a class="text-brand underline underline-offset-2" href="/settings">Settings</a>.
          </p>
          <p class="text-[0.78rem] leading-relaxed text-dim">
            The dashboard can also change Wi-Fi settings, DHCP server and reservations, LTE mobile
            data and roaming on Settings.
          </p>
        </div>

        <div class="grid min-w-0 content-start gap-2 rounded-xl border border-border bg-white/3 p-3.5">
          <Badge tone="success" dot>Configured elsewhere</Badge>
          <h3 class="text-[0.95rem] font-medium">Exposed controls</h3>
          <ul class="grid list-disc gap-1 pl-4 text-[0.78rem] leading-relaxed text-dim">
            <li><a class="text-brand underline underline-offset-2" href="/settings">Settings</a> — DMZ, UPnP, Wi-Fi, DHCP and LTE options</li>
            <li><a class="text-brand underline underline-offset-2" href="/network">Network</a> — WAN, LAN, IPv6 and DHCP leases</li>
            <li><a class="text-brand underline underline-offset-2" href="/devices">Devices</a> — identities, aliases and presence history</li>
            <li><a class="text-brand underline underline-offset-2" href="/cellular">Cellular</a> — serving cell and signal history</li>
          </ul>
          <p class="text-[0.78rem] leading-relaxed text-dim">Read-only status views only; they do not expose firewall policy.</p>
        </div>

        <div class="grid min-w-0 content-start gap-2 rounded-xl border border-border bg-white/3 p-3.5">
          <Badge tone="warn" dot>Unverified / not exposed</Badge>
          <h3 class="text-[0.95rem] font-medium">Firewall and filtering</h3>
          <p class="text-[0.78rem] leading-relaxed text-dim">
            IPv6 firewall rules, DDoS protection, ALG settings, ARP binding and port filtering pages
            are not captured for this firmware, so those controls remain on the router's own web
            interface.
          </p>
          <p class="text-[0.78rem] leading-relaxed text-dim">
            The posture facts above are read-only observations; the panels below expose verified
            IPv4 NAT, ACL and parental-control rules.
          </p>
        </div>
      </div>
    </GlassPanel>

    <GlassPanel padding="lg">
      <PanelHeader eyebrow="Policy controls" title="NAT, access control &amp; parental controls">
        {#snippet icon()}<ShieldCheck size={18} />{/snippet}
      </PanelHeader>

      {#if extraError}
        <Banner tone="warn">
          Policy controls could not be loaded: {extraError instanceof Error
            ? extraError.message
            : 'Unknown error'}.
        </Banner>
      {:else if virtualData && triggerData && aclData && parentalData}
        <Tabs
          bind:value={activeTab}
          items={[
            { value: 'virtual', label: 'Virtual servers', count: virtualData.items.length },
            { value: 'trigger', label: 'Port triggering', count: triggerData.items.length },
            { value: 'acl', label: 'Access control', count: aclData.rules.length },
            { value: 'parental', label: 'Parental controls', count: parentalData.rules.length },
          ]}
        >
          {#snippet content(tab)}
            {#if tab === 'virtual'}
              <VirtualServersPanel
                data={virtualData}
                interfaces={interfaces}
                interfacesError={interfacesError}
                actionResult={actionData}
              />
            {:else if tab === 'trigger'}
              <PortTriggeringPanel
                data={triggerData}
                interfaces={interfaces}
                interfacesError={interfacesError}
                actionResult={actionData}
              />
            {:else if tab === 'acl'}
              <AccessControlPanel data={aclData} hosts={hosts} actionResult={actionData} />
            {:else}
              <ParentalControlsPanel data={parentalData} hosts={hosts} actionResult={actionData} />
            {/if}
          {/snippet}
        </Tabs>
      {:else}
        <div class="min-h-32 animate-pulse rounded-lg bg-white/10" aria-busy="true"></div>
      {/if}
    </GlassPanel>

    <GlassPanel padding="lg">
      <PanelHeader eyebrow="Reference" title="Feature availability">
        {#snippet icon()}<ShieldCheck size={18} />{/snippet}
      </PanelHeader>
      <Note>
        Feature availability for firewall, security and every other area is documented on
        <a href="/capabilities">Capabilities</a>. Supported: available on this router. Read only:
        displayed without change controls. Unverified: not reliable enough to expose a control.
        Unsupported: not available on this router.
      </Note>
    </GlassPanel>
  </div>
{:else if error}
  <ErrorState error={error} onRetry={() => { void refreshAll(); }} />
{:else}
  <PageLoading label="Loading firewall & security…" panels={4} />
{/if}
