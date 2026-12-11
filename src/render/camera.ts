// Dynamic Tactical Camera with projectile tracking, impact zoom, free-pan scouting,
// blast-scaled trauma shake, and 40-80ms hit-stop freeze frames.

import { WORLD_HEIGHT, WORLD_WIDTH } from '@shared/constants';
import type { Vec2 } from '@shared/types';
import vfxJson from '../../config/vfx.json';

export class CameraController {
  x = WORLD_WIDTH * 0.5;
  y = WORLD_HEIGHT * 0.52;
  zoom = 1.0;

  private targetX = WORLD_WIDTH * 0.5;
  private targetY = WORLD_HEIGHT * 0.52;
  private targetZoom = 1.0;

  private trauma = 0;
  private shakeSeed = 0;
  private hitStopSec = 0;
  private impactHoldSec = 0;
  private finisherHoldSec = 0;
  private freePanActive = false;
  private cinematicLock = false;
  private cinematicFovZoom = 1.0;
  private cinematicSmoothOmega = 0;
  private velX = 0;
  private velY = 0;
  private velZoom = 0;

  shakeOffsetX = 0;
  shakeOffsetY = 0;

  private readonly maxShakePx = vfxJson.maxCameraShakePx ?? 22;

  reset(worldX = WORLD_WIDTH * 0.5, worldY = WORLD_HEIGHT * 0.52, zoom = 1.0): void {
    this.x = worldX;
    this.y = worldY;
    this.targetX = worldX;
    this.targetY = worldY;
    this.zoom = zoom;
    this.targetZoom = zoom;
    this.trauma = 0;
    this.hitStopSec = 0;
    this.impactHoldSec = 0;
    this.finisherHoldSec = 0;
    this.freePanActive = false;
    this.cinematicLock = false;
    this.cinematicSmoothOmega = 0;
    this.velX = 0;
    this.velY = 0;
    this.velZoom = 0;
  }

  /**
   * DEV/E2E cinematic camera framing lock: supports heroic close/medium framing (up to 3.2x world FOV zoom)
   * normalized across any viewport resolution while preserving authentic damped trauma shake.
   */
  setCinematicCamera(wx: number, wy: number, worldFovZoom = 1.65, trauma?: number): void {
    this.cinematicLock = true;
    this.cinematicSmoothOmega = 0;
    this.freePanActive = true;
    this.hitStopSec = 0;
    this.impactHoldSec = 0;
    this.cinematicFovZoom = Math.max(0.75, Math.min(3.2, worldFovZoom));
    this.targetX = wx;
    this.targetY = wy;
    this.x = wx;
    this.y = wy;
    this.targetZoom = this.cinematicFovZoom;
    if (trauma !== undefined) {
      this.trauma = Math.max(0, Math.min(1, trauma));
    }
  }

  /**
   * Smooth C2-continuous critically-damped Steadicam target for 60fps video capture:
   * glides effortlessly along live projectile trajectories without 1-frame snaps, hit-stop freezes, or 19 Hz shake flicker.
   */
  setSmoothCinematicTarget(
    wx: number,
    wy: number,
    worldFovZoom = 1.45,
    omega = 6.2,
    snap = false,
  ): void {
    this.cinematicLock = true;
    this.cinematicSmoothOmega = Math.max(1.5, omega);
    this.freePanActive = true;
    this.hitStopSec = 0;
    this.impactHoldSec = 0;
    this.cinematicFovZoom = Math.max(0.75, Math.min(2.6, worldFovZoom));
    this.targetX = wx;
    this.targetY = wy;
    this.targetZoom = this.cinematicFovZoom;
    if (snap) {
      this.x = wx;
      this.y = wy;
      this.velX = 0;
      this.velY = 0;
      this.velZoom = 0;
      this.trauma = 0;
    }
  }

  clearCinematicCamera(): void {
    this.cinematicLock = false;
    this.cinematicSmoothOmega = 0;
    this.freePanActive = false;
    this.velX = 0;
    this.velY = 0;
    this.velZoom = 0;
  }

  setTarget(x: number, y: number, zoom?: number): void {
    if (this.freePanActive) return;
    if (this.impactHoldSec > 0 || this.finisherHoldSec > 0) return;
    this.targetX = x;
    this.targetY = y;
    if (zoom !== undefined) {
      this.targetZoom = zoom;
    }
  }

  focusImpact(x: number, y: number, blastRadius: number, isUltimate: boolean): void {
    if (this.finisherHoldSec > 0) return;
    if (this.cinematicLock && this.cinematicSmoothOmega > 0) {
      // Gentle low-frequency lens thud only (zero hit-stop freeze, zero zoom override!)
      this.trauma = Math.min(0.28, this.trauma + (isUltimate ? 0.22 : 0.15));
      return;
    }
    this.freePanActive = false;
    this.targetX = x;
    this.targetY = y;
    this.targetZoom = isUltimate ? 1.18 : 1.1;
    this.impactHoldSec = isUltimate ? 0.65 : 0.4;
    const traumaAdd = Math.min(1, (blastRadius / 95) * (isUltimate ? 1.0 : 0.65));
    this.addTrauma(traumaAdd);
    const hitStopMs = isUltimate
      ? vfxJson.hitStopMaxMs
      : Math.max(vfxJson.hitStopMinMs, Math.min(vfxJson.hitStopMaxMs, Math.round(blastRadius * 0.85)));
    this.triggerHitStop(hitStopMs);
  }

  /**
   * Smoothly pans the camera to scout an enemy target without snapping, keeping
   * free-pan active so the player can inspect elevation, cover, and distance before shooting.
   */
  focusScoutTarget(wx: number, wy: number, zoom = 1.06): void {
    if (this.finisherHoldSec > 0) return;
    this.freePanActive = true;
    this.impactHoldSec = 0;
    this.targetX = wx;
    this.targetY = wy;
    this.targetZoom = Math.max(0.8, Math.min(1.45, zoom));
  }

  /**
   * Dramatic Final Execution / Victory Celebration camera lock. Overrides free-pan
   * and normal impact holds so the lethal kill-cam stays perfectly framed.
   */
  focusFinisher(
    wx: number,
    wy: number,
    zoom = 1.26,
    holdSec = 1.65,
    hitStopMs = 0,
    traumaAdd = 0,
  ): void {
    this.freePanActive = false;
    this.impactHoldSec = 0;
    this.finisherHoldSec = Math.max(0, holdSec);
    this.targetX = wx;
    this.targetY = wy;
    this.targetZoom = Math.max(0.8, Math.min(1.45, zoom));
    if (traumaAdd > 0) {
      this.addTrauma(traumaAdd);
    }
    if (hitStopMs > 0) {
      const sec = Math.max(0.04, Math.min(0.11, hitStopMs / 1000));
      this.hitStopSec = Math.max(this.hitStopSec, sec);
    }
  }

  addTrauma(amount: number): void {
    if (this.cinematicLock && this.cinematicSmoothOmega > 0) {
      this.trauma = Math.min(0.28, this.trauma + Math.max(0, amount * 0.35));
      return;
    }
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  triggerHitStop(ms: number): void {
    if (this.cinematicLock && this.cinematicSmoothOmega > 0) return;
    const sec = Math.max(0.04, Math.min(0.08, ms / 1000));
    this.hitStopSec = Math.max(this.hitStopSec, sec);
  }

  isHitStopped(): boolean {
    return this.hitStopSec > 0;
  }

  isFreePanActive(): boolean {
    return this.freePanActive;
  }

  panByScreenDelta(dxScreen: number, dyScreen: number): void {
    if (this.finisherHoldSec > 0) return;
    this.freePanActive = true;
    this.targetX -= dxScreen / Math.max(0.5, this.zoom);
    this.targetY -= dyScreen / Math.max(0.5, this.zoom);
    this.x = this.targetX;
    this.y = this.targetY;
  }

  jumpToWorldPoint(wx: number, wy: number): void {
    if (this.finisherHoldSec > 0) return;
    this.freePanActive = true;
    this.targetX = wx;
    this.targetY = wy;
  }

  releaseFreePan(): void {
    if (this.cinematicLock) return;
    this.freePanActive = false;
    if (this.finisherHoldSec <= 0) {
      this.targetZoom = 1.0;
    }
  }

  setZoom(z: number): void {
    if (this.finisherHoldSec > 0) return;
    this.targetZoom = Math.max(0.8, Math.min(1.45, z));
  }

  getWorldViewBounds(
    viewportWidth: number,
    viewportHeight: number,
  ): { left: number; right: number; top: number; bottom: number; width: number; height: number } {
    const z = Math.max(0.25, this.zoom);
    const halfW = viewportWidth / (2 * z);
    const halfH = viewportHeight / (2 * z);
    return {
      left: this.x - halfW,
      right: this.x + halfW,
      top: this.y - halfH,
      bottom: this.y + halfH,
      width: halfW * 2,
      height: halfH * 2,
    };
  }

  update(dt: number, viewportWidth: number, viewportHeight: number): { frozen: boolean } {
    const isSmoothSteadicam = this.cinematicLock && this.cinematicSmoothOmega > 0;
    // Advance trauma shake (gentle low-frequency 4.5px max recoil in Steadicam mode to eliminate 19 Hz flicker!)
    this.shakeSeed += dt * (isSmoothSteadicam ? 15 : 52);
    if (this.trauma > 0) {
      const maxPx = isSmoothSteadicam ? 5.0 : this.maxShakePx;
      const shake = this.trauma * this.trauma * maxPx;
      this.shakeOffsetX = Math.sin(this.shakeSeed * 1.7) * shake;
      this.shakeOffsetY = Math.cos(this.shakeSeed * 2.3) * shake * 0.85;
      this.trauma = Math.max(0, this.trauma - dt * (isSmoothSteadicam ? 2.4 : 1.9));
    } else {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    }

    if (!isSmoothSteadicam && this.hitStopSec > 0) {
      this.hitStopSec = Math.max(0, this.hitStopSec - dt);
      return { frozen: true };
    }

    if (this.impactHoldSec > 0) {
      this.impactHoldSec = Math.max(0, this.impactHoldSec - dt);
    }
    if (this.finisherHoldSec > 0) {
      this.finisherHoldSec = Math.max(0, this.finisherHoldSec - dt);
    }

    // Compute minimum zoom so viewport fits comfortably inside 1600x900 world
    const coverZoom = Math.max(viewportWidth / WORLD_WIDTH, viewportHeight / WORLD_HEIGHT);
    if (this.cinematicLock) {
      const desiredZ = Math.max(coverZoom * 0.85, this.cinematicFovZoom * coverZoom);
      if (this.cinematicSmoothOmega > 0) {
        const w = this.cinematicSmoothOmega;
        if (this.velZoom === 0 && Math.abs(this.zoom - 1.0) < 0.001 && Math.abs(desiredZ - this.zoom) > 0.25) {
          this.zoom = desiredZ;
        } else {
          const az = w * w * (desiredZ - this.zoom) - 2 * w * this.velZoom;
          this.velZoom += az * dt;
          this.zoom = Math.max(coverZoom * 0.85, this.zoom + this.velZoom * dt);
        }
        const halfW = viewportWidth / (2 * this.zoom);
        const halfH = viewportHeight / (2 * this.zoom);
        const cX =
          halfW >= WORLD_WIDTH * 0.5
            ? WORLD_WIDTH * 0.5
            : Math.max(halfW, Math.min(WORLD_WIDTH - halfW, this.targetX));
        const cY =
          halfH >= WORLD_HEIGHT * 0.5
            ? WORLD_HEIGHT * 0.5
            : Math.max(halfH, Math.min(WORLD_HEIGHT - halfH, this.targetY));
        const ax = w * w * (cX - this.x) - 2 * w * this.velX;
        const ay = w * w * (cY - this.y) - 2 * w * this.velY;
        this.velX += ax * dt;
        this.velY += ay * dt;
        this.x =
          halfW >= WORLD_WIDTH * 0.5
            ? WORLD_WIDTH * 0.5
            : Math.max(halfW, Math.min(WORLD_WIDTH - halfW, this.x + this.velX * dt));
        this.y =
          halfH >= WORLD_HEIGHT * 0.5
            ? WORLD_HEIGHT * 0.5
            : Math.max(halfH, Math.min(WORLD_HEIGHT - halfH, this.y + this.velY * dt));
        return { frozen: false };
      }
      this.zoom = desiredZ;
      const halfW = viewportWidth / (2 * this.zoom);
      const halfH = viewportHeight / (2 * this.zoom);
      const cX =
        halfW >= WORLD_WIDTH * 0.5
          ? WORLD_WIDTH * 0.5
          : Math.max(halfW, Math.min(WORLD_WIDTH - halfW, this.targetX));
      const cY =
        halfH >= WORLD_HEIGHT * 0.5
          ? WORLD_HEIGHT * 0.5
          : Math.max(halfH, Math.min(WORLD_HEIGHT - halfH, this.targetY));
      this.x = cX;
      this.y = cY;
      return { frozen: false };
    }
    const effectiveMinZoom = Math.max(0.8, coverZoom);
    const desiredZoom = Math.max(effectiveMinZoom, this.targetZoom * coverZoom);

    const smoothRate = this.finisherHoldSec > 0 ? 7.8 : 6.5;
    const smooth = 1 - Math.exp(-dt * smoothRate);
    this.zoom += (desiredZoom - this.zoom) * smooth;

    const halfViewW = viewportWidth / (2 * this.zoom);
    const halfViewH = viewportHeight / (2 * this.zoom);

    const clampX = (val: number) =>
      halfViewW >= WORLD_WIDTH * 0.5
        ? WORLD_WIDTH * 0.5
        : Math.max(halfViewW, Math.min(WORLD_WIDTH - halfViewW, val));
    const clampY = (val: number) =>
      halfViewH >= WORLD_HEIGHT * 0.5
        ? WORLD_HEIGHT * 0.5
        : Math.max(halfViewH, Math.min(WORLD_HEIGHT - halfViewH, val));

    this.targetX = clampX(this.targetX);
    this.targetY = clampY(this.targetY);
    this.x += (this.targetX - this.x) * smooth;
    this.y += (this.targetY - this.y) * smooth;

    return { frozen: false };
  }

  applyTransform(ctx: CanvasRenderingContext2D, viewportWidth: number, viewportHeight: number): void {
    ctx.translate(viewportWidth * 0.5 + this.shakeOffsetX, viewportHeight * 0.5 + this.shakeOffsetY);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.x, -this.y);
  }

  screenToWorld(sx: number, sy: number, viewportWidth: number, viewportHeight: number): Vec2 {
    return {
      x: (sx - viewportWidth * 0.5) / this.zoom + this.x,
      y: (sy - viewportHeight * 0.5) / this.zoom + this.y,
    };
  }

  worldToScreen(wx: number, wy: number, viewportWidth: number, viewportHeight: number): Vec2 {
    return {
      x: (wx - this.x) * this.zoom + viewportWidth * 0.5,
      y: (wy - this.y) * this.zoom + viewportHeight * 0.5,
    };
  }
}
