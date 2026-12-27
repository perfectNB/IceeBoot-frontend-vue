<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ introProgress: number }>()

// Three separately rendered surfaces of the mark in the film. Spread them along
// the lid's normal as the overview enters, then bring them together on exit.
const separation = computed(() => Math.sin(Math.PI * props.introProgress))
</script>

<template>
  <div class="assembly" :style="{ '--depth': separation }" aria-hidden="true">
    <img class="base" src="@/assets/film/layer-2.webp" alt="" width="860" height="860" loading="lazy">
    <img class="glass" src="@/assets/film/layer-1.webp" alt="" width="860" height="860" loading="lazy">
    <img class="lid" src="@/assets/film/layer-0.webp" alt="" width="860" height="860" loading="lazy">
  </div>
</template>

<style scoped>
.assembly {
  width: min(100%, 620px);
  aspect-ratio: 1.21;
  position: relative;
  isolation: isolate;
  pointer-events: none;
  background: radial-gradient(ellipse, #39aaff36, transparent 70%);
}
.assembly::before {
  content: '';
  position: absolute;
  inset: auto 17% -3%;
  height: 12%;
  background: radial-gradient(ellipse, #1564c23b, transparent 68%);
  filter: blur(7px);
}
img {
  --offset: calc(3% + 17% * var(--depth));
  position: absolute;
  width: 78%;
  height: auto;
  inset: 3% 11%;
  filter: drop-shadow(4px 14px 14px #03143d42);
}
.base { transform: translate(var(--offset), calc(-.32 * var(--offset))) scale(.91); }
.glass { transform: scale(.96); }
.lid { transform: translate(calc(-1 * var(--offset)), calc(.32 * var(--offset))); }
@media (prefers-reduced-motion: no-preference) {
  img { animation: hover-layer 5s ease-in-out infinite alternate; }
  .glass { animation-delay: -1.6s; }
  .lid { animation-delay: -3.2s; }
}
@keyframes hover-layer {
  from { translate: 0 -1.5%; }
  to { translate: 0 1.5%; }
}
</style>
