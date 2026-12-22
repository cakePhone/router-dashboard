<script lang="ts">
  import type { BackgroundImage } from '../types';

  let { image }: { image: BackgroundImage | null } = $props();
  let failed = $state(false);

  $effect(() => {
    // Reset the broken-image state when the daily/background URL changes.
    void image?.url;
    failed = false;
  });
</script>

{#if image && !failed}
  <div
    class="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    style:background-color={image.color}
    aria-hidden="true"
  >
    <div class="absolute inset-0 bg-[radial-gradient(120%_100%_at_50%_0%,rgb(60_60_60/0.55),#000_68%)]"></div>
    <img
      class="absolute inset-0 block size-full scale-[1.012] object-cover object-center [filter:saturate(0.72)_brightness(0.82)_contrast(1.05)_blur(1.25px)]"
      src={image.url}
      alt=""
      loading="eager"
      decoding="async"
      fetchpriority="high"
      onerror={() => (failed = true)}
    />
    <div
      class="absolute inset-0 bg-[linear-gradient(180deg,rgb(0_0_0/0.24),rgb(0_0_0/0.34)_55%,rgb(0_0_0/0.72))]"
    ></div>
    <div
      class="absolute inset-0 bg-[radial-gradient(circle,rgb(255_255_255/0.22)_1px,transparent_1.5px)] bg-[length:16px_16px] opacity-10 mix-blend-difference [mask-image:linear-gradient(180deg,black,transparent_85%)] [-webkit-mask-image:linear-gradient(180deg,black,transparent_85%)]"
    ></div>
  </div>
  <div
    class="fixed right-4 bottom-4 z-40 max-w-[min(90vw,28rem)] overflow-hidden text-ellipsis whitespace-nowrap rounded-md border border-border bg-[rgb(22_22_22/0.55)] px-2.5 py-1.5 font-mono text-[0.6875rem] tracking-[0.02em] text-muted backdrop-blur-[45px] backdrop-saturate-[1.4] max-[980px]:right-3 max-[980px]:bottom-[5.6rem] max-[980px]:max-w-[calc(100vw-1.5rem)]"
  >
    <span>
      Photo by
      <a
        class="text-fg hover:text-accent hover:underline hover:underline-offset-2"
        href={image.photographerUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        {image.photographer}
      </a>
      on
      <a
        class="text-fg hover:text-accent hover:underline hover:underline-offset-2"
        href={image.unsplashUrl}
        target="_blank"
        rel="noopener noreferrer"
      >Unsplash</a>
    </span>
  </div>
{:else}
  <div
    class="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[radial-gradient(120%_100%_at_50%_0%,rgb(60_60_60/0.55),#000_68%)]"
    aria-hidden="true"
  ></div>
{/if}
