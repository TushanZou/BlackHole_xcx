const { mkdirSync, readFileSync, writeFileSync, existsSync, unlinkSync } = require('node:fs');
const { resolve, join } = require('node:path');
const { registerHooks } = require('node:module');
const { gzipSync } = require('node:zlib');
const { decorate, exportMesh } = require('./unity-model-art.cjs');

const sourceRoot = resolve(process.argv[2] ?? join(__dirname, '..'));
const unityRoot = join(__dirname, '..', 'unity');
const scripts = join(sourceRoot, 'game-src', 'scripts');
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.includes('/game-src/scripts/') && /^\.\/\w+$/.test(specifier)) {
      return next(specifier + '.ts', context);
    }
    return next(specifier, context);
  },
});

const { createMapWorld } = require(join(scripts, 'MapPopulation.ts'));
const { Geometry, modelTint, modelGeometry, groundGeometry } = require(join(scripts, 'City.ts'));
const { sceneryMeshKey, sceneryGeometry, themeGround } = require(join(scripts, 'ThemeGeometry.ts'));
const { MAP_CHOICES, RAIL_DECK } = require(join(scripts, 'ThemeMaps.ts'));
const { CityStressTest } = require(join(scripts, 'Performance.ts'));
const { CITY_CAMERA_OFFSET, CITY_CAMERA_START_HALF_HEIGHT, MOVE_SPEED, movementStep } =
  require(join(scripts, 'DirectionControl.ts'));
const { LIMIT, START_X, START_Z, ROUND_SECONDS, MAX_DIAMETER, radiusFor, MAP_SCALE } =
  require(join(scripts, 'World.ts'));
hooks.deregister();

function serializeRoute(route) {
  if (!route) return null;
  const { x, z, yaw, length, speed, offset, journey } = route;
  return { x, z, yaw, length, speed, offset, journey: journey ?? null };
}

function mapData(choice, world, theme) {
  const targetIds = new Map(world.targets.map((target, i) => [target, i]));
  const meshes = [];
  const meshIds = new Map();
  const targets = world.targets.map(target => {
    const { spawn, form } = target;
    const tint = spawn.scenery ? spawn.color : modelTint(spawn.kind, spawn.color);
    const key = spawn.scenery ? sceneryMeshKey(spawn.scenery, tint) : spawn.kind + '-' + tint;
    if (!meshIds.has(key)) {
      meshIds.set(key, meshes.length);
      const base = spawn.scenery ?
        sceneryGeometry(spawn.scenery, tint) : modelGeometry(spawn.kind, tint);
      meshes.push(decorate(Geometry, base, spawn, MAP_SCALE, RAIL_DECK));
    }
    return {
      mesh: meshIds.get(key), label: form.label, kind: spawn.kind, shape: spawn.scenery?.shape ?? '',
      x: spawn.x, z: spawn.z, yaw: spawn.yaw, decorative: !!spawn.decorative,
      hidden: target.initiallyHidden, vehicle: target.vehicle, fallStyle: target.fallStyle, pivotY: target.pivotY,
      diameter: form.diameter, mass: form.mass, width: form.width, length: form.length,
      height: form.height, duration: form.duration, route: serializeRoute(spawn.route),
      guideway: (world.guideways.get(target) ?? []).map(track => targetIds.get(track)),
    };
  });

  // World-bound stages already have the same scaled coordinates and object IDs used for play.
  const interactions = world.interactions.map(({ spec, controls, stages }) => ({
    name: spec.name, hint: spec.hint, notice: spec.notice, mode: spec.mode,
    deadline: spec.deadline ?? ROUND_SECONDS,
    controls: controls.map(target => targetIds.get(target)),
    stages: stages.map(({ spec: stage, target }) => ({
      target: targetIds.get(target), anyChoice: stage.choice === undefined, choice: stage.choice ?? 0,
      delay: stage.delay ?? 0, route: serializeRoute(stage.route),
      motion: stage.motion ? {
        ...stage.motion, x: stage.motion.to[0], z: stage.motion.to[1],
        hasFromY: stage.motion.fromY !== undefined, hasPitch: stage.motion.pitch !== undefined,
      } : null,
    })),
  }));
  const ground = exportMesh(theme ? themeGround(theme) : groundGeometry(), theme, true);
  const stress = new CityStressTest(createMapWorld(choice.id).world, 0, choice.id);
  return {
    schema: 2, id: choice.id, sky: theme?.sky ?? 0xA3BAAD, rim: theme?.accent ?? 0x66D1B8,
    limit: LIMIT, scale: MAP_SCALE, startX: START_X, startZ: START_Z,
    roundSeconds: ROUND_SECONDS, maxRadius: MAX_DIAMETER / 2, startRadius: radiusFor(0), moveSpeed: MOVE_SPEED,
    cameraOffset: CITY_CAMERA_OFFSET.map(axis => axis * (choice.id === 'cyberpunk' ? 2 : 1)),
    halfHeight: CITY_CAMERA_START_HALF_HEIGHT,
    ground, meshes, targets, interactions,
    milestones: world.unlocks.map(({ label, diameter }) => ({ label, diameter })),
    barriers: world.barriers.map(target => targetIds.get(target)),
    stressRoute: stress.route.map(([x,z]) => ({x,z})), stressTargets: stress.required,
  };
}

function writeChanged(path, content) {
  const bytes = Buffer.isBuffer(content) ? content : Buffer.from(content);
  if (!existsSync(path) || !readFileSync(path).equals(bytes)) writeFileSync(path, bytes);
}

function replay(world) {
  const fixture = [];
  const checkpoints = new Set([1, 12, 24, 48, 120, 240, 384, 552, 568, 720, 920, 1810]);
  world.start();
  for (let i = 1; i <= 1810; i++) {
    const direction = i < 120 ? { x: .8, z: -.6 } : i < 180 ? { x: -.6, z: -.8 } : null;
    const dt = i <= 240 ? .025 : .125;
    const movement = {};
    movementStep(direction, dt, movement);
    world.step(dt, movement.x, movement.z);
    if (!checkpoints.has(i)) continue;
    fixture.push({
      frame: i, phase: world.phase, x: world.x, z: world.z, time: world.time,
      mass: world.mass, score: world.score, count: world.count, radius: world.radius, activeFalls: world.activeFalls,
      moving: world.moving.map(target => ({
        index: world.targets.indexOf(target), x: target.x, z: target.z, yaw: target.yaw,
        present: target.present, state: target.state,
      })),
      notice: world.journeyNotice,
    });
  }
  return fixture;
}

function interactionReplays(world) {
  const targetIds = new Map(world.targets.map((target, index) => [target, index]));
  return world.interactions.map(({ spec, controls, stages }, index) => {
    const watch = [...new Set([...controls, ...stages.map(stage => stage.target)])];
    const stops = [];
    world.reset();
    world.start();
    const visit = (x, z, frames) => {
      world.x = x;
      world.z = z;
      for (let i = 0; i < frames; i++) world.step(.025);
      stops.push({
        x, z, frames, score: world.score, notice: world.interactionNotice,
        targets: watch.map(target => ({
          index: targetIds.get(target), x: target.x, y: target.y, z: target.z, yaw: target.yaw, pitch: target.pitch,
          state: target.state, present: target.present,
        })),
      });
    };
    for (const target of spec.mode === 'all' ? controls : controls.slice(0, 1)) visit(target.x, target.z, 32);
    if (!world.interactions[index].fired) throw new Error('Could not trigger Cocos interaction: ' + spec.name);
    visit(-LIMIT, -LIMIT, 250);
    return { name: spec.name, stops };
  });
}

const output = join(unityRoot, 'Assets', 'Resources', 'Generated');
const maps = join(output, 'Maps');
mkdirSync(maps, { recursive: true });
const fixture = { maps: [] };
for (const choice of MAP_CHOICES) {
  const { world, theme } = createMapWorld(choice.id);
  const data = mapData(choice, world, theme);
  const compressed = gzipSync(JSON.stringify(data));
  writeChanged(join(maps, choice.id + '.bytes'), compressed);
  if (process.argv[3]) fixture.maps.push({ id: choice.id, checkpoints: replay(world), interactions: interactionReplays(world) });
  console.log(choice.id + ': ' + data.targets.length + ' objects, ' + data.interactions.length +
    ' interactions, ' + Math.round(compressed.length / 1024) + ' KiB');
}
writeChanged(join(output, 'maps.json'), JSON.stringify({
  maps: MAP_CHOICES.map(({ id, name, detail, accent }) => ({ id, name, detail, accent })),
}) + '\n');
for (const sound of ['swallow-light', 'swallow-heavy']) {
  writeChanged(join(output, sound + '.wav'), readFileSync(join(sourceRoot, 'game-src', 'resources', sound + '.wav')));
}
const legacyTown = join(output, 'town.json');
if (existsSync(legacyTown)) unlinkSync(legacyTown);
if (process.argv[3]) writeChanged(resolve(process.argv[3]), JSON.stringify(fixture) + '\n');
