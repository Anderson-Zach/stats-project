import { Sprite, Texture, Point, Rectangle, STATE_BITS, Ticker } from "pixi.js";

export const Status = {
  SUSCEPTIBLE: 0xffffff,
  INFECTED: 0xff0000,
  QUARATINED: 2,
  CURED: 3,
};

export type Status = (typeof Status)[keyof typeof Status];

export class Ball extends Sprite {
  public radius: number;
  public velocity: Point;
  public mass: number;
  private color: number;
  public status: Status;
  private sickTime: number;
  private stateTimerMs: number;

  constructor(
    texture: Texture,
    radius: number,
    x: number = 50,
    y: number = 50,
    vx: number = 3,
    vy: number = 3,
    healthStatus: Status = Status.SUSCEPTIBLE,
    color: number = 0xffffff,
  ) {
    // Pass the loaded texture to the parent Sprite constructor
    super(texture);

    this.radius = radius;
    this.width = radius * 2;
    this.height = radius * 2;
    this.velocity = new Point(vx, vy);
    this.mass = 1;
    this.status = healthStatus;

    // Configure built-in Sprite properties
    this.color = this.status;
    this.anchor.set(0.5);
    this.tint = this.status;
    this.position.set(x, y);
    this.stateTimerMs = 0;
    this.sickTime = 5000;
  }

  update(time: Ticker, bounds: Rectangle) {
    let deltaTime = time.deltaTime;
    if (this.status === Status.INFECTED) {
      this.stateTimerMs += time.deltaMS;

      if (this.stateTimerMs >= this.sickTime) {
        this.status = Status.CURED;
        this.color = Status.CURED;
        this.stateTimerMs = 0;
      }
    }
    if (this.tint !== this.color) {
      this.tint = this.color;
    }
    this.x += this.velocity.x * deltaTime;
    this.y += this.velocity.y * deltaTime;

    if (this.status == Status.CURED) {
      this.x = 750;
      if (this.x - this.radius <= bounds.width) {
        this.x =bounds.width + this.radius;
        this.velocity.x *= -1;
      } else if (this.x + this.radius >= bounds.width + 100) {
        this.x = bounds.width + 100 - this.radius;
        this.velocity.x *= -1;
      }
    } else {
      if (this.x - this.radius <= 0) {
        this.x = this.radius;
        this.velocity.x *= -1;
      } else if (this.x + this.radius >= bounds.width) {
        this.x = bounds.width - this.radius;
        this.velocity.x *= -1;
      }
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
