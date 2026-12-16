import { Sprite, Texture, Point, Rectangle } from "pixi.js";

export class Ball extends Sprite {
  public radius: number;
  public velocity: Point;
  public mass: number;
  private color: number;
  constructor(
    texture: Texture,
    radius: number,
    color: number = 0xffffff,
    x: number = 50,
    y: number = 50,
    vx: number = 3,
    vy: number = 3,
  ) {
    // Pass the loaded texture to the parent Sprite constructor
    super(texture);

    this.radius = radius;
    this.width = radius * 2;
    this.height = radius * 2;
    this.velocity = new Point(vx, vy);
    this.mass = 1;

    // Configure built-in Sprite properties
    this.color = color;
    this.anchor.set(0.5);
    this.tint = color;
    this.position.set(x, y);
  }

  update(deltaTime: number, bounds: Rectangle) {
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
}
