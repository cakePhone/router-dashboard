<script lang="ts">
  import { refreshAll } from '$app/navigation';
  import { enhanceAction } from '../../lib/attachments';
  import Activity from 'lucide-svelte/icons/activity';
  import Button from '../../lib/components/Button.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import TrafficAlerts from '../../lib/components/traffic/TrafficAlerts.svelte';
  import TrafficHistory from '../../lib/components/traffic/TrafficHistory.svelte';
  import TrafficMeta from '../../lib/components/traffic/TrafficMeta.svelte';
  import TrafficThresholds from '../../lib/components/traffic/TrafficThresholds.svelte';
  import { liveStore } from '../../lib/live.svelte';
  import { REALTIME_TOPICS } from '../../lib/realtime/protocol';
  import { createTopicResource } from '../../lib/realtime.svelte';
  import type {
    ApiError,
    TelemetryAlert,
    TelemetryThresholds,
    TrafficSample,
  } from '../../lib/types';
  import type { PageProps } from './$types';
  import { useActionToast } from '../../lib/action-feedback.svelte';

  let { data, form }: PageProps = $props();

  type ActionData = { success?: string; error?: ApiError; action?: string };

  useActionToast(() => form as ActionData | null);

  const thresholds = createTopicResource<TelemetryThresholds>(
    REALTIME_TOPICS.telemetryThresholds,
    () => data.thresholds,
  );
  const alerts = createTopicResource<TelemetryAlert[]>(
    REALTIME_TOPICS.telemetryAlerts,
    () => data.alerts,
  );
  const latestSample = createTopicResource<TrafficSample | null>(
    REALTIME_TOPICS.trafficSample,
    () => data.latestSample,
  );

  $effect(() => liveStore.onReconnect(() => { void refreshAll(); }));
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
    <TrafficMeta mode={data.app.mode} {latestSample} />
  {/snippet}
  {#snippet actions()}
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
    <TrafficAlerts {alerts} />
    <TrafficThresholds {thresholds} {latestSample} />
  </div>
</div>
