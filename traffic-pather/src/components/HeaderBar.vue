<script setup lang="ts">
import { ALGORITHM_METADATA, ALGORITHM_ORDER } from '../engine/algorithms';
import type { AlgorithmId, RunMode } from '../types/routing';

defineProps<{
  isPlaying: boolean;
  hasStarted: boolean;
  allArrived: boolean;
  speedMultiplier: number;
  simClockMinutes: number;
  randomizedTraffic: boolean;
  seed: number;
  runMode: RunMode;
  selectedAlgorithm: AlgorithmId;
}>();

const emit = defineEmits<{
  (e: 'toggle-play'): void;
  (e: 'trigger-surge'): void;
  (e: 'randomize-traffic'): void;
  (e: 'reset'): void;
  (e: 'update:speedMultiplier', value: number): void;
  (e: 'update:runMode', mode: RunMode): void;
  (e: 'update:selectedAlgorithm', id: AlgorithmId): void;
}>();

function onSpeedInput(event: Event) {
  const target = event.target as HTMLInputElement;
  emit('update:speedMultiplier', parseFloat(target.value));
}
</script>

<template>
  <header class="topbar" aria-label="Simulation Controls and Mode">
    <div class="topbar-left">
      <div class="brand">
        <svg class="brand-icon" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <path d="M10 2v16M2 10h16" stroke-linecap="round" />
          <circle cx="10" cy="10" r="7.5" opacity="0.4" />
        </svg>
        <span class="title">RHONA-2119</span>
      </div>

      <span class="v-sep" aria-hidden="true" />

      <div class="actions" role="group" aria-label="Simulation Actions">
        <button type="button" class="flat-btn flat-btn-play" @click="emit('toggle-play')">
          <span class="btn-glyph" aria-hidden="true">{{ isPlaying ? '❚❚' : '▶' }}</span>
          <span v-if="isPlaying">Pause</span>
          <span v-else-if="allArrived">Replay</span>
          <span v-else-if="hasStarted">Resume</span>
          <span v-else>Play</span>
        </button>

        <button type="button" class="flat-btn flat-btn-surge" @click="emit('trigger-surge')">
          Trigger Surge
        </button>

        <button type="button" class="flat-btn" @click="emit('randomize-traffic')">
          Randomize<span v-if="randomizedTraffic" class="mono seed-num"> #{{ seed }}</span>
        </button>

        <button type="button" class="flat-btn" @click="emit('reset')">
          Reset
        </button>
      </div>
    </div>

    <div class="topbar-right">
      <label class="speed-ctrl" title="Playback Speed">
        <input
          type="range"
          min="0.25"
          max="4"
          step="0.25"
          :value="speedMultiplier"
          @input="onSpeedInput"
        />
        <span class="mono speed-val">{{ speedMultiplier.toFixed(2) }}x</span>
      </label>

      <div class="clock mono" title="Simulated Transit Clock">
        <span class="clock-dot" :class="{ running: isPlaying }" />
        <span>T+{{ simClockMinutes.toFixed(1) }}m</span>
      </div>

      <span class="v-sep" aria-hidden="true" />

      <div class="mode-group" role="group" aria-label="Comparison Mode">
        <button
          type="button"
          class="mode-btn"
          :class="{ active: runMode === 'simultaneous' }"
          @click="emit('update:runMode', 'simultaneous')"
        >
          All 3
        </button>
        <button
          type="button"
          class="mode-btn"
          :class="{ active: runMode === 'single' }"
          @click="emit('update:runMode', 'single')"
        >
          Single
        </button>
      </div>

      <div v-if="runMode === 'single'" class="algo-group" role="group" aria-label="Select Algorithm">
        <button
          v-for="id in ALGORITHM_ORDER"
          :key="id"
          type="button"
          class="algo-btn mono"
          :class="{ active: selectedAlgorithm === id }"
          :style="{ '--algo-color': ALGORITHM_METADATA[id].color }"
          @click="emit('update:selectedAlgorithm', id)"
        >
          <span class="sq" :style="{ backgroundColor: ALGORITHM_METADATA[id].color }" />
          {{ id }}
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 46px;
  padding: 6px 12px;
  background: var(--bg-surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.topbar-left,
.topbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.brand {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-shrink: 0;
}

.brand-icon {
  color: var(--atsfyyfd);
  flex-shrink: 0;
}

.title {
  font-size: 0.86rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--text-bright);
  white-space: nowrap;
}

.v-sep {
  width: 1px;
  height: 18px;
  background: var(--border);
  flex-shrink: 0;
}

.actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.flat-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 9px;
  background: transparent;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  color: var(--text-main);
  font-size: 0.77rem;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}

.flat-btn:hover {
  background: var(--bg-elevated);
  border-color: var(--text-soft);
}

.flat-btn-play {
  border-color: rgba(16, 185, 129, 0.55);
  color: #34d399;
}

.flat-btn-play:hover {
  background: rgba(16, 185, 129, 0.1);
  border-color: #34d399;
}

.flat-btn-surge {
  border-color: rgba(248, 113, 113, 0.4);
  color: #fca5a5;
}

.flat-btn-surge:hover {
  background: rgba(239, 68, 68, 0.1);
  border-color: #f87171;
}

.btn-glyph {
  font-size: 0.68rem;
  line-height: 1;
}

.seed-num {
  color: var(--text-muted);
  font-size: 0.72rem;
}

.speed-ctrl {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}

.speed-ctrl input[type='range'] {
  width: 68px;
  accent-color: #64748b;
  cursor: pointer;
  margin: 0;
}

.speed-val {
  font-size: 0.74rem;
  color: var(--text-muted);
  min-width: 38px;
}

.clock {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.76rem;
  color: var(--text-main);
  padding: 0 4px;
  white-space: nowrap;
}

.clock-dot {
  width: 6px;
  height: 6px;
  border-radius: 2px;
  background: var(--text-soft);
}

.clock-dot.running {
  background: var(--atsfyyfd);
}

.mode-group,
.algo-group {
  display: inline-flex;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  overflow: hidden;
}

.mode-btn,
.algo-btn {
  height: 26px;
  padding: 0 9px;
  background: transparent;
  border: none;
  border-right: 1px solid var(--border);
  color: var(--text-muted);
  font-size: 0.74rem;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}

.mode-btn:last-child,
.algo-btn:last-child {
  border-right: none;
}

.mode-btn:hover,
.algo-btn:hover {
  color: var(--text-main);
  background: var(--bg-elevated);
}

.mode-btn.active {
  background: var(--bg-elevated);
  color: var(--text-bright);
  font-weight: 600;
}

.algo-btn.active {
  background: var(--bg-elevated);
  color: var(--algo-color);
  font-weight: 600;
}

.sq {
  width: 7px;
  height: 7px;
  border-radius: 2px;
  display: inline-block;
}

@media (max-width: 1080px) {
  .topbar {
    flex-wrap: wrap;
    height: auto;
  }
}

@media (max-width: 680px) {
  .topbar-left,
  .topbar-right {
    flex-wrap: wrap;
  }
  .v-sep {
    display: none;
  }
}
</style>
