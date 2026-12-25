import { reactive, ref } from 'vue'
import { ensureSchemaApiProtocol, hasSchemaFeature } from 'schema-node-app'
import type { DataNode, StructNode } from 'schema-node-core'

/** The localestring field that received the ai-assist slot. */
export type AiAssistTargetKind = 'key' | 'tran'

/** The reactive translation row supplied by localeStringView. */
export interface AiAssistTranRow {
  lang: string
  label?: string
  tran: string
}

/** The context collected from the slot. */
export interface AiAssistContext {
  /** The whole localestring node. */
  node: StructNode
  /** Which input the slot was rendered for. */
  assistTarget: AiAssistTargetKind
  /** The translation row when assistTarget is `tran`. */
  row?: AiAssistTranRow
  /** The table row index when assistTarget is `tran`. */
  index?: number
}

/** The value holder the handler result should be written to. */
export interface AiAssistTarget {
  label?: string
  getValue(): unknown
  setValue(value: unknown): void | Promise<void>
}

/** A plugin handler for one kind of node/field. */
export interface AiAssistHandler {
  id: string
  title?: string
  /** Higher priority handlers are resolved first. */
  priority?: number
  /** Return true when this handler owns the context. */
  match(context: AiAssistContext): boolean
  /** Resolve the node/value holder for the result. */
  getTarget(context: AiAssistContext): AiAssistTarget | undefined
  /** Run the work. The returned value is assigned after it resolves. */
  execute(context: AiAssistContext): Promise<unknown | undefined>
}

/** Runtime configuration. It can be replaced through setAiAssistConfig(). */
export interface AiAssistConfig {
  enabled: boolean
  /** Fallback workflow name used when no per-handler name is configured. */
  defaultWorkflow?: string
  /** handler id -> workflow name. */
  workflows: Record<string, string>
  /** Use the local demo value when no workflow is configured. */
  demoFallback: boolean
}

const STORAGE_KEY = 'schema_ai_assist_config'

function loadConfig(): Partial<AiAssistConfig> {
  try {
    const raw = localStorage[STORAGE_KEY]
    if (!raw) return {}
    const value = JSON.parse(raw)
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

const loadedConfig = loadConfig()

export const aiAssistConfig = reactive<AiAssistConfig>({
  enabled: loadedConfig.enabled !== false,
  defaultWorkflow: typeof loadedConfig.defaultWorkflow === 'string' ? loadedConfig.defaultWorkflow : '',
  workflows: loadedConfig.workflows && typeof loadedConfig.workflows === 'object'
    ? loadedConfig.workflows
    : {},
  demoFallback: loadedConfig.demoFallback !== false,
})

/** Whether the server declared the AI chat feature. */
export const aiAssistFeatureEnabled = ref(hasSchemaFeature('ai_chat'))

let featureLoading: Promise<void> | undefined
let featureLoaded = false

/** Load the schema protocol once and update the AI feature flag. */
export function refreshAiAssistFeature(force = false): Promise<void> {
  if (featureLoaded && !force) return Promise.resolve()
  if (featureLoading) return featureLoading

  featureLoading = ensureSchemaApiProtocol()
    .then(() => {
      aiAssistFeatureEnabled.value = hasSchemaFeature('ai_chat')
      featureLoaded = true
    })
    .catch(() => {
      aiAssistFeatureEnabled.value = false
      featureLoaded = true
    })
    .finally(() => {
      featureLoading = undefined
    })

  return featureLoading
}

/** Update and persist the ai-assist configuration. */
export function setAiAssistConfig(patch: Partial<AiAssistConfig>) {
  Object.assign(aiAssistConfig, patch)
  try {
    localStorage[STORAGE_KEY] = JSON.stringify(aiAssistConfig)
  } catch {
    // localStorage may be unavailable in embedded environments.
  }
}

/** Resolve the workflow name for a handler. */
export function getAiAssistWorkflow(handlerId: string): string | undefined {
  return aiAssistConfig.workflows[handlerId] || aiAssistConfig.defaultWorkflow || undefined
}

const handlers: AiAssistHandler[] = []

/** Register or replace a handler by id. */
export function registerAiAssistHandler(handler: AiAssistHandler) {
  const index = handlers.findIndex(item => item.id === handler.id)
  if (index >= 0) handlers[index] = handler
  else handlers.push(handler)
}

/** Find the first handler that accepts the context. */
export function resolveAiAssistHandler(context: AiAssistContext): AiAssistHandler | undefined {
  return [...handlers]
    .sort((left, right) => (right.priority ?? 0) - (left.priority ?? 0))
    .find(handler => {
      try {
        return handler.match(context)
      } catch {
        return false
      }
    })
}

export interface AiAssistRunResult {
  applied: boolean
  handlerId?: string
  oldValue?: unknown
  value?: unknown
}

function hasValue(value: unknown): boolean {
  return value !== undefined && value !== null && String(value).trim() !== ''
}

/**
 * Run the handler and assign its resolved value to the target.
 *
 * The handler result is intentionally awaited before assignment so asynchronous
 * workflow calls are fully settled first.
 */
export async function runAiAssist(context: AiAssistContext): Promise<AiAssistRunResult> {
  const handler = resolveAiAssistHandler(context)
  if (!handler) return { applied: false }

  const target = handler.getTarget(context)
  if (!target) return { applied: false, handlerId: handler.id }

  const oldValue = target.getValue()
  const value = await handler.execute(context)
  if (!hasValue(value)) return { applied: false, handlerId: handler.id, oldValue }

  await target.setValue(value)
  return { applied: true, handlerId: handler.id, oldValue, value }
}

/** One serializable step of the definition chain. */
export interface AiAssistDefinitionEntry {
  path: string
  type: string
  name?: string
  value: unknown
}

/** Walk parent nodes until one of the given type is found. */
export function findAncestor(node: DataNode, typeName: string): DataNode | undefined {
  let current: DataNode | undefined = node
  while (current) {
    if (current.type?.name === typeName) return current
    current = current.parent as DataNode | undefined
  }
  return undefined
}

/** Collect the enclosing definition values from root to the current node. */
export function collectDefinitionChain(node: DataNode): AiAssistDefinitionEntry[] {
  const chain: AiAssistDefinitionEntry[] = []
  let current: DataNode | undefined = node
  while (current) {
    chain.push({
      path: current.access ?? '',
      type: current.type?.name ?? '',
      name: current.name,
      value: current === node || !current.parent ? current.submitValue : current.rawValue,
    })
    current = current.parent as DataNode | undefined
  }
  return chain.reverse()
}
