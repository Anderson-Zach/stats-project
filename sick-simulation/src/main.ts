import { Application, Assets, Sprite, Graphics } from "pixi.js";
import { Ball } from "./ball";

const RADIUS = 10;
const app = new Application();

await app.init({ background: "#1099bb", resizeTo: window, antialias: true });
document.getElementById("pixi-container")!.appendChild(app.canvas);

//Ball texture
const baseRadius = 32;
const gfx = new Graphics().circle(0, 0, baseRadius).fill(0xffffff);
const sharedBallTexture = app.renderer.generateTexture(gfx);
gfx.destroy();

const balls: Ball[] = [];

for (let i = 0; i < 100; i++) {
  const x = RADIUS + Math.random() * (app.screen.width - RADIUS * 2);
  const y = RADIUS + Math.random() * (app.screen.height - RADIUS * 2);
  const vx = (Math.random() - 0.5) * 10;
  const vy = (Math.random() - 0.5) * 10;
  let newBall = new Ball(sharedBallTexture, RADIUS, 0xffffff, x, y, vx, vy);
  balls.push(newBall);
  app.stage.addChild(newBall);
}

function findCollision(balls: Ball[]) {
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    for (let q = i + 1; q < balls.length; q++) {
      const b = balls[q];

      //Check Collision and find Distnace
      let dx = a.x - b.x;
      let dy = a.y - b.y;
      let minDist = a.radius + b.radius;
      let distSq = dx * dy + dy * dy;

      if (distSq >= minDist * minDist || distSq == 0) {
        return 0;
      }
      balls[i].tint = 0xff0000;
      balls[q].tint = 0xff0000;
      let distance = Math.sqrt(dx * dx + dy * dy);

      //Normal Vectors
      let nX = dx / distance;
      let nY = dy / distance;

      //Tanget Vectors
      let tX = -nY;
      let tY = nX;

      //Positional Correction
      //Moves the ball back via the overlap distance along the normal
      //with respect to eachothers mass
      let overlap = minDist - distance;
      let totalMass = a.mass + b.mass;

      //Circle 1 new position
      a.x = a.x - nX * overlap * (b.mass / totalMass);
      a.y = a.y - nX * overlap * (b.mass / totalMass);

      //Circle 2 position
      b.x = b.x - nX * overlap * (a.mass / totalMass);
      b.y = b.y - nY * overlap * (a.mass / totalMass);

      //Scalar Projections

      let velANormal = a.velocity.x * nX + a.velocity.y * nY;
      let velATangent = a.velocity.x * nX + a.velocity.y * nY;

      let velBNormal = b.velocity.x * nX + b.velocity.y * nY;
      let velBTangent = b.velocity.x * nX + b.velocity.y * nY;

      //Physics Velocity Resolition
      //We take the Bounciness (Coefficient of Restitution, e) and sub it in to the Conservation of Mementum to get our new velociy
      let e = 1; //Bounciness
      let orignalTotalEnergy = a.mass * velANormal + b.mass * velBNormal;

      let newVelANormal = (orignalTotalEnergy + b.mass * e * (velBNormal - velANormal)) / totalMass;
      let newVelBNormal = (orignalTotalEnergy + b.mass * e * (velBNormal - velANormal)) / totalMass;

      //Convert Back to Global Velocities
      a.velocity.x = newVelANormal*nX + velATangent*tX;
      a.velocity.y = newVelANormal*nY + velATangent*tY;

      b.velocity.x = newVelBNormal*nX + velBTangent*tX;
      b.velocity.y = newVelBNormal*nY + velBTangent*tY;

    }
  }
}

app.ticker.add((time) => {
  for (const ball of balls) {
    ball.update(time.deltaTime, app.screen);
  }

  findCollision(balls);
});
