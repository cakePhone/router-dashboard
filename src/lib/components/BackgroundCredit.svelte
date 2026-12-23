<script lang="ts">
  import type { BackgroundImage } from '../types';

  let { image, class: className = '' }: { image: BackgroundImage; class?: string } = $props();
</script>

<span class={className}>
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
