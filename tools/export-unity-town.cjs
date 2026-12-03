const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { resolve, dirname, join } = require('node:path');
const { registerHooks } = require('node:module');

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
const { modelTint, modelGeometry, groundGeometry } = require(join(scripts, 'City.ts'));
const { sceneryMeshKey, sceneryGeometry } = require(join(scripts, 'ThemeGeometry.ts'));
const { CITY_CAMERA_OFFSET, CITY_CAMERA_START_HALF_HEIGHT, MOVE_SPEED, movementStep } =
  require(join(scripts, 'DirectionControl.ts'));
const { LIMIT, START_X, START_Z, ROUND_SECONDS, MAX_DIAMETER, radiusFor, MAP_SCALE } =
  require(join(scripts, 'World.ts'));
hooks.deregister();

const { world } = createMapWorld('town');
const targetIds = new Map(world.targets.map((target, i) => [target, i]));
const meshes = [];
const meshIds = new Map();
const targets = world.targets.map(target => {
  const { spawn, form } = target;
  const tint = spawn.scenery ? spawn.color : modelTint(spawn.kind, spawn.color);
  const key = spawn.scenery ? sceneryMeshKey(spawn.scenery, tint) : spawn.kind + '-' + tint;
  if (!meshIds.has(key)) {
    meshIds.set(key, meshes.length);
    meshes.push(spawn.scenery ? sceneryGeometry(spawn.scenery, tint) : modelGeometry(spawn.kind, tint));
  }
  return {
    mesh: meshIds.get(key), label: form.label, kind: spawn.kind, x: spawn.x, z: spawn.z, yaw: spawn.yaw,
    decorative: !!spawn.decorative, hidden: target.initiallyHidden, vehicle: target.vehicle,
    fallStyle: target.fallStyle, pivotY: target.pivotY,
    diameter: form.diameter, mass: form.mass, width: form.width, length: form.length,
    height: form.height, duration: form.duration, route: serializeRoute(spawn.route),
  };
});

function serializeRoute(route) {
  if (!route) return null;
  const { x, z, yaw, length, speed, offset, journey, guideway } = route;
  if (guideway?.length) throw new Error('Guideways need a Unity importer before exporting this map');
  return { x, z, yaw, length, speed, offset, journey: journey ?? null };
}

// Use the world-bound stages, so target identity and the scaled scripted paths match the game.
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

const town = {
  schema: 1, limit: LIMIT, scale: MAP_SCALE, startX: START_X, startZ: START_Z,
  roundSeconds: ROUND_SECONDS, maxRadius: MAX_DIAMETER / 2, startRadius: radiusFor(0), moveSpeed: MOVE_SPEED,
  cameraOffset: CITY_CAMERA_OFFSET, halfHeight: CITY_CAMERA_START_HALF_HEIGHT,
  ground: groundGeometry(), meshes, targets, interactions, barriers: world.barriers.map(target => targetIds.get(target)),
};

const output = join(unityRoot, 'Assets', 'Resources', 'Generated', 'town.json');
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(town) + '\n');
for (const sound of ['swallow-light', 'swallow-heavy']) {
  writeFileSync(join(dirname(output), sound + '.wav'), readFileSync(join(sourceRoot, 'game-src', 'resources', sound + '.wav')));
}
console.log('Old Town: ' + targets.length + ' targets, ' + meshes.length + ' shared meshes, ' + interactions.length + ' interactions.');

// Explicitly requested by the parity check, never imported into the client build.
if (process.argv[3]) {
  const fixture = [];
  const checkpoints = new Set([1, 12, 24, 48, 120, 240, 720, 1810]);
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
    });
  }
  writeFileSync(resolve(process.argv[3]), JSON.stringify(fixture) + '\n');
}
