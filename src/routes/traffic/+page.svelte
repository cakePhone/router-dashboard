<script lang="ts">
  import { refreshAll } from '$app/navigation';
  import TrafficAlerts from '../../lib/components/traffic/TrafficAlerts.svelte';
  import TrafficHistory from '../../lib/components/traffic/TrafficHistory.svelte';
  import TrafficLive from '../../lib/components/traffic/TrafficLive.svelte';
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

<div class="grid gap-4">
  <TrafficLive mode={data.app.mode} {latestSample} {thresholds} />
  <TrafficHistory history={data.history} mode={data.app.mode} />
  <div class="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
    <TrafficAlerts {alerts} />
    <TrafficThresholds {thresholds} {latestSample} />
  </div>
</div>
