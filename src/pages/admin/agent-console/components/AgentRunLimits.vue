<script setup lang="ts">
// @author CodeIcee
import type { AgentRunLimits } from '@/api/agentConsole'

const limits = defineModel<AgentRunLimits>({ required: true })
const groups = [
  {
    title: '重复调用保护',
    hint: '同一工具用相同参数持续调用且没有进展时，先提醒模型调整，再停止任务。',
    fields: [
      { key: 'repeatWarn', label: '提醒次数', max: 100, step: 1 },
      { key: 'repeatStop', label: '停止次数', max: 100, step: 1 },
    ],
  },
  {
    title: '单次任务用量',
    hint: '包含子智能体和备用模型。沙箱用时累计执行命令、脚本、查看图片等工具所在批次的耗时，空闲时间不计入。',
    fields: [
      { key: 'maxModelRequests', label: '模型请求次数', max: 10000, step: 1 },
      { key: 'maxToolCalls', label: '工具总次数', max: 10000, step: 1 },
      { key: 'maxCallsPerTool', label: '单工具次数', max: 10000, step: 1 },
      { key: 'maxInputTokens', label: '输入 Token', max: 1000000000, step: 1000 },
      { key: 'maxOutputTokens', label: '输出 Token', max: 1000000000, step: 1000 },
      { key: 'maxTotalTokens', label: '合计 Token', max: 1000000000, step: 1000 },
      { key: 'maxSandboxSeconds', label: '沙箱用时（秒）', max: 86400, step: 60 },
    ],
  },
  {
    title: '模型费用',
    hint: '开启前请为所有使用的模型填写输入、输出单价。按已返回的用量判断是否继续，最后一次请求可能超出预算。每日额度按 UTC 日期重置。',
    fields: [
      { key: 'maxCost', label: '单次任务（元）', max: 1000000, step: 0.1 },
      { key: 'maxDailyCost', label: '单用户每日（元）', max: 1000000, step: 1 },
    ],
  },
] as const

// 费用可精确到百万分之一元，其他限制均为整数。
function precision(key: keyof AgentRunLimits) {
  if (key === 'maxCost' || key === 'maxDailyCost') return 6
  return 0
}
</script>

<template>
  <div v-for="group in groups" :key="group.title" class="limit-group">
    <h4>{{ group.title }}</h4>
    <p>{{ group.hint }}</p>
    <div class="limit-grid">
      <el-form-item v-for="field in group.fields" :key="field.key" :label="field.label">
        <el-input-number v-model="limits[field.key]" :min="0" :max="field.max" :step="field.step"
          :precision="precision(field.key)" :value-on-clear="0" controls-position="right" placeholder="不限" :aria-label="field.label" />
      </el-form-item>
    </div>
    <p v-if="group.fields[0].key === 'repeatWarn' && limits.repeatWarn && limits.repeatStop && limits.repeatWarn >= limits.repeatStop"
      role="alert" class="invalid">提醒次数应小于停止次数。只需自动停止时，可将提醒次数设为 0。</p>
  </div>
  <div class="limit-group">
    <h4>交付验收</h4>
    <p>只开启需要的条件。未满足时本轮会标明失败原因，不会自动重做业务操作。</p>
    <div class="checks">
      <el-checkbox v-model="limits.requirePlan">完成全部计划步骤（需开启计划模式）</el-checkbox>
      <el-checkbox v-model="limits.requireCitation">包含可核实的引用（需开启多库检索）</el-checkbox>
    </div>
    <div class="limit-grid">
      <el-form-item label="必须交付的文件类型（需开启沙箱）">
        <el-select v-model="limits.requiredFiles" multiple filterable allow-create default-first-option clearable :multiple-limit="8"
          placeholder="选填，输入扩展名后回车">
          <el-option v-for="ext in ['pdf', 'xlsx', 'docx', 'csv', 'png', 'jpg', 'md', 'txt']" :key="ext" :label="ext" :value="ext" />
        </el-select>
      </el-form-item>
    </div>
    <div class="limit-grid">
      <el-form-item label="文本自检要求">
        <el-input v-model="limits.reviewCriteria" type="textarea" :rows="3" maxlength="500" show-word-limit
          placeholder="例如：先列出结论，再分点说明依据。留空不调用复核模型。" />
      </el-form-item>
    </div>
    <p>仅限文本输出。启用后先复核再显示回复，额外调用一次模型并计入预算。复核可修正正文，不能调用工具。</p>
  </div>
</template>

<style scoped>
.checks { display: flex; flex-wrap: wrap; gap: 0 12px; margin-top: 8px; }
.limit-group + .limit-group { border-top: 1px solid var(--el-border-color-lighter); margin-top: 20px; padding-top: 20px; }
h4 { margin: 0 0 6px; font-size: 14px; }
p { margin: 0; font-size: 12px; color: var(--el-text-color-regular); line-height: 1.7; }
.limit-grid { display: flex; flex-wrap: wrap; gap: 14px 18px; margin-top: 12px; }
.limit-grid :deep(.el-form-item) { flex: 1 1 178px; min-width: 0; margin-bottom: 0; }
.limit-grid :deep(.el-input-number) { width: 100%; }
.invalid { color: var(--el-color-danger); margin-top: 8px; }
</style>
