import { Application, Graphics, Texture } from "pixi.js";
import { Ball, Status } from "../ball";
import { RADIUS, INFECTION_CHANCE, BALL_COUNT, BASE_RADIUS, STOP_WALL } from "../constants";

export function useBalls() {
  const balls: Ball[] = [];
  const quarantinedBalls: Ball[] = [];
  let sharedBallTexture: Texture | null = null;
  //Rectanlge wall

  function ensureTexture(app: Application) {
    if (!sharedBallTexture) {
      const gfx = new Graphics().circle(0, 0, BASE_RADIUS).fill(0xffffff);
      sharedBallTexture = app.renderer.generateTexture(gfx);
      gfx.destroy();
    }
    return sharedBallTexture;
  }

  function spawnBalls(app: Application) {
    const texture = ensureTexture(app);

    for (let i = 0; i < BALL_COUNT; i++) {
      const x = RADIUS + Math.random() * (STOP_WALL - RADIUS * 2);
      const y = RADIUS + Math.random() * (app.screen.height - RADIUS * 2);
      const rndA = Math.random() * Math.PI * 2;
      const vx = 1.2 * Math.cos(rndA);
      const vy = 1.2 * Math.sin(rndA);

      const newBall =
        i <= 3
          ? new Ball(texture, RADIUS, x, y, vx, vy, Status.INFECTED)
          : new Ball(texture, RADIUS, x, y, vx, vy);

      balls.push(newBall);
      app.stage.addChild(newBall);
    }
  }

  function resetBalls(app: Application) {
    // Remove and destroy existing balls from stage
    for (const ball of balls) {
      app.stage.removeChild(ball);
      ball.destroy();
    }
    for (const ball of quarantinedBalls) {
      app.stage.removeChild(ball);
      ball.destroy();
    }

    balls.length = 0;
    quarantinedBalls.length = 0;

    spawnBalls(app);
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
      if (ball.status == Status.QUARATINED || ball.status == Status.COMMAD) {
        quarantineBall(ball, app);
      } else {
        ball.update(time, boundsRect);
      }
    }
    findCollision();
  }

  function getStats() {
    let susceptible = 0;
    let infected = 0;
    let recovered = 0;
    let commad = 0;

    for (const ball of [...balls, ...quarantinedBalls]) {
      if (ball.status === Status.SUSCEPTIBLE) susceptible++;
      else if (ball.status === Status.INFECTED) infected++;
      else if (ball.status === Status.QUARATINED) recovered++;
      else if (ball.status === Status.COMMAD) commad++;

    }

    return { susceptible, infected, recovered, commad };
  }

  function quarantineBall(ball: Ball, app: Application) {
    const index = balls.indexOf(ball);
    if (index === -1) return; // already quarantined or not in list

    balls.splice(index, 1);
    quarantinedBalls.push(ball);

    // Optional: stop its movement or hide/move it visually
    ball.velocity.x = 0;
    ball.velocity.y = 0;

    const spacing = RADIUS * 2 + 4; // 18px (diameter 14 + 4px gap)
    const startY = 20;
    const availableHeight = app.screen.height - startY;
    const perColumn = Math.floor(availableHeight / spacing);

    const quaratinedIndex = quarantinedBalls.length - 1;
    const col = Math.floor(quaratinedIndex / perColumn);
    const row = quaratinedIndex % perColumn;

    ball.x = STOP_WALL + 10 + col * spacing;
    ball.y = startY + row * spacing;
  }

  function releaseBall(ball: Ball) {
    const index = quarantinedBalls.indexOf(ball);
    if (index === -1) return;

    quarantinedBalls.splice(index, 1);
    balls.push(ball);
  }

  return {
    balls,
    spawnBalls,
    updateBalls,
    getStats,
    resetBalls,
  };
}
