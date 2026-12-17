import { Application, Graphics, Rectangle } from "pixi.js";
import { Ball, Status } from "../ball";
import {RADIUS, INFECTION_CHANCE, BALL_COUNT, BASE_RADIUS, STOP_WALL} from "../constants";


export function useBalls() {
  const balls: Ball[] = [];


  //Rectanlge wall
  

  function spawnBalls(app: Application) {
    let rect = new Graphics().rect(STOP_WALL,0,2,app.screen.height).fill(0x000000);
    app.stage.addChild(rect);
    // Create shared texture once
    const gfx = new Graphics().circle(0, 0, BASE_RADIUS).fill(0xffffff);
    const sharedBallTexture = app.renderer.generateTexture(gfx);
    gfx.destroy();

    for (let i = 0; i < BALL_COUNT; i++) {
      const x = RADIUS + Math.random() * (STOP_WALL - RADIUS * 2);
      const y = RADIUS + Math.random() * (app.screen.height - RADIUS * 2);
      const rndA = Math.random() * Math.PI * 2;
      const vx = 1.2 * Math.cos(rndA);
      const vy = 1.2 * Math.sin(rndA);

      const newBall =
        i <= 3
          ? new Ball(sharedBallTexture, RADIUS, x, y, vx, vy, Status.INFECTED)
          : new Ball(sharedBallTexture, RADIUS, x, y, vx, vy);

      balls.push(newBall);
      app.stage.addChild(newBall);
    }
  }

  function findCollision() {
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      for (let q = i + 1; q < balls.length; q++) {
        const b = balls[q];

        // Check collision and find distance
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius;
        const distSq = dx * dx + dy * dy;

        if (distSq >= minDist * minDist || distSq === 0) {
          continue;
        }

        const distance = Math.sqrt(distSq);

        // Normal vectors
        const nX = dx / distance;
        const nY = dy / distance;

        // Tangent vectors
        const tX = -nY;
        const tY = nX;

        // Positional correction
        const overlap = minDist - distance;
        const totalMass = a.mass + b.mass;

        a.x -= nX * overlap * (b.mass / totalMass);
        a.y -= nY * overlap * (b.mass / totalMass);

        b.x += nX * overlap * (a.mass / totalMass);
        b.y += nY * overlap * (a.mass / totalMass);

        // Scalar projections
        const velANormal = a.velocity.x * nX + a.velocity.y * nY;
        const velATangent = a.velocity.x * tX + a.velocity.y * tY;

        const velBNormal = b.velocity.x * nX + b.velocity.y * nY;
        const velBTangent = b.velocity.x * tX + b.velocity.y * tY;

        // Skip if balls are already separating
        if (velBNormal - velANormal > 0) {
          continue;
        }

        // Velocity resolution (elastic collision)
        const e = 1;
        const originalTotalEnergy = a.mass * velANormal + b.mass * velBNormal;

        const newVelANormal =
          (originalTotalEnergy + b.mass * e * (velBNormal - velANormal)) / totalMass;
        const newVelBNormal =
          (originalTotalEnergy + a.mass * e * (velANormal - velBNormal)) / totalMass;

        // Convert back to global velocities
        a.velocity.x = newVelANormal * nX + velATangent * tX;
        a.velocity.y = newVelANormal * nY + velATangent * tY;

        b.velocity.x = newVelBNormal * nX + velBTangent * tX;
        b.velocity.y = newVelBNormal * nY + velBTangent * tY;

        a.processInfection(b, INFECTION_CHANCE);
        b.processInfection(a, INFECTION_CHANCE);
      }
    }
  }

  function updateBalls(time: any, app: Application) {
    const boundsRect = app.screen;
    boundsRect.width = STOP_WALL;
    for (const ball of balls) {
      ball.update(time, boundsRect);
    }
    findCollision();
  }

  function getStats() {
    let susceptible = 0;
    let infected = 0;
    let recovered = 0;

    for (const ball of balls) {
      if (ball.status === Status.SUSCEPTIBLE) susceptible++;
      else if (ball.status === Status.INFECTED) infected++;
      else if (ball.status === Status.CURED) recovered++;
    }

    return { susceptible, infected, recovered };
  }

  return {
    balls,
    spawnBalls,
    updateBalls,
    getStats,
  };
}
