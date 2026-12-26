<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { docsUrl } from '@/config/documentation'

const { t } = useI18n()
</script>

<template>
  <div class="documentation-page">
    <a :href="docsUrl" target="_blank" rel="noopener noreferrer">{{ t('documentation.open') }} ↗</a>
    <iframe :src="docsUrl" :title="t('home.docs')" />
  </div>
</template>

<style scoped>
.documentation-page {
  height: 100%;
  min-height: 65vh;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.documentation-page a { align-self: flex-end; color: var(--primary-color); }
.documentation-page iframe { width: 100%; flex: 1; border: 0; }
</style>
