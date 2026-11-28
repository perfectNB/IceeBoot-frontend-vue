<template>
  <ApprovalWorkspace :label="$t('workbench.approval.approvalDesigner')" permission="drafts">
    <ApprovalDesigner />
    <template #legacy><LegacyBPMNDesign /></template>
  </ApprovalWorkspace>
</template>
<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import ApprovalWorkspace from './components/ApprovalWorkspace.vue'
import ApprovalDesigner from './components/ApprovalDesigner.vue'
const LegacyBPMNDesign = defineAsyncComponent(() => import('./LegacyBPMNDesign.vue'))
</script>
