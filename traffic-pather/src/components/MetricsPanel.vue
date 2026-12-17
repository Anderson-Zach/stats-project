<script setup lang="ts">
import { computed, ref } from 'vue';
import { ALGORITHM_METADATA, ALGORITHM_ORDER } from '../engine/algorithms';
import type { AlgorithmId, AlgorithmRunState, RunMode, TelemetryLogEntry } from '../types/routing';

const props = defineProps<{
  algorithms: Record<AlgorithmId, AlgorithmRunState>;
  runMode: RunMode;
  selectedAlgorithm: AlgorithmId;
  telemetryLog: TelemetryLogEntry[];
}>();

const showAbout = ref(false);

const somspfTime = computed(() => props.algorithms.SOMSPF.simulatedMinutes);
const somspfActive = computed(
  () => props.algorithms.SOMSPF.status === 'En Route' || props.algorithms.SOMSPF.status === 'Arrived'
);

const chartMaxMinutes = computed(() => {
  const times = ALGORITHM_ORDER.map((id) => props.algorithms[id].simulatedMinutes);
  return Math.max(56, ...times.map((t) => t * 1.08));
});

const thresholdMinutes = computed(() => {
  if (!somspfActive.value || somspfTime.value <= 5) return null;
  return somspfTime.value - 5;
});

const thresholdLeftPct = computed(() => {
  if (thresholdMinutes.value === null) return null;
  return Math.min(100, Math.max(0, (thresholdMinutes.value / chartMaxMinutes.value) * 100));
});

function getBarWidthPct(minutes: number): number {
  if (minutes <= 0) return 0;
  return Math.min(100, (minutes / chartMaxMinutes.value) * 100);
}

function formatPrimaryMinutes(state: AlgorithmRunState): string {
  if (state.status === 'Ready' && state.simulatedMinutes === 0) {
    return '--.-';
  }
  return state.simulatedMinutes.toFixed(1);
}

function getDeltaFromSomspf(id: AlgorithmId): {
  label: string;
  tone: 'neutral' | 'good' | 'warn';
} {
  if (id === 'SOMSPF') {
    return { label: 'baseline', tone: 'neutral' };
  }
  const st = props.algorithms[id];
  const som = props.algorithms.SOMSPF;
  if (st.status === 'Ready' || st.status === 'Searching' || som.simulatedMinutes <= 0) {
    return { label: '—', tone: 'neutral' };
  }
  if (st.status === 'Arrived' && som.status === 'Arrived') {
    const saved = som.simulatedMinutes - st.simulatedMinutes;
    if (saved >= 5) {
      return { label: `-${saved.toFixed(1)}m pass`, tone: 'good' };
    }
    if (saved >= 0) {
      return { label: `-${saved.toFixed(1)}m (<5m)`, tone: 'warn' };
    }
    return { label: `+${Math.abs(saved).toFixed(1)}m`, tone: 'warn' };
  }
  const liveDiff = som.simulatedMinutes - st.simulatedMinutes;
  if (st.status === 'Arrived' && som.status === 'En Route') {
    return {
      label: `-${liveDiff.toFixed(1)}m+`,
      tone: liveDiff >= 5 ? 'good' : 'neutral',
    };
  }
  return { label: 'en route', tone: 'neutral' };
}

function isAlgorithmDimmed(id: AlgorithmId): boolean {
  return props.runMode === 'single' && props.selectedAlgorithm !== id;
}

function getStatusColor(status: AlgorithmRunState['status']): string {
  switch (status) {
    case 'Searching':
      return '#fbbf24';
    case 'En Route':
      return '#94a3b8';
    case 'Arrived':
      return '#34d399';
    default:
      return '#64748b';
  }
}

function getEventTagColor(entry: TelemetryLogEntry): string {
  if (entry.algorithmId) {
    return ALGORITHM_METADATA[entry.algorithmId].color;
  }
  if (entry.type === 'surge-active') return '#f87171';
  if (entry.type === 'surge-warn') return '#fbbf24';
  return '#64748b';
}

function getEventTagLabel(entry: TelemetryLogEntry): string {
  if (entry.algorithmId) return entry.algorithmId;
  if (entry.type === 'surge-active') return 'SURGE';
  if (entry.type === 'surge-warn') return 'WARN';
  return 'GRID';
}
</script>

<template>
  <section class="metrics-section" aria-label="Live Algorithm Telemetry">
    <!-- Flat 3-Column Horizontal Comparison Strip -->
    <div class="strip-wrap">
      <div class="algo-strip">
        <div
          v-for="id in ALGORITHM_ORDER"
          :key="id"
          class="algo-col"
          :class="{ dimmed: isAlgorithmDimmed(id) }"
          :title="`${ALGORITHM_METADATA[id].fullName} — ${ALGORITHM_METADATA[id].shortSummary}`"
        >
          <div class="col-head">
            <div class="col-id">
              <span
                class="color-sq"
                :style="{ backgroundColor: ALGORITHM_METADATA[id].color }"
              />
              <span class="acronym mono">{{ ALGORITHM_METADATA[id].acronym }}</span>
              <span class="hover-tip" role="tooltip">
                <strong>{{ ALGORITHM_METADATA[id].fullName }}</strong>
                <span>{{ ALGORITHM_METADATA[id].shortSummary }}</span>
              </span>
            </div>
            <span
              class="status-text mono"
              :style="{ color: getStatusColor(algorithms[id].status) }"
            >
              {{ algorithms[id].status }}
            </span>
          </div>

          <div class="primary-metric mono">
            {{ formatPrimaryMinutes(algorithms[id]) }} <span class="unit">min</span>
          </div>

          <div class="secondary-meta mono">
            {{ algorithms[id].reroutes }} reroutes · {{ algorithms[id].evaluations }} evals · {{ algorithms[id].computeTimeMs.toFixed(2) }} ms
          </div>
        </div>
      </div>

      <div class="strip-footer">
        <button
          type="button"
          class="about-toggle"
          :aria-expanded="showAbout"
          @click="showAbout = !showAbout"
        >
          {{ showAbout ? 'Hide Algorithm Details' : 'About Algorithms' }}
        </button>

        <div v-if="showAbout" class="about-grid">
          <div v-for="id in ALGORITHM_ORDER" :key="`about-${id}`" class="about-item">
            <div class="about-head">
              <span class="color-sq" :style="{ backgroundColor: ALGORITHM_METADATA[id].color }" />
              <strong class="mono">{{ ALGORITHM_METADATA[id].acronym }}</strong>
              <span class="about-full">{{ ALGORITHM_METADATA[id].fullName }}</span>
            </div>
            <p class="about-desc">{{ ALGORITHM_METADATA[id].shortSummary }}</p>
          </div>
        </div>
      </div>
    </div>

    <!-- Bottom Section: Directly on Dark Surface with Thin Hairline Dividers -->
    <div class="bottom-section">
      <div class="threshold-pane">
        <div class="pane-head">
          <span class="pane-title">5-MIN IMPROVEMENT THRESHOLD VS SOMSPF</span>
          <span v-if="thresholdMinutes !== null" class="threshold-readout mono">
            TARGET ≤ {{ thresholdMinutes.toFixed(1) }} min
          </span>
        </div>

        <div class="bars-area">
          <div
            v-if="thresholdLeftPct !== null"
            class="threshold-line"
            :style="{ left: `calc(96px + (100% - 238px) * ${(thresholdLeftPct / 100).toFixed(4)})` }"
            title="SOMSPF - 5.0 min practical threshold"
          >
            <span class="threshold-tag mono">-5m</span>
          </div>

          <div v-for="id in ALGORITHM_ORDER" :key="`bar-${id}`" class="bar-row">
            <div class="bar-label mono">
              <span
                class="color-sq"
                :style="{ backgroundColor: ALGORITHM_METADATA[id].color }"
              />
              <span>{{ id }}</span>
            </div>

            <div class="bar-track">
              <div
                class="bar-fill"
                :style="{
                  width: `${getBarWidthPct(algorithms[id].simulatedMinutes)}%`,
                  backgroundColor: ALGORITHM_METADATA[id].color,
                }"
              />
            </div>

            <div class="bar-readout mono">
              <span class="bar-min">
                {{ algorithms[id].status === 'Ready' && algorithms[id].simulatedMinutes === 0 ? '--.-' : algorithms[id].simulatedMinutes.toFixed(1) }}m
              </span>
              <span class="delta-text" :class="getDeltaFromSomspf(id).tone">
                {{ getDeltaFromSomspf(id).label }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div class="events-pane">
        <div class="pane-head">
          <span class="pane-title">EVENT LOG</span>
          <span v-if="telemetryLog.length > 0" class="log-count mono">
            {{ telemetryLog.length }} events
          </span>
        </div>

        <ul v-if="telemetryLog.length > 0" class="event-list">
          <li v-for="entry in telemetryLog.slice(0, 6)" :key="entry.id" class="event-item">
            <span class="event-time mono">T+{{ entry.simMinute.toFixed(1) }}m</span>
            <span
              class="event-tag mono"
              :style="{ color: getEventTagColor(entry) }"
            >
              {{ getEventTagLabel(entry) }}
            </span>
            <span class="event-msg">{{ entry.message }}</span>
          </li>
        </ul>
        <p v-else class="empty-log">
          Awaiting simulation telemetry. Start a run or trigger a surge to record corridor events.
        </p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.metrics-section {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.strip-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.algo-strip {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  background: var(--bg-surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.algo-col {
  position: relative;
  padding: 12px 16px;
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: opacity 0.16s ease;
}

.algo-col:last-child {
  border-right: none;
}

.algo-col.dimmed {
  opacity: 0.35;
}

.col-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.col-id {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  cursor: default;
}

.color-sq {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  flex-shrink: 0;
  display: inline-block;
}

.acronym {
  font-size: 0.84rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: var(--text-bright);
}

.hover-tip {
  display: none;
  position: absolute;
  left: 0;
  bottom: calc(100% + 8px);
  z-index: 20;
  width: 260px;
  padding: 8px 10px;
  background: #0b1220;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  font-size: 0.74rem;
  line-height: 1.35;
  color: var(--text-muted);
  pointer-events: none;
  flex-direction: column;
  gap: 3px;
}

.hover-tip strong {
  color: var(--text-bright);
  font-weight: 600;
}

.algo-col:hover .hover-tip {
  display: flex;
}

.status-text {
  font-size: 0.73rem;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.primary-metric {
  font-size: 1.65rem;
  font-weight: 700;
  line-height: 1.15;
  color: var(--text-bright);
  letter-spacing: -0.02em;
}

.primary-metric .unit {
  font-size: 0.82rem;
  font-weight: 500;
  color: var(--text-soft);
}

.secondary-meta {
  font-size: 0.73rem;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.strip-footer {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}

.about-toggle {
  background: transparent;
  border: none;
  padding: 2px 0;
  font-size: 0.72rem;
  color: var(--text-soft);
  cursor: pointer;
  transition: color 0.12s ease;
}

.about-toggle:hover {
  color: var(--text-muted);
}

.about-grid {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-surface);
}

.about-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.about-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.75rem;
  color: var(--text-bright);
}

.about-full {
  color: var(--text-muted);
  font-size: 0.72rem;
}

.about-desc {
  margin: 0;
  font-size: 0.73rem;
  color: var(--text-soft);
}

/* Bottom Section directly on dark surface with thin dividers */
.bottom-section {
  display: grid;
  grid-template-columns: 1.35fr 1fr;
  border-top: 1px solid var(--border);
  padding-top: 12px;
}

.threshold-pane {
  padding-right: 18px;
  border-right: 1px solid var(--border);
}

.events-pane {
  padding-left: 18px;
}

.pane-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 12px;
}

.pane-title {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.07em;
  color: var(--text-soft);
}

.threshold-readout {
  font-size: 0.72rem;
  color: var(--somspf);
}

.log-count {
  font-size: 0.71rem;
  color: var(--text-soft);
}

.bars-area {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 10px;
}

.threshold-line {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 0;
  border-left: 1px dashed var(--somspf);
  z-index: 2;
  pointer-events: none;
  opacity: 0.85;
}

.threshold-tag {
  position: absolute;
  top: -8px;
  left: -10px;
  font-size: 0.66rem;
  font-weight: 700;
  color: var(--somspf);
  background: var(--bg-app);
  padding: 0 2px;
}

.bar-row {
  display: grid;
  grid-template-columns: 88px 1fr 132px;
  align-items: center;
  gap: 8px;
}

.bar-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--text-main);
}

.bar-track {
  height: 12px;
  background: var(--bg-surface);
  border: 1px solid var(--border);
  border-radius: 2px;
  overflow: hidden;
}

.bar-fill {
  height: 100%;
  border-radius: 1px;
  transition: width 0.12s linear;
}

.bar-readout {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  font-size: 0.75rem;
}

.bar-min {
  color: var(--text-bright);
  font-weight: 600;
  min-width: 42px;
  text-align: right;
}

.delta-text {
  min-width: 78px;
  text-align: right;
  font-size: 0.71rem;
}

.delta-text.neutral {
  color: var(--text-soft);
}

.delta-text.good {
  color: var(--atsfyyfd);
}

.delta-text.warn {
  color: var(--danger);
}

.event-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.event-item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 0.75rem;
  padding: 5px 0;
  border-bottom: 1px solid var(--border);
}

.event-item:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.event-time {
  color: var(--text-soft);
  font-size: 0.71rem;
  flex-shrink: 0;
  min-width: 48px;
}

.event-tag {
  font-size: 0.71rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  flex-shrink: 0;
  min-width: 62px;
}

.event-msg {
  color: var(--text-muted);
}

.empty-log {
  margin: 4px 0 0;
  font-size: 0.76rem;
  color: var(--text-soft);
}

@media (max-width: 960px) {
  .algo-strip,
  .about-grid {
    grid-template-columns: 1fr;
  }
  .algo-col {
    border-right: none;
    border-bottom: 1px solid var(--border);
  }
  .algo-col:last-child {
    border-bottom: none;
  }
  .bottom-section {
    grid-template-columns: 1fr;
    gap: 16px;
  }
  .threshold-pane {
    padding-right: 0;
    padding-bottom: 14px;
    border-right: none;
    border-bottom: 1px solid var(--border);
  }
  .events-pane {
    padding-left: 0;
  }
}

@media (max-width: 560px) {
  .bar-row {
    grid-template-columns: 76px 1fr 112px;
  }
  .threshold-line {
    display: none;
  }
}
</style>
