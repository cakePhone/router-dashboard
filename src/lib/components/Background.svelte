<script lang="ts">
  import type { BackgroundImage } from '../types';

  let { image }: { image: BackgroundImage | null } = $props();
</script>

{#if image}
  <div class="background" style:--bg-color={image.color} aria-hidden="true">
    <img
      class="photo"
      src={image.url}
      alt=""
      crossorigin="anonymous"
      loading="eager"
      decoding="async"
      fetchpriority="high"
    />
    <div class="scrim"></div>
  </div>
  <div class="credit">
    <span>
      Photo by
      <a href={image.photographerUrl} target="_blank" rel="noopener noreferrer">
        {image.photographer}
      </a>
      on
      <a href={image.unsplashUrl} target="_blank" rel="noopener noreferrer">Unsplash</a>
    </span>
  </div>
{:else}
  <div class="background fallback" aria-hidden="true"></div>
{/if}

<style>
  .background {
    position: fixed;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    pointer-events: none;
    background-color: var(--bg-color, var(--bg-deep));
  }

  .photo {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center;
  }

  .scrim {
    position: absolute;
    inset: 0;
    background:
      linear-gradient(
        180deg,
        oklch(0.06 0.01 260 / 0.4),
        oklch(0.06 0.01 260 / 0.58) 48%,
        oklch(0.06 0.01 260 / 0.78)
      ),
      radial-gradient(120% 90% at 50% 0%, transparent 30%, oklch(0.04 0.01 260 / 0.42) 100%);
  }

  .fallback {
    background:
      radial-gradient(80% 60% at 18% 0%, oklch(0.5 0.12 255 / 0.24), transparent 62%),
      radial-gradient(70% 60% at 92% 100%, oklch(0.55 0.12 200 / 0.18), transparent 66%),
      var(--bg-deep);
  }

  .credit {
    position: fixed;
    right: 1rem;
    bottom: 1rem;
    z-index: 40;
    max-width: min(90vw, 28rem);
    overflow: hidden;
    padding: 0.35rem 0.65rem;
    border: 1px solid oklch(1 0 0 / 0.14);
    border-radius: 999px;
    background: oklch(0.1 0.01 260 / 0.42);
    box-shadow: 0 8px 30px -12px oklch(0 0 0 / 0.6);
    color: var(--text-dim);
    font-size: 0.66rem;
    letter-spacing: 0.01em;
    text-overflow: ellipsis;
    white-space: nowrap;
    backdrop-filter: blur(20px) saturate(160%);
    -webkit-backdrop-filter: blur(20px) saturate(160%);
  }

  .credit a {
    color: var(--text-muted);
    text-decoration: none;
  }

  .credit a:hover {
    color: var(--text);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  @media (max-width: 980px) {
    .credit {
      right: 0.75rem;
      bottom: 5.6rem;
      max-width: calc(100vw - 1.5rem);
    }
  }
</style>
