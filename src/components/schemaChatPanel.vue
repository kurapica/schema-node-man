<template>
  <div class="schema-chat">
    <div class="schema-chat__header">
      <div class="schema-chat__title">
        <span>{{ _L["frontend.ai.title"] }}</span>
        <el-tag v-if="contextLabel" size="small" type="info" effect="plain">{{ contextLabel }}</el-tag>
      </div>
      <div class="schema-chat__actions">
        <el-button link size="small" :disabled="sending" @click="reset">{{ _L["frontend.ai.reset"] }}</el-button>
        <el-button link size="small" @click="$emit('close')">{{ _L["frontend.ai.close"] }}</el-button>
      </div>
    </div>

    <div ref="scrollRef" class="schema-chat__messages">
      <div v-if="!messages.length" class="schema-chat__empty">
        {{ _L["frontend.ai.empty"] }}
      </div>

      <div v-for="item in messages" :key="item.id" class="schema-chat__message" :class="'is-' + item.role">
        <div class="schema-chat__role">{{ item.role === "user" ? _L["frontend.ai.you"] : _L["frontend.ai.assistant"] }}</div>
        <div class="schema-chat__bubble">
          <div class="schema-chat__text" :class="{ 'is-placeholder': item.streaming && !item.text }">
            {{ item.text || (item.streaming ? _L["frontend.ai.thinking"] : "") }}
            <span v-if="item.streaming && item.text" class="schema-chat__cursor">▍</span>
          </div>

          <div v-if="item.workflows?.length" class="schema-chat__workflows">
            <div class="schema-chat__section-title">{{ _L["frontend.ai.workflows"] }}</div>
            <div v-for="group in item.workflows" :key="group.workflowId" class="schema-chat__workflow">
              <div class="schema-chat__workflow-head">
                <span class="schema-chat__workflow-name">{{ group.workflow }}</span>
                <el-tag size="small" effect="plain" :type="workflowStatusType(group.status)">
                  {{ workflowStatusText(group.status) }}
                </el-tag>
                <span class="schema-chat__workflow-tool">{{ group.tool }}</span>
              </div>
              <ul class="schema-chat__workflow-logs">
                <li v-for="log in group.logs" :key="log.id" class="schema-chat__workflow-log">
                  <div class="schema-chat__workflow-log-head">
                    <span class="schema-chat__workflow-step">
                      {{ log.step || _L["frontend.ai.workflow.level"] }}
                    </span>
                    <el-tag size="small" effect="plain" :type="workflowStatusType(log.status)">
                      {{ workflowStatusText(log.status) }}
                    </el-tag>
                  </div>
                  <div v-if="log.message" class="schema-chat__workflow-message">{{ log.message }}</div>
                  <details v-if="log.payload" class="schema-chat__workflow-payload">
                    <summary>{{ _L["frontend.ai.workflow.payload"] }}</summary>
                    <pre>{{ log.payload }}</pre>
                  </details>
                </li>
              </ul>
            </div>
          </div>

          <div v-if="item.result?.toolCalls?.length" class="schema-chat__tools">
            <el-tag v-for="tool in item.result.toolCalls" :key="tool" size="small" effect="plain" type="info">
              {{ tool }}
            </el-tag>
          </div>

          <el-alert v-if="item.error" :title="item.error" type="error" :closable="false" show-icon class="schema-chat__alert" />

          <div v-if="item.result?.change" class="schema-chat__candidate">
            <div class="schema-chat__candidate-head">
              <el-tag size="small" :type="item.result.change.operation === 'create' ? 'success' : 'warning'">
                {{ item.result.change.operation === "create" ? _L["frontend.ai.candidate.create"] : _L["frontend.ai.candidate.update"] }}
              </el-tag>
              <span class="schema-chat__candidate-name">{{ getCandidateFullName(item.result.change) }}</span>
              <el-tag size="small" :type="item.result.change.isValid ? 'success' : 'danger'">
                {{ item.result.change.isValid ? _L["frontend.ai.candidate.valid"] : _L["frontend.ai.candidate.invalid"] }}
              </el-tag>
            </div>

            <div v-if="item.result.change.summary" class="schema-chat__candidate-summary">
              {{ item.result.change.summary }}
            </div>

            <div v-if="item.result.change.changes?.length" class="schema-chat__section">
              <div class="schema-chat__section-title">{{ _L["frontend.ai.changes"] }}</div>
              <ul class="schema-chat__change-list">
                <li v-for="change in item.result.change.changes" :key="change">{{ change }}</li>
              </ul>
            </div>

            <div v-if="item.result.change.errors?.length" class="schema-chat__section">
              <div class="schema-chat__section-title">{{ _L["frontend.ai.errors"] }}</div>
              <el-alert v-for="(error, index) in item.result.change.errors" :key="index"
                :title="(error.path ? error.path + ': ' : '') + error.message" type="error" :closable="false" show-icon
                class="schema-chat__alert" />
            </div>

            <div v-if="item.result.change.warnings?.length" class="schema-chat__section">
              <div class="schema-chat__section-title">{{ _L["frontend.ai.warnings"] }}</div>
              <el-alert v-for="(warning, index) in item.result.change.warnings" :key="index" :title="warning"
                type="warning" :closable="false" show-icon class="schema-chat__alert" />
            </div>

            <el-collapse class="schema-chat__preview">
              <el-collapse-item :title="_L['frontend.ai.preview']" :name="item.id">
                <pre>{{ formatCandidateSchema(item.result.change) }}</pre>
              </el-collapse-item>
            </el-collapse>

            <div class="schema-chat__apply">
              <el-button type="primary" size="small" :loading="item.applying"
                :disabled="!item.result.change.isValid || item.applied" @click="applyCandidate(item)">
                {{ item.applied ? _L["frontend.ai.appliedbutton"] : (item.applying ? _L["frontend.ai.applying"] : _L["frontend.ai.apply"]) }}
              </el-button>
              <span v-if="item.applied" class="schema-chat__applied-hint">{{ _L["frontend.ai.applied"] }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="schema-chat__composer">
      <el-input v-model="input" type="textarea" :autosize="{ minRows: 2, maxRows: 6 }" resize="none"
        :placeholder="_L['frontend.ai.placeholder']" :disabled="sending" @keydown="onKeydown" />
      <div class="schema-chat__tool-workflows">
        <el-checkbox v-model="noPublicTool">{{ _L["frontend.ai.nopublictool"] }}</el-checkbox>
        <div class="schema-chat__section-title">{{ _L["frontend.ai.toolworkflows"] }}</div>
        <schema-view v-model="toolWorkflows" type="system.list<system.workflow.ai.tool>" />
      </div>
      <div class="schema-chat__composer-actions">
        <el-button v-if="sending" size="small" @click="stop">{{ _L["frontend.ai.stop"] }}</el-button>
        <el-button type="primary" size="small" :loading="sending" :disabled="!input.trim()" @click="send">
          {{ _L["frontend.ai.send"] }}
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, reactive, ref, watch } from "vue"
import { _L, schemaView } from "schema-node-vue-view"
import type { AIChat, AIChatRequest, AIChatResult, AIChatTarget, AIChatWorkflowLog } from "../ai/aiChat"
import { checkCandidate, formatCandidateSchema, getCandidateFullName } from "../ai/schemaCandidate"

interface WorkflowLogEntry {
  id: string
  step?: string
  status: string
  message: string
  payload: string
}

interface WorkflowGroup {
  workflowId: string
  tool: string
  workflow: string
  status: string
  logs: WorkflowLogEntry[]
}

interface ChatItem {
  id: string
  role: "user" | "assistant"
  text: string
  streaming?: boolean
  result?: AIChatResult
  error?: string
  applied?: boolean
  applying?: boolean
  workflows?: WorkflowGroup[]
}

const props = defineProps<{
  visible: boolean
  aiChat: AIChat
  contextProvider: () => AIChatTarget | Promise<AIChatTarget>
  applyResult: (result: AIChatResult) => Promise<{ ok: boolean, error?: string }>
}>()

const emit = defineEmits<{ (e: "close"): void }>()

const messages = ref<ChatItem[]>([])
const input = ref("")
const toolWorkflows = ref<string[]>([])
const noPublicTool = ref(false)
const sending = ref(false)
const conversationId = ref<string>()
const contextLabel = ref("")
const scrollRef = ref<HTMLElement>()

let abortController: AbortController | undefined
let nextId = 0

const newItem = (role: "user" | "assistant", text = ""): ChatItem => reactive({
  id: `ai-${Date.now()}-${nextId++}`,
  role,
  text,
})

const workflowStatusType = (status: string): "success" | "info" | "warning" | "danger" | undefined => {
  switch (status) {
    case "Done": return "success"
    case "Error": return "danger"
    case "Waiting": return "warning"
    case "Terminated": return "info"
    default: return undefined
  }
}

const workflowStatusText = (status: string): string =>
  _L.value[`frontend.ai.workflow.status.${status.toLowerCase()}`] || status

const formatJson = (value: unknown): string => {
  if (typeof value === "string") return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

const workflowMessageText = (message: unknown): string => {
  if (message === null || message === undefined) return ""
  if (typeof message === "string") return message
  if (typeof message !== "object") return String(message)

  const record = message as Record<string, unknown>
  for (const key of ["text", "message", "summary"]) {
    if (typeof record[key] === "string") return record[key] as string
  }
  return formatJson(message)
}

const appendWorkflowLog = (item: ChatItem, log: AIChatWorkflowLog) => {
  item.workflows ??= []
  let group = item.workflows.find((entry) => entry.workflowId === log.workflowId)
  if (!group) {
    group = {
      workflowId: log.workflowId,
      tool: log.tool,
      workflow: log.workflow,
      status: log.status,
      logs: [],
    }
    item.workflows.push(group)
  }

  group.status = log.status
  group.logs.push({
    id: `${log.workflowId}-${group.logs.length}`,
    step: log.step,
    status: log.status,
    message: workflowMessageText(log.message),
    payload: log.payload === null || log.payload === undefined ? "" : formatJson(log.payload),
  })
  void scrollToBottom()
}

const scrollToBottom = async () => {
  await nextTick()
  const element = scrollRef.value
  if (element) element.scrollTop = element.scrollHeight
}

const refreshContextLabel = async () => {
  try {
    const context = await props.contextProvider()
    const schema = context.schema as any
    contextLabel.value = context.name || (schema?.name ? `${schema.namespace ? schema.namespace + "." : ""}${schema.name}` : "")
  } catch {
    contextLabel.value = ""
  }
}

watch(() => props.visible, async (visible) => {
  if (visible) {
    await refreshContextLabel()
    await scrollToBottom()
    return
  }

  abort()
})

const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== "Enter" || event.shiftKey) return
  event.preventDefault()
  send()
}

const send = async () => {
  const text = input.value.trim()
  if (!text || sending.value) return

  let context: AIChatTarget = {}
  try {
    context = await props.contextProvider()
  } catch (ex: any) {
    messages.value.push({ ...newItem("assistant"), error: errorText(ex) })
    return
  }

  const userItem = newItem("user", text)
  const assistantItem = newItem("assistant")
  assistantItem.streaming = true
  messages.value.push(userItem, assistantItem)
  input.value = ""
  sending.value = true
  abortController = new AbortController()

  const request: AIChatRequest = {
    userContent: text,
    conversationId: conversationId.value,
    target: context,
    // The list control holds function and workflow references; they become this turn's tools.
    toolWorkflows: Array.isArray(toolWorkflows.value) ? [...toolWorkflows.value] : [],
    noPublicTool: noPublicTool.value,
  }

  let streamed = ""
  try {
    const result = await props.aiChat.chat(request, {
      signal: abortController.signal,
      onConversation: (id) => { conversationId.value = id },
      onDelta: (delta) => {
        streamed += delta
        assistantItem.text = streamed
        void scrollToBottom()
      },
      onWorkflow: (log) => appendWorkflowLog(assistantItem, log),
    })

    if (abortController?.signal.aborted) {
      assistantItem.streaming = false
      return
    }

    conversationId.value = result.conversationId || conversationId.value
    assistantItem.streaming = false
    assistantItem.result = result
    assistantItem.text = result.message || streamed
    if (result.kind === "error" && !assistantItem.error) {
      assistantItem.error = result.message || _L.value["frontend.ai.error"]
    }
    if (result.kind === "chat" && !assistantItem.text) {
      assistantItem.text = _L.value["frontend.ai.nochange"]
    }
  } catch (ex: any) {
    assistantItem.streaming = false
    if (ex?.name === "AbortError") {
      assistantItem.text = streamed || _L.value["frontend.ai.aborted"]
      return
    }
    assistantItem.error = errorText(ex)
  } finally {
    sending.value = false
    abortController = undefined
    await scrollToBottom()
  }
}

const applyCandidate = async (item: ChatItem) => {
  const result = item.result
  if (!result?.schema) return

  const checked = checkCandidate(result.change)
  if (!checked.ok) {
    item.error = checked.error
    return
  }

  item.applying = true
  item.error = undefined
  try {
    const applied = await props.applyResult(result)
    if (applied.ok) item.applied = true
    else item.error = applied.error || _L.value["frontend.ai.error"]
  } catch (ex: any) {
    item.error = errorText(ex)
  } finally {
    item.applying = false
    await nextTick()
    await scrollToBottom()
  }
}

const abort = () => {
  abortController?.abort()
  abortController = undefined
  sending.value = false
  for (const item of messages.value) {
    if (item.streaming) item.streaming = false
  }
}

const stop = () => {
  abort()
}

const reset = () => {
  abort()
  messages.value = []
  conversationId.value = undefined
  input.value = ""
  // Keep toolWorkflows untouched: the tool list control owns its own rows, and writing an empty
  // value into it from outside collapses the selector until the panel is remounted (page refresh).
}

const errorText = (ex: any): string => {
  if (!ex) return _L.value["frontend.ai.error"]
  if (typeof ex === "string") return ex
  return ex.message || String(ex)
}

onBeforeUnmount(() => abort())
</script>

<style scoped>
.schema-chat {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--app-surface);
  color: var(--app-text);
}

.schema-chat__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--app-border);
}

.schema-chat__title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-weight: 600;
}

.schema-chat__actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.schema-chat__messages {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.schema-chat__empty {
  color: var(--app-text);
  opacity: 0.65;
  font-size: 0.875rem;
  padding: 1rem 0;
}

.schema-chat__message {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  max-width: 100%;
}

.schema-chat__message.is-user {
  align-items: flex-end;
}

.schema-chat__role {
  font-size: 0.75rem;
  opacity: 0.65;
}

.schema-chat__bubble {
  border: 1px solid var(--app-border);
  border-radius: 10px;
  padding: 0.65rem 0.75rem;
  background: var(--app-surface-muted);
  max-width: 100%;
  word-break: break-word;
}

.schema-chat__message.is-user .schema-chat__bubble {
  background: color-mix(in srgb, var(--app-link) 12%, var(--app-surface));
}

.schema-chat__text {
  white-space: pre-wrap;
  line-height: 1.55;
  font-size: 0.875rem;
}

.schema-chat__text.is-placeholder {
  opacity: 0.65;
}

.schema-chat__cursor {
  animation: schema-chat-blink 1s steps(2, start) infinite;
}

@keyframes schema-chat-blink {
  to { visibility: hidden; }
}

.schema-chat__tools {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.5rem;
}

.schema-chat__workflows {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 0.6rem;
}

.schema-chat__workflow {
  border: 1px solid var(--app-border);
  border-radius: 8px;
  padding: 0.45rem 0.55rem;
}

.schema-chat__workflow-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.schema-chat__workflow-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.78rem;
  font-weight: 600;
  word-break: break-all;
}

.schema-chat__workflow-tool {
  margin-left: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.72rem;
  opacity: 0.65;
}

.schema-chat__workflow-logs {
  list-style: none;
  margin: 0.4rem 0 0;
  padding: 0 0 0 0.55rem;
  border-left: 2px solid var(--app-border);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.schema-chat__workflow-log-head {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.schema-chat__workflow-step {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.72rem;
  opacity: 0.8;
  word-break: break-all;
}

.schema-chat__workflow-message {
  margin-top: 0.15rem;
  font-size: 0.78rem;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-word;
  opacity: 0.9;
}

.schema-chat__workflow-payload {
  margin-top: 0.2rem;
  font-size: 0.72rem;
}

.schema-chat__workflow-payload summary {
  cursor: pointer;
  opacity: 0.65;
}

.schema-chat__workflow-payload pre {
  margin: 0.3rem 0 0;
  padding: 0.4rem;
  max-height: 180px;
  overflow: auto;
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: 6px;
  font-size: 0.7rem;
  line-height: 1.4;
}

.schema-chat__alert {
  margin-top: 0.5rem;
}

.schema-chat__candidate {
  margin-top: 0.75rem;
  padding-top: 0.75rem;
  border-top: 1px dashed var(--app-border);
}

.schema-chat__candidate-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.schema-chat__candidate-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.8rem;
  flex: 1 1 auto;
}

.schema-chat__candidate-summary {
  margin-top: 0.5rem;
  font-size: 0.85rem;
  white-space: pre-wrap;
}

.schema-chat__section {
  margin-top: 0.6rem;
}

.schema-chat__section-title {
  font-size: 0.75rem;
  font-weight: 600;
  opacity: 0.75;
  margin-bottom: 0.25rem;
}

.schema-chat__change-list {
  margin: 0;
  padding-left: 1.1rem;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.75rem;
  line-height: 1.5;
}

.schema-chat__preview {
  margin-top: 0.6rem;
  border-top: none;
}

.schema-chat__preview pre {
  margin: 0;
  padding: 0.5rem;
  max-height: 260px;
  overflow: auto;
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: 6px;
  font-size: 0.75rem;
  line-height: 1.4;
}

.schema-chat__apply {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.75rem;
}

.schema-chat__applied-hint {
  font-size: 0.75rem;
  opacity: 0.7;
}

.schema-chat__composer {
  flex: 0 0 auto;
  border-top: 1px solid var(--app-border);
  padding: 0.75rem 1rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.schema-chat__tool-workflows {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.schema-chat__composer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}
</style>
