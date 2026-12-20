// aircraft.js — flight model for the K-7 Camar: throttle, pitch, bank, stall,
// fuel, hull damage, water and strip landings. One job: how the plane flies.
import { heightAt, runwayDistance, RUNWAY_ALT, stormFactor } from './world.js';

export const KT = 1.94384;        // m/s to knots
export const FT = 3.28084;        // m to feet
export const STALL_KT = 46;
export const MAX_KT = 168;

export class Aircraft {
  constructor() { this.reset(); }
  reset(x = -1050, z = 1880, heading = 0.85) {
    this.x = x; this.z = z; this.y = 1.9;      // floating at Teluk Camar dock
    this.heading = heading;                     // radians, 0 = north, clockwise
    this.pitch = 0; this.bank = 0;              // bank > 0 rolls right
    this.speed = 0;                             // m/s
    this.throttle = 0; this.fuel = 100; this.hull = 100;
    this.flaps = 0;                             // 0 up, 1 take-off, 2 landing
    this.onWater = true; this.onGround = false;
    this.vs = 0; this.propAngle = 0; this.stalled = false;
    this.crashed = false; this.splash = 0; this.gForce = 1;
    this.windX = 0; this.windZ = 0; this.turbulence = 0;
  }
  get speedKt() { return this.speed * KT; }
  get altFt() { return Math.max(0, this.y) * FT; }
  get headingDeg() { return ((this.heading * 180 / Math.PI) % 360 + 360) % 360; }
  groundBelow() { return Math.max(0, heightAt(this.x, this.z)); }
  agl() { return this.y - this.groundBelow(); }

  // controls: {pitch -1..1 (pull +), roll -1..1 (right +), throttleDelta, brake}
  step(dt, controls, time) {
    if (this.crashed) return;
    const storm = stormFactor(this.x, this.z);
    this.turbulence = storm;
    // Trade wind plus storm gusts shove the airframe around.
    const gust = storm * (Math.sin(time * 1.7) + Math.sin(time * 2.9 + 1.3)) * 3.2;
    this.windX = 2.2 + storm * 9 + gust;
    this.windZ = -1.1 + storm * 5 + Math.cos(time * 2.3) * storm * 2.6;

    this.throttle = clamp(this.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
    if (this.fuel <= 0) this.throttle = Math.max(0, this.throttle - dt * 0.8);
    else this.fuel = Math.max(0, this.fuel - dt * (0.16 + this.throttle * 1.05));

    const airborne = !this.onWater && !this.onGround;
    const authority = clamp(this.speed / 26, 0.25, 1.15);
    // Pitch: elevator answers with airspeed; the nose drops in a stall.
    const targetPitch = controls.pitch * 0.52 * authority;
    this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * (airborne ? 2.6 : 1.4));
    this.stalled = airborne && this.speedKt < STALL_KT - this.flaps * 5 && this.pitch > 0.06;
    if (this.stalled) this.pitch -= dt * 0.85;
    // Bank: ailerons roll toward the stick, wings level themselves slowly.
    const targetBank = controls.roll * 1.05;
    this.bank += (targetBank - this.bank) * Math.min(1, dt * 3.1);
    if (Math.abs(controls.roll) < 0.05) this.bank *= Math.max(0, 1 - dt * 0.55);
    // Coordinated turn: rate grows with bank, shrinks with speed.
    if (airborne && this.speed > 8) {
      this.heading += Math.tan(clamp(this.bank, -1.1, 1.1)) * 9.81 / Math.max(18, this.speed) * dt;
    } else if (this.speed > 2) {
      this.heading += controls.roll * dt * 0.5 * clamp(this.speed / 14, 0, 1); // water rudder
    }
    this.heading = ((this.heading % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

    // Energy: thrust against drag, gravity trades speed for height.
    const flapDrag = this.flaps * 0.055;
    const drag = 0.0016 * this.speed * this.speed + flapDrag * this.speed * 0.14
               + Math.abs(this.bank) * this.speed * 0.012;
    const thrust = this.throttle * 13.5 * (this.fuel > 0 ? 1 : 0);
    let accel = thrust - drag - Math.sin(this.pitch) * 9.81 * (airborne ? 0.92 : 0.25);
    if (controls.brake) accel -= this.speed * 0.55;
    if (this.onWater) accel -= this.speed * 0.10;         // float drag on the step
    if (this.onGround) accel -= this.speed * 0.06;
    this.speed = clamp(this.speed + accel * dt, 0, MAX_KT / KT + 14);
    this.gForce = 1 + Math.abs(this.bank) * this.speed / 55;

    // Vertical: climb from pitch and speed, sink when slow or stalled.
    const liftSpeed = (STALL_KT - this.flaps * 5) / KT;
    const sink = this.speed < liftSpeed ? Math.min(7, (liftSpeed - this.speed) * 0.55) : 0;
    let vy = Math.sin(this.pitch) * this.speed - sink - (this.stalled ? 6.5 : 0);
    if (!airborne) vy = Math.min(vy, 0);
    // Lift-off: enough speed and a gentle pull leaves the water or the strip.
    if (!airborne && this.speed > liftSpeed * 0.96 && controls.pitch > 0.12) {
      vy = Math.max(vy, 2.4);
      this.onWater = false; this.onGround = false;
    }
    this.vs = vy;

    const vx = Math.sin(this.heading) * this.speed * Math.cos(this.pitch);
    const vz = -Math.cos(this.heading) * this.speed * Math.cos(this.pitch);
    this.x += (vx + (airborne ? this.windX * 0.35 : 0)) * dt;
    this.z += (vz + (airborne ? this.windZ * 0.35 : 0)) * dt;
    this.y += vy * dt;
    this.x = clamp(this.x, -3050, 3050);
    this.z = clamp(this.z, -3050, 3050);
    this.propAngle += dt * (4 + this.throttle * 46);

    this.touchDown(dt);
  }

  touchDown(dt) {
    const ground = heightAt(this.x, this.z);
    const floorY = Math.max(ground, 0);
    const restY = floorY + (floorY <= 0.2 ? 1.85 : 2.1);
    if (this.y > restY) { this.onWater = false; this.onGround = false; return; }
    const wasAirborne = !this.onWater && !this.onGround;
    const descent = -this.vs;
    const onStrip = runwayDistance(this.x, this.z).dist < 30
      && Math.abs(heightAt(this.x, this.z) - RUNWAY_ALT) < 6;
    if (wasAirborne) {
      // A landing you can walk away from needs a gentle sink and wings level;
      // anything harder bends the floats and costs hull.
      const gentle = descent < 4.2 && Math.abs(this.bank) < 0.42;
      const firm = descent < 7.5 && Math.abs(this.bank) < 0.7;
      if (floorY > 2 && !onStrip && this.speedKt > 30) {
        this.hull -= descent > 6 ? 52 : 26;
        if (this.hull <= 0 || descent > 9) this.crash('You put her down in the jungle.');
      } else if (!gentle && !firm) {
        this.hull -= 38;
        if (this.hull <= 0) this.crash(descent >= 7.5 ? 'You slammed into the surface.' : 'A wingtip dug in and she cartwheeled.');
      } else if (!gentle) {
        this.hull -= 9;
      }
      this.splash = floorY <= 0.2 ? 1 : 0.4;
      this.pitch = Math.min(this.pitch, 0.05);
      this.bank *= 0.4;
    }
    this.y = restY;
    this.vs = 0;
    this.onWater = floorY <= 0.2;
    this.onGround = floorY > 0.2;
    if (this.speed < 0.4 && this.throttle < 0.08) this.speed = 0;
    if (this.hull <= 0 && !this.crashed) this.crash('The Camar is finished for today.');
  }
  crash(reason) {
    this.crashed = true; this.crashReason = reason;
    this.throttle = 0; this.speed = Math.min(this.speed, 6);
  }
  refuelAndRepair() { this.fuel = 100; this.hull = Math.min(100, this.hull + 34); }
}
export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
