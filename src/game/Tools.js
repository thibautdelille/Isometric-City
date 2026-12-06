import * as THREE from 'three';
import { CURSOR_COLORS } from '../world/TileCursor.js';
import { createStation, stationFootprint } from '../assets/station.js';

export const TOOLS = [
  { id: 'select', label: 'Select', key: 'Digit1' },
  { id: 'road', label: 'Road', key: 'Digit2' },
  { id: 'rail', label: 'Rail', key: 'Digit3' },
  { id: 'house', label: 'House', key: 'Digit4' },
  { id: 'building', label: 'Building', key: 'Digit5' },
  { id: 'station', label: 'Station', key: 'Digit6' },
  { id: 'bulldoze', label: 'Bulldoze', key: 'Digit7' },
];

/**
 * Tiles from `a` to `b` along an L-shaped path: first along the longer axis,
 * then the other, so every step is to a side neighbor (roads connect that way).
 */
function lPath(a, b) {
  const tiles = [];
  const xFirst = Math.abs(b.x - a.x) >= Math.abs(b.z - a.z);
  const sx = Math.sign(b.x - a.x);
  const sz = Math.sign(b.z - a.z);
  let { x, z } = a;
  tiles.push({ x, z });
  const stepX = () => { while (x !== b.x) { x += sx; tiles.push({ x, z }); } };
  const stepZ = () => { while (z !== b.z) { z += sz; tiles.push({ x, z }); } };
  if (xFirst) { stepX(); stepZ(); } else { stepZ(); stepX(); }
  return tiles;
}

/**
 * Left-mouse tools:
 * - Select: click a house, garage or car to open its card
 * - Road: drag to lay an L-shaped road, shown as a preview until release
 * - Rail: the same, for railway track
 * - House: click next to a road
 * - Building: click next to a road; its floors are changed from its card
 * - Station: click to place a 4-tile train station; R turns it a quarter turn
 * - Bulldoze: click or drag over tiles to clear them
 */
export class Tools {
  constructor({ dom, iso, world, city, selection, cursor, scene, toolbar, tileInfo }) {
    Object.assign(this, { dom, iso, world, city, selection, cursor, scene, toolbar, tileInfo });
    this.hover = null;
    this.stationFacing = 0; // quarter turns, as for createStation; R turns it
    this.stationGhost = null; // see-through station that follows the pointer
    this.drag = null; // { start, last } while the left button is down

    this.preview = new THREE.Group();
    this.preview.renderOrder = 1;
    scene.add(this.preview);
    this.previewGeometry = new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2);
    this.ghostMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false });
    this.previewMaterials = {
      ok: new THREE.MeshBasicMaterial({ color: 0x4d5157, transparent: true, opacity: 0.7, depthWrite: false }),
      blocked: new THREE.MeshBasicMaterial({ color: 0xff6b6b, transparent: true, opacity: 0.45, depthWrite: false }),
      area: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, depthWrite: false }),
    };

    this.#buildToolbar();
    this.#bindEvents();
    this.setTool('select');
  }

  setTool(id) {
    this.tool = id;
    this.#cancelDrag();
    if (id !== 'select') this.#setHoverPart(null);
    for (const button of this.toolbar.querySelectorAll('button')) {
      button.classList.toggle('active', button.dataset.tool === id);
    }
    this.#updateCursor();
  }

  // ---------------------------------------------------------------------------

  #buildToolbar() {
    this.toolbar.replaceChildren(
      ...TOOLS.map((tool, i) => {
        const button = document.createElement('button');
        button.dataset.tool = tool.id;
        button.innerHTML = `<span class="key">${i + 1}</span>${tool.label}`;
        button.addEventListener('click', () => {
          this.setTool(tool.id);
          button.blur(); // so Space (pan) doesn't re-press the button
        });
        return button;
      }),
    );
  }

  #tileAt(e) {
    const point = this.iso.screenToGround(e.clientX, e.clientY);
    if (!point) return null;
    const tile = this.world.worldToTile(point);
    return this.world.inBounds(tile.x, tile.z) ? tile : null;
  }

  #canApply({ x, z }) {
    switch (this.tool) {
      case 'road': return this.city.canPlaceRoad(x, z) || this.city.isRoad(x, z);
      case 'rail': return this.city.canPlaceRail(x, z) || this.city.isRail(x, z);
      case 'house': return this.city.canPlaceHouse(x, z);
      case 'building': return this.city.canPlaceBuilding(x, z);
      case 'station': return this.city.canPlaceStation(x, z, this.stationFacing);
      case 'bulldoze': return this.city.canBulldoze(x, z);
      default: return false;
    }
  }

  #updateCursor() {
    const tile = this.hover;
    if (!tile) {
      this.cursor.hide();
      this.tileInfo.textContent = 'Tile: —';
      this.#updateStationPreview();
      return;
    }
    // The Select tool outlines buildings instead of tiles; the Station tool
    // shows its whole footprint.
    if (this.tool === 'select' || this.tool === 'station') this.cursor.hide();
    else this.cursor.moveTo(tile.x, tile.z);
    const ok = this.#canApply(tile);
    this.cursor.setColor(!ok ? CURSOR_COLORS.blocked : this.tool === 'bulldoze' ? CURSOR_COLORS.demolish : CURSOR_COLORS.ok);
    const { type, object } = this.world.getTile(tile.x, tile.z);
    const stage = object?.userData.stage;
    const label = stage && stage !== 'complete' ? `${type} (${stage})` : type;
    this.tileInfo.textContent = `Tile: ${tile.x}, ${tile.z} · ${label}`;
    this.#updateStationPreview();
  }

  /** The Station tool's preview: its 4 tiles (red where blocked) and a see-through station. */
  #updateStationPreview() {
    const tile = this.tool === 'station' ? this.hover : null;
    if (!tile) {
      if (this.stationGhost) this.stationGhost.visible = false;
      if (this.tool === 'station') this.#showTilePreview([]);
      return;
    }
    const tiles = stationFootprint(tile.x, tile.z, this.stationFacing);
    this.#showTilePreview(tiles, ({ x, z }) => this.city.isEmpty(x, z), this.previewMaterials.area);

    // Rebuilt when the facing or the town's name changes.
    const key = `${this.stationFacing}:${this.city.townName}`;
    if (this.stationGhost?.userData.key !== key) {
      if (this.stationGhost) this.scene.remove(this.stationGhost);
      this.stationGhost = createStation({ name: this.city.townName, facing: this.stationFacing });
      this.stationGhost.traverse((child) => {
        if (!child.isMesh) return;
        child.material = this.ghostMaterial;
        child.castShadow = child.receiveShadow = false;
      });
      this.stationGhost.userData.key = key;
      this.stationGhost.renderOrder = 2; // over the footprint tiles
      this.scene.add(this.stationGhost);
    }
    const n = tiles.length;
    this.stationGhost.position.set(
      tiles.reduce((sum, t) => sum + t.x, 0) / n + 0.5,
      0.005,
      tiles.reduce((sum, t) => sum + t.z, 0) / n + 0.5,
    );
    this.stationGhost.visible = true;
  }

  #showTilePreview(tiles, isOk = (tile) => this.#canApply(tile), okMaterial = this.previewMaterials.ok) {
    while (this.preview.children.length < tiles.length) {
      this.preview.add(new THREE.Mesh(this.previewGeometry, this.previewMaterials.ok));
    }
    this.preview.children.forEach((mesh, i) => {
      const tile = tiles[i];
      mesh.visible = !!tile;
      if (!tile) return;
      mesh.position.set(tile.x + 0.5, 0.025, tile.z + 0.5);
      mesh.material = isOk(tile) ? okMaterial : this.previewMaterials.blocked;
    });
  }

  #setHoverPart(target) {
    this.selection.setHover(target);
    this.dom.style.cursor = target ? 'pointer' : '';
  }

  #cancelDrag() {
    this.drag = null;
    this.#showTilePreview([]);
  }

  #bulldozeAlong(from, to) {
    for (const { x, z } of lPath(from, to)) this.city.bulldoze(x, z);
  }

  #bindEvents() {
    const el = this.dom;

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.iso.isPanButton(e)) return;
      if (this.tool === 'select') {
        const target = this.selection.pick(e.clientX, e.clientY);
        if (target) this.selection.select(target);
        else this.selection.clear();
        return;
      }
      const tile = this.#tileAt(e);
      if (!tile) return;
      el.setPointerCapture(e.pointerId);

      if (this.tool === 'house') {
        this.city.placeHouse(tile.x, tile.z);
      } else if (this.tool === 'building') {
        this.city.placeBuilding(tile.x, tile.z);
      } else if (this.tool === 'station') {
        this.city.placeStation(tile.x, tile.z, this.stationFacing);
      } else if (this.tool === 'road' || this.tool === 'rail') {
        this.drag = { start: tile, last: tile };
        this.#showTilePreview([tile]);
      } else if (this.tool === 'bulldoze') {
        this.drag = { start: tile, last: tile };
        this.city.bulldoze(tile.x, tile.z);
      }
      this.#updateCursor();
    });

    el.addEventListener('pointermove', (e) => {
      this.hover = this.#tileAt(e);
      if (this.tool === 'select') this.#setHoverPart(this.selection.pick(e.clientX, e.clientY));
      if (this.drag && this.hover) {
        if (this.tool === 'road' || this.tool === 'rail') {
          this.#showTilePreview(lPath(this.drag.start, this.hover));
        } else if (this.tool === 'bulldoze') {
          this.#bulldozeAlong(this.drag.last, this.hover);
        }
        this.drag.last = this.hover;
      }
      this.#updateCursor();
    });

    el.addEventListener('pointerup', (e) => {
      if (e.button !== 0 || !this.drag) return;
      if (this.tool === 'road') {
        for (const { x, z } of lPath(this.drag.start, this.drag.last)) this.city.placeRoad(x, z);
      } else if (this.tool === 'rail') {
        for (const { x, z } of lPath(this.drag.start, this.drag.last)) this.city.placeRail(x, z);
      }
      this.#cancelDrag();
      this.#updateCursor();
    });

    el.addEventListener('pointerleave', () => {
      this.hover = null;
      this.#setHoverPart(null);
      this.#updateCursor();
    });

    window.addEventListener('keydown', (e) => {
      const tool = TOOLS.find((t) => t.key === e.code);
      if (tool) this.setTool(tool.id);
      if (e.code === 'KeyR' && this.tool === 'station') {
        this.stationFacing = (this.stationFacing + 1) % 4;
        this.#updateCursor();
      }
      if (e.code === 'Escape') {
        // Esc backs out one step: a road drag, then the open card, then the tool.
        if (this.drag) this.#cancelDrag();
        else if (this.selection.selected) this.selection.clear();
        else this.setTool('select');
      }
    });
  }
}
