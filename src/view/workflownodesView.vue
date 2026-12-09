<template>
    <el-container>
        <el-button v-if="!state.readonly && !state.length" @click="addWorkflowNode()">
            +
        </el-button>
        <svg v-else :style="{ width: state.svgWidth, height: state.svgHeight, display: 'block', 'margin-left': 'auto', 'margin-right': 'auto' }"
            xmlns="http://www.w3.org/2000/svg" version="1.1">
            <g v-for="(level, levelIndex) in displayLevels" :key="`level-${levelIndex}`">
                <g v-for="node in level" :key="node.guid">
                    <rect :x="node.x" :y="node.y" :width="node.width + 14" height="40" rx="10" ry="10" fill="#f0f8ff"
                        stroke="#4682b4" stroke-width="2" />

                    <!-- Node text -->
                    <text :x="node.x + (node.width) / 2" :y="node.y + 25" font-family="Arial, sans-serif" font-size="14"
                        fill="#000000" text-anchor="middle" @click="openWorkflowNode(node as any)"
                        class="workflow-node">
                        {{ node.display || "Anonymous" }}
                    </text>
                    <text v-if="!state.readonly" :x="node.x + node.width + 4" :y="node.y + 25"
                        font-family="Arial, sans-serif" font-size="24" fill="#ff0000" text-anchor="middle"
                        class="workflow-node" @click="addWorkflowNode(node as any)">
                        +
                    </text>

                    <!-- Connections -->
                    <line v-for="child in node.children" :key="`line-${node.guid}-${child.guid}`"
                        :x1="node.x + (node.width + 20) / 2" :y1="node.y + 40" :x2="child.x + (child.width + 20) / 2"
                        :y2="child.y" stroke="#4682b4" stroke-width="2"></line>
                </g>
            </g>
        </svg>
        <el-drawer v-model="showWorkflowNode" :title="workflowNodeDisplay" direction="rtl" size="80%" append-to-body
            @close="closeWorkflowNode">
            <el-container class="main" style="height: 80vh;">
                <el-main>
                    <schema-view v-if="workflowNode" :key="workflowNode.guid" :node="workflowNode.node as any"
                        :in-form="SchemaNodeFormType.ExpandAll" :text="plainText" v-bind="$attrs"></schema-view>
                </el-main>
                <el-footer>
                    <el-popconfirm v-if="!workflowNode?.children?.length && !state.readonly"
                        :title="_L['frontend.view.confirmdelete']" :confirm-button-text="_L['YES']"
                        :cancel-button-text="_L['NO']" :icon="Delete" @confirm="deleteNode" style="float:right;">
                        <template #reference>
                            <el-button type="danger">
                                {{ _L["frontend.view.delete"] }}
                            </el-button>
                        </template>
                    </el-popconfirm>
                </el-footer>
            </el-container>
        </el-drawer>
    </el-container>
</template>

<script lang="ts" setup>
import { WorkflowNodeType, WorkflowNode } from 'schema-node-app'
import { Delete } from '@element-plus/icons-vue'
import { ArrayNode, getNodeType, LocaleString, ReadOnly, StructNode } from 'schema-node-core'
import { _L, SchemaNodeFormType, schemaView, subscribeAncestorProperty } from 'schema-node-vue-view'
import { onMounted, onUnmounted, reactive, ref, toRaw } from 'vue'

const MIN_SVG_WIDTH = 800
const BASE_HEIGHT = 15
const H_SPACING = 20
const V_SPACING = 200
const WORD_WIDTH = 16
const MIN_WORD_WIDTH = 60

//const hexagonPoints = `60,0 120,24 120,48 60,72 0,48 0,24`
//const diamondPoints = `60,0 120,24 60,48 0,24`

const props = defineProps<{ node: ArrayNode, plainText?: any, inForm?: any }>()
const arrayNode = toRaw(props.node)
const state = reactive({
    readonly: false,
    length: 0,
    svgWidth: MIN_SVG_WIDTH,
    svgHeight: BASE_HEIGHT,
})

interface IWorkflowNode {
    guid: string,
    kind: string | undefined,
    type: 'start' | 'end' | undefined,
    name: string,
    index: number,
    display: string,
    children: IWorkflowNode[],
    parents: IWorkflowNode[],
    node: WorkflowNode,
    previous: string[],
    depth: number, // for layout
    x: number,
    y: number,
    width: number,
}
const displayLevels = ref<IWorkflowNode[][]>([])
let payloadTypes: { name: string, display?: LocaleString, type: string }[] = []

const getTextWidth = (text: string) => {
    text ??= ""
    const length = text.length
    const nonWrodLength = text.replace(/\w+/g, "").length
    return Math.max(MIN_WORD_WIDTH, Math.floor(nonWrodLength * WORD_WIDTH + (length - nonWrodLength) * WORD_WIDTH / 2))
}

// Workflow -> SVG nodes
const refreshWorkflows = async () => {
    const payloads: { name: string, display?: LocaleString, type: string }[] = []
    const nodes: IWorkflowNode[] = []
    const allNodes: IWorkflowNode[] = []
    let maxDepth: number = 0

    const getParent = (nodes: IWorkflowNode[], name: string): IWorkflowNode | undefined => {
        for (const n of nodes) {
            if (n.name === name) return n
            const p = getParent(n.children, name)
            if (p) return p
        }
        return undefined
    }

    state.length = arrayNode.length;
    
    for (let i = 0; i < arrayNode.length; i++) {
        const n = arrayNode.at(i) as WorkflowNode
        const { name, type, display, previous, payload } = n.rawValue as any
        const workflowType = type ? await getNodeType(type) as WorkflowNodeType : undefined

        const wfNode: IWorkflowNode = {
            guid: n.id,
            index: i,
            kind: workflowType?.workflowKind,
            type: previous && Array.isArray(previous) && previous.length ? 'end' : 'start',
            name: name || '',
            display: _L.value(display?.key ? display : name) || name,
            node: n,
            children: [],
            parents: [],
            previous: previous && Array.isArray(previous) ? previous : [],
            depth: 0, x: 0, y: 0,
            width: 0
        }
        wfNode.width = getTextWidth(wfNode.display)

        if (name && payload) payloads.push({ name, type: payload, display })

        if (previous && Array.isArray(previous) && previous.length) {
            let parentWidths = 0
            let hasParent = false
            previous.forEach((p: string) => {
                const parentNode = getParent(nodes, p)
                if (parentNode) {
                    hasParent = true
                    if (parentNode.type === 'end')
                        parentNode.type = undefined
                    wfNode.depth = Math.max(parentNode.depth + 1, wfNode.depth)
                    parentNode.children.push(wfNode)
                    wfNode.parents.push(parentNode)
                    if (parentNode.previous.length <= 1)
                        parentWidths += parentNode.width
                }
            })
            if (!hasParent) {
                nodes.push(wfNode)
            }
            // adjust width for parent nodes
            wfNode.width = Math.max(wfNode.width, parentWidths + (previous.length - 1) * H_SPACING)
        }
        else {
            nodes.push(wfNode)
        }
        allNodes.push(wfNode)
        maxDepth = Math.max(wfNode.depth, maxDepth)
    }

    // build display levels by real depth
    const levels: IWorkflowNode[][] = []
    for (let d = 0; d <= maxDepth; d++)
        levels.push(allNodes.filter(n => n.depth === d).sort((a, b) => a.index - b.index))

    // the row is determined by the real depth of each node
    state.svgHeight = BASE_HEIGHT + (maxDepth + 1) * V_SPACING
    levels.forEach((levelNodes, d) => levelNodes.forEach(n => n.y = BASE_HEIGHT + d * V_SPACING))

    // calc the x, top-down:
    // - a node with a single upstream is aligned with that upstream
    // - a node with multiple upstreams is centered over their span
    // overlapping siblings are separated by the collision pass below
    let rootX = 0
    levels[0].forEach(n => {
        n.x = rootX
        rootX += n.width + H_SPACING
    })

    for (let d = 1; d <= maxDepth; d++) {
        const levelNodes = levels[d]

        levelNodes.forEach(n => {
            if (n.parents.length === 1)
                n.x = n.parents[0].x + (n.parents[0].width - n.width) / 2
            else if (n.parents.length > 1) {
                const begin = Math.min(...n.parents.map(p => p.x))
                const end = Math.max(...n.parents.map(p => p.x + p.width))
                n.x = begin + (end - begin) / 2 - n.width / 2
            }
            else
                n.x = 0
        })

        // avoid overlapping inside the same level
        levelNodes.sort((a, b) => a.x - b.x)
        for (let i = 1; i < levelNodes.length; i++) {
            const minX = levelNodes[i - 1].x + levelNodes[i - 1].width + H_SPACING
            if (levelNodes[i].x < minX)
                levelNodes[i].x = minX
        }
    }

    // recenter the whole graph and widen the svg if the layout overflows
    let minX = Number.POSITIVE_INFINITY
    let maxX = Number.NEGATIVE_INFINITY
    levels.forEach(levelNodes => levelNodes.forEach(n => {
        minX = Math.min(minX, n.x)
        maxX = Math.max(maxX, n.x + n.width)
    }))
    const contentWidth = maxX - minX
    state.svgWidth = Math.max(MIN_SVG_WIDTH, contentWidth + 2 * H_SPACING)
    const shiftX = (state.svgWidth - contentWidth) / 2 - minX
    if (shiftX)
        levels.forEach(levelNodes => levelNodes.forEach(n => n.x += shiftX))

    displayLevels.value = levels
    payloadTypes = payloads
}

// workflow node drawer
const showWorkflowNode = ref(false)
const workflowNodeDisplay = ref("")
const workflowNode = ref<IWorkflowNode | null>(null)

const openWorkflowNode = async (node: IWorkflowNode) => {
    workflowNode.value = node
    showWorkflowNode.value = true
}

const closeWorkflowNode = () => {
    workflowNode.value = null
    showWorkflowNode.value = false
    refreshWorkflows()
}

const addWorkflowNode = async (parentNode: IWorkflowNode | undefined) => {
    if (state.readonly) return

    if (!parentNode) {
        // add initial node
        const newNode = arrayNode.addRow() as StructNode
        newNode.value = {
            name: `start`
        }
        await refreshWorkflows()
        return
    }

    const index = arrayNode.indexOf(parentNode.node)
    const newNode = arrayNode.addRow() as StructNode
    newNode.value = {
        name: `${parentNode.name}_child${parentNode.children.length + 1}`,
        previous: [parentNode.name],
    }
    await refreshWorkflows()

    const addedNode = displayLevels.value.flat().find(n => n.guid === newNode.id)
    if (addedNode)
        await openWorkflowNode(addedNode as any)
}

const deleteNode = () => {
    const node = toRaw(workflowNode.value?.node)
    if (!node) return

    const index = arrayNode.indexOf(node as WorkflowNode)
    if (index < 0) return

    showWorkflowNode.value = false
    arrayNode.delRows(index)
    closeWorkflowNode()
    refreshWorkflows()
}

let stateHandler: Function | undefined =  subscribeAncestorProperty(arrayNode, ReadOnly, (values: boolean[]) => state.readonly = values.some(v => v), true)

onMounted(refreshWorkflows)

onUnmounted(() => {
    if (stateHandler) stateHandler()
    stateHandler = undefined
})
</script>

<style scoped>
.workflow-svg {
    background: #fafafa;
}

.workflow-node {
    cursor: pointer;
}

.node-text {
    font-size: 12px;
    fill: #303133;
    pointer-events: none;
}
</style>
