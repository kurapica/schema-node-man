import {
  Description,
  Display,
  NS_SYSTEM_LOCALE_STRING,
  NS_SYSTEM_SCHEMA_NODE,
  getLanguage,
  type LocaleString,
  type ScalarNode,
} from 'schema-node-core'
import { getLanguageEntries } from 'schema-node-vue-view'
import {
  aiAssistConfig,
  collectDefinitionChain,
  findAncestor,
  getAiAssistWorkflow,
  registerAiAssistHandler,
  type AiAssistContext,
  type AiAssistHandler,
  type AiAssistTarget,
} from './framework'
import { runWorkflow } from './workflow'

const SCHEMA_DEFINITION_TYPE = `${NS_SYSTEM_SCHEMA_NODE}.schema`

function delay(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms))
}

function normalizeLanguage(value: unknown): string {
  return String(value ?? '').replace(/[-_]/g, '').toLowerCase()
}

function stripCodeFence(text: string): string {
  const trimmed = text.trim()
  const matched = /^```(?:json|text)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)
  return matched ? matched[1].trim() : trimmed
}

/** Convert a workflow payload into plain text for the target input. */
function toText(value: unknown, language?: string): string {
  if (typeof value === 'string') {
    const text = stripCodeFence(value)
    try {
      const parsed = JSON.parse(text)
      if (parsed && typeof parsed === 'object') return toText(parsed, language)
    } catch {
      // not JSON
    }
    return text
  }

  if (typeof value === 'number' || typeof value === 'boolean') return String(value)

  if (Array.isArray(value)) {
    const item = language
      ? value.find(entry => normalizeLanguage((entry as any)?.lang) === normalizeLanguage(language)) ??
        value.find(entry => (entry as any)?.lang == null) ??
        value[0]
      : value[0]
    if (item && typeof item === 'object') {
      return toText((item as any).tran ?? (item as any).text ?? (item as any).value, language)
    }
    return toText(item, language)
  }

  if (value && typeof value === 'object') {
    const object = value as any
    if (language) {
      const matchedKey = Object.keys(object).find(key => normalizeLanguage(key) === normalizeLanguage(language))
      if (matchedKey && typeof object[matchedKey] === 'string') return object[matchedKey]
    }
    if (typeof object.tran === 'string') return object.tran
    if (typeof object.text === 'string') return object.text
    if (typeof object.value === 'string') return object.value
    if (typeof object.key === 'string') return object.key
  }

  return ''
}

function isSchemaLocalestring(context: AiAssistContext): boolean {
  if (context.node?.type?.name !== NS_SYSTEM_LOCALE_STRING) return false
  return !!findAncestor(context.node, SCHEMA_DEFINITION_TYPE)
}

function keyTarget(context: AiAssistContext): AiAssistTarget | undefined {
  const keyNode = context.node.getAccessValue('key') as ScalarNode | undefined
  if (!keyNode) return undefined
  return {
    label: 'key',
    getValue: () => keyNode.value,
    setValue: value => {
      keyNode.value = toText(value)
    },
  }
}

function tranTarget(context: AiAssistContext): AiAssistTarget | undefined {
  const row = context.row
  if (!row) return undefined
  return {
    label: row.lang,
    getValue: () => row.tran,
    setValue: value => {
      row.tran = toText(value, row.lang)
    },
  }
}

interface LocalestringAiRequest {
  task: 'localestring.key' | 'localestring.tran'
  nodeAccess: string
  schema: {
    name?: string
    namespace?: string
    kind?: string
    display?: unknown
  }
  field: {
    name?: string
    type?: string
    display?: LocaleString
    description?: LocaleString
  }
  key: string
  keyIsTemplate: boolean
  targetLocale?: string
  translations: Array<{ lang: string; tran: string }>
  availableLocales: string[]
  uiLocale: string
  ancestors: ReturnType<typeof collectDefinitionChain>
}

function buildRequest(
  context: AiAssistContext,
  task: LocalestringAiRequest['task']
): LocalestringAiRequest {
  const node = context.node
  const keyNode = node.getAccessValue('key') as ScalarNode | undefined
  const transNode = node.getAccessValue('trans') as any
  const key = String(keyNode?.value ?? '')
  const schemaNode = findAncestor(node, SCHEMA_DEFINITION_TYPE)
  const schema = (schemaNode?.rawValue ?? {}) as any

  return {
    task,
    nodeAccess: node.access ?? '',
    schema: {
      name: schema.name,
      namespace: schema.namespace,
      kind: schema.kind,
      display: schema.display,
    },
    field: {
      name: node.name,
      type: node.type?.name,
      display: node.getPropertyValue<LocaleString>(Display),
      description: node.getPropertyValue<LocaleString>(Description),
    },
    key,
    keyIsTemplate: key.includes('{'),
    targetLocale: context.assistTarget === 'tran' ? context.row?.lang : getLanguage(),
    translations: Array.isArray(transNode?.value)
      ? transNode.value.map((item: any) => ({ lang: item.lang, tran: item.tran }))
      : [],
    availableLocales: getLanguageEntries().map(entry => entry.value),
    uiLocale: getLanguage(),
    ancestors: collectDefinitionChain(node),
  }
}

/** Demo fallback used until the real workflow and prompts are decided. */
function demoValue(context: AiAssistContext, task: LocalestringAiRequest['task']): string {
  const keyNode = context.node.getAccessValue('key') as ScalarNode | undefined
  const key = String(keyNode?.value ?? '')
  const field = context.node.name || 'localestring'

  if (task === 'localestring.key') return key || `ai.${field}`
  return context.row?.tran || `AI ${context.row?.lang ?? getLanguage()}: ${key || field}`
}

async function executeTask(
  context: AiAssistContext,
  task: LocalestringAiRequest['task']
): Promise<string> {
  const handlerId = task
  const workflow = getAiAssistWorkflow(handlerId)
  if (!workflow) {
    if (!aiAssistConfig.demoFallback) throw new Error('AI assist workflow is not configured.')
    await delay(400)
    return demoValue(context, task)
  }

  const payload = await runWorkflow({
    name: workflow,
    args: [buildRequest(context, task)],
  })
  const text = toText(payload, context.assistTarget === 'tran' ? context.row?.lang : undefined)
  if (!text) throw new Error('AI workflow returned no value.')
  return text
}

const keyHandler: AiAssistHandler = {
  id: 'localestring.key',
  title: 'Localestring key',
  priority: 10,
  match: context => context.assistTarget === 'key' && isSchemaLocalestring(context),
  getTarget: keyTarget,
  execute: context => executeTask(context, 'localestring.key'),
}

const tranHandler: AiAssistHandler = {
  id: 'localestring.tran',
  title: 'Localestring translation',
  priority: 10,
  match: context =>
    context.assistTarget === 'tran' && !!context.row && isSchemaLocalestring(context),
  getTarget: tranTarget,
  execute: context => executeTask(context, 'localestring.tran'),
}

registerAiAssistHandler(keyHandler)
registerAiAssistHandler(tranHandler)
