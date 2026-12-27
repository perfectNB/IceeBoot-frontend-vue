<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import { useDocumentVisibility, useElementVisibility, useMediaQuery } from '@vueuse/core'
import { ArrowDown, Right } from '@element-plus/icons-vue'
import { useI18n } from 'vue-i18n'
import loopUrl from '@/assets/film/silicon.mp4'
import posterUrl from '@/assets/film/silicon.webp'
import phoneLoop from '@/assets/film/silicon-mobile.mp4'
import phonePoster from '@/assets/film/silicon-mobile.webp'

const props = defineProps<{ loggedIn: boolean; paused: boolean; autoMotion: boolean }>()
const emit = defineEmits<{ start: [] }>()
const { t, locale } = useI18n()
const hero = ref<HTMLElement>()
const video = ref<HTMLVideoElement>()
const portrait = useMediaQuery('(max-width: 760px) and (orientation: portrait)')
const asset = computed(() => portrait.value
  ? { poster: phonePoster, src: phoneLoop }
  : { poster: posterUrl, src: loopUrl })
const visible = useElementVisibility(hero, { rootMargin: '-64px 0px 0px' })
const page = useDocumentVisibility()
const failedSource = ref<string>()
const active = computed(() => visible.value && page.value === 'visible' && !props.paused && props.autoMotion)

// Move only the reflected light. The chip itself keeps the perspective of the render.
function followPointer(event: PointerEvent) {
  if (!active.value || event.pointerType !== 'mouse') return
  const x = event.clientX / window.innerWidth - .5
  hero.value?.style.setProperty('--beam-x', (x * 100).toFixed(2) + '%')
}

watchEffect(() => {
  const player = video.value
  if (!player) return
  if (!active.value) {
    player.pause()
    return
  }
  const src = asset.value.src
  if (!player.hasAttribute('src')) player.src = src
  void player.play().catch(error => {
    if (error.name !== 'AbortError' && player === video.value) failedSource.value = src
  })
}, { flush: 'post' })
</script>

<template>
  <section
    ref="hero" class="featurette" aria-labelledby="headline" :lang="locale" :class="{ active }"
    @pointermove="followPointer" @pointerleave="hero?.style.removeProperty('--beam-x')"
  >
    <div class="sweep" aria-hidden="true">
      <video
        v-if="autoMotion && failedSource !== asset.src" :key="asset.src" ref="video"
        :poster="asset.poster" muted playsinline loop preload="none" @error="failedSource = asset.src"
      ></video>
      <img v-else :src="asset.poster" alt="" fetchpriority="high">
    </div>
    <div class="pitch">
      <h1 id="headline">IceeBoot</h1>
      <p>{{ t('home.heroDescription') }}</p>
      <div class="actions">
        <button class="build" @click="emit('start')">
          {{ t(loggedIn ? 'home.console' : 'home.experience') }}
          <el-icon aria-hidden="true"><Right /></el-icon>
        </button>
      </div>
    </div>
    <a class="explore" href="#highlights" :aria-label="t('home.filmName')">
      <el-icon aria-hidden="true"><ArrowDown /></el-icon>
    </a>
  </section>
</template>

<style scoped lang="scss">
.featurette {
  --art-height: clamp(398px, min(67svh, 50vw), 810px);
  display: grid;
  place-items: center;
  position: relative;
  isolation: isolate;
  overflow: hidden;
  color: #f5f7ff;
  background: #000;
  min-height: clamp(640px, 100svh - var(--nav-height), 1160px);
  padding: 14px 16px calc(var(--art-height) * .85);
  &::before {
    content: '';
    position: absolute;
    z-index: -2;
    inset: 0;
    background: radial-gradient(ellipse 42% 45% at 50% 40%, #06245180, transparent),
      radial-gradient(ellipse 44% 34% at 60% 50%, #18105166, transparent);
  }
}
.sweep {
  position: absolute;
  z-index: -1;
  pointer-events: none;
  bottom: 0;
  width: min(100%, var(--art-height) * 2.5);
  height: var(--art-height);
  mask-image: linear-gradient(transparent, black 21%, black 88%, transparent);
  video, img {
    width: 100%; max-width: none; height: 100%; display: block; object-fit: cover;
  }
}
.pitch {
  text-align: center;
  h1 {
    font: 660 clamp(80px, min(10vw, 12.5svh), 148px)/1.07 -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif;
    letter-spacing: -.037em;
    padding-right: .04em;
    color: #f5f5f7;
    background: linear-gradient(112deg, transparent 39%, #ffffffbf 50%, transparent 61%) 110% 0 / 300% 100% no-repeat,
      linear-gradient(176deg, #fff 19%, #e8f4ff 47%, #91bcf3 86%, #c6d6ff);
    background-clip: text;
    -webkit-text-fill-color: transparent;
  }
  p {
    text-wrap: balance; font-weight: 500;
    font-size: clamp(21px, min(2.2vw, 3.25svh), 36px);
    line-height: 1.4; margin-top: 12px; letter-spacing: -.015em; color: #e6e9f1;
  }
}
.actions {
  margin-top: clamp(22px, 3.45svh, 36px);
  .build {
    display: inline-flex; align-items: center; justify-content: center;
    min-height: 46px; gap: 10px; padding: 0 23px 0 26px; border-radius: 30px;
    font: inherit; font-size: 17px; font-weight: 500; line-height: 1.2;
    color: #fff; background: linear-gradient(#117deb, #0864db);
    border: 1px solid #2892f2; box-shadow: inset 0 1px #ffffff20, 0 6px 30px #006aff34;
    transition: box-shadow .3s, transform .3s, filter .3s;
    .el-icon { transition: transform .3s; }
    &:hover {
      box-shadow: inset 0 1px #ffffff3d, 0 5px 35px #0e7fff61;
      filter: brightness(1.12);
      .el-icon { transform: translateX(3px); }
    }
    &:active { transform: scale(.97); }
  }
}
.explore {
  position: absolute; bottom: 12px; width: 44px; height: 44px;
  color: #c3d6ec; display: grid; place-items: center; font-size: 21px;
  &:hover { color: #fff; }
}
@media (min-aspect-ratio: 5/3), (min-width: 2025px) {
  .sweep video, .sweep img { mask-image: linear-gradient(90deg, transparent, black 12%, black 88%, transparent); }
}
@media (max-aspect-ratio: 7/5) {
  .featurette {
    --art-height: min(67svh, 75vw, 816px);
    min-height: min(100svh - var(--nav-height), 120vw, 1160px);
  }
  .pitch h1 { font-size: clamp(80px, 12vw, 126px); }
}
@media (max-width: 760px) {
  .featurette {
    --art-height: min(70svh, 81vw);
    min-height: min(100svh - var(--nav-height), 174vw, 830px);
    padding-block: 36px calc(var(--art-height) * .9 + 60px);
    &::before { background: radial-gradient(ellipse 78% 45% at 50% 46%, #06245196, transparent); }
  }
  .pitch {
    h1 { font-size: clamp(54px, 18vw, 83px); }
    p { margin: 14px auto 0; font-size: clamp(16px, 4.55vw, 21px); max-width: 19em; }
  }
  .actions { margin-top: 25px; .build { font-size: 15px; min-height: 44px; padding-inline: 21px; } }
  .explore { bottom: 16px; }
  .sweep { bottom: 52px; }
}
@media (max-height: 560px) and (orientation: landscape) {
  .featurette { --art-height: min(76svh, 48vw); min-height: 440px; padding-block: 24px calc(var(--art-height) * .81); }
  .pitch h1 { font-size: clamp(42px, 7vw, 58px); }
  .pitch p { font-size: 17px; margin-top: 6px; }
  .actions { margin-top: 18px; }
  .sweep { bottom: 0; }
}
@media (max-height: 560px) and (min-width: 640px) {
  .featurette { min-height: max(288px, 100svh - var(--nav-height)); padding: 16px 51% 32px 3%; }
  .pitch p { max-width: 20em; }
  .sweep {
    width: 62%; right: -5%; bottom: auto; height: min(41vw, 81svh);
    video, img { mask-image: linear-gradient(90deg, transparent, black 20%); }
  }
  .actions .build { font-size: 14px; padding-inline: 16px; min-height: 42px; }
  .explore { bottom: 6px; left: calc(50% - 22px); }
}
@media (prefers-reduced-motion: no-preference) {
  .featurette::after {
    content: ''; pointer-events: none; position: absolute;
    inset: 4% 18% 20%; z-index: -1;
    background: radial-gradient(ellipse 52% 56% at 50% 56%, #388eff26, transparent);
    opacity: 0; transform: translateX(var(--beam-x, 0%));
    transition: transform 1.1s cubic-bezier(.15,.64,.24,1), opacity .7s;
  }
  @media (hover: hover) {
    .featurette.active:hover::after { opacity: 1; }
  }
  .pitch h1 { animation: title-arrive 1s cubic-bezier(.16,.76,.25,1) backwards, shine 8s 1s linear infinite; }
  .pitch p, .actions { animation: rise .82s .12s cubic-bezier(.17,.8,.24,1) backwards; }
  .actions { animation-delay: .22s; }
  .sweep video, .sweep img { animation: approach 1.45s cubic-bezier(.12,.7,.25,1) backwards; }
  .explore .el-icon { animation: drift 2.6s ease-in-out infinite; }
  .featurette:not(.active) {
    .pitch h1 { animation-play-state: running, paused; }
    .explore .el-icon { animation-play-state: paused; }
  }
  @supports (animation-timeline: view()) {
    .featurette { view-timeline-name: --hero; }
    .sweep, .pitch {
      animation: reveal-circuits linear both;
      animation-timeline: --hero;
      animation-range: exit 0% exit 100%;
    }
    .pitch { animation-name: retreat; animation-range: exit 30% exit 68%; animation-fill-mode: forwards; }
  }
}
@keyframes rise {
  from { opacity: 0; transform: translateY(17px); }
}
@keyframes title-arrive {
  from { opacity: .14; transform: translateY(20px) scale(.95); filter: blur(6px); }
}
@keyframes shine {
  0% { background-position: 110% 0, 0 0; }
  32%, 100% { background-position: -10% 0, 0 0; }
}
@keyframes approach {
  from { opacity: .32; transform: translateY(6%) scale(1.12); }
}
@keyframes drift {
  0%, 100% { transform: translateY(-2px); opacity: .6; }
  50% { transform: translateY(4px); opacity: 1; }
}
@keyframes reveal-circuits {
  to { transform: translateY(12%) scale(1.19); opacity: .4; }
}
@keyframes retreat {
  to { opacity: 0; transform: translateY(-32px); }
}
@media (forced-colors: active) {
  .pitch h1 { -webkit-text-fill-color: currentColor; }
  .actions button { border: 1px solid ButtonText; }
}
</style>
