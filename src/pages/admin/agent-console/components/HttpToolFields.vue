<script setup lang="ts">
import type { ToolConfig } from '@/api/agentConsole'
import KeyValueField from './KeyValueField.vue'

defineProps<{ knowledge: boolean }>()
const tool = defineModel<ToolConfig>({ required: true })
const emit = defineEmits<{ validHeaders: [valid: boolean] }>()
</script>

<template>
  <div class="identity-row">
    <div>
      <strong>使用本项目登录身份</strong>
      <p>打开后只请求本项目接口，并检查当前用户的目标接口权限。</p>
    </div>
    <el-switch v-model="tool.projectApi" aria-label="使用本项目登录身份" />
  </div>
  <div class="request-grid">
    <el-form-item label="请求方法">
      <el-select v-model="tool.method">
        <el-option v-for="method in ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']" :key="method" :label="method" :value="method" />
      </el-select>
    </el-form-item>
    <el-form-item :label="tool.projectApi ? '项目接口相对路径' : knowledge ? '知识库检索地址' : 'HTTP 接口地址'" prop="tool.url">
      <el-input v-model="tool.url" :placeholder="tool.projectApi ? '/v1/example/search' : 'https://api.example.com/search'" spellcheck="false" />
    </el-form-item>
  </div>
  <el-form-item v-if="tool.projectApi" label="目标接口权限码" prop="tool.permissionCode">
    <el-input v-model="tool.permissionCode" placeholder="例如 system:user:list:api" />
    <p class="field-help">填写目标接口实际使用的权限码。用户身份由后端传递，不需手动配置令牌。</p>
  </el-form-item>
  <p class="section-note">{{ tool.method === 'GET' ? '工具参数作为查询参数发送。' : '工具参数作为 JSON 请求体发送。' }}地址固定在配置中，由 Agent 生成符合参数定义的输入。</p>
  <el-collapse class="advanced-options">
    <el-collapse-item name="headers" :title="`认证与固定请求头（可选，已配置 ${Object.keys(tool.headers).length} 项）`">
      <KeyValueField
        v-model="tool.headers" label="请求头" key-placeholder="Authorization 或 X-API-Key"
        value-placeholder="填写凭据；已有值保留占位符即可" empty-text="无需额外认证时，可不填写请求头。"
        secret @valid="emit('validHeaders', $event)"
      />
    </el-collapse-item>
  </el-collapse>
</template>
