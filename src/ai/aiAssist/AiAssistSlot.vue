<template>
  <el-button
    v-if="visible"
    link
    type="primary"
    size="small"
    :loading="loading"
    :title="t('frontend.ai.assist.tooltip')"
    @click.stop="run"
  >
    {{ t('frontend.ai.assist.label') }}
  </el-button>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { _L } from 'schema-node-vue-view'
import type { StructNode } from 'schema-node-core'
import {
  aiAssistConfig,
  aiAssistFeatureEnabled,
  refreshAiAssistFeature,
  resolveAiAssistHandler,
  runAiAssist,
  type AiAssistContext,
  type AiAssistTranRow,
} from './framework'
import './handlers'

void refreshAiAssistFeature()

const props = defineProps<{
  node: StructNode
  assistTarget?: string
  row?: AiAssistTranRow
  index?: number
}>()

const loading = ref(false)

const context = computed<AiAssistContext | undefined>(() => {
  const target = props.assistTarget
  if (target !== 'key' && target !== 'tran') return undefined
  return {
    node: props.node,
    assistTarget: target,
    row: props.row,
    index: props.index,
  }
})

const resolved = computed(() => {
  if (!context.value) return undefined
  const handler = resolveAiAssistHandler(context.value)
  if (!handler) return undefined
  const target = handler.getTarget(context.value)
  return target ? { handler, target } : undefined
})

const visible = computed(() => {
  if (!aiAssistConfig.enabled || !aiAssistFeatureEnabled.value) return false
  const current = resolved.value
  if (!current) return false
  return isEmptyValue(current.target.getValue())
})

function t(key: string): string {
  return _L.value[key] ?? key
}

function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null) return true
  return typeof value === 'string' && value.trim() === ''
}

async function run() {
  if (!context.value) return
  loading.value = true
  try {
    const result = await runAiAssist(context.value)
    if (!result.handlerId) {
      ElMessage.warning(t('frontend.ai.assist.nohandler'))
      return
    }
    if (!result.applied || result.oldValue === result.value) {
      ElMessage.info(t('frontend.ai.assist.nochange'))
      return
    }
    ElMessage.success(t('frontend.ai.assist.applied'))
  } catch (ex: any) {
    ElMessage.error(ex?.message || t('frontend.ai.assist.error'))
  } finally {
    loading.value = false
  }
}
</script>
