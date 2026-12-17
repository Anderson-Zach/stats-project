<script setup lang="ts">
  import { ref, onMounted, onUnmounted } from "vue";
  import { Application, Graphics } from "pixi.js";
  import { SimulationChart, type HistoryPoint } from "./history-tracker";
  import { useBalls } from "./composables/useBall";
  import { STOP_WALL } from "./constants";
  const chartCanvas = ref<HTMLCanvasElement | null>(null);
  const simContainer = ref<HTMLDivElement | null>(null);
  const stats = ref<HistoryPoint>({ susceptible: 0, infected: 0, recovered: 0, commad: 0 });

  const { spawnBalls, updateBalls, getStats, resetBalls } = useBalls();

  let app: Application | null = null;
  let simulationChart: SimulationChart | null = null;

  let timePassed = ref(0);
  const selectedAlert = ref(1);

  function handleReset() {
    if (!app || !chartCanvas.value) return;
    timePassed.value = 0;
    chartCanvas.value.width = 260;
    chartCanvas.value.height = 45;
    simulationChart = new SimulationChart(chartCanvas.value);
    resetBalls(app, selectedAlert.value);
  }
  onMounted(async () => {
    if (!chartCanvas.value || !simContainer.value) return;

    app = new Application();
    await app.init({
      background: "#1099bb",
      width: 900,
      height: 600,
      antialias: true,
    });

    simContainer.value.appendChild(app.canvas);
    let rect = new Graphics().rect(STOP_WALL, 0, 2, app.screen.height).fill(0x000000);
    app.stage.addChild(rect);
    simulationChart = new SimulationChart(chartCanvas.value);
    spawnBalls(app, selectedAlert.value);

    let frameCount = 0;
    app.ticker.add((time) => {
      if (!app) return;
      timePassed.value += time.deltaMS;
      updateBalls(time, app);

      if (frameCount % 2 === 0) {
        const currentStats = getStats();
        simulationChart?.addPoint(currentStats);
        stats.value = currentStats;
      }
      frameCount++;
    });
  });

  onUnmounted(() => {
    if (app) {
      app.destroy(true, { children: true, texture: true });
      app = null;
    }
  });
</script>

<template>
  <div class="container-fluid py-3">
    <h1 class="mb-4"><i>Turbo Turbo Nasty Sometimes Coma Sometimes Not</i> Simulation</h1>

    <div class="d-flex flex-column flex-lg-row align-items-start gap-4">
      <!-- Left Column: Stats & Chart -->
      <div class="d-flex flex-column gap-3" style="min-width: 260px; max-width: 325px;">
        <div class="card p-3 shadow-sm">
          <div class="d-flex flex-column gap-1">
            <span style="color: green"
              ><strong>Healthy:</strong>
              {{
                stats.susceptible + ": " + Math.floor((stats.susceptible / 300) * 100) + "%"
              }}</span
            >
            <span style="color: red"
              ><strong>Sick:</strong>
              {{ stats.infected + ": " + Math.floor((stats.infected / 300) * 100) + "%" }}</span
            >
            <span style="color: blue"
              ><strong>Quarantined/Cured:</strong>
              {{ stats.recovered + ": " + Math.floor((stats.recovered / 300) * 100) + "%" }}</span
            >
            <span style="color: gray"
              ><strong>Indefinite Coma:</strong>
              {{ stats.commad + ": " + Math.floor((stats.commad / 300) * 100) + "%" }}</span
            >
            <hr class="my-2" />
            <span><strong>Hours Passed:</strong> {{ Math.floor(timePassed / 500) }}</span>
          </div>
        </div>
        <canvas ref="chartCanvas" width="260" height="45" class="border rounded"></canvas>
        <button class="btn btn-outline-primary" @click="handleReset()">Reset Simulation</button>
        <select v-model="selectedAlert" class="form-select" aria-label="Default select example">
          <option value="1">TTNSCSNVNYA - (k = 4, θ = 2)</option>
          <option value="2">TSIENOIIS Alerts - (k = 5, θ = 4)</option>
        </select>
        <div>The time from getting sick, to going into quarantine is a gamma distrubtuion.<br><br>
          The time from getting sick to going into a indefinite coma is a logistic distrubution.
        </div>
      </div>

      <div ref="simContainer" class="border rounded overflow-hidden"></div>
    </div>
  </div>
</template>
