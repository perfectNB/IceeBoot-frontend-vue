<script setup lang="ts">
import { ArrowRight, Clock, Refresh, Remove, Warning } from '@element-plus/icons-vue'

defineProps<{
  status: string
  reason: string
  canRetry: boolean
  busy: boolean
  retrying: boolean
  canInspect: boolean
  expanded: boolean
}>()
defineEmits<{ retry: []; toggle: [] }>()
</script>

<template>
  <div class="turn-failure" :class="{ cancelled: status === 'CANCELLED' }">
    <el-icon class="state-icon" aria-hidden="true">
      <Remove v-if="status === 'CANCELLED'" />
      <Clock v-else-if="status === 'TIMED_OUT'" />
      <Warning v-else />
    </el-icon>
    <div class="state-copy">
      <div class="state-heading">
        <strong>{{ $t('workbench.conversation.turnStatus.' + status) }}</strong>
        <button v-if="canInspect" type="button" :aria-expanded="expanded" @click="$emit('toggle')">
          {{ $t('workbench.executionTrace') }}<el-icon aria-hidden="true"><ArrowRight /></el-icon>
        </button>
      </div>
      <p v-if="reason || canRetry">{{ reason || $t('workbench.conversation.keepThisTurnAndReuseItsContext') }}</p>
    </div>
    <el-button v-if="canRetry" class="retry" type="primary" plain :icon="Refresh"
      :disabled="busy" :loading="retrying" @click="$emit('retry')">
      {{ $t('workbench.conversation.prepareToRetry') }}
    </el-button>
  </div>
</template>

<style scoped>
.turn-failure {
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px 12px;
  box-sizing: border-box;
  max-width: 500px;
  margin-top: 10px;
  padding: 14px 16px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 12px;
  background: var(--el-bg-color);
  box-shadow: 0 2px 4px rgb(0 0 0 / 2%);
}
.state-icon {
  align-self: start;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning-dark-2);
  font-size: 18px;
}
.cancelled .state-icon { background: var(--el-fill-color); color: var(--el-text-color-regular); }
.state-heading { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 12px; line-height: 20px; }
strong { color: var(--el-text-color-primary); font-size: 14px; font-weight: 600; }
p { margin: 4px 0 0; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
.state-heading button {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0;
  background: none;
  border: 0;
  color: var(--el-text-color-regular);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.state-heading button:hover, .state-heading button[aria-expanded=true] { color: var(--el-color-primary); }
.state-heading button:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
.state-heading button[aria-expanded=true] .el-icon { transform: rotate(90deg); }
.retry { border-radius: 8px; padding-inline: 12px; font-size: 13px; }
@media (max-width: 640px) {
  .turn-failure { grid-template-columns: 26px minmax(0, 1fr); padding: 12px; column-gap: 9px; }
  .state-icon { width: 26px; height: 26px; }
  .retry { grid-column: 2; justify-self: start; }
}
</style>
