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
    <div class="dots"></div>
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
    filter: grayscale(1) blur(24px) brightness(0.5) contrast(1.1);
    transform: scale(1.08);
  }

  .scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      180deg,
      rgb(0 0 0 / 0.35),
      rgb(0 0 0 / 0.55) 55%,
      rgb(0 0 0 / 0.75)
    );
  }

  .dots {
    position: absolute;
    inset: 0;
    background-image: radial-gradient(circle, rgb(255 255 255 / 0.22) 1px, transparent 1.5px);
    background-size: 16px 16px;
    opacity: 0.16;
    mix-blend-mode: difference;
    mask-image: linear-gradient(180deg, black, transparent 85%);
    -webkit-mask-image: linear-gradient(180deg, black, transparent 85%);
  }

  .fallback {
    background: radial-gradient(120% 100% at 50% 0%, rgb(60 60 60 / 0.5), #000 65%);
  }

  .credit {
    position: fixed;
    right: 1rem;
    bottom: 1rem;
    z-index: 40;
    max-width: min(90vw, 28rem);
    overflow: hidden;
    padding: 0.35rem 0.55rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: rgb(60 60 60 / 0.6);
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    letter-spacing: 0.02em;
    text-overflow: ellipsis;
    white-space: nowrap;
    backdrop-filter: blur(45px);
    -webkit-backdrop-filter: blur(45px);
  }

  .credit a {
    color: var(--text);
    text-decoration: none;
  }

  .credit a:hover {
    color: var(--accent-2);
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
