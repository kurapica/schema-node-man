import { getLanguage } from 'schema-node-core'
import { getSchemaApiBaseUrl, postSchemaApi } from 'schema-node-app'
import { getFrontendAuth } from '../../utility/auth'

/** The process-workflow request body. */
export interface ProcessWorkflowRequest {
  name: string
  args: unknown[]
  app?: string
  target?: string
}

/** Raised when the streaming endpoint is unavailable and the caller should use processWorkflow(). */
export class WorkflowStreamUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WorkflowStreamUnavailableError'
  }
}

function getAuthHeaders(): Record<string, string> {
  try {
    const headers: Record<string, string> = {}
    for (const header of getFrontendAuth().headers ?? []) {
      if (header.key && header.value) headers[header.key] = header.value
    }
    return headers
  } catch {
    return {}
  }
}

function withLocale(request: ProcessWorkflowRequest) {
  const body: ProcessWorkflowRequest & { locale?: string } = { ...request }
  const locale = getLanguage()
  if (locale && !body.locale) body.locale = locale
  return body
}

function statusIs(status: unknown, target: 'done' | 'error' | 'terminated'): boolean {
  const value = typeof status === 'string' ? status.toLowerCase() : status
  if (target === 'done') return value === 'done' || value === 2
  if (target === 'error') return value === 'error' || value === 3
  return value === 'terminated' || value === 4
}

function messageOf(update: any): string {
  const message = update?.message
  if (typeof message === 'string') return message
  if (message && typeof message === 'object') {
    return message.message || message.error || JSON.stringify(message)
  }
  return ''
}

/**
 * Run a workflow and read the terminal log payload from the stream.
 *
 * `/process-workflow-stream` is declared as text/event-stream but writes one JSON
 * update per line, so this uses a line based parser instead of the schema chat SSE parser.
 */
export async function processWorkflowStream(
  request: ProcessWorkflowRequest,
  options: { signal?: AbortSignal; onUpdate?: (update: any) => void } = {}
): Promise<unknown> {
  const base = getSchemaApiBaseUrl()
  if (!base) throw new WorkflowStreamUnavailableError('The schema service url is not configured.')

  const url = `${base.replace(/\/$/, '')}/process-workflow-stream`
  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(withLocale(request)),
      signal: options.signal,
    })
  } catch (ex: any) {
    if (ex?.name === 'AbortError') throw ex
    throw new WorkflowStreamUnavailableError(ex?.message || 'Failed to open the workflow stream.')
  }

  if (!response.ok) {
    if (response.status === 404 || response.status === 405) {
      throw new WorkflowStreamUnavailableError(`The workflow stream endpoint is not available (${response.status}).`)
    }
    let message = `The workflow request failed (${response.status}).`
    try {
      const data = await response.json()
      message = data?.message || data?.error || message
    } catch {
      // pass
    }
    throw new Error(message)
  }

  if (!response.body) {
    throw new WorkflowStreamUnavailableError('The browser does not support streaming responses.')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let terminal: any

  const handleLine = (line: string) => {
    const text = line.trim()
    if (!text) return

    let update: any
    try {
      update = JSON.parse(text)
    } catch {
      return
    }

    options.onUpdate?.(update)

    if (statusIs(update?.status, 'error') || statusIs(update?.status, 'terminated')) {
      throw new Error(messageOf(update) || 'The workflow failed.')
    }

    if (update?.step == null && statusIs(update?.status, 'done')) {
      terminal = update
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      buffer = buffer.replace(/\r\n/g, '\n')

      let index = buffer.indexOf('\n')
      while (index >= 0) {
        handleLine(buffer.slice(0, index))
        buffer = buffer.slice(index + 1)
        index = buffer.indexOf('\n')
      }
    }

    if (buffer.trim()) handleLine(buffer)
  } finally {
    try {
      reader.releaseLock()
    } catch {
      // pass
    }
  }

  if (!terminal) throw new Error('The workflow stream ended without a terminal result.')
  return terminal.payload
}

/** Run a workflow through the non streaming API. */
export async function processWorkflow(request: ProcessWorkflowRequest): Promise<unknown> {
  const data = await postSchemaApi('/process-workflow', withLocale(request)) as any
  return data?.result
}

/** Run the streaming API and fall back to the non streaming one when it is not mapped. */
export async function runWorkflow(
  request: ProcessWorkflowRequest,
  options: { signal?: AbortSignal; onUpdate?: (update: any) => void } = {}
): Promise<unknown> {
  try {
    return await processWorkflowStream(request, options)
  } catch (ex) {
    if (ex instanceof WorkflowStreamUnavailableError) {
      return await processWorkflow(request)
    }
    throw ex
  }
}
