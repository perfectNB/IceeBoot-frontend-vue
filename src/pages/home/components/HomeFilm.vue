<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { onClickOutside, useDocumentVisibility, useIntersectionObserver } from '@vueuse/core'
import { ArrowDown, Film } from '@element-plus/icons-vue'
import { useI18n } from 'vue-i18n'
import filmUrl from '@/assets/film/iceeboot-agent-first.mp4'
import cover from '@/assets/film/cover.webp'
import englishSubtitles from '@/assets/film/agent-first.en.vtt?url'

const props = defineProps<{ paused: boolean; autoMotion: boolean }>()
const { t, locale } = useI18n()
const movie = ref<HTMLVideoElement>()
const page = useDocumentVisibility()
const visible = ref(false)
const focused = ref(false)
const expanded = ref(false)
const playing = ref(false)
const opening = ref(false)
const failed = ref(false)
const canPlay = computed(() => visible.value && page.value === 'visible' && !props.paused)
let manuallyPaused = false

// Start when most of the screen is visible. Native play is available even at the edge.
useIntersectionObserver(movie, entries => {
  const entry = entries[entries.length - 1]
  if (!entry) return
  visible.value = entry.isIntersecting
  focused.value = entry.intersectionRatio >= .55
  if (!entry.isIntersecting) expanded.value = false
}, { threshold: [0, .55], rootMargin: '-60px 0px 0px' })

function play() {
  const video = movie.value
  if (!video) return
  manuallyPaused = false
  // If autoplay is unavailable, the poster and native controls remain accessible.
  void video.play().catch(() => { opening.value = false })
}
watch([canPlay, focused, () => props.autoMotion], ([allowed, mostlyVisible, auto], [, , wasAuto]) => {
  const video = movie.value
  if (!video) return
  if (!allowed || (wasAuto && !auto)) video.pause()
  else if (auto && mostlyVisible && video.paused && !manuallyPaused && !video.ended && !failed.value && video.muted) play()
})
function onPlaying() {
  playing.value = true
  manuallyPaused = false
  opening.value = false
}
function onPause() {
  playing.value = false
  opening.value = false
  if (canPlay.value && movie.value?.paused) manuallyPaused = true
}
onBeforeUnmount(() => movie.value?.pause())

watch([locale, movie], ([language, video]) => {
  const track = video?.textTracks[0]
  if (track) track.mode = language === 'en' ? 'showing' : 'disabled'
}, { flush: 'post' })

// Chapter offsets in the 100-second IceeBoot-AgentFirst master.
const markers = [0, 8, 16, 24, 32, 36, 44, 52, 60, 64, 72, 76, 80, 88, 92]
const previews = import.meta.glob<string>('/src/assets/film/scene-*.webp', { eager: true, import: 'default' })
const chapters = markers.map(start => ({
  start,
  time: [Math.floor(start / 60), start % 60].map(n => String(n).padStart(2, '0')).join(':'),
  title: 'home.filmScene' + start,
  image: previews['/src/assets/film/scene-' + start + '.webp'],
}))
const current = ref(0)
const picker = ref<HTMLElement>()
const toggle = ref<HTMLButtonElement>()
const menu = ref<HTMLElement>()
onClickOutside(picker, () => { expanded.value = false })

function closeMenu() {
  if (!expanded.value) return
  expanded.value = false
  toggle.value?.focus({ preventScroll: true })
}
async function toggleMenu() {
  expanded.value = !expanded.value
  if (!expanded.value) return
  await nextTick()
  const list = menu.value
  const active = list?.querySelector<HTMLButtonElement>('[aria-current="true"]')
  if (!list || !active) return
  const row = active.offsetHeight
  const before = Math.floor((list.clientHeight / row - 1) / 2)
  list.scrollTop = Math.max(0, current.value - before) * row
  if (list.getBoundingClientRect().bottom > window.innerHeight) {
    list.closest('section')?.scrollIntoView()
  }
}
function updateChapter() {
  const video = movie.value
  if (!video?.readyState) return
  const next = markers.findIndex(start => start > video.currentTime)
  current.value = (next < 0 ? markers.length : next) - 1
}
function seek(index: number) {
  const video = movie.value
  if (!video) return
  closeMenu()
  if (failed.value) {
    failed.value = false
    video.load()
  }
  current.value = index
  video.currentTime = markers[index]!
  play()
}
</script>

<template>
  <section id="highlights" class="film" aria-labelledby="film-title">
    <div class="cinema">
      <div class="film-header">
        <h2 id="film-title">{{ t('home.filmTitle') }}</h2>
        <div
          ref="picker" class="picker" @keydown.esc="closeMenu"
          @focusout="$event.relatedTarget && !picker?.contains($event.relatedTarget as Node | null) && (expanded = false)"
        >
          <button
            ref="toggle" type="button" class="chapter-toggle" :aria-expanded="expanded"
            aria-controls="film-chapters" :aria-label="t('home.pickChapter')" @click="toggleMenu"
          >
            <span v-if="playing" class="wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
            <el-icon v-else aria-hidden="true"><Film /></el-icon>
            <span>{{ t('home.filmChapters') }}</span>
            <el-icon class="caret" aria-hidden="true"><ArrowDown /></el-icon>
          </button>
          <div v-show="expanded" id="film-chapters" ref="menu" class="chapter-list">
            <button
              v-for="(chapter, index) in chapters" :key="chapter.start" class="chapter"
              :aria-current="index === current" :aria-label="t('home.playChapter', { time: chapter.time, name: t(chapter.title) })"
              @click="seek(index)"
            >
              <img :src="chapter.image" alt="" width="80" height="45" loading="lazy">
              <span>{{ t(chapter.title) }}</span>
              <time :datetime="'PT' + chapter.start + 'S'">{{ chapter.time }}</time>
            </button>
          </div>
        </div>
      </div>
      <div class="screen">
        <video
          ref="movie" controls muted playsinline preload="none" :src="filmUrl" :poster="cover"
          :aria-label="t('home.filmName')" @timeupdate="updateChapter"
          @waiting="opening = true" @playing="onPlaying"
          @pause="onPause" @canplay="opening = false" @error="failed = true; playing = false"
        >
          <track kind="subtitles" srclang="en" label="English" :src="englishSubtitles">
        </video>
        <p v-if="failed" role="alert">{{ t('home.filmFailed') }}<button @click="seek(current)">{{ t('home.filmRetry') }}</button></p>
        <span v-else-if="opening" role="status">{{ t('home.filmLoading') }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.film {
  scroll-margin-top: var(--nav-height);
  padding-block: clamp(42px, 6svh, 80px) clamp(58px, 9svh, 130px);
  background: linear-gradient(#000 12%, #040812 64%, var(--site-bg));
  position: relative;
  button {
    display: inline-flex; align-items: center; gap: 10px;
    color: inherit; background: none; border: 0; font: inherit;
    transition: color .2s, background-color .2s;
  }
}
.cinema {
  width: min(var(--launch-width), max(760px, (100svh - var(--nav-height) - 20svh) * 16 / 9));
  margin: 0 auto;
}
.film-header {
  position: relative; z-index: 2;
  display: flex; justify-content: space-between; align-items: center; gap: 14px;
  margin-bottom: clamp(20px, 3svh, 40px);
  h2 {
    color: #f5f7ff; font-weight: 600; font-size: clamp(28px, 3.25vw, 52px);
    line-height: 1.18; letter-spacing: -.025em;
  }
}
.picker { position: relative; flex: none; }
.picker .chapter-toggle {
  border-radius: 32px; border: 1px solid #ffffff24;
  padding: 0 16px; height: 40px; font-size: 15px; color: #eee;
  background: #ffffff0f;
  .el-icon { font-size: 16px; }
  .caret { font-size: 13px; transition: transform .3s; }
  &:hover, &[aria-expanded='true'] { background: #ffffff20; }
  &[aria-expanded='true'] .caret { transform: rotate(180deg); }
}
.wave {
  display: flex; height: 17px; width: 16px; gap: 2px; align-items: center;
  i {
    width: 2px; height: 80%; border-radius: 2px; background: #7ac5ff;
    animation: sound .82s ease-in-out infinite alternate;
    &:nth-child(2) { animation-delay: -.6s; height: 100%; }
    &:nth-child(3) { animation-delay: -.95s; }
    &:nth-child(4) { animation-delay: -.25s; height: 64%; }
  }
}
.chapter-list {
  position: absolute; top: calc(100% + 10px); right: 0; padding: 7px;
  border-radius: 20px; border: 1px solid #ccdfff33; width: min(360px, 90vw);
  background: #10131cef; box-shadow: 0 15px 64px #000b; backdrop-filter: blur(25px);
  max-height: min(42svh, 355px); overflow-y: auto; overscroll-behavior: contain;
  animation: open .25s ease-out;
  .chapter {
    width: 100%; padding: 8px; border-radius: 12px; text-align: left;
    font-size: 14px; color: #dce4ef;
    img { width: 72px; height: 40.5px; border-radius: 6px; }
    time { margin-left: auto; color: #a7b3c2; font-size: 12px; font-variant-numeric: tabular-nums; }
    &:hover { background: #ffffff12; }
    &[aria-current='true'] { color: #96d4ff; background: #3977ca3d; }
    &:focus-visible { outline-offset: -2px; }
  }
}
.screen {
  position: relative;
  display: grid; place-items: center; isolation: isolate;
  border-radius: clamp(14px, 1.85vw, 30px);
  background: #010308;
  box-shadow: 0 26px 90px -25px #125dce42, 0 1px 0 #92c7ff45;
  &::before {
    content: ''; position: absolute; z-index: -1;
    inset: -1px; border-radius: inherit;
    background: linear-gradient(120deg, #72caff72, #fff2 25%, #819efa24 62%, #777dff8c);
  }
  > * { grid-area: 1 / 1; }
  video { display: block; width: 100%; min-width: 0; aspect-ratio: 16 / 9; border-radius: inherit; background: #000; }
  span, p { position: relative; color: #fff; background: #0b1325df; border-radius: 24px; padding: 9px 16px; font-size: 14px; }
  span { pointer-events: none; }
  button { color: #8bcbff; margin-left: 12px; }
}
@media (max-width: 760px) {
  .cinema { width: calc(100% - 32px); }
  .film { padding: 32px 0 52px; }
  .film-header { gap: 10px; h2 { font-size: clamp(20px, 5.2vw, 28px); } }
  .picker .chapter-toggle { font-size: 13px; height: 36px; gap: 6px; padding: 0 10px; }
}
@media (max-width: 380px) {
  .picker .chapter-toggle { padding-inline: 8px; }
  .chapter-toggle .wave, .chapter-toggle .el-icon:not(.caret) { display: none; }
}
@media (max-height: 560px) and (orientation: landscape) {
  .film { padding: 8px 0 30px; }
  .film-header { margin-bottom: 12px; h2 { font-size: 21px; } }
  .cinema { width: min(var(--launch-width), max(355px, (100svh - 134px) * 16 / 9)); }
}
@media (prefers-reduced-motion: no-preference) {
  @supports (animation-timeline: view()) {
    .screen {
      animation: frame-in linear both;
      animation-timeline: view();
      animation-range: entry 0% entry 72%;
    }
  }
}
@keyframes frame-in {
  from { transform: perspective(1500px) translateY(3%) rotateX(8deg) scale(.86); opacity: .43; }
}
@keyframes sound { to { transform: scaleY(.32); } }
@keyframes open { from { opacity: 0; transform: translateY(-6px); } }
</style>
