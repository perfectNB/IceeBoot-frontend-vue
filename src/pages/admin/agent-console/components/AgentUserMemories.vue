<script setup lang="ts">
import MemoryEntities from './MemoryEntities.vue'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowRight, Search } from '@element-plus/icons-vue'
import { memoryApi, type MemoryEntity, type MemoryUser, type MemoryUserQuery } from '@/api/agentMemory'

const props = defineProps<{ agent: number }>()
const users = ref<MemoryUser[]>([])
const selected = ref<MemoryUser>()
const entities = ref<MemoryEntity[]>([])
const values = ref<Record<string, string>>({})
const keyword = ref('')
const mode = ref<'keyword' | 'userId'>('keyword')
const filter = ref<Pick<MemoryUserQuery, 'keyword' | 'userId'>>({})
const invalidId = ref(false)
const listElement = ref<HTMLElement>()
const detailLoading = ref(false)
const detailFailed = ref(false)
const page = ref(1)
const total = ref(0)
const pageSize = 20
const loading = ref(false)
const failed = ref(false)
const { t } = useI18n()
const fieldLabels = new Map([
  ['name', 'agentMemory.fieldName'],
  ['zodiac_sign', 'agentMemory.fieldZodiac'],
  ['eight_characters', 'agentMemory.fieldEightCharacters'],
  ['reply_style', 'agentMemory.fieldReplyStyle'],
])
function fieldLabel(field: string) {
  const key = fieldLabels.get(field)
  return key ? t(key) : field
}
let listRequest = 0
let detailRequest = 0

function clearSelection() {
  detailRequest++
  selected.value = undefined
  entities.value = []
  values.value = {}
  detailLoading.value = false
  detailFailed.value = false
}
async function loadDetail(user: MemoryUser) {
  const request = ++detailRequest
  selected.value = user
  entities.value = []
  values.value = {}
  detailFailed.value = false
  detailLoading.value = true
  try {
    const result = await memoryApi.agentProfile(props.agent, user.userId)
    if (request === detailRequest) {
      values.value = result.values
      entities.value = result.entities ?? []
    }
  } catch {
    if (request === detailRequest) detailFailed.value = true
  } finally {
    if (request === detailRequest) detailLoading.value = false
  }
}
async function loadPage(next: number) {
  const request = ++listRequest
  clearSelection()
  page.value = next
  users.value = []
  loading.value = true
  failed.value = false
  try {
    const result = await memoryApi.agentUsers(props.agent, { ...filter.value, pageNum: next, pageSize })
    if (request !== listRequest) return
    total.value = result.total
    users.value = result.records
    listElement.value?.scrollTo(0, 0)
  } catch {
    if (request === listRequest) failed.value = true
  } finally {
    if (request === listRequest) loading.value = false
  }
}
function search() {
  const value = keyword.value.trim()
  invalidId.value = mode.value === 'userId' && !!value &&
    (!/^[1-9]\d{0,18}$/.test(value) || (value.length === 19 && value > '9223372036854775807'))
  if (invalidId.value) return
  filter.value = value ? { [mode.value]: value } : {}
  void loadPage(1)
}
function choose(user: MemoryUser) {
  if (selected.value?.userId === user.userId) clearSelection()
  else void loadDetail(user)
}
function initial(user: MemoryUser) {
  return Array.from((user.nickname || user.username).trim())[0]?.toUpperCase()
}
onMounted(() => loadPage(1))
onBeforeUnmount(() => { listRequest++; detailRequest++ })
</script>
<template>
  <section class="user-memories">
    <form class="search-bar" @submit.prevent="search">
      <div class="list-heading">
        <h3>{{ $t('agentMemory.profileUsers') }}</h3>
        <span v-if="!loading && !failed" class="count">{{ total.toLocaleString() }}</span>
      </div>
      <div class="search-controls">
        <el-select v-model="mode" :aria-label="$t('agentMemory.searchMode')" @change="invalidId = false">
          <el-option value="keyword" :label="$t('agentMemory.searchAccount')" />
          <el-option value="userId" :label="$t('agentMemory.searchId')" />
        </el-select>
        <el-input v-model="keyword" clearable maxlength="100" :prefix-icon="Search"
          :placeholder="mode === 'userId' ? $t('agentMemory.enterId') : $t('workbench.profiles.searchByAccountOrNickname')"
          :aria-label="$t('workbench.profiles.searchProfileUsers')" :aria-invalid="invalidId" @input="invalidId = false" @clear="search" />
        <el-button native-type="submit">{{ $t('workbench.search') }}</el-button>
      </div>
      <small v-if="invalidId" role="alert">{{ $t('agentMemory.invalidId') }}</small>
    </form>
    <div v-if="users.length" class="column-head directory-grid" aria-hidden="true">
      <span>{{ $t('agentMemory.userColumn') }}</span><span class="account">{{ $t('agentMemory.accountColumn') }}</span>
      <span class="id">{{ $t('agentMemory.searchId') }}</span>
    </div>
    <div ref="listElement" v-loading="loading" class="user-list" :aria-busy="loading">
      <div v-if="failed" role="alert" class="lookup-error">{{ $t('agentMemory.lookupFailed') }}
        <el-button link type="primary" @click="loadPage(page)">{{ $t('workbench.retry') }}</el-button>
      </div>
      <div v-for="user in users" :key="user.userId" class="entry" :class="{ open: selected?.userId === user.userId }">
        <button type="button" class="user-row directory-grid" :aria-expanded="selected?.userId === user.userId" @click="choose(user)">
          <span class="identity">
            <span class="avatar" :class="'tone-' + (user.userId.charCodeAt(user.userId.length - 1) % 3)" aria-hidden="true">{{ initial(user) }}</span>
            <span><strong>{{ user.nickname || user.username }}</strong><small class="mobile-account">{{ user.username }}</small></span>
          </span>
          <span class="account">{{ user.username }}</span>
          <span class="id">{{ user.userId }}</span>
          <el-icon class="chevron" aria-hidden="true"><ArrowRight /></el-icon>
        </button>
        <div v-if="selected?.userId === user.userId" v-loading="detailLoading" class="detail" :aria-busy="detailLoading">
          <div v-if="detailFailed" role="alert">{{ $t('agentMemory.lookupFailed') }}
            <el-button link type="primary" @click="loadDetail(user)">{{ $t('workbench.retry') }}</el-button>
          </div>
          <template v-else-if="!detailLoading">
            <h4>{{ $t('agentMemory.effectiveValues') }}</h4>
            <dl v-if="Object.keys(values).length" class="fields">
              <div v-for="(value, field) in values" :key="field">
                <dt>{{ fieldLabel(field) }}</dt><dd>{{ value }}</dd>
              </div>
            </dl>
            <p v-else>{{ $t('agentMemory.noEffectiveValues') }}</p>
            <MemoryEntities :entities="entities" />
          </template>
        </div>
      </div>
      <el-empty v-if="!loading && !failed && !users.length" :description="$t('agentMemory.noProfileUsers')" :image-size="54" />
    </div>
    <footer v-if="total > pageSize && !failed">
      <el-pagination small layout="prev, pager, next, jumper" :pager-count="5" :total="total"
        :page-size="pageSize" :current-page="page" @current-change="loadPage" />
    </footer>
  </section>
</template>
<style scoped>
.user-memories {
  --gutter: clamp(14px, 3vw, 24px);
  display: flex;
  flex-direction: column;
  max-height: min(68dvh, 640px);
  color: var(--el-text-color-primary);
  overflow-wrap: anywhere;
}
.search-bar { padding: 16px var(--gutter); display: flex; flex-wrap: wrap; align-items: center; gap: 10px; justify-content: space-between; }
.list-heading { display: flex; align-items: center; gap: 7px; }
.list-heading h3 { font-size: 14px; font-weight: 600; margin: 0; }
.count { font-size: 12px; border-radius: 6px; padding: 2px 6px; background: var(--el-fill-color-light); color: var(--el-text-color-regular); font-variant-numeric: tabular-nums; }
.search-controls { display: grid; grid-template-columns: 132px minmax(0, 1fr) auto; gap: 6px; width: min(100%, 380px); }
.search-bar small { width: 100%; color: var(--el-color-danger); }
.directory-grid { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr) minmax(0, .7fr) 16px; align-items: center; gap: 12px; padding-inline: var(--gutter); }
.column-head { padding-block: 8px; background: var(--el-fill-color-light); color: var(--el-text-color-regular); font-size: 12px; }
.user-list { overflow: auto; min-height: 0; scrollbar-gutter: stable; }
.user-list[aria-busy="true"], .detail[aria-busy="true"] { min-height: 76px; }
.entry { border-bottom: 1px solid var(--el-border-color-lighter); }
.user-row { width: 100%; padding-block: 11px; background: transparent; color: inherit; border: 0; font: inherit; text-align: start; cursor: pointer; }
.user-row:hover { background: var(--el-fill-color-lighter); }
.user-row:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -2px; }
.open .user-row { background: var(--el-color-primary-light-9); }
.identity { display: flex; align-items: center; gap: 11px; min-width: 0; }
.identity strong { font-size: 14px; font-weight: 600; }
.avatar { flex: 0 0 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; font-size: 14px; font-weight: 600; }
.tone-0 { background: var(--el-color-primary-light-9); color: var(--el-color-primary-dark-2); }
.tone-1 { background: var(--el-color-success-light-9); color: var(--el-color-success-dark-2); }
.tone-2 { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.account, .id { color: var(--el-text-color-regular); font-variant-numeric: tabular-nums; }
.user-row .account, .user-row .id { font-size: 13px; }
.mobile-account { display: none; }
.chevron { color: var(--el-text-color-secondary); }
.open .chevron { transform: rotate(90deg); color: var(--el-color-primary); }
.detail { padding: 14px var(--gutter) 18px; background: var(--el-fill-color-lighter); }
.detail h4 { margin: 0 0 10px; font-size: 13px; font-weight: 600; }
.fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(165px, 100%), 1fr)); gap: 1px; border: 1px solid var(--el-border-color-light); border-radius: 8px; overflow: hidden; background: var(--el-border-color-light); margin: 0; }
.fields div { padding: 10px 14px; background: var(--el-bg-color); }
.fields dt { font-size: 12px; color: var(--el-text-color-regular); }
.fields dd { margin: 4px 0 0; line-height: 1.5; white-space: pre-wrap; }
.lookup-error, footer { padding: 10px var(--gutter); }
footer .el-pagination { justify-content: end; flex-wrap: wrap; }
@media (max-width: 600px) {
  .directory-grid { grid-template-columns: minmax(0, 1fr) minmax(0, .55fr) 14px; }
  .account { display: none; }
  .mobile-account { display: block; margin-top: 2px; color: var(--el-text-color-regular); }
  .search-controls { width: 100%; grid-template-columns: 124px minmax(0,1fr) auto; }
  .fields { grid-template-columns: 1fr; }
  .fields div { display: grid; grid-template-columns: minmax(56px, .4fr) 1fr; align-items: baseline; }
  .fields dd { margin: 0; }
  footer .el-pagination { justify-content: center; }
}
</style>
