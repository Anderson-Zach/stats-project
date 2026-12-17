<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { getActualEdgeTraversalMinutes } from '../engine/algorithms';
import { PixiMapRenderer } from '../engine/pixiMapRenderer';
import type {
  AlgorithmId,
  AlgorithmRunState,
  NodeClickMode,
  RoadEdge,
  RunMode,
  SectorNode,
  TelemetryLogEntry,
} from '../types/routing';

const props = defineProps<{
  nodes: SectorNode[];
  edges: RoadEdge[];
  startId: string;
  goalId: string;
  runMode: RunMode;
  selectedAlgorithm: AlgorithmId;
  algorithms: Record<AlgorithmId, AlgorithmRunState>;
  nodeClickMode: NodeClickMode;
  simClockMinutes: number;
  telemetryLog: TelemetryLogEntry[];
}>();

const emit = defineEmits<{
  (e: 'select-node', nodeId: string): void;
  (e: 'update:nodeClickMode', mode: NodeClickMode): void;
}>();

const stageHost = ref<HTMLElement | null>(null);
const hoveredNodeId = ref<string | null>(null);
const hoveredEdgeId = ref<string | null>(null);

let renderer: PixiMapRenderer | null = null;

const nodeMap = computed(() => {
  const map = new Map<string, SectorNode>();
  for (const n of props.nodes) {
    map.set(n.id, n);
  }
  return map;
});

const hoveredNode = computed(() =>
  hoveredNodeId.value ? nodeMap.value.get(hoveredNodeId.value) ?? null : null
);

const hoveredEdge = computed(() =>
  hoveredEdgeId.value ? props.edges.find((e) => e.id === hoveredEdgeId.value) ?? null : null
);

function getSnapshot() {
  return {
    nodes: props.nodes,
    edges: props.edges,
    startId: props.startId,
    goalId: props.goalId,
    runMode: props.runMode,
    selectedAlgorithm: props.selectedAlgorithm,
    algorithms: props.algorithms,
  };
}

onMounted(async () => {
  if (!stageHost.value) return;
  renderer = new PixiMapRenderer(stageHost.value, {
    onSelectNode: (id) => emit('select-node', id),
    onHoverNode: (id) => {
      hoveredNodeId.value = id;
    },
    onHoverEdge: (id) => {
      hoveredEdgeId.value = id;
    },
  });
  await renderer.init(getSnapshot());
});

watch(
  () => [
    props.startId,
    props.goalId,
    props.runMode,
    props.selectedAlgorithm,
    props.simClockMinutes,
    props.edges,
    props.algorithms,
  ],
  () => {
    renderer?.updateState(getSnapshot());
  },
  { deep: true }
);

onBeforeUnmount(() => {
  renderer?.destroy();
  renderer = null;
});
</script>

<template>
  <section class="canvas-section" aria-label="Sector Road Network Map">
    <div class="canvas-frame">
      <div
        ref="stageHost"
        class="pixi-stage"
        role="img"
        aria-label="Interactive RHONA-2119 PixiJS road network graph"
      />

      <div class="canvas-footer">
        <div class="inspector">
          <template v-if="hoveredNode">
            <span class="insp-key mono">NODE</span>
            <strong>{{ hoveredNode.label }}</strong>
            <span class="muted">({{ hoveredNode.sector }})</span>
            <span class="muted">— Click to set {{ nodeClickMode === 'start' ? 'Start' : 'Destination' }}</span>
          </template>
          <template v-else-if="hoveredEdge">
            <span class="insp-key mono">EDGE</span>
            <strong class="mono">{{ hoveredEdge.from }} ↔ {{ hoveredEdge.to }}</strong>
            <span class="muted">
              Base <span class="mono">{{ hoveredEdge.baseMinutes.toFixed(1) }}m</span> ·
              Live <span class="mono">{{ getActualEdgeTraversalMinutes(hoveredEdge).toFixed(1) }}m</span> ·
              {{ hoveredEdge.surgePhase.toUpperCase() }}
            </span>
          </template>
          <template v-else-if="telemetryLog.length > 0">
            <span class="insp-key mono">TELEMETRY</span>
            <span class="mono log-time">T+{{ telemetryLog[0].simMinute.toFixed(1) }}m</span>
            <span class="muted">{{ telemetryLog[0].message }}</span>
          </template>
          <template v-else>
            <span class="insp-key mono">ROUTE</span>
            <span>{{ nodeMap.get(startId)?.label }}</span>
            <span class="muted">→</span>
            <span>{{ nodeMap.get(goalId)?.label }}</span>
          </template>
        </div>

        <div class="corridor-key" aria-label="Corridor Legend">
          <span class="key-item"><i class="k-clear" /> Clear</span>
          <span class="key-item"><i class="k-forming" /> Forming</span>
          <span class="key-item"><i class="k-active" /> Active Surge</span>
        </div>
      </div>
    </div>

    <div class="canvas-subhint">
      <span>Click any node to set</span>
      <button
        type="button"
        class="hint-toggle"
        :class="{ active: nodeClickMode === 'start' }"
        @click="emit('update:nodeClickMode', 'start')"
      >
        Start
      </button>
      <span class="sep">/</span>
      <button
        type="button"
        class="hint-toggle"
        :class="{ active: nodeClickMode === 'destination' }"
        @click="emit('update:nodeClickMode', 'destination')"
      >
        Destination
      </button>
    </div>
  </section>
</template>

<style scoped>
.canvas-section {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.canvas-frame {
  background: #0b1220;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.pixi-stage {
  width: 100%;
  aspect-ratio: 1000 / 545;
  background: #0b1220;
  user-select: none;
  overflow: hidden;
}

.canvas-footer {
  background: var(--bg-surface);
  border-top: 1px solid var(--border);
  padding: 6px 12px;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px 14px;
  font-size: 0.77rem;
  color: var(--text-main);
}

.inspector {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
}

.insp-key {
  font-size: 0.69rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: var(--text-soft);
}

.log-time {
  color: var(--atsfyyfd);
}

.muted {
  color: var(--text-muted);
}

.corridor-key {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 0.72rem;
  color: var(--text-soft);
}

.key-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.key-item i {
  width: 10px;
  height: 2px;
  display: inline-block;
}

.k-clear {
  background: #475569;
}

.k-forming {
  background: #fbbf24;
}

.k-active {
  background: #ef4444;
}

.canvas-subhint {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.74rem;
  color: var(--text-soft);
  padding-left: 2px;
}

.hint-toggle {
  background: transparent;
  border: none;
  padding: 1px 4px;
  border-radius: 2px;
  color: var(--text-soft);
  cursor: pointer;
  font-size: 0.74rem;
  text-decoration: underline;
  text-decoration-color: transparent;
  transition: color 0.12s ease;
}

.hint-toggle:hover {
  color: var(--text-muted);
}

.hint-toggle.active {
  color: var(--text-main);
  font-weight: 600;
  text-decoration-color: var(--border-strong);
}

.sep {
  color: var(--border-strong);
}
</style>
