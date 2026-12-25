<template>
  <locale-string-view v-bind="$attrs" :node="node" :readonly="readonly" :text="text">
    <template v-if="aiAssistEnabled" #ai-assist="slotProps">
      <ai-assist-slot v-bind="slotProps" />
    </template>
  </locale-string-view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { DataNode } from 'schema-node-core'
import { localeStringView } from 'schema-node-vue-view'
import AiAssistSlot from '../ai/aiAssist/AiAssistSlot.vue'
import {
  aiAssistConfig,
  aiAssistFeatureEnabled,
  refreshAiAssistFeature,
} from '../ai/aiAssist/framework'

defineOptions({ inheritAttrs: false })

defineProps<{
  node: DataNode
  readonly?: boolean
  text?: boolean | 'left' | 'right' | 'center'
}>()

const aiAssistEnabled = computed(() => aiAssistConfig.enabled && aiAssistFeatureEnabled.value)

void refreshAiAssistFeature()
</script>
