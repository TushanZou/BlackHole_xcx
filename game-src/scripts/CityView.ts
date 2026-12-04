import { Camera, Color, EffectAsset, Material, Mesh, MeshRenderer, Node, Vec3, Vec4, director, gfx, utils, view } from 'cc';
import { Geometry, groundGeometry, modelGeometry, modelTint } from './City';
import type { VertexData } from './City';
import { CityShadows } from './CityShadows';
import { sceneryGeometry, sceneryMeshKey, themeGround } from './ThemeGeometry';
import type { ThemeMap } from './ThemeMaps';
import { CITY_CAMERA_OFFSET, CITY_CAMERA_START_HALF_HEIGHT, CITY_DESIGN_SIZE, GROUND_UP_SCALE } from './DirectionControl';
import { LIMIT, START_X, START_Z, World } from './World';
import type { Target } from './World';

const RAD_TO_DEG = 180 / Math.PI;
const CHUNK_SIZE = 16;
const AIM = new Vec3();
const HINT_LIMIT = 6;

type Model = {
  target: Target; node: Node; renderer: MeshRenderer; standing: Material;
  x: number; y: number; z: number; pitch: number; yaw: number; roll: number; holeClipped: boolean;
};
type Chunk = {
  node: Node; actors: Model[];
  minSide: number; maxSide: number; minFront: number; maxFront: number;
};
type Speck = { node: Node; age: number; duration: number; x: number; z: number; dx: number; dz: number; size: number };

export class CityView {
  readonly camera: Camera;
  readonly eye: Node;
  readonly root: Node;
  private readonly eyeOffset: readonly number[];
  private readonly chunks = new Map<string, Chunk>();
  private readonly meshes = new Map<string, Mesh>();
  private readonly ground: Material;
  private readonly solid: Material;
  private readonly walking: Material;
  private readonly holeClipped: Material;
  private readonly hintMaterial: Material;
  private readonly hintColor = new Vec4(1,.86,.44,1);
  private readonly hintTargets: Target[] = [];
  private readonly hints: { node: Node; renderer: MeshRenderer }[] = [];
  private readonly pivot = new Vec3();
  private readonly turnedPivot = new Vec3();
  private readonly shadowMaterial: Material;
  private readonly shadowBatch: CityShadows;
  private readonly shadowMesh: Mesh;
  private readonly shadowRenderer: MeshRenderer;
  private shadowCount = 0;
  private readonly hole = new Vec4();
  private readonly dust: Speck[] = [];
  private dustCursor = 0;
  private focalX = START_X;
  private focalZ = START_Z;
  private zoom: number = CITY_CAMERA_START_HALF_HEIGHT;
  private visibleWidth: number = CITY_DESIGN_SIZE[0];
  private visibleHeight: number = CITY_DESIGN_SIZE[1];
  dustLimit = 32;
  visibleCount = 0;

  constructor(parent: Node, effect: EffectAsset, world: World, theme?: ThemeMap) {
    // Pull back along the same orthographic sight line to clear the tall roof near the camera.
    this.eyeOffset = CITY_CAMERA_OFFSET.map(axis => axis * (theme?.id === 'cyberpunk' ? 2 : 1));
    this.root = new Node(theme?.name ?? '三维街区');
    parent.addChild(this.root);
    this.eye = new Node('斜俯视镜头');
    this.root.addChild(this.eye);
    this.camera = this.eye.addComponent(Camera);
    this.camera.projection = Camera.ProjectionType.ORTHO;
    this.camera.clearFlags = Camera.ClearFlag.SOLID_COLOR;
    this.camera.clearColor = Color.fromHEX(new Color(), theme?.sky ?? 0xA3BAAD);
    this.camera.visibility = 1 << 30;
    this.camera.near = .1;
    this.camera.far = 180;
    this.camera.priority = 0;

    const instancing = director.root?.device.hasFeature(gfx.Feature.INSTANCED_ARRAYS) ?? false;
    this.solid = this.material(effect, { USE_INSTANCING: instancing });
    this.walking = this.material(effect, { USE_INSTANCING: instancing, CITY_WALK: true });
    this.holeClipped = this.material(effect, { USE_INSTANCING: instancing, CITY_HOLE: true, CITY_CLIP: true });
    this.hintMaterial = new Material();
    this.hintMaterial.initialize({ effectAsset: effect, technique: 2 });
    for (let i=0; i<HINT_LIMIT; i++) {
      const node = new Node('可吞目标描边');
      this.root.addChild(node);
      const renderer = node.addComponent(MeshRenderer);
      renderer.setMaterial(this.hintMaterial,0);
      node.active = false;
      this.hints.push({node,renderer});
    }
    this.ground = this.material(effect, { CITY_HOLE: true, CITY_GROUND: true });
    if (theme) {
      const { r, g, b } = Color.fromHEX(new Color(), theme.accent);
      this.ground.setProperty('rimColor', new Vec4(r/255, g/255, b/255, 1));
    }
    this.addMesh('地面', theme ? themeGround(theme) : groundGeometry(), this.ground);
    const bottom = new Geometry();
    const bottomSpan = (LIMIT + 24) * 2;
    bottom.plane(0, -12.6, 0, bottomSpan, bottomSpan, 0x142329);
    this.addMesh('洞底', bottom.data, this.solid);

    this.shadowMaterial = new Material();
    this.shadowMaterial.initialize({ effectAsset: effect, technique: 1 });
    this.shadowBatch = new CityShadows(world.targets.length);
    // One shared mesh for the visible shadows. Only the populated quads are uploaded.
    this.shadowMesh = utils.MeshUtils.createDynamicMesh(0, {
      ...this.shadowBatch.geometry(1),
      minPos: new Vec3(-LIMIT-8, .01, -LIMIT-8),
      maxPos: new Vec3(LIMIT+8, .03, LIMIT+8),
    }, undefined, {
      maxSubMeshes: 1,
      maxSubMeshVertices: world.targets.length * 4,
      maxSubMeshIndices: world.targets.length * 6,
    });
    const shadowNode = new Node('街景软阴影');
    this.root.addChild(shadowNode);
    this.shadowRenderer = shadowNode.addComponent(MeshRenderer);
    this.shadowRenderer.mesh = this.shadowMesh;
    this.shadowRenderer.setMaterial(this.shadowMaterial, 0);
    shadowNode.active = false;

    for (const target of world.targets) {
      const chunk = this.chunkFor(target);
      const node = new Node(target.form.label);
      chunk.node.addChild(node);
      const renderer = node.addComponent(MeshRenderer);
      const standing = target.spawn.kind === 'person' && target.spawn.route ? this.walking : this.solid;
      renderer.mesh = this.getModel(target);
      renderer.setMaterial(standing, 0);
      chunk.actors.push({ node, renderer, target, standing, x: NaN, y: NaN, z: NaN,
        pitch: NaN, yaw: NaN, roll: NaN, holeClipped: false });
    }
    const dust = new Geometry();
    dust.box(0, 0, 0, .11, .11, .11, 0xF2D7AA);
    const dustMesh = this.mesh('dust', dust.data);
    for (let i = 0; i < this.dustLimit; i++) {
      const node = new Node('尘粒');
      this.root.addChild(node);
      const renderer = node.addComponent(MeshRenderer);
      renderer.mesh = dustMesh;
      renderer.setMaterial(this.solid, 0);
      node.active = false;
      this.dust.push({ node, age: 0, duration: 0, x: 0, z: 0, dx: 0, dz: 0, size: 0 });
    }
    this.reset(world);
  }

  private chunkFor(target: Target) {
    const { x, z, route } = target.spawn;
    const legs = route?.journey?.legs;
    const last = legs?.[legs.length-1];
    const endX = last ? last.x + last.dx*last.length : route ? x + Math.sin(route.yaw)*route.length : x;
    const endZ = last ? last.z + last.dz*last.length : route ? z + Math.cos(route.yaw)*route.length : z;
    const column = Math.floor((x + endX) / (2 * CHUNK_SIZE));
    const row = Math.floor((z + endZ) / (2 * CHUNK_SIZE));
    const key = route?.journey ? `journey:${route.x},${route.z}` : `${column},${row}`;
    let chunk = this.chunks.get(key);
    if (!chunk) {
      const node = new Node('街区');
      node.active = false;
      this.root.addChild(node);
      chunk = { node, actors: [], minSide: Infinity, maxSide: -Infinity, minFront: Infinity, maxFront: -Infinity };
      this.chunks.set(key, chunk);
    }
    const startSide = .8*x - .6*z;
    const endSide = .8*endX - .6*endZ;
    const startFront = (.6*x + .8*z) / GROUND_UP_SCALE;
    const endFront = (.6*endX + .8*endZ) / GROUND_UP_SCALE;
    const margin = Math.max(target.form.width, target.form.length) * .85 + 1;
    const heightMargin = target.form.height * .80;
    chunk.minSide = Math.min(chunk.minSide, Math.min(startSide, endSide) - margin);
    chunk.maxSide = Math.max(chunk.maxSide, Math.max(startSide, endSide) + margin);
    chunk.minFront = Math.min(chunk.minFront, Math.min(startFront, endFront) - margin - heightMargin);
    chunk.maxFront = Math.max(chunk.maxFront, Math.max(startFront, endFront) + margin + heightMargin);
    for (const leg of legs ?? []) {
      const side = .8*leg.x - .6*leg.z;
      const front = (.6*leg.x + .8*leg.z) / GROUND_UP_SCALE;
      const lastSide = side + (.8*leg.dx-.6*leg.dz)*leg.length;
      const lastFront = front + (.6*leg.dx+.8*leg.dz)*leg.length/GROUND_UP_SCALE;
      chunk.minSide = Math.min(chunk.minSide,side-margin,lastSide-margin);
      chunk.maxSide = Math.max(chunk.maxSide,side+margin,lastSide+margin);
      chunk.minFront = Math.min(chunk.minFront,front-margin-heightMargin,lastFront-margin-heightMargin);
      chunk.maxFront = Math.max(chunk.maxFront,front+margin+heightMargin,lastFront+margin+heightMargin);
    }
    for (const [x,z] of target.interactionBounds ?? []) {
      const side = .8*x - .6*z;
      const front = (.6*x + .8*z) / GROUND_UP_SCALE;
      chunk.minSide = Math.min(chunk.minSide,side-margin);
      chunk.maxSide = Math.max(chunk.maxSide,side+margin);
      chunk.minFront = Math.min(chunk.minFront,front-margin-heightMargin);
      chunk.maxFront = Math.max(chunk.maxFront,front+margin);
    }
    return chunk;
  }

  private mesh(name: string, geometry: VertexData) {
    const mesh = utils.createMesh(geometry, undefined, { calculateBounds: true });
    this.meshes.set(name, mesh);
    return mesh;
  }

  private addMesh(name: string, geometry: VertexData, material: Material) {
    const model = new Node(name);
    this.root.addChild(model);
    const renderer = model.addComponent(MeshRenderer);
    renderer.mesh = this.mesh(name, geometry);
    renderer.setMaterial(material, 0);
  }

  private getModel(target: Target) {
    const { spawn } = target;
    if (spawn.kind === 'scenery') {
      const form = spawn.scenery;
      const key = sceneryMeshKey(form, spawn.color);
      return this.meshes.get(key) ?? this.mesh(key, sceneryGeometry(form, spawn.color));
    }
    const { kind } = spawn;
    const color = modelTint(kind, spawn.color);
    const key = `${kind}-${color}`;
    return this.meshes.get(key) ?? this.mesh(key, modelGeometry(kind, color));
  }

  private material(effectAsset: EffectAsset, defines: Record<string, boolean>) {
    const material = new Material();
    material.initialize({ effectAsset, defines });
    return material;
  }

  reset(world: World) {
    this.focalX = world.x;
    this.focalZ = world.z;
    this.zoom = CITY_CAMERA_START_HALF_HEIGHT + (world.radius - .75) * 1.82;
    const [dx, dy, dz] = this.eyeOffset;
    this.eye.setPosition(world.x + dx, dy, world.z + dz);
    // The camera translates and zooms but never rotates while dragging.
    this.eye.lookAt(AIM.set(world.x, 0, world.z));
    this.camera.orthoHeight = this.zoom;
    for (const speck of this.dust) speck.node.active = false;
    this.render(world, 0);
  }

  burst(target: Target) {
    if (target.form.mass < 8 || !this.dustLimit) return;
    const count = Math.min(this.dustLimit, target.form.mass < 45 ? 7 : 16);
    for (let i = 0; i < count; i++) {
      const speck = this.dust[this.dustCursor++ % this.dustLimit];
      const angle = i * 2.4 + this.dustCursor * .19;
      const distance = target.form.width * (.16 + i%3*.09);
      speck.dx = Math.cos(angle);
      speck.dz = Math.sin(angle);
      speck.x = target.fallX + distance * speck.dx;
      speck.z = target.fallZ + distance * speck.dz;
      speck.age = 0;
      speck.duration = .24 + (i%4)*.04;
      speck.size = target.form.mass >= 45 ? 1.72 : .98;
      speck.node.setPosition(speck.x, .03, speck.z);
      speck.node.active = true;
    }
  }

  render(world: World, dt: number) {
    const size = view.getVisibleSize();
    this.visibleHeight = size.height;
    this.visibleWidth = size.width;
    const zoomLerp = 1 - Math.exp(-3.7 * dt);
    const oldZoom = this.zoom;
    this.zoom += (CITY_CAMERA_START_HALF_HEIGHT + (world.radius - .75) * 1.82 - this.zoom) * zoomLerp;
    if (this.zoom !== oldZoom) this.camera.orthoHeight = this.zoom;
    // Keep the camera centered on the position used for gameplay.
    if (world.x !== this.focalX || world.z !== this.focalZ) {
      this.focalX = world.x;
      this.focalZ = world.z;
      const [dx, dy, dz] = this.eyeOffset;
      this.eye.setPosition(this.focalX + dx, dy, this.focalZ + dz);
    }
    const pulse = Math.max(world.pulse * .68, world.impact);
    if (this.hole.x !== world.x || this.hole.y !== world.z || this.hole.z !== world.radius || this.hole.w !== pulse) {
      this.hole.set(world.x, world.z, world.radius, pulse);
      this.ground.setProperty('hole', this.hole);
      this.holeClipped.setProperty('hole', this.hole);
      this.shadowMaterial.setProperty('hole', this.hole);
    }
    this.visibleCount = 0;
    this.shadowBatch.count = 0;
    const halfWidth = this.zoom * this.visibleWidth / this.visibleHeight;
    const cameraSide = .8*this.focalX - .6*this.focalZ;
    const cameraFront = (.6*this.focalX + .8*this.focalZ) / GROUND_UP_SCALE;
    for (const chunk of this.chunks.values()) {
      // Preload adjacent chunks. The wider deactivation margin avoids toggling on small turns.
      const padding = chunk.node.active ? 7 : 3;
      if (chunk.minSide > cameraSide + halfWidth + padding ||
          chunk.maxSide < cameraSide - halfWidth - padding ||
          chunk.minFront > cameraFront + this.zoom + padding ||
          chunk.maxFront < cameraFront - this.zoom - padding) {
        if (chunk.node.active) chunk.node.active = false;
        continue;
      }
      this.renderChunk(chunk, halfWidth);
      if (!chunk.node.active) chunk.node.active = true;
    }
    const shadowCount = this.shadowBatch.count;
    if (shadowCount > 0) {
      this.shadowMesh.updateSubMesh(0, this.shadowBatch.geometry());
      this.shadowRenderer.node.active = true;
      if (shadowCount !== this.shadowCount) this.shadowRenderer.onGeometryChanged();
    } else if (this.shadowCount > 0) {
      this.shadowRenderer.node.active = false;
    }
    this.shadowCount = shadowCount;
    this.renderHints(world,halfWidth);
    for (const speck of this.dust) {
      if (!speck.node.active) continue;
      speck.age += dt;
      const t = speck.age / speck.duration;
      if (t >= 1) {
        speck.node.active = false;
        continue;
      }
      const size = (1-t) * speck.size;
      speck.node.setScale(size,size,size);
      speck.node.setPosition(speck.x + t * speck.dx, .04 + Math.sin(t*Math.PI)*.38, speck.z + t * speck.dz);
    }
  }

  private renderHints(world: World, halfWidth: number) {
    world.collectNewlyEdible(this.hintTargets,HINT_LIMIT+4);
    const opacity = world.hintOpacity;
    if (this.hintTargets.length && this.hintColor.w !== opacity) {
      this.hintColor.w = opacity;
      this.hintMaterial.setProperty('hintColor',this.hintColor);
    }
    let used = 0;
    const thickness = this.zoom * .0058;
    for (const target of this.hintTargets) {
      if (used === HINT_LIMIT) break;
      const { width, height, length } = target.form;
      const dx = target.x-this.focalX, dz = target.z-this.focalZ;
      const margin = Math.max(width,length)*.65;
      const front = (.6*dx+.8*dz) / GROUND_UP_SCALE;
      if (Math.abs(.8*dx-.6*dz) > halfWidth + margin || front < -this.zoom-margin ||
          front > this.zoom+margin+height*.75) continue;
      const {node,renderer} = this.hints[used++];
      const mesh = this.getModel(target);
      if (renderer.mesh !== mesh) renderer.mesh = mesh;
      const sx = 1 + thickness/width, sy = 1 + thickness/height, sz = 1 + thickness/length;
      node.setScale(sx,sy,sz);
      node.setRotationFromEuler(target.visualPitch*RAD_TO_DEG,target.yaw*RAD_TO_DEG,target.visualRoll*RAD_TO_DEG);
      // Scale the inverted hull around its center so it outlines the roof as well as the base.
      this.pivot.set(0,-thickness*(target.pivotY ? target.pivotY/height : .45),0);
      Vec3.transformQuat(this.turnedPivot,this.pivot,node.rotation);
      node.setPosition(target.x+this.turnedPivot.x,target.visualY+this.turnedPivot.y,target.z+this.turnedPivot.z);
      if (!node.active) node.active = true;
    }
    for (let i=used; i<this.hints.length; i++) {
      if (this.hints[i].node.active) this.hints[i].node.active = false;
    }
  }

  private renderChunk(chunk: Chunk, halfWidth: number) {
    for (const model of chunk.actors) {
      const { target, node } = model;
      if (!target.present || target.state === 'gone') {
        if (node.active) node.active = false;
        continue;
      }
      // Cocos culls individual meshes inside the active chunks.
      if (!node.active) node.active = true;
      const holeClipped = target.state === 'falling' || target.hasSupportTilt;
      if (model.holeClipped !== holeClipped) {
        model.holeClipped = holeClipped;
        model.renderer.setMaterial(holeClipped ? this.holeClipped : model.standing, 0);
      }
      const pitch = target.visualPitch, roll = target.visualRoll, y = target.visualY;
      const rotated = model.pitch !== pitch || model.yaw !== target.yaw || model.roll !== roll;
      if (rotated) {
        model.pitch = pitch;
        model.yaw = target.yaw;
        model.roll = roll;
        node.setRotationFromEuler(model.pitch * RAD_TO_DEG, model.yaw * RAD_TO_DEG, model.roll * RAD_TO_DEG);
      }
      if (model.x !== target.x || model.y !== y || model.z !== target.z || (rotated && target.pivotY)) {
        model.x = target.x;
        model.y = y;
        model.z = target.z;
        if (holeClipped && target.pivotY) {
          this.pivot.set(0,target.pivotY,0);
          Vec3.transformQuat(this.turnedPivot,this.pivot,node.rotation);
          node.setPosition(model.x-this.turnedPivot.x, model.y+target.pivotY-this.turnedPivot.y,
            model.z-this.turnedPivot.z);
        } else node.setPosition(model.x,model.y,model.z);
      }
      const relX = target.x - this.focalX;
      const relZ = target.z - this.focalZ;
      const side = .8*relX - .6*relZ;
      const front = (.6*relX + .8*relZ) / GROUND_UP_SCALE;
      const margin = Math.max(target.form.width, target.form.length) * .71;
      if (Math.abs(side) <= halfWidth + margin && front >= -this.zoom - margin &&
          front <= this.zoom + margin + target.form.height * .75) {
        this.visibleCount++;
      }
      const shadowMargin = margin + target.form.height * .52 + .55;
      if (Math.abs(side) <= halfWidth + shadowMargin && Math.abs(front) <= this.zoom + shadowMargin) {
        this.shadowBatch.add(target);
      }
    }
  }

  destroy() {
    this.root.destroy();
    for (const mesh of this.meshes.values()) mesh.destroy();
    this.shadowMesh.destroy();
    this.shadowMaterial.destroy();
    this.ground.destroy();
    this.solid.destroy();
    this.walking.destroy();
    this.holeClipped.destroy();
    this.hintMaterial.destroy();
  }
}
