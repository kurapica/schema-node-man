<template>
  <el-container class="main main-panel">
    <el-header style="height: fit-content; width: 100%;">
      <el-form :model="state" style="display: flex;" hide-required-asterisk inline>
        <schema-view style="width: 200px;margin-right: 1rem;" v-model="state.namespace" in-form type="system.schema.namespace.type" no-label></schema-view>
        <schema-view style="width: 200px;margin-right: 1rem;" v-model="state.type" in-form type="system.schema.node.kind" no-label></schema-view>
        <schema-view style="width: 200px;margin-right: 1rem;" v-model="state.keyword" in-form type="system.string" :props="{ display: _LS('frontend.view.keyword') }" no-label></schema-view>
        <el-button type="info" @click="reset">{{ _L["frontend.view.reset"] }}</el-button>
        <el-button v-if="isNewSchema" type="primary" @click="handleNew()">{{ _L["frontend.view.new"] }}</el-button>
        <el-button v-if="hasServer && hasAiChat" type="primary" plain @click="openAiChat">{{ _L["frontend.ai.open"] }}</el-button>
        <!-- download -->
        <template v-if="!downloading">
          <el-button type="success" @click="startDownload">{{ _L["frontend.view.download"] }}</el-button>
          <el-upload style="padding-left:1rem;" :before-upload="uploadSchema" :limit="1" :show-file-list="false">
            <el-button type="success">{{ _L["frontend.view.upload"] }}</el-button>
          </el-upload>
        </template>
        <template v-else>
          <el-button type="success" @click="download">{{ _L["frontend.view.confirm"] }}</el-button>
          <el-button type="info" @click="downloading = false">{{ _L["frontend.view.cancel"] }}</el-button>
        </template>
      </el-form>
    </el-header>
    <el-main>
      <el-table ref="tableRef" :data="schemas" style="width: 100%; height: 70vh;" :border="true" header-align="left"
        :header-cell-style="tableHeaderCellStyle" @selection-change="handleSelection">
        <el-table-column v-if="downloading" type="selection" width="55"></el-table-column>
        <el-table-column align="left" prop="name" :label="_L['frontend.view.name']" min-width="120">
          <template #default="scope">
            <span v-if="scope.row.error" style="color:red">{{ scope.row.name }}</span>
            <span v-else>{{ scope.row.name }}</span>
          </template>
        </el-table-column>
        <el-table-column align="center" prop="type" :label="_L['frontend.view.type']" width="150">
          <template #default="scope">
            {{ _L['system.schema.node.kind.' + scope.row.kind] }}
          </template>
        </el-table-column>
        <el-table-column align="left" prop="display" :label="_L['frontend.view.display']" min-width="150">
          <template #default="scope">
            {{ _L(scope.row.display?.key ? scope.row.display : scope.row.name) }}
          </template>
        </el-table-column>
        <el-table-column align="left" header-align="center" :label="_L['frontend.view.oper']" width="280">
          <template #header>
            <a href="javascript:void(0)" v-if="state.namespace" @click="goback"
              style="text-decoration: underline; color: lightseagreen;">
              {{ _L["frontend.view.return"] }}
            </a>
            <span v-else>{{ _L["frontend.view.oper"] }}</span>
          </template>
          <template #default="scope">
            <el-button v-if="scope.row.kind === NODE_KIND_NAMESPACE" type="info"
              @click="choose(scope.row)">{{ _L["frontend.view.down"] }}
            </el-button>
            <el-button v-else type="success" @click="handleEdit(scope.row, true)">
              {{ _L["frontend.view.view"] }}
            </el-button>
            <el-button type="warning" v-if="isSchemaUpdatable(scope.row)"
              @click="handleEdit(scope.row, false)">
              {{ _L["frontend.view.edit"] }}
            </el-button>
            <el-popconfirm v-if="isSchemaDeletable(scope.row)" 
              :title="_L['frontend.view.confirmdelete']"
              :confirm-button-text="_L['YES']" :cancel-button-text="_L['NO']" :icon="Delete"
              @confirm="handleDelete(scope.row)">
              <template #reference>
                <el-button type="danger">
                  {{ _L["frontend.view.delete"] }}
                </el-button>
              </template>
            </el-popconfirm>
          </template>
        </el-table-column>
      </el-table>
    </el-main>
    <el-footer>
      <el-button type="danger" @click="clearAllStorageSchemas" style="position: absolute;right: 3rem;">{{
        _L["frontend.view.clearcustomschemas"] }}</el-button>
    </el-footer>

    <!-- namespace editor -->
    <el-drawer v-model="showNamespaceEditor" :title="operation" direction="rtl" size="100%" append-to-body
      destroy-on-close @close="closeNamespaceEditor">
      <el-container v-if="namespaceNode" class="main" style="height: 80vh;">
        <el-main>
          <el-form ref="editorRef" :model="namespaceNode.rawValue!" label-position="left" style="width: 100%; height: 90%;" label-width="300px" >
            <div class="draw-view">
              <schema-view :node="(namespaceNode as StructNode)" :in-form="SchemaNodeFormType.Expand2" text="left" :debug="isDebug"  :header-cell-style="tableHeaderCellStyle"></schema-view>
            </div>
          </el-form>
        </el-main>
        <el-footer style="padding-top: 1rem;">
          <template v-if="namespaceNode?.readonly">
            <el-button v-if="tryitTypes.includes((namespaceNode.rawValue! as any).kind)" type="primary" @click="tryit">{{_L["frontend.view.tryit"] }}</el-button>
            <el-button v-if="hasServer && hasAiChat" type="primary" plain @click="openAiChat">{{ _L["frontend.ai.open"] }}</el-button>
            <el-button @click="showNamespaceEditor = false">{{ _L["frontend.view.close"] }}</el-button>
            <el-button v-if="currRow?.usedBy?.length" @click="showViewRef = true" style="float:right" type="info">{{ _L["frontend.view.viewref"] }}</el-button>
            <el-button type="warning" @click="copySchema">{{ _L["frontend.view.copyschema"] }}</el-button>
          </template>
          <template v-else>
            <el-button type="primary" @click="confirmNameSpace">{{ _L["frontend.view.save"] }}</el-button>
            <el-button v-if="hasServer && hasAiChat" type="primary" plain @click="openAiChat">{{ _L["frontend.ai.open"] }}</el-button>
            <el-button @click="showNamespaceEditor = false">{{ _L["frontend.view.cancel"] }}</el-button>
            <el-tag v-if="isDirty" type="warning" effect="plain" style="margin-left: 1rem;">{{ _L["frontend.ai.dirty"] }}</el-tag>
          </template>
        </el-footer>
      </el-container>
    </el-drawer>

    <!-- AI schema assistant -->
    <el-drawer v-model="showAiChat" :title="_L['frontend.ai.title']" direction="rtl" size="560px" append-to-body>
      <schema-chat-panel :visible="showAiChat" :ai-chat="defaultAIChat" :context-provider="getAiContext"
        :apply-result="applyAiResult" style="height: calc(100vh - 120px);"
        @close="showAiChat = false" />
    </el-drawer>

    <!-- try it -->
    <el-drawer v-model="showtryit"
      :title="_L['frontend.nav.tryit'] + ' - ' + (_L((namespaceNode?.rawValue as any)?.display) || getNodeSchemaName(namespaceNode?.rawValue as NodeSchema))"
      direction="rtl" size="100%" append-to-body destroy-on-close>
      <el-container class="main" style="height: 80vh;">
        <el-main>
          <tryit-view :type="tryittype"></tryit-view>
        </el-main><el-footer style="padding-top: 1rem;"><el-button @click="showtryit = false">{{ _L["frontend.view.close"] }}</el-button></el-footer>
      </el-container>
    </el-drawer>

    <!-- View ref -->
    <el-drawer v-model="showViewRef" :title="_L['frontend.view.viewref']" direction="rtl" size="40%" append-to-body
      destroy-on-close>
      <el-container class="main" style="height: 80vh;">
        <el-main>
          <template v-if="currRow?.usedBy?.length">
            <ul>
              <li v-for="type in currRow?.usedBy" :key="type">
                <schema-view type="system.schema.node.type" :value="type"  readonly text="left"/>
              </li>
            </ul>
          </template>
        </el-main><el-footer style="padding-top: 1rem;"><el-button @click="showViewRef = false">{{ _L["frontend.view.close"] }}</el-button></el-footer>
      </el-container>
    </el-drawer>
  </el-container>
</template>

<script setup lang="ts">
import { reactive, watch, ref, toRaw, nextTick, onUnmounted } from 'vue'
import { _L, SchemaNodeFormType, schemaView, useElTableMemoryFix } from 'schema-node-vue-view'
import { _LS, StructNode, isNull, SchemaLoadState, EnumNode, NodeSchema, getNodeSchemaName, getNodeType, NamespaceType, matchKeyworkInLocaleString, getPropertyValue, Display, StructType, NS_SYSTEM_SCHEMA_NODE, ScalarNode, LocaleString, ReadOnly, getCachedNodeType, saveNodeSchema, INamespaceNodeType, EnumType, getSchemaKindPropertyTypes, SCHEMA_KIND_NODE, getMetaProperty, PropertyValueType, Attach, WhiteList, NS_SYSTEM, deepClone, Entry, EnumProperty, EnumSchema, setPropertyValue, NODE_KIND_NAMESPACE, NODE_KIND_ARRAY, NODE_KIND_BOOL, NODE_KIND_DATE, NODE_KIND_DECIMAL, NODE_KIND_ENUM, NODE_KIND_FUNCTION, NODE_KIND_INT, NODE_KIND_OBJECT, NODE_KIND_STRING, NODE_KIND_STRUCT, SCHEMA_KIND_NODE_ENUM } from 'schema-node-core'
import { ElForm, ElMessage, ElTable } from 'element-plus'
import { clearAllStorageSchemas, removeStorageSchema, saveStorageSchema } from '../schema'
import { getSchemaServerProvider, getSchemaSite } from '../schema/provider/schemaServerProvider'
import tryitView from './tryit.vue'
import schemaChatPanel from './schemaChatPanel.vue'
import { Delete } from '@element-plus/icons-vue'
import { NODE_KIND_EVENT, NODE_KIND_WORKFLOW, SchemaCreate, ensureSchemaApiProtocol, hasSchemaFeature } from 'schema-node-app'
import { logger } from '../utility/logger'
import { subscribeDebugMode } from '../utility/debug'
import { getCandidateSchema } from '../ai/schemaChatApi'
import type { AIChatResult, AIChatTarget } from '../ai/aiChat'
import { defaultAIChat } from '../ai/webApiAIChat'
import { checkCandidate } from '../ai/schemaCandidate'

const schemas = ref<NodeSchema[]>([]);
const tableHeaderCellStyle = {
  backgroundColor: 'var(--app-surface-muted)',
  color: 'var(--app-text)',
  borderColor: 'var(--app-border)'
};
const tableRef = ref<InstanceType<typeof ElTable> | null>(null)
useElTableMemoryFix(tableRef)

const isDebug = ref(false);
const debugHandler = subscribeDebugMode((debug) => {
  isDebug.value = debug
}, true)

onUnmounted(() => {
  debugHandler()
})

const isNewSchema = ref(true);
const hasServer = !!getSchemaSite();

// The AI assistant entry is gated twice: a configured server is an existing condition, and the
// server must also declare the "ai_chat" feature in its protocol response. The check stays
// generic so upcoming features use the same mechanism.
const hasAiChat = ref(hasSchemaFeature("ai_chat"));

const refreshAiChatFeature = async () => {
  if (!hasServer) {
    hasAiChat.value = false;
    return;
  }
  await ensureSchemaApiProtocol();
  hasAiChat.value = hasSchemaFeature("ai_chat");
};

void refreshAiChatFeature();

const schemaTypeOrder: Record<string, number> = {
  [NODE_KIND_NAMESPACE]:1,
  [NODE_KIND_OBJECT]: 2,
  [NODE_KIND_BOOL]: 3,
  [NODE_KIND_INT]: 4,
  [NODE_KIND_DECIMAL]: 5,
  [NODE_KIND_STRING]: 6,
  [NODE_KIND_DATE]: 7,
  [NODE_KIND_ENUM]: 8,
  [NODE_KIND_STRUCT]: 9,
  [NODE_KIND_ARRAY]: 10,
  [NODE_KIND_FUNCTION]: 11,
  [NODE_KIND_EVENT]: 12,
  [NODE_KIND_WORKFLOW]: 13,
};

const tryitTypes = [NODE_KIND_STRUCT, NODE_KIND_ARRAY];

const state = reactive({
  namespace: "",
  type: null,
  keyword: ""
})

if (localStorage["schema_man_search"]) {
  try {
    const search = JSON.parse(localStorage["schema_man_search"])
    if (search && typeof (search) === "object") {
      state.namespace = search.namespace || ""
      state.type = search.type || null
      state.keyword = search.keyword || ""
    }
  }
  catch {
    // pass
  }
}

const reset = () => {
  if (!isNull(state.keyword)) 
    state.keyword = ""
  else if (!isNull(state.type))
    state.type = null
  else
    state.namespace = ""
}

const goback = () => {
  const paths = state.namespace.split(".")
  state.namespace = paths.slice(0, paths.length - 1).join(".")
}

const choose = (schema: NodeSchema) => {
  state.namespace = getNodeSchemaName(schema)
}

const refresh = async () => {
  localStorage["schema_man_search"] = JSON.stringify(state);
  const nodeType = await getNodeType(state.namespace || "");
  if (nodeType instanceof NamespaceType) {
    let temp: NodeSchema[] = Array.from(nodeType.getSubNodeSchemas().filter(p => !p.name.includes("<")));
    if (state.type) temp = temp.filter(p => p.kind === state.type);
    if (state.keyword) temp = temp.filter(p => p.name.match(state.keyword) || matchKeyworkInLocaleString(state.keyword, getPropertyValue(p, Display)));
    temp.sort((a, b) => {
      if (schemaTypeOrder[a.kind] < schemaTypeOrder[b.kind]) return -1;
      if (schemaTypeOrder[a.kind] > schemaTypeOrder[b.kind]) return 1;
      return a.name < b.name ? -1 : 1;
    })
    for (let i = 0; i < temp.length; i++) {
      const schema = temp[i];
      if (schema.kind !== NODE_KIND_NAMESPACE) continue;
      await getNodeType(getNodeSchemaName(schema));
    }
    schemas.value = temp;
    isNewSchema.value = nodeType.name ? nodeType.getPropertyValue(SchemaCreate) !== false : (await getNodeType(NS_SYSTEM))?.getPropertyValue(SchemaCreate) !== false;
  }
  else {
    isNewSchema.value = false
    schemas.value = [];
  }
}

watch(state, refresh, { immediate: true })

const isSchemaUpdatable = (schema: NodeSchema) => ((schema.loadState || 0) & (SchemaLoadState.FrontEnd)) || (!((schema.loadState || 0) & SchemaLoadState.System) || ((schema.loadState || 0) & SchemaLoadState.Service) && schema.kind === NODE_KIND_NAMESPACE) && (schema as any).schemaUpdate !== false; 
const isSchemaDeletable = (schema: NodeSchema) => !((schema.loadState || 0) & SchemaLoadState.System) && !schema.usedBy?.length && !getCachedNodeType(getNodeSchemaName(schema))?.isUsed && (schema as any).schemaDelete !== false;

//#region Schema Edit

const editorRef = ref<InstanceType<typeof ElForm>>()
const showNamespaceEditor = ref(false)
const namespaceNode = ref<StructNode | undefined>(undefined)
const operation = ref("")
const showViewRef = ref(false)
let isNewType = false

const namesapceWatchHandler: Function[] = []

//#region AI assistant

const showAiChat = ref(false)
const isDirty = ref(false)
const isReadonlyEditor = ref(false)

const openAiChat = () => {
  showAiChat.value = true
}

const getAiContext = (): AIChatTarget => {
  const node = namespaceNode.value
  if (!node) return { isNew: true }

  const schema = node.submitValue as NodeSchema | undefined
  return {
    name: schema?.name ? getNodeSchemaName(schema) : undefined,
    schema: schema ? deepClone(schema) : undefined,
    isNew: isNewType,
  }
}

const applyAiResult = async (result: AIChatResult): Promise<{ ok: boolean, error?: string }> => {
  const change = result.change
  const checked = checkCandidate(change)
  if (!checked.ok) return { ok: false, error: checked.error }

  const candidate = result.schema ?? getCandidateSchema(change)
  if (!candidate) return { ok: false, error: _L.value["frontend.view.error"] }

  try {
    const nodeSchemaType = await getNodeType(`${NS_SYSTEM_SCHEMA_NODE}.schema`) as StructType
    if (!nodeSchemaType) throw new Error("The node schema editor type is not available.")

    const wasReadonly = isReadonlyEditor.value

    // Build the new editor node first. If the candidate cannot be loaded, the existing editor
    // content is left untouched and the caller gets the error.
    const node = nodeSchemaType.create(deepClone(candidate)) as StructNode
    if (wasReadonly) node.setPropertyValue(ReadOnly, false)

    // Replace the editor node through the same loader used by the editor, so every field,
    // relation, function and type view is rebuilt instead of assigning a raw JSON object.
    // Wait for the old editor node to be unmounted (nextTick inside closeNamespaceEditor)
    // before assigning the new node; otherwise schema-view keeps its old instance and does not
    // re-render the new fields.
    await closeNamespaceEditor()
    namespaceNode.value = node
    isNewType = change?.operation === 'create'
    isReadonlyEditor.value = false
    showNamespaceEditor.value = true
    await nextTick()

    const displayField = node.getAccessValue("display") as StructNode
    const namespaceField = node.getAccessValue("namespace") as ScalarNode
    const nameField = node.getAccessValue("name") as ScalarNode

    const refreshOperation = () => {
      const display = displayField?.value as LocaleString | undefined
      operation.value = _L.value[isNewType ? "frontend.view.new" : "frontend.view.edit"] + " " + _L.value(display ?? getNodeSchemaName(node.rawValue as NodeSchema) ?? "")
    }
    refreshOperation()
    if (displayField) namesapceWatchHandler.push(displayField.subscribe(refreshOperation))
    if (namespaceField) namesapceWatchHandler.push(namespaceField.subscribe(refreshOperation))
    if (nameField) namesapceWatchHandler.push(nameField.subscribe(refreshOperation))

    // The candidate lives only in the editor memory. The user must still press save.
    isDirty.value = true
    await nextTick()
    showAiChat.value = false
    return { ok: true }
  }
  catch (ex: any) {
    logger.error(ex)
    return { ok: false, error: ex?.message || _L.value["frontend.view.error"] }
  }
}

//#endregion

// create
const handleNew = async (copySchema?: NodeSchema) => {
  isNewType = true
  isReadonlyEditor.value = false
  isDirty.value = false
  localStorage["schema_new_namespace"] = state.namespace

  const nodeSchemaType = await getNodeType(`${NS_SYSTEM_SCHEMA_NODE}.schema`) as StructType;
  namespaceNode.value = nodeSchemaType.create(copySchema ?? { namespace: state.namespace })  as StructNode

  const typeField = namespaceNode.value.getAccessValue("kind") as EnumNode
  const nodeKinds = (await (await getNodeType(`${NS_SYSTEM_SCHEMA_NODE}.kind`) as EnumType).getEnumEntryAccess())[0].children?.map(c => c.value) ?? [];
  const whiteList: string[] = [NODE_KIND_NAMESPACE];
  for (const propCtor of getSchemaKindPropertyTypes(SCHEMA_KIND_NODE)) {
    // pass readonly node schema kind
    const readonly = getMetaProperty(propCtor, ReadOnly);
    if (readonly?.hasValue && readonly.getValue<boolean>()!) continue;

    const valueType = getMetaProperty(propCtor, PropertyValueType);
    if (!valueType?.hasValue) continue;
    const nodeType = await getNodeType(valueType.getValue<string>()!);
    if (! (nodeType instanceof StructType)) continue;

    // attach kind on the struct type is the node schema kind
    const attachKind = nodeType.getProperty(Attach);
    if (!attachKind?.hasValue) continue;
    const kind = attachKind.getValue<string>()?.split(".")[1];
    if (kind && nodeKinds.includes(kind)) 
      whiteList.push(kind);
  }

  // Only addable schema kind
  typeField.setPropertyValue(WhiteList, whiteList);
  showNamespaceEditor.value = true

  const displayField = namespaceNode.value.getAccessValue("display") as StructNode
  const namespaceField = namespaceNode.value.getAccessValue("namespace") as ScalarNode
  const nameField = namespaceNode.value.getAccessValue("name") as ScalarNode

  const refreshOperation = () => {
    operation.value = _L.value["frontend.view.new"] + " " + _L.value(displayField.value as LocaleString ?? getNodeSchemaName(namespaceNode.value?.rawValue as NodeSchema) ?? "")
  }

  namesapceWatchHandler.push(displayField.subscribe(refreshOperation));
  namesapceWatchHandler.push(namespaceField.subscribe(refreshOperation));
  namesapceWatchHandler.push(nameField.subscribe(refreshOperation, true));
}

// update
const currRow = ref<NodeSchema | null>(null)
const handleEdit = async (row: any, readonly?: boolean) => {
  isNewType = false
  isReadonlyEditor.value = !!readonly
  isDirty.value = false
  currRow.value = row
  const schema = (await getNodeType(getNodeSchemaName(row)))?.getNodeSchema();

  const nodeSchemaType = await getNodeType(`${NS_SYSTEM_SCHEMA_NODE}.schema`) as StructType;
  namespaceNode.value = nodeSchemaType.create(schema) as StructNode;
  if (readonly) namespaceNode.value.setPropertyValue(ReadOnly, true);
  showNamespaceEditor.value = true

  const displayField = namespaceNode.value.getAccessValue("display") as StructNode
  const namespaceField = namespaceNode.value.getAccessValue("namespace") as ScalarNode
  const nameField = namespaceNode.value.getAccessValue("name") as ScalarNode

  const refreshOperation = () => {
    operation.value = _L.value[readonly ? "frontend.view.view" : "frontend.view.edit"] + " " + _L.value(displayField.value as LocaleString ?? getNodeSchemaName(namespaceNode.value?.rawValue as NodeSchema) ?? "")
  }
  
  if (readonly) {
    refreshOperation()
  }
  else {
    namesapceWatchHandler.push(displayField.subscribe(refreshOperation));
    namesapceWatchHandler.push(namespaceField.subscribe(refreshOperation, true));
    namesapceWatchHandler.push(nameField.subscribe(refreshOperation, true));
  }
}

// delete
const handleDelete = async (row: any) => {
  const name =getNodeSchemaName(row)
  const nodeType = await getNodeType(name);

  if (nodeType?.isUsed || (nodeType?.loadState ?? 0) & SchemaLoadState.System) {
    ElMessage.error(_L.value["frontend.view.cantdelschema"])
    return
  }
  if ((row.loadState || 0) & SchemaLoadState.Service) {
    const provider = getSchemaServerProvider()
    if (provider) {
      try {
        const res = await provider.deleteSchema(name)
        if (!res) {
          ElMessage.error(_L.value["frontend.view.error"])
          return
        }
      }
      catch (ex: any) {
        if (ex && ex.status === 403) {
          ElMessage.error(_L.value["frontend.view.nopermission"])
          return
        }
        ElMessage.error(_L.value["frontend.view.error"])
        console.error(ex)
        return
      }
    }
  }
  removeStorageSchema(name);
  (nodeType?.namespace as INamespaceNodeType)?.removeSubNodeSchema(row.name);
  return refresh();
}

// save
const confirmNameSpace = async () => {
  try
  {
    const res = await editorRef.value!.validate();
    if (!res) {
      ElMessage.error(_L.value["frontend.view.error"])
      return
    }
  }
  catch (ex: any) {
    ElMessage.error(_L.value["frontend.view.error"])
    return
  }
  
  const node = toRaw(namespaceNode.value!)
  if (!node.isValid) {
    for(const n of node.getErrorNodes())
      logger.error(n)
    ElMessage.error(_L.value["frontend.view.error"])
    return
  }

  const data = node.submitValue as NodeSchema;
  const schema = getCachedNodeType(getNodeSchemaName(data))

  if (isNewType && (schema || await getNodeType(getNodeSchemaName(data)))) {
    ElMessage.error(_L.value["frontend.view.schemanameexists"])
    return
  }

  if (!schema || ((schema.loadState ?? 0) & SchemaLoadState.Service)) {
    const provider = getSchemaServerProvider()
    if (provider) {
      try {
        const res = await provider.saveSchema(data)
        if (!res) {
          ElMessage.error(_L.value["frontend.view.error"])
          return
        }
        data.loadState = (data.loadState ?? 0) | SchemaLoadState.Service

        const namespace = (await getNodeType(data.namespace ?? '')) as INamespaceNodeType
        namespace?.saveSubNodeSchema(data)
        await getNodeType(getNodeSchemaName(data), undefined, undefined, true);

        closeNamespaceEditor()
        showNamespaceEditor.value = false
        return refresh()
      }
      catch (ex: any) {
        if (ex && ex.status === 403) {
          ElMessage.error(_L.value["frontend.view.nopermission"])
          return
        }
        ElMessage.error(_L.value["frontend.view.error"])
        console.error(ex)
        return
      }
    }
  }

  data.loadState = (data.loadState ?? 0) | SchemaLoadState.FrontEnd;

  if (data.kind === NODE_KIND_ENUM) {
    const exist = await getNodeType(getNodeSchemaName(data))
    if (exist) {
      const schema = exist.getNodeSchema()
      const existSchema = getPropertyValue<EnumSchema>(schema, EnumProperty)
      const enumSchema = getPropertyValue<EnumSchema>(data, EnumProperty) 
      enumSchema?.values?.forEach(item => {
        const e = existSchema?.values?.find(x => x.value == item.value)
        item.children = deepClone(e?.children ?? [])
        item.hasChildren = e?.hasChildren ?? false
      })
      setPropertyValue(data, EnumProperty, enumSchema)
    }
  }
  console.log(data);

  const namespace = (await getNodeType(data.namespace ?? '')) as INamespaceNodeType
  namespace?.saveSubNodeSchema(data)
  saveNodeSchema(data, SchemaLoadState.FrontEnd)

  saveStorageSchema(data)
  closeNamespaceEditor()
  showNamespaceEditor.value = false
  return refresh()
}

// close
const closeNamespaceEditor = async () => {
  namesapceWatchHandler.forEach(watcher => watcher())
  namesapceWatchHandler.splice(0, namesapceWatchHandler.length)
  const node = namespaceNode.value
  namespaceNode.value = undefined
  currRow.value = null
  await nextTick()
  try {
    node?.dispose()
  } catch {
    // pass
  }
  isReadonlyEditor.value = false
  isDirty.value = false
}

//#endregion

//#region Try it

const showtryit = ref(false)
const tryittype = ref("")

const tryit = () => {
  tryittype.value = getNodeSchemaName(namespaceNode.value?.rawValue as NodeSchema ?? {}) || ""
  showtryit.value = true
}

//#endregion

//#region Copy Schema

const copySchema = async () => {
  const schema = deepClone(namespaceNode.value?.submitValue as NodeSchema);
  if (!schema) return;

  closeNamespaceEditor();
  showNamespaceEditor.value = false;
  await new Promise(resolve => setTimeout(resolve, 50)); // wait drawer close animation

  schema.name = "";
  localStorage["schema_new_namespace"] = state.namespace;

  await handleNew(schema);
}

//#endregion

//#region Download

const downloading = ref(false)
let selections: string[] = []

const startDownload = () => {
  selections = []
  downloading.value = true
}

const handleSelection = (val: any[]) => {
  selections = val.map(getNodeSchemaName)
}

const download = async () => {
  if (!selections.length) return
  const name = selections.length > 1 ? "schema.json" : `${selections[0]}.json`
  const schemas = []
  
  for(const selection of selections) {
    const nodeType = await getNodeType(selection);
    if (nodeType) {
      const schema = nodeType.getNodeSchema();
      if (nodeType instanceof EnumType) {
        const enumSchema = getPropertyValue(schema, EnumProperty) as EnumSchema;
        await fillEnumValues(nodeType, enumSchema.values ?? []);
        setPropertyValue(schema, EnumProperty, enumSchema);
      }
      schemas.push(schema);
    }
  }
  const content = JSON.stringify(schemas, null, 2)

  // download
  const blob = new Blob([content], { type: 'application/octet-stream' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)

  downloading.value = false
}

const uploadSchema = (file: File) => {
  file.text().then(async (text) => {
    const data = JSON.parse(text)
    if (Array.isArray(data)) {
      const provider = getSchemaServerProvider()
      if (provider){
        try {
          for(const schema of data) {
            const res = await provider.saveSchema(schema)
            if (!res) {
              ElMessage.error(_L.value["frontend.view.error"])
              return
            }
            
            const namespace = (await getNodeType(schema.namespace ?? '')) as INamespaceNodeType;
            namespace?.saveSubNodeSchema(schema);
            await getNodeType(getNodeSchemaName(schema), undefined, undefined, true);
          }

          return refresh()
        }
        catch (ex: any) {
          if (ex && ex.status === 403) {
            ElMessage.error(_L.value["frontend.view.nopermission"])
            return
          }
          ElMessage.error(_L.value["frontend.view.error"])
          console.error(ex)
          return
        }
      }

      for(const schema of data) {
        saveNodeSchema(schema,  SchemaLoadState.FrontEnd);
        const namespace = (await getNodeType(schema.namespace ?? '')) as INamespaceNodeType;
        namespace?.saveSubNodeSchema(schema);
        saveStorageSchema(schema);
      }
      return refresh()
    }
  })
  return false
}

const fillEnumValues = async (enumType: EnumType, entries: Entry<string>[]) => {
  for(const entry of entries) {
    if (entry.hasChildren && !entry.children?.length) {
      const access = await enumType.getEnumEntryAccess(entry.value);
      const children = access.length ? access[access.length - 1].children : [];
      if (children?.length) {
        entry.children = children;
        await fillEnumValues(enumType, children);
      }
    }
  }
}

//#endregion

</script>

<style lang="css">
body {
  color: var(--app-text);
}

.main-panel {
  padding: 1rem;
  border-radius: 8px;
  overflow: hidden;
  background-color: var(--app-surface);
  color: var(--app-text);
}

.el-form-item .el-form-item {
  margin-bottom: 18px;
}

</style>