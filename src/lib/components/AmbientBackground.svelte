<div class="ambient" aria-hidden="true">
  <div class="wash"></div>
  <div class="rings"></div>
  <div class="grid"></div>
  <div class="vignette"></div>
</div>

<style>
  .ambient {
    position: absolute;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    pointer-events: none;
    background:
      radial-gradient(120% 100% at 50% 0%, oklch(0.18 0.035 240) 0%, var(--bg-deep) 60%),
      oklch(0.06 0.02 250);
  }

  .wash {
    position: absolute;
    inset: -10%;
    background:
      radial-gradient(48% 42% at 78% -4%, oklch(0.72 0.15 195 / 0.26), transparent 70%),
      radial-gradient(42% 38% at 12% 4%, oklch(0.6 0.12 235 / 0.18), transparent 72%),
      radial-gradient(50% 45% at 50% 110%, oklch(0.55 0.1 168 / 0.1), transparent 70%);
    animation: wash-drift 30s ease-in-out infinite alternate;
  }

  .rings {
    position: absolute;
    inset: 0;
    background: repeating-radial-gradient(
      circle at 82% 4%,
      color-mix(in oklch, var(--accent) 10%, transparent) 0 1px,
      transparent 1px 54px
    );
    mask-image: radial-gradient(circle at 82% 4%, black 0%, transparent 62%);
    -webkit-mask-image: radial-gradient(circle at 82% 4%, black 0%, transparent 62%);
    opacity: 0.55;
    animation: rings-pulse 12s ease-in-out infinite alternate;
  }

  .grid {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(to right, oklch(1 0 0 / 0.028) 1px, transparent 1px),
      linear-gradient(to bottom, oklch(1 0 0 / 0.028) 1px, transparent 1px);
    background-size: 56px 56px;
    mask-image: radial-gradient(ellipse at 50% 18%, black 0%, transparent 72%);
    -webkit-mask-image: radial-gradient(ellipse at 50% 18%, black 0%, transparent 72%);
  }

  .vignette {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse at 50% 0%, transparent 30%, oklch(0 0 0 / 0.42) 100%);
  }

  @keyframes wash-drift {
    to {
      transform: translate3d(2%, 1%, 0) scale(1.03);
    }
  }

  @keyframes rings-pulse {
    from {
      opacity: 0.35;
    }

    to {
      opacity: 0.7;
    }
  }
</style>
