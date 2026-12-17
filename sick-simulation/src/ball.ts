import { Sprite, Texture, Point, Rectangle, STATE_BITS, Ticker } from "pixi.js";

export const Status = {
  SUSCEPTIBLE: 0x00b000,
  INFECTED: 0xff0000,
  QUARATINED: 0x0000ff,
  CURED: 3,
  COMMAD: 0xaaaaaa
};

export type Status = (typeof Status)[keyof typeof Status];

export class Ball extends Sprite {
  public radius: number;
  public velocity: Point;
  public mass: number;
  private color: number;
  public status: Status;
  private timeToQuarantine: number;
  private timeToComa: number;
  private stateTimerMs: number;

  constructor(
    texture: Texture,
    radius: number,
    x: number = 50,
    y: number = 50,
    vx: number = 3,
    vy: number = 3,
    healthStatus: Status = Status.SUSCEPTIBLE,
    type: number = 1,
    color: number = 0xffffff,
  ) {
    // Pass the loaded texture to the parent Sprite constructor
    super(texture);
    this.mass = 1;
    this.radius = radius;
    this.width = this.radius * 2;
    this.height = this.radius * 2;
    this.velocity = new Point(vx, vy);
    this.mass = 1;
    this.status = healthStatus;

    // Configure built-in Sprite properties
    this.color = this.status;
    this.anchor.set(0.5);
    this.tint = this.status;
    this.position.set(x, y);
    this.stateTimerMs = 0;
    this.timeToQuarantine = 0;
    let k = type == 2 ? 5 : 4;
    let theta = type == 2 ? 4 : 2;
   
    for (let i = 0; i < k; i++) {
      this.timeToQuarantine += -theta * Math.log(1 - Math.random());
    }

    this.timeToComa = this.rollTimeToComa();
  }

  private rollTimeToComa(): number {
    let u = Math.random();
    while (u === 0 || u === 1) {
      u = Math.random();
    }

    // Inverse logistic formula: t = (ln(u / (1 - u)) + 4.650) / 0.324
    // (Swap 4.650 and 0.324 with 3.0 and 0.20 if using true simulation parameters)
    const t = (Math.log(u / (1 - u)) + 4.65) / 0.324;

    return Math.max(0, t);
  }

  update(time: Ticker, bounds: Rectangle) {
    let deltaTime = time.deltaTime;
    if (this.status === Status.INFECTED) {
      this.stateTimerMs += time.deltaMS;

      if (this.stateTimerMs >= this.timeToQuarantine * 1000) {
        this.status = Status.QUARATINED;
        this.color = Status.QUARATINED;
      }
      if(this.stateTimerMs >= this.timeToComa * 1000){
        this.status = Status.COMMAD;
        this.color = Status.COMMAD;
      }
    }
    if (this.tint !== this.color) {
      this.tint = this.color;
    }
    this.x += this.velocity.x * deltaTime;
    this.y += this.velocity.y * deltaTime;

    if (this.x - this.radius <= 0) {
      this.x = this.radius;
      this.velocity.x *= -1;
    } else if (this.x + this.radius >= bounds.width) {
      this.x = bounds.width - this.radius;
      this.velocity.x *= -1;
    }

    // Top & Bottom walls
    if (this.y - this.radius <= 0) {
      this.y = this.radius;
      this.velocity.y *= -1;
    } else if (this.y + this.radius >= bounds.height) {
      this.y = bounds.height - this.radius;
      this.velocity.y *= -1;
    }
  }

  processInfection(otherBall: Ball, infectionChance: number) {
    if (otherBall.status == Status.INFECTED && this.status == Status.SUSCEPTIBLE) {
      if (Math.random() < infectionChance) {
        this.status = Status.INFECTED;
        this.color = Status.INFECTED;
        this.stateTimerMs = 0;
      }
    }
  }
}
