import * as THREE from 'three';
import { partOf } from '../assets/house.js';
import { CARDS } from './cards.js';

const OUTLINE_MARGIN = 0.012; // how far outlines stand off the part, in tiles

/**
 * See-through box filling an outline. A Box3Helper's lines are a cube from -1
 * to 1 that it scales to its box every frame, so a child of the same size
 * follows the box.
 */
function outlineFill(color, opacity) {
  const fill = new THREE.Mesh(
    new THREE.BoxGeometry(2, 2, 2),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
  );
  fill.visible = false;
  return fill;
}

/**
 * Hover and selection of a lot's parts ('house', 'garage', 'garage-slot',
 * the empty spot of a house without a garage, or 'car') and of stations
 * ('station'), with an outline box around
 * each and a card for the selected one. A garage slot also shows its
 * see-through ghost garage while hovered or selected.
 * A target is { x, z, part }: the lot's tile and which part of it.
 */
export class Selection {
  constructor({ world, city, iso, scene, card }) {
    Object.assign(this, { world, city, iso, card });
    this.hovered = null;
    this.selected = null;
    this.renderedLot = null; // lot object the card was last rendered for
    this.shownGhosts = new Set();

    // Outlines are boxes a little larger than the part, so their edges stand
    // clear of its faces (a building floor's box would otherwise sit on its
    // walls and trim bands, and hardly show).
    this.hoverBox = new THREE.Box3Helper(new THREE.Box3(), 0xffffff);
    this.hoverBox.material.transparent = true;
    this.hoverBox.material.opacity = 0.6;
    // Same treatment as hover (edges behind the building stay hidden), in yellow.
    this.selectedBox = new THREE.Box3Helper(new THREE.Box3(), 0xffd54a);
    this.selectedBox.material.transparent = true;
    this.selectedBox.material.opacity = 0.9;
    this.hoverBox.visible = this.selectedBox.visible = false;
    // Parts with userData.fill (a building's floors, thin slices of a
    // building) are also tinted, as an outline alone is hard to see on them.
    this.hoverBox.add(outlineFill(0xffffff, 0.22));
    this.selectedBox.add(outlineFill(0xffd54a, 0.3));
    scene.add(this.hoverBox, this.selectedBox);
  }

  /** The building part under a screen position, or null. */
  pick(clientX, clientY) {
    for (const hit of this.iso.raycast(clientX, clientY, this.world.objects.children)) {
      const part = partOf(hit.object);
      // Hidden meshes are still hit: skip parts that are hidden as a whole
      // (a street car with no road under it). A garage slot's hidden ghost is
      // fine: the slot itself is visible.
      if (!part || !part.group.visible) continue;
      const lot = this.#lotOf(hit.object);
      const { x, z } = this.world.worldToTile(lot.position);
      return { x, z, part: part.name };
    }
    return null;
  }

  setHover(target) {
    this.hovered = target;
  }

  select(target) {
    this.selected = target;
    this.renderedLot = null; // render on the next update()
  }

  clear() {
    this.selected = null;
    this.renderedLot = null;
    this.card.hide();
  }

  /** Call every frame: keeps outlines and the card in sync with the world. */
  update() {
    const hoverGroup = this.#groupFor(this.hovered);
    const group = this.#groupFor(this.selected);
    this.#showGhosts([hoverGroup, group]);

    const showHover = hoverGroup && !this.#same(this.hovered, this.selected);
    this.hoverBox.visible = !!showHover;
    if (showHover) this.#outline(this.hoverBox, hoverGroup);

    if (!this.selected) {
      this.selectedBox.visible = false;
      return;
    }
    if (!group) {
      this.clear(); // bulldozed, or the part no longer exists
      this.selectedBox.visible = false;
      return;
    }

    this.selectedBox.visible = true;
    this.#outline(this.selectedBox, group);

    // The lot object is replaced when construction moves to the next stage.
    const lot = this.world.getTile(this.selected.x, this.selected.z).object;
    if (lot !== this.renderedLot) {
      // A part can name its card (several parked cars share one), else the part's name is the card.
      this.card.render(CARDS[group.userData.card ?? this.selected.part](this.#context(lot, group)));
      this.renderedLot = lot;
    }
    this.card.updateLive();

    const box = new THREE.Box3().setFromObject(group);
    const anchor = new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2);
    this.card.pinTo(this.iso.worldToScreen(anchor));
  }

  // ---------------------------------------------------------------------------

  #outline(helper, group) {
    helper.box.setFromObject(group).expandByScalar(OUTLINE_MARGIN);
    helper.children[0].visible = !!group.userData.fill;
  }

  /** Shows the ghost garage of any garage slot among `groups`, hides the rest. */
  #showGhosts(groups) {
    const ghosts = new Set(groups.map((g) => g?.userData.ghost).filter(Boolean));
    for (const ghost of this.shownGhosts) if (!ghosts.has(ghost)) ghost.visible = false;
    for (const ghost of ghosts) ghost.visible = true;
    this.shownGhosts = ghosts;
  }

  #context(lot, group) {
    const { x, z } = this.selected;
    return {
      x,
      z,
      lot,
      plan: lot.userData.plan,
      stage: lot.userData.stage,
      garageStage: lot.userData.garageStage,
      part: this.selected.part,
      group,
      city: this.city,
      select: (part) => this.select({ x, z, part }),
      drive: (spec) => this.onDrive?.({ group, spec, x, z }),
      refresh: () => { this.renderedLot = null; },
      close: () => this.clear(),
    };
  }

  #groupFor(target) {
    if (!target) return null;
    const tile = this.world.getTile(target.x, target.z);
    if (!tile?.object) return null;
    const group = tile.object.children.find((child) => child.userData.part === target.part);
    return group?.visible ? group : null;
  }

  /** The lot (direct child of world.objects) that an object belongs to. */
  #lotOf(object) {
    let o = object;
    while (o.parent && o.parent !== this.world.objects) o = o.parent;
    return o;
  }

  #same(a, b) {
    return !!a && !!b && a.x === b.x && a.z === b.z && a.part === b.part;
  }
}
