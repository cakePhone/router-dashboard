<div class="ambient" aria-hidden="true">
  <div class="blob blob-a"></div>
  <div class="blob blob-b"></div>
  <div class="blob blob-c"></div>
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
      radial-gradient(120% 100% at 50% 0%, oklch(0.18 0.04 260) 0%, var(--bg-deep) 58%),
      oklch(0.06 0.02 260);
  }

  .blob {
    position: absolute;
    width: 58vmax;
    height: 58vmax;
    border-radius: 50%;
    filter: blur(80px);
    opacity: 0.34;
    mix-blend-mode: screen;
  }

  .blob-a {
    top: -22vmax;
    left: -12vmax;
    background: radial-gradient(circle, oklch(0.75 0.18 195), transparent 65%);
    animation: drift-a 26s ease-in-out infinite alternate;
  }

  .blob-b {
    top: -12vmax;
    right: -22vmax;
    background: radial-gradient(circle, oklch(0.65 0.2 300), transparent 65%);
    animation: drift-b 32s ease-in-out infinite alternate;
  }

  .blob-c {
    bottom: -28vmax;
    left: 18vmax;
    background: radial-gradient(circle, oklch(0.7 0.16 150), transparent 65%);
    opacity: 0.2;
    animation: drift-c 38s ease-in-out infinite alternate;
  }

  .grid {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(to right, oklch(1 0 0 / 0.035) 1px, transparent 1px),
      linear-gradient(to bottom, oklch(1 0 0 / 0.035) 1px, transparent 1px);
    background-size: 56px 56px;
    mask-image: radial-gradient(ellipse at 50% 18%, black 0%, transparent 74%);
  }

  .vignette {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse at 50% 0%, transparent 28%, oklch(0 0 0 / 0.38) 100%);
  }

  @keyframes drift-a {
    to {
      transform: translate3d(8vmax, 6vmax, 0) scale(1.08);
    }
  }

  @keyframes drift-b {
    to {
      transform: translate3d(-6vmax, 8vmax, 0) scale(1.12);
    }
  }

  @keyframes drift-c {
    to {
      transform: translate3d(4vmax, -6vmax, 0) scale(1.05);
    }
  }
</style>
