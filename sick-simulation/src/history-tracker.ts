export interface HistoryPoint {
  susceptible: number; // light blue / white
  infected: number;    // brown / red
  recovered: number;   // purple
}

export class SimulationChart {
  private ctx: CanvasRenderingContext2D;
  private history: HistoryPoint[] = [];
  private height: number;
  private width: number;

  constructor(private canvas: HTMLCanvasElement) {
    this.height = canvas.height;
    this.width = canvas.width
    this.ctx = canvas.getContext("2d")!;
  }

  addPoint(point: HistoryPoint) {
    this.history.push(point);
    this.draw();
  }

  draw() {
    this.ctx.beginPath();
    this.ctx.moveTo(0,0);
    this.ctx.lineTo(0,10);
    this.ctx.strokeStyle = "green";
    this.ctx.lineWidth = 4;
    this.ctx.stroke();

  }
}
