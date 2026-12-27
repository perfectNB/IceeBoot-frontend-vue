<script setup lang="ts">
import AdminPageHeader from '@/components/common/AdminPageHeader.vue'
import SandboxInstances from './components/SandboxInstances.vue'
import './console.scss'
</script>

<template>
  <main class="agent-console admin-page">
    <AdminPageHeader title="沙箱实例" description="查看 E2B 连接下最近的 500 个会话实例，管理空闲工作区。" />
    <section class="console-panel instance-list"><SandboxInstances /></section>
  </main>
</template>

<style scoped>
.instance-list { padding: 20px; }
</style>
