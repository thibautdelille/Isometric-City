// Copied from the isometric-city project (src/core/IsoCamera.js); Rodin's only change is the keydown guard.
import * as THREE from 'three';

// True isometric elevation: the camera looks down at ~35.26° from the ground.
const ELEVATION = Math.atan(1 / Math.SQRT2);
const QUARTER_TURN = Math.PI / 2;

/**
 * Orthographic camera locked to an isometric angle, with:
 * - right / middle drag, or Space + left drag, to pan
 * - wheel to zoom toward the cursor
 * - Q / E to rotate the view in 90° steps (animated)
 * - arrow keys / WASD to pan
 */
export class IsoCamera {
  constructor(domElement, { viewSize = 24, minZoom = 0.3, maxZoom = 5 } = {}) {
    this.dom = domElement;
    this.elevation = ELEVATION;
    this.viewSize = viewSize; // world units visible vertically at zoom = 1
    this.minZoom = minZoom;
    this.maxZoom = maxZoom;

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 2000);
    this.target = new THREE.Vector3();
    this.distance = 200;
    this.azimuth = Math.PI / 4;
    this.targetAzimuth = this.azimuth;
    this.bounds = null; // { minX, maxX, minZ, maxZ }

    this.keys = new Set();
    this.drag = null;
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.raycaster = new THREE.Raycaster();

    this.#bindEvents();
    this.resize();
  }

  /** Middle or right drag pans; so does left drag while Space is held. */
  isPanButton(e) {
    return e.button === 1 || e.button === 2 || (e.button === 0 && this.keys.has('Space'));
  }

  setBounds(minX, maxX, minZ, maxZ) {
    this.bounds = { minX, maxX, minZ, maxZ };
  }

  lookAt(x, z) {
    this.target.set(x, 0, z);
    this.#clampTarget();
  }

  rotate(steps) {
    this.targetAzimuth += steps * QUARTER_TURN;
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.dom;
    const aspect = w / Math.max(h, 1);
    const half = this.viewSize / 2;
    this.camera.left = -half * aspect;
    this.camera.right = half * aspect;
    this.camera.top = half;
    this.camera.bottom = -half;
    this.camera.updateProjectionMatrix();
  }

  /** Returns the point on the ground plane (y = 0) under a screen position, or null. */
  screenToGround(clientX, clientY, out = new THREE.Vector3()) {
    this.#aimRay(clientX, clientY);
    return this.raycaster.ray.intersectPlane(this.groundPlane, out);
  }

  /** Meshes (searched recursively in `objects`) under a screen position, nearest first. */
  raycast(clientX, clientY, objects) {
    this.#aimRay(clientX, clientY);
    return this.raycaster.intersectObjects(objects, true);
  }

  /** Screen position (client pixels) of a world point. */
  worldToScreen(point) {
    const rect = this.dom.getBoundingClientRect();
    const v = point.clone().project(this.camera);
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  #aimRay(clientX, clientY) {
    const rect = this.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
  }

  update(dt) {
    // Smoothly animate rotation toward the target angle.
    const diff = this.targetAzimuth - this.azimuth;
    if (Math.abs(diff) > 1e-4) {
      this.azimuth += diff * Math.min(1, dt * 10);
    } else {
      this.azimuth = this.targetAzimuth;
    }

    // Keyboard panning, relative to the current view direction.
    const speed = (20 / this.camera.zoom) * dt;
    let dx = 0;
    let dz = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) dx -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) dx += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) dz += 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) dz -= 1;
    if (dx || dz) {
      const { right, forward } = this.#groundAxes();
      this.target.addScaledVector(right, dx * speed).addScaledVector(forward, dz * speed);
      this.#clampTarget();
    }

    this.#applyTransform();
  }

  // ---------------------------------------------------------------------------

  #groundAxes() {
    const a = this.azimuth;
    return {
      right: new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)),
      forward: new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a)),
    };
  }

  #applyTransform() {
    const cosEl = Math.cos(ELEVATION);
    this.camera.position.set(
      this.target.x + Math.sin(this.azimuth) * cosEl * this.distance,
      this.target.y + Math.sin(ELEVATION) * this.distance,
      this.target.z + Math.cos(this.azimuth) * cosEl * this.distance,
    );
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }

  #clampTarget() {
    if (!this.bounds) return;
    const { minX, maxX, minZ, maxZ } = this.bounds;
    this.target.x = THREE.MathUtils.clamp(this.target.x, minX, maxX);
    this.target.z = THREE.MathUtils.clamp(this.target.z, minZ, maxZ);
  }

  #bindEvents() {
    const el = this.dom;
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    el.addEventListener('pointerdown', (e) => {
      if (!this.isPanButton(e)) return;
      const start = this.screenToGround(e.clientX, e.clientY);
      if (!start) return;
      this.drag = { id: e.pointerId, anchor: start, moved: false, x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
    });

    el.addEventListener('pointermove', (e) => {
      if (!this.drag || this.drag.id !== e.pointerId) return;
      if (!this.drag.moved && Math.hypot(e.clientX - this.drag.x, e.clientY - this.drag.y) < 4) return;
      this.drag.moved = true;
      // Keep the grabbed ground point under the cursor.
      const current = this.screenToGround(e.clientX, e.clientY);
      if (!current) return;
      this.target.add(this.drag.anchor.clone().sub(current));
      this.#clampTarget();
      this.#applyTransform();
    });

    const endDrag = (e) => {
      if (!this.drag || this.drag.id !== e.pointerId) return;
      this.drag = null;
    };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);

    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const before = this.screenToGround(e.clientX, e.clientY);
        const factor = Math.exp(-e.deltaY * 0.0015);
        this.camera.zoom = THREE.MathUtils.clamp(this.camera.zoom * factor, this.minZoom, this.maxZoom);
        this.camera.updateProjectionMatrix();
        this.#applyTransform();
        // Zoom toward the cursor.
        const after = this.screenToGround(e.clientX, e.clientY);
        if (before && after) {
          this.target.add(before.sub(after));
          this.#clampTarget();
          this.#applyTransform();
        }
      },
      { passive: false },
    );

    window.addEventListener('keydown', (e) => {
      // Rodin: only while the City view is on screen, and not while typing.
      if (!this.dom.offsetParent || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      if (e.code === 'KeyQ') this.rotate(-1);
      else if (e.code === 'KeyE') this.rotate(1);
      else this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }
}
