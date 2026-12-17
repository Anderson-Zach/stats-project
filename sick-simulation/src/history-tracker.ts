export interface HistoryPoint {
  susceptible: number; // light blue / white
  infected: number; // brown / red
  recovered: number; // purple
  commad: number;
}

export class SimulationChart {
  private ctx: CanvasRenderingContext2D;
  private history: HistoryPoint[] = [];
  private height: number;
  private width: number;

  constructor(private canvas: HTMLCanvasElement) {
    const dpr = window.devicePixelRatio || 1;
    this.height = canvas.height;
    this.width = canvas.width;
    canvas.width = this.width * dpr;
    canvas.height = this.height * dpr;
    this.ctx = canvas.getContext("2d")!;
    this.ctx.scale(dpr, dpr);
  }

  addPoint(point: HistoryPoint) {
    this.history.push(point);
    this.draw();
  }

  draw() {
    this.ctx.clearRect(0, 0, this.width, this.height);
    let heightPoint = this.height / 300;
    for (let i = 0; i < this.history.length; i++) {
      let histStat = this.history[i];
      let x = 0.25 * i;
      let sliceW = 0.5;

      this.ctx.fillStyle = "green";
      this.ctx.fillRect(x, 0, sliceW, heightPoint * histStat.susceptible);

      this.ctx.fillStyle = "blue";
      this.ctx.fillRect(
        x,
        heightPoint * histStat.susceptible,
        sliceW,
        heightPoint * histStat.recovered,
      );

      this.ctx.fillStyle = "grey";
      this.ctx.fillRect(
        x,
        heightPoint * (histStat.susceptible + histStat.recovered),
        sliceW,
        heightPoint * histStat.commad,
      );

      this.ctx.fillStyle = "red";
      this.ctx.fillRect(
        x,
        heightPoint * (histStat.susceptible + histStat.recovered + histStat.commad),
        sliceW,
        heightPoint * histStat.infected,
      );
    }
  }
}
