<script setup lang="ts">
  import { ref, onMounted, onUnmounted } from "vue";
  import { Application } from "pixi.js";
  import { SimulationChart, type HistoryPoint } from "./history-tracker";
  import { useBalls } from "./composables/useBall";


  const chartCanvas = ref<HTMLCanvasElement | null>(null);
  const simContainer = ref<HTMLDivElement | null>(null);
  const stats = ref<HistoryPoint>({ susceptible: 0, infected: 0, recovered: 0 });

  const { spawnBalls, updateBalls, getStats } = useBalls();

  let app: Application | null = null;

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

    const simulationChart = new SimulationChart(chartCanvas.value);
    spawnBalls(app);

    let frameCount = 0;

    app.ticker.add((time) => {
      if (!app) return;

      updateBalls(time, app);

      if (frameCount % 1 === 0) {
        const currentStats = getStats();
        simulationChart.addPoint(currentStats);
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
  <div class="simulation-wrapper">
    <div class="stats">
      <span>Healthy: {{ stats.susceptible }}</span>
      <span>Sick: {{ stats.infected }}</span>
      <span>Recovered: {{ stats.recovered }}</span>
    </div>
    <canvas ref="chartCanvas" width="260" height="45"></canvas>
    <div ref="simContainer"></div>
  </div>
</template>
