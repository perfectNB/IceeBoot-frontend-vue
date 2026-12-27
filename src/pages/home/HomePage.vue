<template>
  <div ref="pageRoot" class="launch-site" :class="{ 'scroll-motion': !prefersReducedMotion, 'shared-stage': sharedStage, 'reduce-motion': prefersReducedMotion }">
    <a class="skip-link" href="#capabilities">{{ t('home.skipContent') }}</a>
    <header ref="header" class="launch-header" @keydown.esc="closeNavigation">
      <div class="launch-width header-inner">
        <a class="brand" href="#" aria-label="IceeBoot"><IceeBootMark class="brand-symbol" width="28" height="28" />IceeBoot</a>
        <button
          ref="menuToggle" class="menu-toggle" :aria-label="t('home.navigation')" aria-controls="site-nav"
          :aria-expanded="menuOpen" @click="menuOpen = !menuOpen"
        >
          <el-icon v-if="menuOpen" aria-hidden="true"><Close /></el-icon>
          <svg v-else width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
            <path d="M3 5.5h18M3 12h18M3 18.5h18" />
          </svg>
        </button>
        <nav id="site-nav" :class="{ expanded: menuOpen }" :aria-label="t('home.navigation')" @click="menuOpen = false">
          <a href="#capabilities">{{ t('home.navCapabilities') }}</a>
          <a href="#integration">{{ t('home.navIntegration') }}</a>
          <a href="#getting-started">{{ t('home.navStart') }}</a>
          <a :href="docsUrl" target="_blank" rel="noopener noreferrer">{{ t('home.docs') }}<el-icon aria-hidden="true"><TopRight /></el-icon></a>
          <a class="mobile-source" :href="githubUrl" target="_blank" rel="noopener noreferrer">GitHub<el-icon aria-hidden="true"><TopRight /></el-icon></a>
        </nav>
        <div class="header-actions" @click="menuOpen = false">
          <a class="utility-button github" :href="githubUrl" target="_blank" rel="noopener noreferrer" aria-label="IceeBoot · GitHub">
            <svg viewBox="0 0 24 24" fill="currentColor" width="19" height="19" aria-hidden="true">
              <path d="M12 .3a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58l-.02-2.23c-3.34.72-4.04-1.42-4.04-1.42-.55-1.39-1.34-1.76-1.34-1.76-1.09-.75.08-.73.08-.73 1.21.08 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.49.99.11-.77.42-1.3.76-1.6-2.66-.3-5.46-1.33-5.46-5.93 0-1.31.47-2.38 1.24-3.22-.12-.31-.54-1.53.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.65.24 2.87.12 3.18a4.64 4.64 0 0 1 1.24 3.22c0 4.61-2.81 5.62-5.48 5.92.43.37.81 1.1.81 2.22l-.02 3.3c0 .32.22.7.83.58A12 12 0 0 0 12 .3Z"/>
            </svg>
          </a>
          <LanguageSwitcher>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
              <circle cx="12" cy="12" r="9.5" /><ellipse cx="12" cy="12" rx="4" ry="9.5" /><path d="M2.5 12h19" />
            </svg>
          </LanguageSwitcher>
          <button class="nav-cta" @click="handleExperience">{{ t(isLoggedIn ? 'home.console' : 'home.login') }}</button>
        </div>
      </div>
    </header>

    <main>
      <HomeHero :logged-in="isLoggedIn" :paused="mediaPaused" :auto-motion="autoMotion" @start="handleExperience" />
      <HomeFilm :paused="mediaPaused" :auto-motion="autoMotion" />
      <div class="story-journey">
        <div class="story-track">
          <div id="home-story-stage" class="story-stage"></div>
          <section id="capabilities" class="manifesto launch-width" data-scene="capabilities">
            <p class="eyebrow" data-story-copy>{{ t('home.navCapabilities') }}</p>
            <h2 data-story-copy>{{ t('home.platformTitle') }}<span>{{ t('home.platformHighlight') }}</span></h2>
            <p data-story-copy>{{ t('home.platformDescription') }}</p>
            <nav class="chapter-navigation" :aria-label="t('home.navCapabilities')"><a v-for="(feature, index) in features" :key="feature.kind" :href="`#${feature.kind}`"><span>0{{ index + 1 }}</span>{{ t(`home.section_${feature.kind}`) }}<el-icon aria-hidden="true"><Bottom /></el-icon></a></nav>
            <Teleport defer to="#home-story-stage" :disabled="!sharedStage">
              <div class="hero-art" :style="layerStyle('capabilities')" aria-hidden="true">
                <HeroAssembly :intro-progress="sceneProgress.capabilities || 0" />
              </div>
            </Teleport>
          </section>

          <section v-for="(feature, index) in features" :id="feature.kind" :key="feature.kind" :data-scene="feature.kind" class="feature-scene" :class="[`feature-${feature.kind}`, { 'is-reversed': index % 2 === 1 }]">
            <div class="feature-sticky">
              <div class="feature-grid launch-width">
                <Teleport defer to="#home-story-stage" :disabled="!sharedStage">
                  <div class="feature-art" :class="`art-${feature.kind}`" :style="layerStyle(feature.kind)" :data-dominant="dominantLayer === feature.kind" :aria-hidden="sharedStage && layerWeight(feature.kind) < .5">
                    <div class="scene-halo" aria-hidden="true"></div>
                    <AgentCoreScene :kind="feature.kind" :active="!sharedStage || layerWeight(feature.kind) > 0" :label="t(`home.scene_${feature.kind}`)" :progress="prefersReducedMotion ? .45 : sceneProgress[feature.kind] || 0" :reduced-motion="prefersReducedMotion" :selection="feature.kind === 'models' ? providers.findIndex(provider => provider.name === selectedProvider.name) : capabilityMask" />
                    <div class="scene-caption"><span class="status-dot"></span><span>{{ t(`home.scene_caption_${feature.kind}`) }}</span></div>
                  </div>
                </Teleport>
                <div class="feature-copy">
                  <p class="eyebrow"><span>0{{ index + 1 }}</span>{{ t(`home.section_${feature.kind}`) }}</p>
                  <h2>{{ t(`home.${feature.title}`) }}</h2>
                  <p class="feature-description">{{ t(`home.${feature.description}`) }}</p>
                  <div v-if="feature.kind === 'foundation'" class="service-list"><div v-for="service in services" :key="service.key"><el-icon aria-hidden="true"><component :is="service.icon" /></el-icon><strong>{{ service.label }}</strong><span>{{ t(`home.service_${service.key}`) }}</span></div></div>
                  <div v-else-if="feature.kind === 'agent'" class="capability-control">
                    <span class="control-label">{{ t('home.composerLabel') }}</span>
                    <div class="capability-buttons"><button v-for="capability in demoCapabilities" :key="capability" :aria-pressed="selectedCapabilities.includes(capability)" @click="toggleCapability(capability)"><el-icon aria-hidden="true"><Check v-if="selectedCapabilities.includes(capability)" /><Plus v-else /></el-icon>{{ capability }}</button></div>
                    <div class="mount-line"><span>{{ t('home.composerMounted') }}</span><code>{{ selectedCapabilities.length ? selectedCapabilities.join(' / ') : t('home.composerEmpty') }}</code></div>
                  </div>
                  <div v-else-if="feature.kind === 'models'" class="model-control">
                    <div class="provider-list" :aria-label="t('home.providersLabel')"><button v-for="provider in providers" :key="provider.name" :aria-pressed="selectedProvider.name === provider.name" @click="selectedProvider = provider"><span>{{ provider.name }}</span><el-icon class="provider-check" aria-hidden="true"><Check /></el-icon></button></div>
                    <div class="model-connection"><div><span>PROVIDER</span><strong>{{ selectedProvider.name }}</strong></div><el-icon aria-hidden="true"><Connection /></el-icon><div><span>PROTOCOL</span><strong>{{ selectedProvider.protocol }}</strong></div></div>
                  </div>
                  <div v-else class="sandbox-control">
                    <div class="runtime-heading"><span class="status-dot"></span><strong>ALIYUN E2B</strong><span>{{ t('home.composerExample') }}</span></div>
                    <div class="terminal-line"><span>01</span><code><i>$</i> python scripts/analyze.py</code></div><div class="terminal-line"><span>02</span><code><i>$</i> curl https://api.example.com</code></div>
                    <div class="runtime-options"><span><el-icon aria-hidden="true"><Box /></el-icon>{{ t('home.sandboxTemplate') }}</span><span><el-icon aria-hidden="true"><Key /></el-icon>{{ t('home.sandboxEnvironment') }}</span></div>
                  </div>
                </div>
              </div>
            </div>
          </section>

        </div>
      </div>

      <section id="integration" class="integration-section" data-scene="integration">
        <div class="launch-width">
          <div class="integration-intro" data-story-copy><p class="eyebrow">{{ t('home.navIntegration') }}</p><h2>{{ t('home.integrationTitle') }}<span>{{ t('home.integrationHighlight') }}</span></h2><p>{{ t('home.integrationDescription') }}</p></div>
          <div class="integration-layout">
            <div class="governance-list"><article v-for="(item, index) in governance" :key="item.key" data-story-copy><span class="governance-number">0{{ index + 1 }}</span><div><h3><el-icon aria-hidden="true"><component :is="item.icon" /></el-icon>{{ t(`home.governance_${item.key}`) }}</h3><p>{{ t(`home.governance_${item.key}_description`) }}</p></div></article><a :href="docsUrl" target="_blank" rel="noopener noreferrer" class="text-link">{{ t('home.integrationDocs') }}<el-icon aria-hidden="true"><TopRight /></el-icon></a></div>
            <div class="code-perspective" :style="{ '--code-tilt': `${prefersReducedMotion ? 0 : (1 - (sceneProgress.integration || 0)) * 9}deg` }"><div class="code-depth" aria-hidden="true"></div><div class="code-window"><div class="code-toolbar"><div class="window-dots" aria-hidden="true"><i></i><i></i><i></i></div><div class="code-switch"><button v-for="mode in exampleModes" :key="mode" :aria-pressed="exampleMode === mode" :class="{ active: exampleMode === mode }" @click="exampleMode = mode">{{ mode === 'typescript' ? 'TypeScript' : 'HTTP' }}</button></div><button class="copy-button" :aria-label="t('home.copyCode')" @click="copyCode"><el-icon aria-hidden="true"><CopyDocument /></el-icon>{{ t('home.copy') }}</button></div><div class="code-content" tabindex="0" :aria-label="t('home.codeExample')"><pre :key="exampleMode"><code><span v-for="(line, index) in exampleCode.split('\n')" :key="index" class="code-line"><span class="line-number" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span><span :class="{ 'code-comment': line.startsWith('//') }">{{ line || ' ' }}</span></span></code></pre></div><div class="code-footnote"><el-icon aria-hidden="true"><Lock /></el-icon>{{ t('home.previewPermission') }}<span>{{ t('home.codeExample') }}</span></div></div></div>
          </div>
        </div>
      </section>
      <section id="getting-started" class="getting-started launch-width" data-scene="steps">
        <div class="section-intro" data-story-copy><p class="eyebrow">{{ t('home.navStart') }}</p><h2>{{ t('home.startTitle') }}</h2><p>{{ t('home.startDescription') }}</p></div>
        <ol class="steps"><li v-for="step in steps" :key="step" data-story-copy><span class="step-number">0{{ step }}</span><h3>{{ t(`home.step${step}`) }}</h3><p>{{ t(`home.step${step}Desc`) }}</p></li></ol>
        <div class="stack-strip" :aria-label="t('home.techTitle')"><span>{{ t('home.techTitle') }}</span><strong v-for="tech in techStack" :key="tech">{{ tech }}</strong></div>
      </section>
      <section class="finale-section" data-scene="finale"><div class="finale-art"><AgentCoreScene kind="hero" :label="t('home.scene_hero')" :progress="prefersReducedMotion ? .45 : sceneProgress.finale || 0" :reduced-motion="prefersReducedMotion" /></div><div class="launch-width finale-content"><h2>{{ t('home.calloutTitle') }}<span>{{ t('home.calloutHighlight') }}</span></h2><p>{{ t('home.calloutDescription') }}</p><button class="launch-button primary" @click="handleExperience">{{ t(isLoggedIn ? 'home.console' : 'home.experience') }}</button></div></section>
    </main>

    <footer class="launch-footer"><div class="launch-width"><div class="footer-main"><a class="brand" href="#"><IceeBootMark class="brand-symbol" width="32" height="32" />IceeBoot</a><p>{{ t('home.footerDescription') }}</p><div class="footer-links"><a :href="githubUrl" target="_blank" rel="noopener noreferrer">GitHub<el-icon aria-hidden="true"><TopRight /></el-icon></a><a :href="sourceUrl" target="_blank" rel="noopener noreferrer">Gitee<el-icon aria-hidden="true"><TopRight /></el-icon></a><a :href="docsUrl" target="_blank" rel="noopener noreferrer">{{ t('home.docs') }}</a><button @click="showContactDialog = true">{{ t('home.contactUs') }}</button><button v-if="isLoggedIn" @click="handleLogout">{{ t('home.logoutBtn') }}</button></div></div><div class="footer-bottom"><span>© {{ currentYear }} IceeBoot</span><a v-if="SITE_CONFIG.registration" href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">{{ SITE_CONFIG.registration }}</a></div></div></footer>
    <LoginDialog v-model="showLoginDialog" :paused="prefersReducedMotion" @success="handleLoginSuccess" @wechat-redirect="rememberWechatRedirect" />
    <el-dialog :model-value="showMockDialog && !showLoginDialog" @update:model-value="showMockDialog = $event" :title="t('home.mockTitle')" width="min(400px, calc(100vw - 32px))" align-center><p>{{ t('home.mockContent') }}</p><template #footer><el-button @click="showMockDialog = false">{{ t('home.mockDismiss') }}</el-button><el-button type="primary" @click="openGitee">{{ t('home.getSource') }}</el-button></template></el-dialog>
    <el-dialog v-model="showContactDialog" :title="t('home.contactUs')" width="min(560px, calc(100vw - 32px))" align-center><div class="contact-grid"><figure v-for="platform in socialPlatforms" :key="platform.name"><img :src="platform.qrCode" :alt="t('home.contactQr', { name: platform.name })" loading="lazy" width="144" height="144" /><figcaption>{{ platform.name }}</figcaption></figure></div></el-dialog>
  </div>
</template>

<script setup lang="ts">
import { SITE_CONFIG } from '@/config/seo.config'
import { ref, computed, onMounted, onBeforeUnmount, defineAsyncComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { onClickOutside, useMediaQuery } from '@vueuse/core'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { Close, TopRight, Cpu, Check, Connection, Lock, CopyDocument, Upload, Message, Key, ChatDotRound, Box, Tickets, Finished, Plus, Bottom } from '@element-plus/icons-vue'
import { pinDarkTheme } from '@/utils/theme'
import IceeBootMark from '@/components/common/IceeBootMark.vue'
import HomeHero from './components/HomeHero.vue'
import HomeFilm from './components/HomeFilm.vue'
import HeroAssembly from './components/HeroAssembly.vue'
import LoginDialog from '@/components/common/LoginDialog.vue'
import LanguageSwitcher from '@/components/common/LanguageSwitcher.vue'
import { useUserStore } from '@/stores/user'
import { isMockEnabled } from '@/config/mock'
import { logout, exchangeWechatTicket } from '@/api/auth'
import { docsUrl } from '@/config/documentation'
import { useScrollStory } from './composables/useScrollStory'

const AgentCoreScene = defineAsyncComponent(() => import('./components/AgentCoreScene.vue'))
const router = useRouter()
const route = useRoute()
const userStore = useUserStore()
const { t } = useI18n()
const pageRoot = ref<HTMLElement>()
const { sceneProgress, featureBlend, prefersReducedMotion } = useScrollStory(pageRoot)
const wideStory = useMediaQuery('(min-width: 1000px) and (min-height: 680px)')
const sharedStage = computed(() => wideStory.value && !prefersReducedMotion.value)

const dominantLayer = computed(() => Object.entries(featureBlend.value)
  .reduce((best, entry) => entry[1] > best[1] ? entry : best, ['capabilities', 0] as [string, number])[0])
function layerWeight(name: string) {
  return featureBlend.value[name] ?? Number(name === 'capabilities')
}
function layerStyle(name: string) {
  if (!sharedStage.value) return
  const weight = layerWeight(name)
  // Incoming art rises from below as the previous illustration leaves above.
  const direction = (sceneProgress.value[name] ?? 0) < .5 ? 1 : -1
  return { '--weight': weight, '--travel': `${direction * (1 - weight) * 86}%` }
}
const isLoggedIn = computed(() => !!userStore.getToken())
const showLoginDialog = ref(Boolean(route.query.redirect))
const showMockDialog = ref(false)
const showContactDialog = ref(false)
const currentYear = new Date().getFullYear()
const mediaPaused = computed(() => showLoginDialog.value || showMockDialog.value || showContactDialog.value)
const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
const autoMotion = computed(() => !prefersReducedMotion.value && !saveData)

// Login and language popovers are rendered outside the page by Element Plus.
const restoreTheme = pinDarkTheme()
const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
const previousColor = themeColor?.content
if (themeColor) themeColor.content = '#000000'
onBeforeUnmount(() => {
  restoreTheme()
  if (themeColor && previousColor) themeColor.content = previousColor
})

const header = ref<HTMLElement>()
const menuToggle = ref<HTMLButtonElement>()
const menuOpen = ref(false)
onClickOutside(header, () => { menuOpen.value = false })
function closeNavigation() {
  if (!menuOpen.value) return
  menuOpen.value = false
  menuToggle.value?.focus()
}

const githubUrl = 'https://github.com/perfectNB/IceeBoot-backend-java'
const sourceUrl = 'https://gitee.com/woshinibaba438cnmlgb/zboot-backend-java'
const techStack = ['Spring Boot', 'Vue 3', 'TypeScript', 'AgentScope', 'MySQL']
const features = [
  { kind: 'foundation', title: 'productServicesTitle', description: 'productServicesDescription' },
  { kind: 'agent', title: 'productAgentTitle', description: 'productAgentDescription' },
  { kind: 'models', title: 'productModelTitle', description: 'productModelDescription' },
  { kind: 'sandbox', title: 'productSandboxTitle', description: 'productSandboxDescription' },
] as const
const steps = [1, 2, 3, 4]
const exampleModes = ['typescript', 'http'] as const
const exampleMode = ref<(typeof exampleModes)[number]>('typescript')
const exampleCode = computed(() => exampleMode.value === 'typescript'
  ? `import { agentConsole } from '@/api/agentConsole'

// ${t('home.codeComment')}
const result = await agentConsole.invoke(
  'assistant',
  '${t('home.codeInput')}',
)

console.log(result.output)`
  : `POST /iceeboot/api/v1/agent-console/agents/by-code/assistant/invoke
Authorization: Bearer <access_token>
Content-Type: application/json

{
  "input": "${t('home.codeInput')}"
}`)
const demoCapabilities = ['Skills', 'Tools', 'MCP']
const selectedCapabilities = ref(['Skills', 'Tools'])
const capabilityMask = computed(() => selectedCapabilities.value.reduce((mask, name) => mask | (1 << demoCapabilities.indexOf(name)), 0))
function toggleCapability(capability: string) {
  selectedCapabilities.value = selectedCapabilities.value.includes(capability)
    ? selectedCapabilities.value.filter((item) => item !== capability)
    : [...selectedCapabilities.value, capability]
}
const providers = [
  { name: 'GPT', protocol: 'OpenAI Chat / Responses' },
  { name: 'Claude', protocol: 'Anthropic' },
  { name: 'Gemini', protocol: 'Gemini' },
  { name: 'Qwen', protocol: 'OpenAI compatible' },
  { name: 'DeepSeek', protocol: 'OpenAI compatible' },
  { name: 'GLM', protocol: 'OpenAI compatible' },
  { name: 'Kimi', protocol: 'OpenAI compatible' },
  { name: 'MiniMax', protocol: 'OpenAI compatible' },
]
const selectedProvider = ref(providers[0]!)
const services = [
  { key: 'storage', label: 'OSS', icon: Upload },
  { key: 'model', label: 'LLM', icon: Cpu },
  { key: 'sms', label: 'SMS', icon: ChatDotRound },
  { key: 'email', label: 'Email', icon: Message },
  { key: 'auth', label: 'Auth', icon: Key },
  { key: 'sandbox', label: 'Sandbox', icon: Box },
]
const governance = [
  { key: 'permission', icon: Lock },
  { key: 'version', icon: Finished },
  { key: 'usage', icon: Tickets },
]
const socialPlatforms = [
  { name: 'Bilibili', qrCode: new URL('@/assets/img/qr-code/bilibili.png', import.meta.url).href },
  { name: 'Douyin', qrCode: new URL('@/assets/img/qr-code/dy.png', import.meta.url).href },
  { name: 'Xiaohongshu', qrCode: new URL('@/assets/img/qr-code/xhs.png', import.meta.url).href },
  { name: 'WeChat', qrCode: new URL('@/assets/img/qr-code/wx.png', import.meta.url).href },
  { name: 'QQ', qrCode: new URL('@/assets/img/qr-code/qq.png', import.meta.url).href },
]
async function copyCode() {
  try { await navigator.clipboard.writeText(exampleCode.value); ElMessage.success(t('home.copySuccess')) }
  catch { ElMessage.warning(t('home.copyFailed')) }
}
function handleExperience() {
  if (isLoggedIn.value) goToFirstMenu()
  else showLoginDialog.value = true
}
function openGitee() {
  window.open(sourceUrl, '_blank', 'noopener,noreferrer')
  showMockDialog.value = false
}

const goToFirstMenu = () => {
  void router.replace({ path: '/', force: true })
}

const handleLogout = async () => {
  try {
    await ElMessageBox.confirm(t('home.logoutConfirm'), t('common.tip'), {
      confirmButtonText: t('common.confirm'),
      cancelButtonText: t('common.cancel'),
      type: 'warning',
    })
    try { await logout() } finally { userStore.logout() }
    ElMessage.success(t('home.logoutSuccess'))
  } catch { /* cancelled */ }
}


const resolveSingleQueryValue = (value: unknown): string => {
  if (!value) return ''
  if (Array.isArray(value)) {
    const first = value[0]
    return typeof first === 'string' ? first : ''
  }
  return typeof value === 'string' ? value : ''
}

const handleLoginSuccess = () => {
  showLoginDialog.value = false
  if (typeof route.query.redirect === 'string') void router.replace({ path: '/', query: { redirect: route.query.redirect }, force: true })
  else goToFirstMenu()
}

const wechatRedirectKey = 'iceeboot.wechat.returnPath'
function rememberWechatRedirect() {
  try {
    const path = route.query.redirect
    if (typeof path === 'string') sessionStorage.setItem(wechatRedirectKey, path)
    else sessionStorage.removeItem(wechatRedirectKey)
  } catch { /* Login can continue when tab storage is unavailable. */ }
}

function takeWechatRedirect() {
  try {
    const path = sessionStorage.getItem(wechatRedirectKey)
    sessionStorage.removeItem(wechatRedirectKey)
    return path ? { redirect: path } : {}
  } catch { return {} }
}

const handleWechatCallback = async () => {
  const errorMessage = resolveSingleQueryValue(route.query.error)
  if (errorMessage) {
    ElMessage.error(errorMessage)
    showLoginDialog.value = true
    await router.replace({ path: '/', query: takeWechatRedirect(), hash: '' })
    return
  }
  const fragmentTicket = new URLSearchParams(route.hash.replace(/^#/, '')).get('ticket')
  const ticket = fragmentTicket || resolveSingleQueryValue(route.query.ticket)
  if (!ticket) return
  const query = takeWechatRedirect()
  try {
    const response = await exchangeWechatTicket(ticket)
    userStore.startSession(response)
    await router.replace({ path: '/', query, hash: '' })
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : t('login.loginFailed'))
    showLoginDialog.value = true
    await router.replace({ path: '/', query, hash: '' })
  }
}

let mockTimer: ReturnType<typeof setTimeout> | undefined
onMounted(() => {
  if (isMockEnabled()) mockTimer = setTimeout(() => { showMockDialog.value = true }, 2000)
  void handleWechatCallback()
})
onBeforeUnmount(() => { if (mockTimer) clearTimeout(mockTimer) })
</script>

<style scoped lang="scss">
.launch-site {
  --launch-width: min(1200px, 84vw);
  --nav-height: 60px;
  --paper: #0c0e13; --ink: #f5f5f7; --muted: #b6bcc6; --line: #282d38; --accent: #77beff;
  --site-bg: #030406; --stage: #080b10; --stage-alt: #0c0f16; --stage-model: #070911;
  --text: #f5f5f7; --secondary: #bdc4d2; --subtle: #9da7ba; --highlight: #80c4ff; --accent-ink: #80c4ff;
  --hairline: #9dcaff30; --wash: #829eff09; --halo: #1359d832;
  --button-bg: #086cdd; --button-ink: #ffffff; --button-hover: #117deb; --selected-bg: #092d54; --selected-ink: #ffffff;
  --editor-bg: #10131b; --editor-ink: #edf2ff; --editor-muted: #a4afc3; --editor-border: #343c4a;
  color-scheme: dark;
  background: var(--site-bg); color: var(--text); font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif; -webkit-font-smoothing: antialiased;
  a { color: inherit; text-decoration: none; } button { font: inherit; cursor: pointer; } button:disabled { opacity: .4; cursor: default; }
  button, a { -webkit-tap-highlight-color: transparent; } .el-icon { flex-shrink: 0; }
  a:focus-visible, button:focus-visible, [tabindex='0']:focus-visible { outline: 2px solid var(--accent-ink); outline-offset: 5px; }
  h1, h2, h3, p { margin: 0; } h1, h2, h3 { text-wrap: balance; } p { text-wrap: pretty; }
  .finale-content h2 span { color: #77cfff; background: linear-gradient(110deg, #a4eaff, #64b6ff); background-clip: text; -webkit-text-fill-color: transparent; }
  .launch-button.primary { background: linear-gradient(115deg, #165dbe, #1478b4); border-color: #bfa0ff40; box-shadow: 0 4px 24px #267ada2b; &:hover { background: linear-gradient(115deg, #1c69c9, #167fbb); box-shadow: 0 6px 30px #267ada45; } }
  .provider-list button[aria-pressed='true'], .capability-buttons button[aria-pressed='true'] { background: #092d54; border-color: #409cff; color: #f5faff; }
  .art-agent .scene-halo { background: radial-gradient(ellipse, #0f62e130, transparent 70%); }
  .art-models .scene-halo { background: radial-gradient(ellipse, #286cff24, transparent 70%); }
  .art-sandbox .scene-halo { background: radial-gradient(ellipse, #368aff2b, transparent 70%); }
}
.launch-width { width: var(--launch-width); margin-inline: auto; }
.skip-link { position: fixed; top: 8px; left: 20px; z-index: 300; padding: 12px 18px; background: #152133; color: white; transform: translateY(-200%); &:focus { transform: none; } }
.launch-header {
  position: sticky; top: 0; z-index: 80; backdrop-filter: blur(24px);
  background: var(--header-bg); color: var(--text); box-shadow: 0 1px 0 var(--hairline);
  --header-bg: #000000dc; --site-bg: #000; --text: #f5f5f7; --secondary: #d2d2d7; --hairline: #ffffff18;
  --wash: #ffffff14; --accent-ink: #89cdff;
  .menu-toggle { display: none; }
}
.header-inner { min-height: var(--nav-height); display: flex; align-items: center; justify-content: space-between; gap: 36px; }
.brand { display: inline-flex; align-items: center; gap: 8px; font-size: 21px; font-weight: 650; letter-spacing: -.04em; flex-shrink: 0; }
.brand-symbol { display: block; flex: none; }
.header-inner nav {
  display: flex; gap: clamp(28px, 3.5vw, 56px);
  a { min-height: 44px; display: inline-flex; align-items: center; gap: 4px; color: var(--secondary); font-size: 13px; &:hover { color: var(--text); } }
  .mobile-source { display: none; }
}
.header-actions {
  display: flex; align-items: center; gap: 4px;
  :deep(.lang-btn), .utility-button {
    width: 40px; height: 40px; margin: 0; color: var(--secondary); border-radius: 50%;
    &:hover { color: var(--text); background: var(--wash); }
  }
  .utility-button { display: grid; place-items: center; background: none; border: 0; font-size: 19px; }
  .nav-cta {
    margin-left: 14px; display: inline-flex; align-items: center; gap: 8px; padding: 0 16px; min-height: 30px;
    border: 0; border-radius: 24px; background: var(--text); color: var(--site-bg); font-size: 13px;
    &:hover { opacity: .88; }
  }
}
.eyebrow { display: flex; align-items: center; gap: 9px; font-size: 16px; font-weight: 550; color: var(--accent-ink); line-height: 1.55; span { font-variant-numeric: tabular-nums; } }
.status-dot { width: 5px; height: 5px; border-radius: 50%; display: inline-block; background: var(--accent-ink); box-shadow: 0 0 12px var(--halo); flex-shrink: 0; }
.launch-button { display: inline-flex; align-items: center; justify-content: center; gap: 28px; min-height: 50px; padding: 0 25px; border: 1px solid transparent; border-radius: 28px; font-size: 17px; font-weight: 500; transition: background .2s, transform .2s; &.primary { background: var(--button-bg); color: var(--button-ink); } &:hover { background: var(--button-hover); transform: translateY(-2px); } }
.text-link { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; font-size: 12px; color: var(--secondary) !important; &:hover { color: var(--text) !important; } }
.hero-art { display: grid; place-items: center; position: relative; height: min(490px, 68vw); }
.manifesto { padding-block: 120px 100px; text-align: center; .eyebrow { justify-content: center; } h2 { font-size: clamp(36px, 4.2vw, 60px); letter-spacing: -.03em; line-height: 1.26; font-weight: 600; margin-top: 25px; span { display: block; font-weight: inherit; color: var(--highlight); } } > p:not(.eyebrow) { color: var(--secondary); max-width: 540px; font-size: 17px; line-height: 1.8; margin: 26px auto 0; } }
.chapter-navigation { display: flex; justify-content: center; gap: 38px; margin-top: 55px; a { display: flex; align-items: center; gap: 12px; min-height: 48px; font-size: 14px; color: var(--text); span { font-size: 11px; color: var(--subtle); } .el-icon { color: var(--accent-ink); font-size: 11px; } &:hover { color: var(--accent-ink); } } }
#capabilities, #integration, #getting-started, .feature-scene { scroll-margin-top: var(--nav-height); }
.feature-scene { height: 145svh; min-height: 1050px; position: relative; background: var(--stage); }
.feature-sticky { position: sticky; top: var(--nav-height); height: calc(100svh - var(--nav-height)); min-height: 650px; display: flex; flex-direction: column; overflow: hidden; }
.feature-grid { flex: 1; display: grid; grid-template-columns: 1.1fr 1fr; align-items: center; gap: 65px; min-height: 0; }
.feature-art { position: relative; height: min(570px, 70svh); min-width: 0; margin-inline: 0; }
.scene-halo { position: absolute; width: 85%; height: 65%; left: 8%; top: 20%; border-radius: 50%; background: radial-gradient(ellipse, var(--halo), transparent 70%); pointer-events: none; }
.scene-caption { position: absolute; inset: auto 10% 2%; display: flex; align-items: center; gap: 10px; font-size: 13px; color: var(--subtle); pointer-events: none; justify-content: center; }
.feature-copy { position: relative; padding-block: 40px; h2 { font-size: clamp(36px, 3.65vw, 54px); line-height: 1.23; letter-spacing: -.025em; font-weight: 600; margin-top: 17px; max-width: 520px; white-space: pre-line; } }
.feature-description { margin-top: 23px !important; color: var(--secondary); font-size: 17px; line-height: 1.8; max-width: 460px; }
.feature-agent { background: var(--stage-alt); }.feature-models { background: var(--stage-model); }.feature-sandbox { background: var(--stage-alt); }
.is-reversed .feature-art { grid-column: 2; grid-row: 1; }.is-reversed .feature-copy { grid-column: 1; grid-row: 1; }
.service-list { display: grid; grid-template-columns: 1fr 1fr; gap: 0 24px; margin-top: 30px; > div { display: grid; grid-template-columns: 20px 1fr; column-gap: 10px; align-items: center; padding: 15px 0; .el-icon { grid-row: span 2; color: var(--accent-ink); font-size: 18px; } strong { font-size: 16px; font-weight: 550; } > span { font-size: 12px; color: var(--subtle); margin-top: 4px; } } }
.capability-control, .model-control, .sandbox-control { margin-top: 32px; }
.control-label { display: block; color: var(--subtle); font-size: 13px; margin-bottom: 14px; }
.capability-buttons { display: flex; gap: 9px; flex-wrap: wrap; button { display: inline-flex; align-items: center; gap: 12px; min-height: 44px; padding: 0 18px; border-radius: 24px; border: 1px solid var(--hairline); background: none; color: var(--secondary); font-size: 12px; &[aria-pressed='true'] { background: var(--selected-bg); border-color: var(--selected-bg); color: var(--selected-ink); } } }
.mount-line { margin-top: 19px; display: flex; align-items: baseline; flex-wrap: wrap; gap: 10px; > span { font-size: 13px; color: var(--subtle); } code { color: var(--accent-ink); font-size: 12px; } }
.provider-list {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px;
  button {
    min-width: 0; min-height: 48px; padding: 0 12px; display: flex; align-items: center; justify-content: space-between; gap: 5px;
    border: 1px solid var(--hairline); border-radius: 12px; color: var(--secondary); background: var(--wash); font-size: 13px; white-space: nowrap;
    transition: color .22s, background .22s, border-color .22s, transform .22s;
    &[aria-pressed='true'] { background: var(--selected-bg); border-color: var(--selected-bg); color: var(--selected-ink); .provider-check { opacity: 1; transform: scale(1); } }
    &:hover { border-color: var(--accent-ink); transform: translateY(-2px); }
    &:active { transform: translateY(0); }
  }
  .provider-check { width: 12px; font-size: 12px; opacity: 0; transform: scale(.6); transition: opacity .2s, transform .3s; }
}
.model-control { width: 100%; max-width: 520px; container-type: inline-size; }
@container (max-width: 444px) { .provider-list { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.model-connection { display: grid; grid-template-columns: minmax(80px, .65fr) 24px minmax(0, 1.7fr); align-items: center; gap: 16px; margin-top: 26px; > div { display: flex; flex-direction: column; gap: 9px; min-width: 0; } span { font-size: 11px; letter-spacing: .08em; color: var(--subtle); } strong { font-size: 14px; font-weight: 500; line-height: 1.6; } .el-icon { color: var(--accent-ink); } }
.sandbox-control { padding-top: 23px; }
.runtime-heading { display: flex; align-items: center; gap: 9px; margin-bottom: 24px; strong { font-size: 11px; letter-spacing: .07em; font-weight: 500; } > span:last-child { margin-left: auto; font-size: 9px; color: var(--subtle); } }
.terminal-line { display: flex; gap: 20px; align-items: center; padding: 10px 0; font-size: 12px; > span { font-size: 9px; color: var(--subtle); } code { overflow-wrap: anywhere; } i { font-style: normal; color: var(--accent-ink); margin-right: 8px; } }
.runtime-options { display: flex; gap: 28px; padding-top: 22px; margin-top: 18px; span { display: flex; align-items: center; gap: 7px; font-size: 11px; color: var(--secondary); } }
.integration-section { padding-block: 115px 125px; background: var(--paper); color: var(--ink); overflow: hidden; }
.integration-intro { max-width: 850px; .eyebrow { color: var(--accent); } h2 { font-size: clamp(36px, 4vw, 56px); letter-spacing: -.03em; line-height: 1.26; margin-top: 20px; font-weight: 600; span { display: block; font-weight: inherit; color: var(--muted); } } > p:last-child { color: var(--muted); font-size: 17px; line-height: 1.8; max-width: 560px; margin-top: 25px; } }
.integration-layout { display: grid; grid-template-columns: .8fr 1.2fr; gap: 80px; margin-top: 65px; align-items: center; }
.governance-list { article { display: flex; align-items: flex-start; gap: 18px; border-top: 1px solid var(--line); padding-block: 22px; } h3 { display: flex; align-items: center; gap: 9px; font-size: 16px; font-weight: 600; .el-icon { font-size: 17px; color: var(--accent); } } p { color: var(--muted); font-size: 15px; line-height: 1.75; margin-top: 12px; } .text-link { color: var(--accent) !important; margin-top: 10px; } }
.governance-number { font: 10px monospace; padding-top: 5px; color: var(--muted); }
.code-perspective { perspective: 1200px; position: relative; }
.code-window { position: relative; background: var(--editor-bg); border: 1px solid var(--editor-border); border-radius: 14px; overflow: hidden; color: var(--editor-ink); transform: rotateY(calc(var(--code-tilt) * -1)) rotateX(calc(var(--code-tilt) * .5)); transition: transform .25s ease-out; box-shadow: 0 28px 65px -30px #10264736; }
.code-depth { position: absolute; inset: 16px -12px -16px 14px; background: var(--line); border: 1px solid var(--editor-border); border-radius: 14px; transform: rotateY(calc(var(--code-tilt) * -1)); }
.code-toolbar { display: flex; align-items: center; gap: 15px; padding-inline: 20px; border-bottom: 1px solid #ffffff13; }
.window-dots { display: flex; gap: 5px; i { width: 6px; height: 6px; background: var(--editor-muted); border-radius: 50%; } }
.code-switch { display: flex; gap: 15px; button { min-height: 52px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--editor-muted); font-size: 11px; &.active { color: var(--editor-ink); border-bottom-color: var(--editor-ink); } } }
.copy-button { margin-left: auto; display: inline-flex; align-items: center; gap: 5px; min-height: 44px; border: 0; background: none; color: var(--editor-muted); font-size: 11px; }
.code-content { min-height: 280px; padding: 26px 20px; pre { margin: 0; } code { font: 12px/2.15 'SFMono-Regular', Consolas, monospace; } }
.code-line { display: grid; grid-template-columns: 30px minmax(0, 1fr); white-space: pre-wrap; overflow-wrap: anywhere; }.line-number { font-size: 10px; color: var(--editor-muted); user-select: none; }.code-comment { color: var(--editor-muted); }
.code-footnote { border-top: 1px solid #ffffff13; display: flex; align-items: center; gap: 8px; padding: 15px 20px; font-size: 10px; color: var(--editor-muted); > span { margin-left: auto; font-size: 9px; } }
.getting-started { padding-block: 110px 70px; }
.section-intro { h2 { font-size: clamp(30px, 3vw, 42px); font-weight: 600; letter-spacing: -.025em; margin-top: 18px; } > p:last-child { color: var(--secondary); font-size: 17px; line-height: 1.8; margin-top: 22px; } }
.steps { list-style: none; display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 30px; padding: 0; margin-top: 50px; li { padding-top: 24px; } h3 { font-size: 20px; font-weight: 600; margin-top: 15px; } p { color: var(--secondary); font-size: 15px; line-height: 1.75; margin-top: 15px; } }
.step-number {
  display: flex; align-items: center; gap: 18px;
  &::after {
    content: ''; height: 1px; flex: 1; transform-origin: left center;
    background: linear-gradient(90deg, #5cbaff, #4a93f154 64%, transparent);
  }
  font-size: 26px; font-weight: 600; color: var(--accent-ink); }.stack-strip { display: flex; align-items: center; justify-content: space-between; gap: 20px; flex-wrap: wrap; padding-top: 32px; margin-top: 65px; > span { font-size: 10px; color: var(--subtle); } strong { font-weight: 500; font-size: 12px; } }
.finale-section { position: relative; padding-block: 80px 105px; overflow: hidden; background: radial-gradient(ellipse at 50% 20%, var(--halo), transparent 60%); }
.finale-art { position: relative; width: min(650px, 100%); height: 330px; margin: -60px auto -28px; }
.finale-content { position: relative; text-align: center; .eyebrow { justify-content: center; } h2 { font-size: clamp(36px, 4.5vw, 62px); font-weight: 600; line-height: 1.26; letter-spacing: -.03em; margin-top: 20px; span { display: block; font-weight: inherit; color: var(--highlight); } } > p:not(.eyebrow) { color: var(--secondary); font-size: 17px; line-height: 1.8; margin-top: 25px; }.launch-button { margin-top: 30px; } }
.launch-footer { background: var(--site-bg); padding-block: 32px 20px; }.footer-main { display: flex; align-items: center; gap: 24px; > p { font-size: 11px; color: var(--subtle); } }.footer-links { margin-left: auto; display: flex; gap: 22px; a,button { display: inline-flex; align-items: center; gap: 5px; min-height: 44px; border: 0; background: none; color: var(--secondary); font-size: 11px; } }.footer-bottom { display: flex; justify-content: space-between; gap: 16px; margin-top: 24px; padding-top: 20px; color: var(--subtle); font-size: 10px; }
.contact-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 22px 16px; figure { margin: 0; text-align: center; } img { width: 100%; max-width: 144px; height: auto; aspect-ratio: 1; object-fit: contain; } figcaption { margin-top: 8px; font-size: 12px; } }
/* In compact layouts, the illustration belongs to its own chapter in document order. */
.story-stage { display: none; }
[data-scene] { position: relative; }
.scroll-motion {
  [data-story-copy], .feature-copy, .finale-content {
    transform: translateY(calc((1 - var(--arrival, 1)) * 20px));
  }
}
#integration { background: linear-gradient(var(--site-bg), var(--paper) 26%); }
@media (min-width: 1700px) {
  .launch-site { --launch-width: min(1280px, 80vw); }
  .feature-copy h2 { font-size: 54px; }.feature-description { font-size: 16px; max-width: 500px; }.feature-art { height: 650px; }
}
@media (max-width: 1100px) {
  .launch-site { --launch-width: 90vw; }
  .header-inner { gap: 20px; }.header-inner nav { gap: 18px; }.feature-grid { gap: 35px; }.feature-copy h2 { font-size: 36px; }.integration-layout { gap: 45px; }
}
@media (min-width: 1100px) {
  .header-inner { display: grid; grid-template-columns: 1fr auto 1fr; }
  .header-actions { justify-self: end; }
  .brand { justify-self: start; }
}
@media (max-width: 960px) {
  .header-inner {
    gap: 8px;
    .menu-toggle {
      display: grid; place-items: center; order: 1; background: none; border: 0;
      color: var(--text); font-size: 21px; width: 36px; height: 40px;
    }
    nav {
      display: none; position: absolute; inset: 100% 0 auto; padding: 8px 5vw 16px;
      max-height: calc(100dvh - var(--nav-height)); overflow-y: auto;
      background: #090b10; box-shadow: 0 15px 25px #02061b1a; gap: 0;
      &.expanded { display: grid; }
      a { justify-content: space-between; border-top: 1px solid var(--hairline); }
      .mobile-source { display: flex; }
    }
  }
  .header-actions { margin-left: auto; .github { display: none; } }
}
@media (min-width: 761px) and (max-width: 999px) {
  .manifesto { padding-block: 84px 30px; }
  .hero-art { margin-top: 35px; }
}
@media (max-width: 760px) {
  .launch-site { --launch-width: calc(100vw - 48px); }
  .header-inner { width: calc(100% - 32px); gap: 6px; }
  .brand { font-size: 20px; gap: 6px; }
  .brand-symbol { width: 26px; height: 26px; }
  .header-actions {
    margin-left: auto; gap: 0;
    .nav-cta { min-height: 36px; padding-inline: 13px; margin-left: 6px; }
    .utility-button, :deep(.lang-btn) { width: 36px; }
  }
  .hero-art { margin-top: 38px; height: auto; }
  .manifesto { padding-block: 60px 42px; text-align: left; .eyebrow { justify-content: flex-start; } h2 { font-size: 34px; } > p:not(.eyebrow) { font-size: 15px; margin-top: 22px; } }.chapter-navigation { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 24px; margin-top: 30px; a { justify-content: flex-start; font-size: 13px; .el-icon { margin-left: auto; } } }
  .feature-scene { height: auto; min-height: 0; }.feature-sticky { position: relative; top: 0; height: auto; min-height: 0; }.feature-grid { display: flex; flex-direction: column; gap: 0; align-items: stretch; }.feature-art { order: 2; height: 410px; margin: -20px 0 30px; }.feature-copy { padding-block: 40px; h2 { font-size: 34px; margin-top: 13px; max-width: 560px; } }.feature-copy h2 > span { display: block; }.feature-description { font-size: 15px; margin-top: 18px !important; max-width: 560px; }.scene-caption { font-size: 12px; inset-inline: 0; }.service-list { margin-top: 23px; gap: 0 24px; }.capability-control,.model-control,.sandbox-control { margin-top: 24px; }.capability-buttons button { flex: 1; justify-content: center; padding-inline: 10px; }.provider-list { gap: 8px; button { padding-inline: 7px; gap: 3px; font-size: 11px; } .provider-check { width: 10px; font-size: 10px; } }.feature-foundation .feature-art { height: 380px; }.feature-models .feature-art { height: 430px; }.terminal-line { font-size: 11px; gap: 16px; }
  .integration-section { padding-block: 70px 85px; }.integration-intro h2 { font-size: 33px; }.integration-intro > p:last-child { font-size: 15px; }.integration-layout { grid-template-columns: 1fr; gap: 35px; margin-top: 35px; }.governance-list article { padding-block: 18px; }.code-content { padding-inline: 14px; code { font-size: 10px; } }.code-toolbar { padding-inline: 14px; gap: 10px; }.code-footnote > span { display: none; }.code-depth { right: -5px; }.code-window { transform: none; }.code-depth { transform: none; }
  .getting-started { padding-block: 70px 55px; }.section-intro h2 { font-size: 30px; }.section-intro > p:last-child { font-size: 15px; }.steps { grid-template-columns: 1fr 1fr; gap: 30px 22px; margin-top: 35px; h3 { font-size: 15px; margin-top: 20px; } p { font-size: 14px; } }.stack-strip { justify-content: flex-start; gap: 20px 28px; margin-top: 40px; > span { width: 100%; } }.finale-art { height: 280px; margin-top: -30px; }.finale-section { padding-block: 50px 75px; }.finale-content h2 { font-size: 34px; }.finale-content > p:not(.eyebrow) { font-size: 13px; }.footer-main { flex-wrap: wrap; gap: 14px; > p { max-width: 180px; font-size: 10px; line-height: 1.8; } }.footer-links { width: 100%; margin: 0; gap: 22px; flex-wrap: wrap; }.footer-bottom { font-size: 9px; }.contact-grid { grid-template-columns: 1fr 1fr; }
}
@media (max-width: 400px) { .header-inner { gap: 2px; width: calc(100% - 20px); } .brand { font-size: 18px; } .header-actions .nav-cta { margin-left: 0; padding-inline: 10px; white-space: nowrap; } }
@media (max-width: 345px) { .header-inner .brand-symbol { display: none; } }
@media (max-height: 760px) and (min-width: 761px) { .feature-sticky { min-height: 570px; }.feature-art { height: 480px; }.feature-copy { padding-block: 25px; }.feature-copy h2 { font-size: 35px; }.feature-description { font-size: 15px; margin-top: 17px !important; }.service-list { margin-top: 20px; }.service-list > div { padding-block: 11px; } }
.reduce-motion { .feature-scene { height: auto; min-height: 0; }.feature-sticky { position: relative; top: 0; height: auto; }.feature-grid { min-height: 650px; }.code-window,.code-depth { transform: none; } }
/* Keep the product overview and the four capabilities on a shared stage.
   Copy determines row height and remains in native scroll and keyboard order. */
.shared-stage {
  .story-journey {
    background: linear-gradient(to bottom, transparent, var(--stage) 38%, var(--stage-alt) 72%, var(--site-bg)),
      radial-gradient(ellipse 55% 72svh at 76% 48svh, var(--halo), transparent 80%), var(--site-bg);
  }
  .story-track {
    display: grid;
    grid-template-columns: 1fr 1.05fr;
    width: var(--launch-width);
    margin-inline: auto;
  }
  .story-stage {
    grid-area: 1 / 2 / span 5;
    display: grid;
    place-items: center;
    position: sticky;
    align-self: start;
    top: var(--nav-height);
    height: calc(100svh - var(--nav-height));
    isolation: isolate;
    overflow: clip;
    mask-image: linear-gradient(transparent, black 10%, black 90%, transparent);
    pointer-events: none;
  }
  .story-stage > .hero-art, .story-stage > .feature-art {
    grid-area: 1 / 1;
    width: 100%;
    height: min(570px, 70svh);
    margin: 0;
    opacity: var(--weight, 0);
    transform: translateY(var(--travel, 0%)) scale(calc(.74 + .26 * var(--weight, 1)));
  }
  .story-stage > .feature-art[data-dominant="true"] { pointer-events: auto; }
  .story-stage .scene-caption { opacity: clamp(0, (var(--weight) - .42) * 2.5, 1); }
  .story-track > section { grid-column: 1; width: 100%; margin: 0; scroll-margin-top: var(--nav-height); }
  .feature-scene { height: auto; min-height: 0; background: transparent; }
  .feature-sticky { position: relative; top: auto; height: auto; min-height: 0; overflow: visible; }
  .feature-grid { width: 100%; }
  .manifesto, .feature-sticky {
    display: flex; flex-direction: column; align-items: flex-start; justify-content: center;
    min-height: calc(100svh - var(--nav-height)); box-sizing: border-box;
    padding: clamp(48px, 8svh, 88px) clamp(18px, 3.5vw, 60px) clamp(48px, 8svh, 88px) 0;
  }
  .manifesto { text-align: start; }
  .manifesto .eyebrow { justify-content: flex-start; }
  .manifesto > p:not(.eyebrow) { margin-inline: 0; }
  .manifesto h2 { font-size: clamp(36px, 3.3vw, 56px); }
  .chapter-navigation { flex-wrap: wrap; justify-content: flex-start; gap: 0 22px; margin-top: 28px; }
  .chapter-navigation a { gap: 7px; }
  .feature-grid { display: block; flex: none; }

  .feature-copy { padding: 0; }
  &.scroll-motion .feature-copy {
    transform: translateY(calc((1 - var(--arrival, 1)) * 22px - var(--departure, 0) * 18px));
  }
}
@media (max-width: 999px), (max-height: 679px) {
  .feature-scene { height: auto; min-height: 0; }
  .feature-sticky { position: relative; top: auto; height: auto; min-height: 0; overflow: visible; }
}
/* Tie the return to normal page flow to each block's own entry into the viewport. */
@supports (animation-timeline: view()) {
  .scroll-motion .code-perspective, .scroll-motion .finale-art,
  .scroll-motion:not(.shared-stage) .feature-art {
    animation: scene-approach linear both;
    animation-timeline: view();
    animation-range: entry 0% entry 90%;
  }
  .scroll-motion .steps {
    view-timeline-name: --steps;
    @for $i from 1 through 4 {
      li:nth-child(#{$i}) .step-number::after {
        animation: connect linear both;
        animation-timeline: --steps;
        animation-range: entry #{($i - 1) * 17%} entry #{40% + ($i - 1) * 17%};
      }
    }
  }
  .scroll-motion .governance-list article, .scroll-motion .steps li {
    animation: copy-approach linear both;
    animation-timeline: view();
    animation-range: entry 0% entry 95%;
  }
}
@media (prefers-reduced-motion: no-preference) {
  :global(html:has(.launch-site)) { scroll-behavior: smooth; }
  .code-content pre { animation: code-reveal .38s ease-out; }
  .header-inner nav a {
    position: relative; transition: color .25s;
    &::after {
      content: ''; position: absolute; inset: auto 0 0; height: 1px;
      background: #83caff; box-shadow: 0 0 8px #339bff;
      transform: scaleX(0); transition: transform .28s;
    }
    &:hover::after, &:focus-visible::after { transform: scaleX(1); }
  }
  @supports (animation-timeline: scroll()) {
    .launch-header::after {
      content: ''; position: absolute; inset: auto 0 -1px; height: 1px;
      background: linear-gradient(90deg, transparent, #348bfa 82%, #9eeaff);
      transform-origin: left; animation: connect linear both;
      animation-timeline: scroll(root block);
    }
  }
}
@keyframes connect { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@keyframes code-reveal { from { opacity: .3; transform: translateY(6px); } }
@keyframes scene-approach {
  from { transform: translateY(22px) scale(.965); }
  to { transform: none; }
}
@keyframes copy-approach {
  from { transform: translateY(14px); opacity: .78; }
  to { transform: none; opacity: 1; }
}
@media (prefers-reduced-motion: reduce) { .launch-site *, .launch-site *::before, .launch-site *::after { transition: none !important; animation: none !important; scroll-behavior: auto !important; } }
</style>
