<script lang="ts">
  import { enhanceAction } from '../../lib/attachments';
  import Activity from 'lucide-svelte/icons/activity';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import Button from '../../lib/components/Button.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import TrafficAlerts from '../../lib/components/traffic/TrafficAlerts.svelte';
  import TrafficHistory from '../../lib/components/traffic/TrafficHistory.svelte';
  import TrafficLive from '../../lib/components/traffic/TrafficLive.svelte';
  import TrafficMeta from '../../lib/components/traffic/TrafficMeta.svelte';
  import TrafficThresholds from '../../lib/components/traffic/TrafficThresholds.svelte';
  import type { ApiError } from '../../lib/types';
  import type { PageProps } from './$types';
  import { createRefresher } from '../../lib/refresh.svelte';
  import { useActionToast } from '../../lib/action-feedback.svelte';

  let { data, form }: PageProps = $props();

  type ActionData = { success?: string; error?: ApiError; action?: string };

  const refresher = createRefresher();
  const refreshing = $derived(refresher.refreshing);

  useActionToast(() => form as ActionData | null);

  const refresh = refresher.refresh;
</script>

<svelte:head>
  <title>Traffic · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="Traffic"
  title="Traffic"
  description="LTE speeds, router data counter, history and threshold alerts."
>
  {#snippet meta()}
    <TrafficMeta mode={data.app.mode} latestSample={data.latestSample} />
  {/snippet}
  {#snippet actions()}
    <Button variant="ghost" onclick={refresh} loading={refreshing} class="max-sm:hidden">
      {#if !refreshing}<RefreshCw size={16} />{/if}
      Refresh
    </Button>
    <form method="POST" action="?/sample" {@attach enhanceAction}>
      <Button variant="soft" type="submit">
        <Activity size={16} />
        Sample now
      </Button>
    </form>
  {/snippet}
</PageHeader>

<div class="mt-4 grid gap-4">
  <TrafficHistory history={data.history} mode={data.app.mode} />
  <div class="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
    <TrafficAlerts alerts={data.alerts} />
    <TrafficThresholds thresholds={data.thresholds} latestSample={data.latestSample} />
  </div>
</div>
