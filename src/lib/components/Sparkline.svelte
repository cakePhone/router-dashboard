<script lang="ts">
  let {
    values = [],
    width = 120,
    height = 36,
    stroke = 'var(--accent)',
    fill = 'var(--accent)',
    min,
    max,
    label = 'Trend',
  }: {
    values?: number[];
    width?: number;
    height?: number;
    stroke?: string;
    fill?: string;
    min?: number;
    max?: number;
    label?: string;
  } = $props();

  const safeValues = $derived(values.length ? values : [0, 0]);
  const maxValue = $derived(max ?? Math.max(...safeValues, 1));
  const minValue = $derived(min ?? 0);

  const points = $derived.by(() => {
    const range = maxValue - minValue || 1;
    return safeValues
      .map((value, index) => {
        const x = (index / Math.max(1, safeValues.length - 1)) * width;
        const y = height - ((value - minValue) / range) * height;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  });

  const area = $derived.by(() => `0,${height} ${points} ${width},${height}`);
</script>

<svg
  class="sparkline"
  style="height: {height}px"
  viewBox="0 0 {width} {height}"
  preserveAspectRatio="none"
  role="img"
  aria-label={label}
>
  <polygon points={area} {fill} opacity="0.13" />
  <polyline
    {points}
    fill="none"
    {stroke}
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    vector-effect="non-scaling-stroke"
  />
</svg>

<style>
  .sparkline {
    width: 100%;
    overflow: visible;
  }
</style>
