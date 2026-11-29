<script setup lang="ts">
import type { MemoryEntity } from '@/api/agentMemory'

defineProps<{ entities?: MemoryEntity[] }>()
</script>

<template>
  <section v-if="entities?.length" class="entity-section">
    <h4>{{ $t('agentMemory.entities') }}</h4>
    <dl><div v-for="item in entities" :key="JSON.stringify([item.name, item.relation, item.field])">
      <dt>{{ item.name }} <small>{{ item.relation }}</small>
        <details v-if="item.id"><summary>{{ $t('agentMemory.identity') }}</summary>
          <code>{{ item.id }}</code><p v-if="item.aliases?.length">{{ $t('agentMemory.aliases') }} · {{ item.aliases.join('、') }}</p>
        </details></dt>
      <dd><code>{{ item.field }}</code> {{ item.value }}</dd>
    </div></dl>
  </section>
</template>

<style scoped>
.entity-section { margin-block: 20px; color: var(--el-text-color-primary); }
h4 { margin: 0 0 8px; font-size: 14px; }
dl { margin: 0; }
dl > div { display: grid; grid-template-columns: minmax(6rem, 1fr) minmax(8rem, 2fr); gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--el-border-color-lighter); }
dt, dd { margin: 0; overflow-wrap: anywhere; }
details { font-size: 12px; overflow-wrap: anywhere; margin-top: 5px; } summary { cursor: pointer; }
small, code { font-size: 12px; color: var(--el-text-color-secondary); }
</style>
