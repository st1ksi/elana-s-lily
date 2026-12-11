import * as THREE from 'three';

/**
 * Calibrated Device Orientation + Desktop Pointer Tilt Controller.
 *
 * Implements the exact requested physical choreography:
 * 1. Calibrates zero-point to the natural angle she holds her phone at launch.
 * 2. Mode 'full': responsive smooth 3D parallax & iridescent sheen shift.
 * 3. Mode 'settling' (on petal zoom-in):
 *    - Live dynamic tilt input is immediately DISABLED.
 *    - Current tilt unwinds calmly and smoothly back toward (0, 0) with a longer time
 *      constant than the camera zoom (~1.75s vs ~1.05s zoom), so it gracefully continues
 *      "un-tilting" a touch AFTER the zoom finishes.
 * 4. Mode 'minimal' (after settling completes):
 *    - Re-captures the phone's current orientation as the fresh zero baseline (ZERO jump!).
 *    - Softly fades in a minimal micro-tilt (~18% strength) for subtle window-depth parallax
 *      inside the focused photo portal.
 */
export class TiltController {
  constructor() {
    this.mode = 'full'; // 'full' | 'settling' | 'minimal'

    // Raw sensor values (degrees)
    this.hasGyro = false;
    this.rawBeta = null;
    this.rawGamma = null;
    this.baseBeta = null;
    this.baseGamma = null;

    // Desktop subtle mouse fallback (-1..1)
    this.pointerX = 0;
    this.pointerY = 0;
    this.pointerBaseX = 0;
    this.pointerBaseY = 0;

    // Smoothed output vectors
    this.value = new THREE.Vector2(0, 0);          // Main camera/shader tilt
    this.portalParallax = new THREE.Vector2(0, 0); // Subtle photo-portal parallax

    // Settling & minimal fade timers
    this.settleElapsed = 0;
    this.settleMinDuration = 1.65; // Intentionally outlasts ~1.05s zoom so it gently finishes unwinding after zoom!
    this.minimalFade = 0;
    this.fullFade = 1;

    this._onOrientation = this._onOrientation.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);

    window.addEventListener('pointermove', this._onPointerMove, { passive: true });
  }

  /**
   * Call on first user gesture (handles both Android Poco direct access and iOS permission API).
   */
  async enableGyro() {
    if (this._gyroListening) return;
    if (typeof DeviceOrientationEvent === 'undefined') return;

    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') return;
      } catch {
        return;
      }
    }

    this._gyroListening = true;
    window.addEventListener('deviceorientation', this._onOrientation, { passive: true });
  }

  _onOrientation(ev) {
    if (ev.beta == null || ev.gamma == null) return;
    this.hasGyro = true;
    this.rawBeta = ev.beta;
    this.rawGamma = ev.gamma;
    if (this.baseBeta === null) {
      this.baseBeta = ev.beta;
      this.baseGamma = ev.gamma;
    }
  }

  _onPointerMove(ev) {
    if (ev.pointerType === 'touch') return;
    this.pointerX = (ev.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.pointerY = (ev.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  }

  recenterBaseline() {
    if (this.hasGyro && this.rawBeta !== null) {
      this.baseBeta = this.rawBeta;
      this.baseGamma = this.rawGamma;
    }
    this.pointerBaseX = this.pointerX;
    this.pointerBaseY = this.pointerY;
  }

  /**
   * Called the moment a petal is selected and camera starts zooming in.
   */
  beginFocusSettle() {
    this.mode = 'settling';
    this.settleElapsed = 0;
    this.minimalFade = 0;
  }

  /**
   * Called when returning from focused petal to the full flower view.
   */
  resumeFull() {
    this.recenterBaseline();
    this.mode = 'full';
    this.minimalFade = 0;
    this.fullFade = 0.15; // Smooth blend back in
  }

  _readNormalizedDelta() {
    if (this.hasGyro && this.rawBeta !== null && this.baseBeta !== null) {
      let dGamma = this.rawGamma - this.baseGamma;
      let dBeta = this.rawBeta - this.baseBeta;
      // Handle wrap-around smoothly
      if (dGamma > 180) dGamma -= 360;
      if (dGamma < -180) dGamma += 360;
      if (dBeta > 180) dBeta -= 360;
      if (dBeta < -180) dBeta += 360;

      // ±24 degrees covers comfortable natural hand tilt
      const nx = Math.max(-1, Math.min(1, dGamma / 24));
      const ny = Math.max(-1, Math.min(1, dBeta / 24));
      return { x: nx, y: ny };
    }

    // Subtle mouse simulation on desktop
    const nx = Math.max(-1, Math.min(1, (this.pointerX - this.pointerBaseX) * 0.65));
    const ny = Math.max(-1, Math.min(1, (this.pointerY - this.pointerBaseY) * 0.65));
    return { x: nx, y: ny };
  }

  update(dt) {
    const safeDt = Math.min(dt, 0.05);

    if (this.mode === 'full') {
      this.fullFade = Math.min(1, this.fullFade + safeDt * 1.4);
      const { x, y } = this._readNormalizedDelta();
      const targetX = x * this.fullFade;
      const targetY = y * this.fullFade;

      const k = 1 - Math.exp(-5.0 * safeDt);
      this.value.x += (targetX - this.value.x) * k;
      this.value.y += (targetY - this.value.y) * k;

      // Slowly relax gyro baseline slightly when held near extremes for long periods
      if (this.hasGyro && this.rawBeta !== null && this.baseBeta !== null) {
        const drift = 1 - Math.exp(-0.08 * safeDt);
        this.baseBeta += (this.rawBeta - this.baseBeta) * drift;
        this.baseGamma += (this.rawGamma - this.baseGamma) * drift;
      }

      // Portal parallax relaxes cleanly to zero when not focused
      const pk = 1 - Math.exp(-6.0 * safeDt);
      this.portalParallax.multiplyScalar(1 - pk);
      return;
    }

    if (this.mode === 'settling') {
      // Dynamic tilt is COMPLETELY disabled during settling!
      // Calm, unhurried decay back toward (0, 0) that gently finishes AFTER camera zoom lands
      this.settleElapsed += safeDt;
      const unwindK = 1 - Math.exp(-2.15 * safeDt);
      this.value.x += (0 - this.value.x) * unwindK;
      this.value.y += (0 - this.value.y) * unwindK;
      this.portalParallax.multiplyScalar(1 - unwindK);

      if (this.settleElapsed >= this.settleMinDuration && this.value.length() < 0.028) {
        this.value.set(0, 0);
        this.portalParallax.set(0, 0);
        // Re-capture current phone angle as zero so minimal tilt starts with ZERO jump!
        this.recenterBaseline();
        this.mode = 'minimal';
        this.minimalFade = 0;
      }
      return;
    }

    if (this.mode === 'minimal') {
      // Smoothly bring in a delicate, minimal tilt for photo window depth
      this.minimalFade = Math.min(1, this.minimalFade + safeDt * 1.25);
      const { x, y } = this._readNormalizedDelta();
      const amp = 0.20 * this.minimalFade;
      const targetX = x * amp;
      const targetY = y * amp;

      const k = 1 - Math.exp(-4.2 * safeDt);
      this.value.x += (targetX - this.value.x) * k;
      this.value.y += (targetY - this.value.y) * k;

      // Dedicated subtle portal parallax for the photo slice
      this.portalParallax.x += (x * this.minimalFade - this.portalParallax.x) * k;
      this.portalParallax.y += (-y * this.minimalFade - this.portalParallax.y) * k;
    }
  }
}
