<script lang="ts">
  let {
    enabled = false,
    target = '.liquid-target',
    snapshot = '.background',
  }: { enabled?: boolean; target?: string; snapshot?: string } = $props();

  interface Lens {
    destroy?: () => void;
  }

  type LiquidGL = (options: Record<string, unknown>) => Lens | Lens[];

  function loadScript(): Promise<void> {
    const existingGlobal = (window as Window & { liquidGL?: LiquidGL }).liquidGL;
    if (existingGlobal) return Promise.resolve();

    const existing = document.querySelector<HTMLScriptElement>('script[data-liquidgl]');
    if (existing) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('liquidGL did not initialise')), 4000);
        existing.addEventListener(
          'load',
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
        existing.addEventListener(
          'error',
          () => {
            clearTimeout(timer);
            reject(new Error('liquidGL failed to load'));
          },
          { once: true },
        );
      });
    }

    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/vendor/liquidGL.js';
      script.async = true;
      script.dataset.liquidgl = 'true';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('liquidGL failed to load'));
      document.head.appendChild(script);
    });
  }

  async function waitForSnapshotImage(selector: string): Promise<void> {
    const root = document.querySelector(selector);
    const image = root?.querySelector('img');
    if (!image || image.complete) return;

    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 6_000);
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      image.addEventListener('load', done, { once: true });
      image.addEventListener('error', done, { once: true });
    });
  }

  $effect(() => {
    if (!enabled) {
      document.documentElement.dataset.glass = 'off';
      return;
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const narrow = window.matchMedia('(max-width: 900px)').matches;
    if (reduceMotion || narrow) {
      document.documentElement.dataset.glass = 'off';
      return;
    }

    let cancelled = false;
    let lenses: Lens[] = [];

    (async () => {
      try {
        await loadScript();
        if (cancelled) return;

        await waitForSnapshotImage(snapshot);
        if (cancelled) return;

        const liquidGL = (window as Window & { liquidGL?: LiquidGL }).liquidGL;
        if (!liquidGL) throw new Error('liquidGL global is missing');

        const result = liquidGL({
          target,
          snapshot,
          resolution: 1.5,
          refraction: 0.09,
          aberration: 0.02,
          bevelDepth: 0.08,
          bevelWidth: 0.15,
          frost: 0.12,
          shadow: true,
          // Keep the lens, frost and shadow, but skip the moving specular glow.
          specular: false,
          reveal: 'fade',
          tilt: false,
          magnify: 1,
          content: false,
          tint: 'rgba(255, 255, 255, 0.1)',
        });

        lenses = Array.isArray(result) ? result : [result];
        document.documentElement.dataset.glass = 'on';
      } catch (error) {
        console.warn('[liquidGL]', error);
        document.documentElement.dataset.glass = 'off';
      }
    })();

    return () => {
      cancelled = true;
      for (const lens of lenses) lens.destroy?.();
      lenses = [];
      document.documentElement.dataset.glass = 'off';
    };
  });
</script>
