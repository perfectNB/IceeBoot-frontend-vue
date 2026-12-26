<template>
  <ApprovalWorkspace :label="$t('workbench.approval.approvalTemplates')" :permission="['published', 'drafts']">
    <ApprovalCatalog />
    <template #legacy><LegacyWorkflowDefinitions /></template>
  </ApprovalWorkspace>
</template>
<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import ApprovalWorkspace from './components/ApprovalWorkspace.vue'
import ApprovalCatalog from './components/ApprovalCatalog.vue'
const LegacyWorkflowDefinitions = defineAsyncComponent(() => import('./LegacyWorkflowDefinitions.vue'))
</script>
