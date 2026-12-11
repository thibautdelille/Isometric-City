// (Rodin) Skid marks: the dark streaks a drifting car's back tyres leave on
// the ground (drive.js). They're short strips in one instanced mesh, reused
// oldest first, so a long drift wipes out the oldest marks rather than piling
// up. They stay until Refresh puts the town back, or the town is rebuilt.
// The muddy ruts every tyre leaves through a field are marks of the same kind,
// browner and wider (RUTS).
import * as THREE from 'three';

const SKIDS = { max: 1200, width: 0.022, color: 0x1b1b1d, opacity: 0.4, name: 'skids' }; // strips; a tyre's width, in tiles
export const RUTS = { max: 3000, width: 0.03, color: 0x3e2c1c, opacity: 0.55, name: 'ruts' };
const LIFT = 0.002; // above the ground, so it doesn't flicker into it
const JUMP = 0.3; // a longer step than this is a jump, not a skid: start afresh

export class Skids {
  /** Marks in `parent`, looking like `look` (SKIDS, or RUTS). */
  constructor(parent, look = SKIDS) {
    this.look = look;
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.rotateX(-Math.PI / 2); // lying flat, its length along Z
    const material = new THREE.MeshBasicMaterial({
      color: look.color,
      transparent: true,
      opacity: look.opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, look.max);
    this.mesh.name = look.name;
    this.mesh.count = 0;
    this.mesh.frustumCulled = false; // the strips are everywhere; its box is one strip's
    parent.add(this.mesh);
    this.next = 0;
    this.last = new Map(); // each tyre's last point
  }

  /**
   * Marks from where tyre `tyre` last was to `point` (tiles, on the ground,
   * whose normal is `normal`). mark(tyre, null) lifts the tyre: its next
   * mark starts afresh.
   */
  mark(tyre, point, normal) {
    const last = this.last.get(tyre);
    if (!point) return void this.last.delete(tyre);
    this.last.set(tyre, point.clone());
    if (!last) return;
    const along = point.clone().sub(last);
    const length = along.length();
    if (length < 1e-4 || length > JUMP) return;
    const y = normal.clone().normalize();
    const z = along.divideScalar(length);
    const x = new THREE.Vector3().crossVectors(y, z).normalize();
    z.crossVectors(x, y);
    const m = new THREE.Matrix4().makeBasis(x, y, z).scale(new THREE.Vector3(this.look.width, 1, length));
    m.setPosition(last.add(point).multiplyScalar(0.5).addScaledVector(y, LIFT));
    this.mesh.setMatrixAt(this.next, m);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.next = (this.next + 1) % this.look.max;
    this.mesh.count = Math.max(this.mesh.count, this.next || this.look.max);
  }

  clear() {
    this.mesh.count = 0;
    this.next = 0;
    this.last.clear();
  }
}
