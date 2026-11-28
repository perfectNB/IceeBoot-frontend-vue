<template>
  <ApprovalWorkspace label="我的申请" permission="list">
    <ApprovalDesk :inbox="false" />
    <template #legacy><LegacyWorkflowInstances /></template>
  </ApprovalWorkspace>
</template>
<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import ApprovalWorkspace from './components/ApprovalWorkspace.vue'
import ApprovalDesk from './components/ApprovalDesk.vue'
const LegacyWorkflowInstances = defineAsyncComponent(() => import('./LegacyWorkflowInstances.vue'))
</script>
