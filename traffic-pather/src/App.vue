<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from 'vue';
import HeaderBar from './components/HeaderBar.vue';
import MetricsPanel from './components/MetricsPanel.vue';
import NetworkCanvas from './components/NetworkCanvas.vue';
import { ALGORITHM_ORDER } from './engine/algorithms';
import {
  createInitialWorld,
  getActiveAlgorithmIds,
  startSimulationRun,
  stepSimulation,
  triggerManualCheckpointSurge,
} from './engine/simulator';
import type { AlgorithmId, NodeClickMode, RunMode } from './types/routing';

const world = reactive(createInitialWorld());
const nodeClickMode = ref<NodeClickMode>('destination');

let rafId: number | null = null;
let lastFrameTime = 0;

const activeIds = computed(() => getActiveAlgorithmIds(world));

const hasStarted = computed(() =>
  activeIds.value.some((id) => world.algorithms[id].status !== 'Ready')
);

const allArrived = computed(
  () =>
    activeIds.value.length > 0 &&
    activeIds.value.every((id) => world.algorithms[id].status === 'Arrived')
);

function stopLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function tick(now: number) {
  if (!world.isPlaying) {
    stopLoop();
    return;
  }
  const dt = lastFrameTime ? (now - lastFrameTime) / 1000 : 0.016;
  lastFrameTime = now;

  const done = stepSimulation(world, dt);
  if (done) {
    stopLoop();
    return;
  }
  rafId = requestAnimationFrame(tick);
}

function startLoop() {
  stopLoop();
  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(tick);
}

function handleTogglePlay() {
  if (world.isPlaying) {
    world.isPlaying = false;
    stopLoop();
    return;
  }

  if (!hasStarted.value || allArrived.value) {
    resetWorldState(false);
    startSimulationRun(world);
    startLoop();
    return;
  }

  world.isPlaying = true;
  startLoop();
}

function resetWorldState(clearManualRandom = false) {
  stopLoop();
  const fresh = createInitialWorld({
    seed: clearManualRandom ? 2119 : world.seed,
    randomizedTraffic: clearManualRandom ? false : world.randomizedTraffic,
    startId: world.startId,
    goalId: world.goalId,
    runMode: world.runMode,
    selectedAlgorithm: world.selectedAlgorithm,
    speedMultiplier: world.speedMultiplier,
  });
  Object.assign(world, fresh);
}

function handleReset() {
  resetWorldState(true);
}

function handleRandomizeTraffic() {
  stopLoop();
  const nextSeed = Math.floor(1000 + Math.random() * 9000);
  const fresh = createInitialWorld({
    seed: nextSeed,
    randomizedTraffic: true,
    startId: world.startId,
    goalId: world.goalId,
    runMode: world.runMode,
    selectedAlgorithm: world.selectedAlgorithm,
    speedMultiplier: world.speedMultiplier,
  });
  Object.assign(world, fresh);
}

function handleTriggerSurge() {
  triggerManualCheckpointSurge(world);
}

function handleSelectNode(nodeId: string) {
  if (nodeClickMode.value === 'start') {
    if (nodeId === world.goalId) {
      world.goalId = world.startId;
    }
    world.startId = nodeId;
  } else {
    if (nodeId === world.startId) {
      world.startId = world.goalId;
    }
    world.goalId = nodeId;
  }
  resetWorldState(false);
}

function handleRunModeChange(mode: RunMode) {
  world.runMode = mode;
  resetWorldState(false);
}

function handleSelectedAlgorithmChange(id: AlgorithmId) {
  world.selectedAlgorithm = id;
  if (world.runMode === 'single') {
    resetWorldState(false);
  }
}

function handleSpeedChange(val: number) {
  world.speedMultiplier = val;
}

onBeforeUnmount(() => {
  stopLoop();
});

void ALGORITHM_ORDER;
</script>

<template>
  <main class="app-shell">
    <HeaderBar
      :is-playing="world.isPlaying"
      :has-started="hasStarted"
      :all-arrived="allArrived"
      :speed-multiplier="world.speedMultiplier"
      :sim-clock-minutes="world.simClockMinutes"
      :randomized-traffic="world.randomizedTraffic"
      :seed="world.seed"
      :run-mode="world.runMode"
      :selected-algorithm="world.selectedAlgorithm"
      @toggle-play="handleTogglePlay"
      @trigger-surge="handleTriggerSurge"
      @randomize-traffic="handleRandomizeTraffic"
      @reset="handleReset"
      @update:speed-multiplier="handleSpeedChange"
      @update:run-mode="handleRunModeChange"
      @update:selected-algorithm="handleSelectedAlgorithmChange"
    />

    <div class="workspace-grid">
      <aside class="info-sidebar">
        <MetricsPanel
          :algorithms="world.algorithms"
          :run-mode="world.runMode"
          :selected-algorithm="world.selectedAlgorithm"
          :telemetry-log="world.telemetryLog"
        />
      </aside>

      <div class="map-stage">
        <NetworkCanvas
          :nodes="world.nodes"
          :edges="world.edges"
          :start-id="world.startId"
          :goal-id="world.goalId"
          :run-mode="world.runMode"
          :selected-algorithm="world.selectedAlgorithm"
          :algorithms="world.algorithms"
          :node-click-mode="nodeClickMode"
          :sim-clock-minutes="world.simClockMinutes"
          :telemetry-log="world.telemetryLog"
          @select-node="handleSelectNode"
          @update:node-click-mode="nodeClickMode = $event"
        />
      </div>
    </div>
  </main>
</template>

<style scoped>
.workspace-grid {
  display: grid;
  grid-template-columns: minmax(340px, 400px) minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}

.info-sidebar,
.map-stage {
  min-width: 0;
}

@media (max-width: 1024px) {
  .workspace-grid {
    grid-template-columns: 1fr;
  }

  .map-stage {
    order: -1;
  }
}
</style>
