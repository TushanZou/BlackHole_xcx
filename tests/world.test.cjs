const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { patchWindowAdapter } = require('../tools/cocos-wechat-window-cache.cjs');
const { LIMIT, LAYOUT_LIMIT, MAP_SCALE, START_X, START_Z, MAX_DIAMETER, ROUND_SECONDS, Target, World,
  radiusFor, types } = require('../game-src/scripts/World.ts');
const { DirectionControl, movementStep, MOVE_SPEED, MOVE_VECTORS, GROUND_UP_SCALE } = require('../game-src/scripts/DirectionControl.ts');
const { CityShadows } = require('../game-src/scripts/CityShadows.ts');
// Mirror the editor's extensionless TypeScript imports for the map modules.
const resolveGeometry = require('node:module').registerHooks({
  resolve(specifier, context, next) {
    if (['./MapFeatures', './MapInteractions', './World'].includes(specifier) ||
        ((context.parentURL?.endsWith('/ThemeGeometry.ts') || context.parentURL?.endsWith('/MapPopulation.ts')) &&
          (specifier === './City' || specifier === './ThemeMaps')) ||
        (context.parentURL?.endsWith('/ThemeMaps.ts') && specifier === './ThemeDistricts')) {
      return next(specifier + '.ts', context);
    }
    return next(specifier, context);
  }
});
const { createSpawns, Geometry, groundGeometry, modelGeometry } = require('../game-src/scripts/City.ts');
const { CityStressTest, MotionProbe } = require('../game-src/scripts/Performance.ts');
const { MAP_FEATURES } = require('../game-src/scripts/MapFeatures.ts');
const { createMapWorld } = require('../game-src/scripts/MapPopulation.ts');
const { interactionLot, mapInteractions } = require('../game-src/scripts/MapInteractions.ts');
const { MAP_CHOICES, THEMES, THEME_CELL, WATER_BRIDGES, districtAt, lakeJoins, lakeOutline, mapScoreKey, requiresDryFoundation,
  themeShoreline, themeSpawns, themeWaterElevation } = require('../game-src/scripts/ThemeMaps.ts');
const { themeGround, sceneryGeometry } = require('../game-src/scripts/ThemeGeometry.ts');
resolveGeometry.deregister();

const dt = 1 / 60;

test('Cocos WeChat input reads native window metrics once per refresh', () => {
  const engine = '0,engineApi.getSafeArea=function(){var w=engineApi.getWindowInfo();return w.safeArea};';
  const patched = patchWindowAdapter(engine);
  assert.equal(patchWindowAdapter(patched), patched);
  let calls = 0;
  let clock = 500;
  let width = 390;
  const listeners = {};
  const native = {
    getWindowInfo() {
      assert.equal(this, adapter);
      calls++;
      return { windowWidth: width, pixelRatio: 3, safeArea: { left: 0 } };
    },
  };
  const adapter = {
    getWindowInfo: native.getWindowInfo,
    onWindowResize(handler) { listeners.resize = handler; },
    onShow(handler) { listeners.show = handler; },
  };
  vm.runInNewContext(patched, { engineApi: adapter, Date: { now: () => clock } });
  for (let event = 0; event < 587; event++) {
    assert.equal(adapter.getWindowInfo().windowWidth, 390);
    assert.equal(adapter.getWindowInfo().pixelRatio, 3);
    assert.equal(adapter.getWindowInfo().pixelRatio, 3);
  }
  assert.equal(calls, 1);
  width = 430;
  listeners.resize();
  assert.equal(adapter.getWindowInfo().windowWidth, 430);
  listeners.show();
  assert.equal(adapter.getSafeArea().left, 0);
  clock += 1000;
  assert.equal(adapter.getWindowInfo().windowWidth, 430);
  assert.equal(calls, 4);
  assert.notEqual(adapter.getWindowInfo, native.getWindowInfo);
});

test('movement probe reports comparable stages and separates frame intervals from input gaps', () => {
  const automatic = new MotionProbe('auto', 100);
  let clock = 100;
  for (const [stage, pixels, interval] of [['idle', 900000, 16], ['autoPan', 900000, 34], ['lowResolutionPan', 300000, 16]]) {
    assert.equal(automatic.stage, stage);
    while (automatic.stage === stage) {
      clock += interval;
      automatic.record(clock, 2, pixels, 42, 0);
    }
  }
  assert.equal(automatic.finished, true);
  assert.deepEqual(automatic.results.map(result => result.p95), [16, 34, 16]);
  assert.deepEqual(automatic.results.map(result => result.scenePixels), [900000, 900000, 300000]);
  assert.equal(automatic.results[0].updateP95, 2);

  const manual = new MotionProbe('drag', 100);
  manual.record(500, 1, 900000, 42, 0);
  assert.equal(manual.elapsed(500), 0);
  manual.touch(1000);
  manual.touch(1033);
  manual.releaseTouch();
  manual.touch(1500);
  manual.touch(1533);
  for (let frame = 0; frame <= 375; frame++) {
    manual.record(1000 + frame * 16, 3, 900000, 42, 1, true, frame % 3 !== 0);
  }
  assert.equal(manual.finished, true);
  assert.equal(manual.results[0].moveEvents, 4);
  assert.equal(manual.results[0].inputGapP95, 33);
  assert.equal(manual.results[0].p95, 16);
  assert.equal(manual.results[0].heldFramesWithoutMotion, 125);
});

test('360-degree input follows the screen angle at a fixed ground speed', () => {
  const control = new DirectionControl();
  const movement = { x: 0, z: 0 };
  control.begin(100, 200);
  control.point(111, 199);
  assert.deepEqual(control.direction, { x: 0, z: 0 });

  for (const degrees of [-165, -110, -45, 0, 26, 45, 90, 127, 170]) {
    const angle = degrees * Math.PI / 180;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    control.point(100 + 15 * x, 200 + 15 * y);
    const first = { ...control.direction };
    control.point(100 + 140 * x, 200 + 140 * y);
    const projectedX = .8 * first.x - .6 * first.z;
    const projectedY = (-.6 * first.x - .8 * first.z) / GROUND_UP_SCALE;
    assert.ok(Math.abs(projectedX * y - projectedY * x) < 1e-9);
    assert.ok(projectedX * x + projectedY * y > 0);
    assert.ok(Math.hypot(first.x - control.direction.x, first.z - control.direction.z) < 1e-9);
    for (let frame = 0; frame < 30; frame++) {
      movementStep(control.direction, dt, movement);
      assert.ok(Math.abs(Math.hypot(movement.x, movement.z) - MOVE_SPEED * dt) < 1e-9);
    }
  }

  control.point(104, 206);
  assert.deepEqual(control.direction, { x: 0, z: 0 });
  control.point(60, 202);
  control.stop();
  movementStep(control.direction, dt, movement);
  assert.deepEqual(movement, { x: 0, z: 0 });
  control.begin(10, 20);
  assert.deepEqual(control.direction, { x: 0, z: 0 });
});
function step(world, seconds) {
  for (let i = 0; i < Math.ceil(seconds / dt); i++) world.step(dt);
}

function layoutTarget(world, spawn) {
  return world.targets.find(({spawn: placed}) => placed.kind === spawn.kind && placed.scenery === spawn.scenery &&
    placed.x === spawn.x*MAP_SCALE && placed.z === spawn.z*MAP_SCALE && placed.color === spawn.color);
}

function visit(world, x, z) {
  const movement = { x: 0, z: 0 };
  for (const [positive, negative] of [['right', 'left'], ['up', 'down']]) {
    const axis = MOVE_VECTORS[positive];
    const signedDistance = () => (x - world.x) * axis.x + (z - world.z) * axis.z;
    for (let i = 0; i < 650; i++) {
      const distance = signedDistance();
      if (Math.abs(distance) <= MOVE_SPEED * dt / 2) break;
      movementStep(MOVE_VECTORS[distance > 0 ? positive : negative], dt, movement);
      world.step(dt, movement.x, movement.z);
    }
  }
  step(world, .55);
}

function visitLayout(world, x, z) {
  visit(world,x*MAP_SCALE,z*MAP_SCALE);
}

test('growth keeps the existing unlock thresholds and caps at 22.5 m', () => {
  for (const [mass, needed] of [[20, 3], [67, 5], [146, 7.2], [453, 12.5]]) {
    assert.ok(radiusFor(mass) * 2 >= needed);
    assert.ok(radiusFor(mass - 1) * 2 < needed);
  }
  assert.equal(MAX_DIAMETER, 22.5);
  assert.ok(radiusFor(1482) * 2 < MAX_DIAMETER);
  assert.equal(radiusFor(1483) * 2, MAX_DIAMETER);
  assert.equal(radiusFor(5000) * 2, MAX_DIAMETER);
  const basePlane = groundGeometry().positions.slice(0, 12);
  assert.ok(Math.abs(basePlane[0]) >= LIMIT + MAX_DIAMETER / 2);
  assert.ok(Math.abs(basePlane[2]) >= LIMIT + MAX_DIAMETER / 2);
});

test('a round remains playable until the three-minute countdown expires', () => {
  const w = new World([{ kind: 'box', x: START_X+5, z: START_Z, yaw: 0, color: 0 }]);
  assert.equal(ROUND_SECONDS, 180);
  assert.equal(w.remaining, 180);
  w.start();
  step(w, 120);
  assert.equal(w.phase, 'running');
  assert.equal(w.targets[0].state, 'standing');
  w.step(dt, 5, 0);
  step(w, 1);
  assert.equal(w.score, 10);
  assert.equal(w.targets[0].state, 'gone');
  step(w, 58);
  w.step(dt, 1, 0);
  assert.equal(w.phase, 'running');
  assert.equal(w.x, START_X+6);
  w.step(1, 5, 0);
  assert.equal(w.remaining, 0);
  assert.equal(w.phase, 'results');
  assert.equal(w.x, START_X+6);
  w.reset();
  assert.equal(w.remaining, 180);
});

test('a fast sweep captures each small item once and leaves the unsuitable car', () => {
  const w = new World([
    { kind: 'box', x: START_X+1, z: START_Z, yaw: 0, color: 1 },
    { kind: 'person', x: START_X+2, z: START_Z, yaw: 0, color: 1 },
    { kind: 'car', x: START_X+3, z: START_Z, yaw: 0, color: 1 },
  ]);
  w.start();
  w.step(dt, 5, 0);
  assert.equal(w.activeFalls, 2);
  assert.equal(w.targets[2].state, 'standing');
  assert.equal(w.score, 0);
  step(w, 1);
  assert.equal(w.mass, 4);
  assert.equal(w.count, 2);
  assert.equal(w.score, 40);
  step(w, 2);
  assert.equal(w.score, 40);
  w.reset();
  assert.equal(w.count, 0);
  assert.ok(w.targets.every(target => target.state === 'standing'));
});

test('pause freezes the countdown and falling objects still score at the end', () => {
  const w = new World([
    { kind: 'bus', x: START_X, z: START_Z+1.5, yaw: 0, color: 1 },
    { kind: 'car', x: START_X+7, z: START_Z, yaw: 0, color: 1 },
  ]);
  w.mass = 100;
  w.radius = radiusFor(w.mass);
  w.start();
  w.step(dt);
  const bus = w.targets[0];
  assert.equal(bus.state, 'falling');
  step(w, .1);
  assert.ok(bus.pitch < -.3 && bus.y < 0);
  w.pause();
  const time = w.time;
  const height = bus.y;
  step(w, 4);
  assert.equal(w.time, time);
  assert.equal(bus.y, height);
  w.resume();
  assert.equal(w.phase, 'running');
  w.time = ROUND_SECONDS - dt / 2;
  w.step(dt, 7, 0);
  assert.equal(w.phase, 'settling');
  assert.equal(w.x, START_X);
  assert.equal(w.targets[1].state, 'standing');
  step(w, 1);
  assert.equal(w.phase, 'results');
  assert.equal(w.count, 1);
  assert.equal(w.mass, 118);
  assert.equal(w.score, 180);
});

test('objects tip and descend at the contact edge without following the centre', () => {
  const car = new Target({ kind: 'car', x: 0, z: 3.8, yaw: 0, color: 0 });
  car.startFall(0, 0, 4);
  const entry = car.fallZ;
  assert.ok(entry > 3 && entry < 4);
  const done = car.updateFall(.20);
  assert.equal(done, false);
  assert.ok(car.pitch < -.5 && car.y < 0);
  assert.ok(Math.abs(car.z - entry) < .025);

  const box = new Target({ kind: 'box', x: .2, z: .1, yaw: 0, color: 0 });
  box.startFall(0, 0, 4);
  box.updateFall(.12);
  assert.ok(Math.abs(box.x - .2) + Math.abs(box.z - .1) < 1e-9);
  assert.ok(box.y < 0);
});

test('a passing hole lowers an oversized building toward its unsupported edge and lets it recover', () => {
  const world = new World([{ kind: 'shop', x: 0, z: 0, yaw: Math.PI / 2, color: 0 }]);
  const [shop] = world.targets;
  world.x = shop.form.length / 2 + world.radius + .05;
  world.z = 0;
  world.start();
  world.step(dt);
  assert.equal(shop.visualPitch, 0);
  assert.equal(world.blockedBySize, null);

  world.step(dt, -.65, 0);
  step(world, .2);
  assert.ok(shop.visualPitch > .12 && shop.visualY < -.2);
  assert.equal(shop.state, 'standing');
  assert.equal(world.blockedBySize, shop);
  assert.equal(world.activeFalls, 0);
  assert.equal(world.score, 0);
  assert.equal(world.mass, 0);

  world.pause();
  const leaning = [shop.visualPitch, shop.visualY];
  step(world, .2);
  assert.deepEqual([shop.visualPitch, shop.visualY], leaning);
  world.resume();
  world.step(dt, 5, 0);
  step(world, .5);
  assert.deepEqual([shop.visualPitch, shop.visualRoll, shop.visualY], [0, 0, 0]);
  assert.equal(world.blockedBySize, null);

  world.x = -(shop.form.length / 2 + world.radius + .05);
  world.step(dt, .65, 0);
  step(world, .2);
  assert.ok(shop.visualPitch < -.12 && shop.visualY < -.2);
  assert.equal(shop.state, 'standing');
  world.reset();
  assert.deepEqual([shop.visualPitch, shop.visualRoll, shop.visualY], [0, 0, 0]);
});

test('a fitting building starts falling from its current pose when the drawn rim crosses its base center', () => {
  const world = new World([{ kind: 'shop', x: 0, z: 0, yaw: Math.PI / 2, color: 0 }]);
  const [shop] = world.targets;
  world.mass = Math.ceil(((shop.form.diameter / 2) ** 2 - radiusFor(0) ** 2) / .085);
  world.radius = radiusFor(world.mass);
  world.x = world.radius + .05;
  world.z = 0;
  world.start();
  step(world, .2);
  const [pitch, height] = [shop.visualPitch, shop.visualY];
  assert.equal(shop.state, 'standing');
  assert.ok(pitch > .12 && height < -.2);
  assert.equal(world.blockedBySize, null);
  world.step(dt, -.1, 0);
  assert.equal(shop.state, 'falling');
  assert.ok(Math.abs(shop.visualPitch - pitch) < .08);
  assert.ok(Math.abs(shop.visualY - height) < .08);
  step(world, .8);
  assert.equal(shop.state, 'gone');
  assert.equal(world.count, 1);
  assert.equal(world.score, shop.form.mass * 10);
});

test('the growth hint selects nearby newly eligible targets, respects a cap and expires', () => {
  const spawn = (kind, dx) => ({ kind, x: START_X+dx, z: START_Z, yaw: 0, color: 0 });
  const world = new World([spawn('box',3),spawn('trafficLight',5),spawn('bench',4),spawn('bench',29)]);
  const hint = [];
  world.start();
  world.collectNewlyEdible(hint,2);
  assert.deepEqual(hint,[]);
  world.mass = 25;
  step(world,.3);
  world.collectNewlyEdible(hint,2);
  assert.deepEqual(hint.map(target => target.spawn.kind),['bench','trafficLight']);
  world.collectNewlyEdible(hint,1);
  assert.deepEqual(hint.map(target => target.spawn.kind),['bench']);
  world.pause();
  world.collectNewlyEdible(hint,2);
  assert.deepEqual(hint,[]);
  world.resume();
  step(world,1.2);
  world.collectNewlyEdible(hint,2);
  assert.deepEqual(hint,[]);
  world.reset('maximum');
  assert.equal(world.hintOpacity,0);
});

test('headquarters, train and theatre have different tilt directions and sink timing', () => {
  const shape = (id, kind) => {
    const spawn = themeSpawns(THEMES.find(map => map.id === id)).find(spawn => spawn.scenery.shape === kind);
    return new Target({ ...spawn, x: 0, z: 0, yaw: 0, route: undefined });
  };
  const tower = shape('cyberpunk','headquarters');
  const train = shape('cyberpunk','railTrain');
  const theatre = shape('ruins','amphitheater');
  for (const target of [tower,train,theatre]) {
    target.startFall(3,1,10);
    assert.equal(target.updateFall(target.form.duration*.20),false);
  }
  assert.equal(tower.y,0);
  assert.ok(tower.roll < 0);
  assert.ok(train.pitch > .6 && train.roll === 0 && train.pivotY > 6 && train.y < 0);
  assert.ok(theatre.roll < 0 && theatre.pitch === 0 && theatre.y < 0);
  for (const target of [tower,train,theatre]) {
    assert.equal(target.updateFall(target.form.duration),true);
    target.reset();
    assert.deepEqual([target.state,target.y,target.pitch,target.roll],['standing',0,0,0]);
  }
});

test('a car casts a soft ground shadow that separates during the tip and fades on descent', () => {
  const world = new World([{ kind: 'car', x: START_X, z: START_Z+1.25, yaw: 0, color: 0 }]);
  const car = world.targets[0];
  const shadows = new CityShadows(1);
  const sample = () => {
    shadows.count = 0;
    shadows.add(car);
    const { positions, colors, indices16 } = shadows.geometry();
    return {
      offsetX: (positions[0] + positions[6]) / 2 - car.x,
      height: positions[1],
      opacity: colors[3],
      indices: indices16.length,
    };
  };

  const parked = sample();
  assert.equal(parked.indices, 6);
  assert.ok(parked.offsetX < 0 && parked.opacity > 0);
  world.mass = 100;
  world.radius = radiusFor(world.mass);
  world.start();
  world.step(dt);
  assert.equal(car.state, 'falling');
  assert.equal(world.impact, 1);
  assert.equal(world.score, 0);
  step(world, .08);
  const tipping = sample();
  assert.equal(tipping.height, parked.height);
  assert.ok(tipping.offsetX < parked.offsetX);
  assert.ok(tipping.opacity < parked.opacity && tipping.opacity > 0);
  assert.ok(world.impact < 1);

  step(world, .26);
  assert.equal(car.state, 'falling');
  assert.equal(sample().indices, 0);
  step(world, .1);
  assert.equal(car.state, 'gone');
  assert.equal(sample().indices, 0);
});

test('street props are size-gated and fall from the edge as a single target', () => {
  const spawns = createSpawns();
  for (const kind of ['tree', 'trafficLight', 'stall', 'shelter', 'bench', 'lamp', 'planter',
    'parkingSign', 'swing', 'basketballHoop', 'marketStall', 'fuelPump', 'fuelCanopy', 'fountain', 'monument', 'van',
    'bollard', 'crate', 'barrel', 'bicycle', 'slide', 'greenhouse', 'container', 'parcel', 'flowerpot',
    'recyclingBin', 'shoppingCart', 'scooter', 'trafficBarrier', 'picnicTable', 'gazebo']) {
    const props = spawns.filter(spawn => spawn.kind === kind);
    assert.ok(props.length, kind + ' must be placed in the city');
    for (const spawn of props) {
      const world = World.fromLayout([spawn]);
      const target = world.targets[0];
      const { form } = target;
      world.x = target.x;
      world.z = target.z;
      world.start();
      world.radius = form.diameter / 2 - .01;
      world.step(dt);
      assert.equal(target.state, 'standing');

      world.mass = Math.max(0, Math.ceil(((form.diameter / 2) ** 2 - radiusFor(0) ** 2) / .085));
      world.radius = radiusFor(world.mass);
      world.x -= Math.sin(spawn.yaw) * world.radius * .95;
      world.z -= Math.cos(spawn.yaw) * world.radius * .95;
      world.step(dt);
      assert.equal(target.state, 'falling');
      const entryDistance = Math.hypot(target.fallX - world.x, target.fallZ - world.z);
      assert.ok(entryDistance > world.radius / 2 && entryDistance < world.radius);
      step(world, 1);
      assert.equal(target.state, 'gone');
      assert.equal(world.count, 1);
      assert.equal(world.score, form.mass * 10);

      world.reset();
      assert.equal(target.state, 'standing');
      assert.equal(target.x, target.spawn.x);
      assert.equal(target.z, target.spawn.z);
    }
  }
});

test('the 150 m town has six through roads and objects in every quarter', () => {
  assert.equal(LIMIT * 2, 150);
  const { positions, uvs, indices } = groundGeometry();
  const streets = [new Set(), new Set()];
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = indices.slice(i, i+3);
    if (uvs[triangle[0]*2] !== 1 || positions[triangle[0]*3+1] > 0) continue;
    const xs = triangle.map(vertex => positions[vertex*3]);
    const zs = triangle.map(vertex => positions[vertex*3+2]);
    if (Math.max(...zs) - Math.min(...zs) >= LIMIT*2) streets[0].add((Math.max(...xs)+Math.min(...xs))/2);
    if (Math.max(...xs) - Math.min(...xs) >= LIMIT*2) streets[1].add((Math.max(...zs)+Math.min(...zs))/2);
  }
  for (const axis of streets) assert.deepEqual([...axis].sort((a, b) => a-b), [-19.5,0,19.5]);

  const spawns = createMapWorld('town').world.targets.map(target => target.spawn);
  assert.ok(spawns.length >= 1900);
  const quarters = Array.from({ length: 4 }, () => []);
  for (const spawn of spawns) {
    assert.ok(Math.abs(spawn.x) <= LIMIT && Math.abs(spawn.z) <= LIMIT);
    const column = spawn.x < 0 ? 0 : 1;
    const row = spawn.z < 0 ? 0 : 1;
    quarters[row*2 + column].push(spawn);
    if (spawn.route) {
      const { length, yaw } = spawn.route;
      assert.ok(Math.abs(spawn.x + Math.sin(yaw) * length) <= LIMIT);
      assert.ok(Math.abs(spawn.z + Math.cos(yaw) * length) <= LIMIT);
    }
  }
  for (const quarter of quarters) {
    assert.ok(quarter.length >= 350);
    assert.ok(quarter.filter(spawn => spawn.kind === 'car' && spawn.route).length >= 8);
    assert.ok(new Set(quarter.map(spawn => spawn.kind)).size >= 35);
  }
  for (const kind of ['apartment','townHall','basketballHoop','marketStall','fuelPump','shelter','swing','fountain',
    'greenhouse','container','slide','bicycle','shoppingCart','gazebo']) {
    assert.ok(spawns.some(spawn => spawn.kind === kind), kind);
  }
});

test('animal maps add twenty edible animals and every map retains 70 percent of the original targets', () => {
  const animalShapes = {grassland:'pony',forest:'fish',desert:'camel',pirate:'fish',farm:'chicken'};
  const routeKey = ({spawn}) => [spawn.kind,spawn.scenery?.id,spawn.x,spawn.z,spawn.yaw].join(':');
  for (const map of MAP_CHOICES) {
    const { world, theme } = createMapWorld(map.id);
    const spawns = theme ? themeSpawns(theme) : createSpawns();
    const original = World.fromLayout(spawns,theme?.milestones,mapInteractions(map.id,spawns));
    const edible = world => world.targets.filter(target => !target.spawn.decorative);
    assert.equal(edible(world).length,Math.round(edible(original).length*.7),map.name);

    const originalMoving = new Set(edible(original).filter(target => target.route).map(routeKey));
    const moving = edible(world).filter(target => target.route);
    const movingKeys = new Set(moving.map(routeKey));
    assert.ok([...originalMoving].every(key => movingKeys.has(key)),map.name);
    const additions = moving.filter(target => !originalMoving.has(routeKey(target)));
    const animalShape = animalShapes[map.id];
    assert.equal(additions.length,animalShape ? 20 : 6,map.name);
    assert.equal(new Set(additions.map(routeKey)).size,additions.length,map.name);
    if (animalShape) assert.ok(additions.every(target => target.spawn.scenery?.shape === animalShape),map.name);
    assert.ok(additions.every(target => target.present),map.name);
    const positions = () => additions.map(({x,z}) => [x,z]);
    const resetPositions = positions();
    world.start();
    step(world,.1);
    const firstPositions = positions();
    step(world,.15);
    assert.ok(positions().every(([x,z],i) =>
      Math.hypot(x-firstPositions[i][0],z-firstPositions[i][1]) +
      Math.hypot(firstPositions[i][0]-resetPositions[i][0],firstPositions[i][1]-resetPositions[i][1]) > .04),map.name);
    world.pause();
    const paused = positions();
    step(world,.5);
    assert.deepEqual(positions(),paused,map.name);
    world.resume();
    world.mass = 1483;
    world.radius = radiusFor(world.mass);
    [world.x,world.z] = paused[0];
    step(world,1.5);
    assert.equal(additions[0].state,'gone',map.name);
    world.reset();
    assert.deepEqual(positions(),resetPositions,map.name);
    assert.ok(additions.every(target => target.present && target.state === 'standing'),map.name);

    for (const fish of additions.filter(target => target.spawn.scenery?.shape === 'fish')) {
      const { x, z, yaw, length } = fish.route;
      for (const [px,pz] of [[x,z],[x+Math.sin(yaw)*length,z+Math.cos(yaw)*length]]) {
        const col = Math.round(px/(MAP_SCALE*THEME_CELL))+3;
        const row = Math.round(pz/(MAP_SCALE*THEME_CELL))+3;
        assert.equal(theme.rows[row][col],'~',map.name);
      }
    }
  }
});

test('every compact map keeps objects, travel paths and mechanisms inside the playable area', () => {
  for (const map of MAP_CHOICES) {
    const { world } = createMapWorld(map.id);
    const inside = (x,z,label) => assert.ok(Math.max(Math.abs(x),Math.abs(z)) <= LIMIT+1e-7,
      `${map.name} ${label} is outside the map at ${x}, ${z}`);
    for (const target of world.targets) {
      const { spawn, route, interactionBounds, form } = target;
      inside(spawn.x,spawn.z,form.label);
      inside(target.x,target.z,form.label);
      for (const [x,z] of interactionBounds ?? []) inside(x,z,form.label);
      if (!route) continue;
      inside(route.x,route.z,form.label);
      if (route.journey) {
        for (const leg of route.journey.legs) {
          inside(leg.x,leg.z,form.label);
          inside(leg.x+leg.dx*leg.length,leg.z+leg.dz*leg.length,form.label);
        }
      } else {
        inside(route.x+Math.sin(route.yaw)*route.length,route.z+Math.cos(route.yaw)*route.length,form.label);
      }
    }
    world.start();
    world.step(dt,2*LIMIT,2*LIMIT);
    assert.deepEqual([world.x,world.z],[LIMIT,LIMIT],map.name);
    world.step(dt,-3*LIMIT,-3*LIMIT);
    assert.deepEqual([world.x,world.z],[-LIMIT,-LIMIT],map.name);
  }
});

test('land buildings, trees and shore props keep their whole footprint clear of water', () => {
  for (const theme of THEMES) {
    const dryFoundation = themeShoreline(theme);
    const { world } = createMapWorld(theme.id);
    for (const target of world.targets) {
      const { spawn, form } = target;
      if (spawn.decorative || target.route || !requiresDryFoundation(spawn.scenery)) continue;
      const cos = Math.abs(Math.cos(spawn.yaw)), sin = Math.abs(Math.sin(spawn.yaw));
      const hw = (form.width*cos+form.length*sin)/(2*MAP_SCALE);
      const hl = (form.width*sin+form.length*cos)/(2*MAP_SCALE);
      assert.ok(dryFoundation(spawn.x/MAP_SCALE,spawn.z/MAP_SCALE,hw,hl),
        `${theme.name} ${form.label} at ${spawn.x}, ${spawn.z}`);
    }
  }
});

test('lake shorelines stay inside their tiles and neighboring basins meet through tapered channels', () => {
  for (const theme of THEMES.filter(theme => theme.id !== 'space')) {
    for (const [row, cells] of theme.rows.entries()) {
      for (const [col, tile] of [...cells].entries()) {
        if (tile !== '~') continue;
        const x = (col-3)*THEME_CELL, z = (row-3)*THEME_CELL;
        const outline = lakeOutline(x,z,row*3.1+col*1.7,theme.id === 'desert');
        for (const [i,[px,pz]] of outline.entries()) {
          const [qx,qz] = outline[(i+1)%outline.length];
          assert.ok(Math.max(Math.abs(px-x),Math.abs(pz-z)) < THEME_CELL/2,theme.name);
          assert.ok(Math.hypot(px-qx,pz-qz) < 4,theme.name);
        }
      }
    }
  }
  const desert = THEMES.find(theme => theme.id === 'desert');
  const saltLake = lakeJoins(desert,5,5);
  assert.ok(saltLake.length > 4);
  const widths = saltLake.map(([[x,z],[px,pz]]) => Math.hypot(x-px,z-pz));
  assert.ok(Math.max(...widths) - Math.min(...widths) > 5);
  assert.equal(themeShoreline(desert)(70,56,0,0),false);
});

test('land ends at the waterline and raised bridges connect dry approaches', () => {
  function surfacesAt({positions,indices,colors}, x, z) {
    const hits = [];
    for (let i=0; i<indices.length; i+=3) {
      const vertices = indices.slice(i,i+3).map(index => positions.slice(index*3,index*3+3));
      const sides = vertices.map(([ax,,az],j) => {
        const [bx,,bz] = vertices[(j+1)%3];
        return (bx-ax)*(z-az) - (bz-az)*(x-ax);
      });
      const area = sides.reduce((sum,side) => sum+side,0);
      if (area >= -1e-9 || sides.some(side => side > 1e-9)) continue;
      const height = vertices.reduce((sum,[,y],j) => sum+y*sides[(j+1)%3]/area,0);
      const rgb = colors.slice(indices[i]*4,indices[i]*4+3).map(value => Math.round(value*255));
      const color = rgb[0]*0x10000 + rgb[1]*0x100 + rgb[2];
      hits.push({height,color});
    }
    return hits.sort((a,b) => b.height-a.height);
  }

  const waterChecks = [
    ['grassland',2,-82,theme => theme.terrain],
    ['grassland',15,15,theme => theme.landform.bed],
    ['grassland',22,28,theme => theme.terrain],
    ['forest',-78,63,theme => theme.terrain],
    ['forest',-62,0,theme => theme.terrain],
    ['desert',86,58,() => 0xC1C8CE],
    ['cyberpunk',70,69,() => 0x345D6A],
    ['pirate',-92,14,theme => theme.landform.bed],
    ['pirate',-42,42,theme => theme.landform.bed],
    ['pirate',-32,-26,theme => theme.terrain],
    ['snow',41.5,5,theme => theme.landform.bed],
    ['snow',34,89,theme => theme.landform.bed],
    ['volcano',-84,-12,theme => theme.terrain],
    ['volcano',-62,0,theme => theme.terrain],
    ['farm',-44,-46,() => 0x569E9B],
    ['ruins',-10,-34,theme => theme.terrain],
    ['ruins',42,4,theme => theme.landform.bed],
    ['ruins',22,56,theme => theme.terrain],
  ];
  const meshes = new Map();
  const themeFor = id => THEMES.find(theme => theme.id === id);
  const layers = (id,x,z) => {
    if (!meshes.has(id)) meshes.set(id,themeGround(themeFor(id)));
    return surfacesAt(meshes.get(id),x*MAP_SCALE,z*MAP_SCALE);
  };
  for (const [id,x,z,waterColor] of waterChecks) {
    const hits = layers(id,x,z);
    assert.deepEqual(new Set(hits.map(hit => hit.color)),new Set([waterColor(themeFor(id))]),`${id} ${x},${z}`);
    assert.ok(hits.every(hit => hit.height < -.5),`${id} recessed surface at ${x},${z}`);
  }
  const canyon = layers('desert',7,-57);
  assert.equal(canyon[0]?.color,0x70443E);
  assert.ok(canyon[0]?.height < -3);
  const desert = themeFor('desert');
  const desertBridges = themeSpawns(desert).filter(spawn => spawn.scenery.shape === 'desertBridge');
  for (const {x,z,yaw,scenery} of desertBridges) {
    const halfSpan = scenery.length/2, dx = Math.sin(yaw), dz = Math.cos(yaw);
    const model = sceneryGeometry(scenery);
    for (const end of [-1,1]) {
      for (const distance of [halfSpan-.2,halfSpan+1.6]) {
        for (const side of [-.65,0,.65]) {
          const px = x+end*distance*dx+side*dz, pz = z+end*distance*dz-side*dx;
          const hits = layers(desert.id,px,pz);
          assert.ok(hits.some(hit => hit.color === desert.path && hit.height > 0),
            `desert bridge at ${x},${z} has road along its axis at ${px},${pz}`);
          assert.ok(hits.every(hit => hit.height > -.1),`desert approach at ${px},${pz} rests on dry ground`);
        }
      }
      const deck = surfacesAt(model,0,end*scenery.length*MAP_SCALE*.497)[0]?.height;
      const lip = layers(desert.id,x+end*(halfSpan+.06)*dx,z+end*(halfSpan+.06)*dz)[0]?.height;
      const foot = layers(desert.id,x+end*(halfSpan+4)*dx,z+end*(halfSpan+4)*dz)[0]?.height;
      assert.ok(Math.abs(deck-lip) < .1,`desert bridge at ${x},${z} meets its ramp`);
      assert.ok(foot < .2,`desert bridge approach at ${x},${z} meets the road`);
    }
    assert.ok(layers(desert.id,x,z)[0]?.height < -3,`desert bridge at ${x},${z} spans the canyon`);
  }

  for (const [id,x,z,color] of [
    ['forest',-75.75,-92.75,0x8C8264], ['pirate',-98.25,-29.25,0xEAD7A5], ['pirate',28,-4,0xAD865E],
    ['snow',-32.25,-95.75,0xBBCDD0], ['ruins',15.25,78.25,0xA8A58C],
    ['cyberpunk',70,56,0x596777],
  ]) {
    assert.equal(layers(id,x,z)[0]?.color,color,`${id} ${x},${z}`);
  }
  const farm = themeFor('farm'), dryFarm = themeShoreline(farm);
  const southBridge = themeSpawns(farm).filter(spawn => spawn.scenery.shape === 'farmBridge')
    .sort((a,b) => b.z-a.z)[0];
  const bridgeLength = southBridge.scenery.length/MAP_SCALE, bridgeWidth = southBridge.scenery.width/MAP_SCALE;
  const dx = Math.sin(southBridge.yaw), dz = Math.cos(southBridge.yaw);
  for (const end of [-1,1]) {
    const x = southBridge.x+end*dx*bridgeLength*.49, z = southBridge.z+end*dz*bridgeLength*.49;
    for (const side of [-1,0,1]) {
      assert.ok(dryFarm(x+side*dz*bridgeWidth*.4,z-side*dx*bridgeWidth*.4,0,0),`farm bridge landing ${end}`);
    }
    assert.ok(layers(farm.id,x,z).some(hit => hit.color === farm.path && hit.height > 0),`farm bridge road ${end}`);
  }
  assert.equal(layers(farm.id,southBridge.x,southBridge.z)[0]?.color,0x569E9B);
  for (const [x,z] of [[-32.7,39.775],[-24,40.25]]) {
    assert.ok(dryFarm(x,z,1.275,1.275),`farm east approach at ${x},${z}`);
    assert.ok(layers(farm.id,x,z).some(hit => hit.color === farm.path));
  }
  const pirate = themeFor('pirate'), dryPirate = themeShoreline(pirate);
  const pierIsland = layers(pirate.id,56,61);
  assert.equal(pierIsland[0]?.color,0x756D60);
  assert.ok(pierIsland.every(hit => hit.color !== pirate.ground));
  assert.ok(dryPirate(...interactionLot(pirate.id).slice(0,4)));
  assert.ok(layers(pirate.id,-84,11.8).some(hit => hit.color === 0x76837D));
  assert.ok(layers(pirate.id,-84,12.4).every(hit => hit.color !== 0x76837D));
  const dockFloor = districtAt(pirate,0,1).floor;
  assert.ok(layers(pirate.id,-74.7,-49).some(hit => hit.color === dockFloor && Math.abs(hit.height-.0062) < 1e-8));
  assert.ok(layers(pirate.id,-73.8,-49).every(hit => hit.color !== dockFloor || Math.abs(hit.height-.0062) > 1e-8));
  for (const point of [[-84,-29],[-57,-21],[-2,-25],[28,0],[53,31],[80,38],[87,47]]) {
    assert.ok(dryPirate(...point,0,0),`island at ${point}`);
    const hits = layers(pirate.id,...point);
    assert.ok(hits.some(hit => hit.color === 0xEAD7A5),`sand at ${point}`);
    assert.ok(hits.every(hit => hit.height > -.1),`dry surface at ${point}`);
  }
  const reef = pirate.landform.path;
  for (let i=1; i<reef.length; i++) {
    const [x,z] = reef[i-1], [toX,toZ] = reef[i];
    const dx = toX-x, dz = toZ-z, steps = Math.ceil(Math.hypot(dx,dz)*4);
    for (let step=0; step<=steps; step++) {
      const t = step/steps;
      assert.ok(!dryPirate(x+dx*t,z+dz*t,0,0),`reef stays between islands from ${reef[i-1]} to ${reef[i]}`);
    }
  }

  const bridges = [
    ['grassland',[12.5,9],...WATER_BRIDGES.grassland[0],theme => theme.landform.bed],
    ['forest',[-52.4,-35.2],...WATER_BRIDGES.forest[0],theme => theme.terrain],
    ['pirate',[-41.5,11],...WATER_BRIDGES.pirate[0],theme => theme.ground],
    ['pirate',[71.5,41.15],...WATER_BRIDGES.pirate[1],theme => theme.landform.bed],
    ['snow',[-83.7,8.3],...WATER_BRIDGES.snow[0],theme => theme.terrain],
    ['snow',[41,-7],...WATER_BRIDGES.snow[1],theme => theme.landform.bed],
    ['volcano',[-37.9,38.7],[-40.8,41.9],[-35,35.5],theme => theme.landform.bed],
    ['ruins',[38.3,32],...WATER_BRIDGES.ruins[0],theme => theme.landform.bed],
  ];
  for (const [id,mid,from,to,waterColor] of bridges) {
    const theme = themeFor(id), hits = layers(id,...mid);
    assert.ok(hits[0]?.height >= .4,`${id} bridge deck`);
    const beneath = hits.filter(hit => hit.height < .10);
    assert.deepEqual(new Set(beneath.map(hit => hit.color)),
      new Set([waterColor(theme)]),`${id} water under bridge`);
    assert.ok(beneath.every(hit => hits[0].height-hit.height > 1),`${id} bridge clearance`);
    const dry = themeShoreline(theme);
    for (const end of [from,to]) {
      assert.ok(dry(...end,0,0),`${id} bridge approach`);
      assert.ok(layers(id,...end).some(hit => hit.color === theme.path),`${id} road at bridge approach`);
    }
  }

  const forest = themeFor('forest');
  const waterLevel = themeWaterElevation(forest.id);
  for (const point of [[-68,-76],[-62,0],[-47,83]]) {
    const water = layers(forest.id,...point).filter(hit => hit.color === forest.terrain);
    assert.ok(water.length > 0, `forest water at ${point}`);
    assert.ok(water.every(hit => Math.abs(hit.height-waterLevel) < 1e-8), `forest water level at ${point}`);
  }

  const snow = themeFor('snow'), ruins = themeFor('ruins');
  for (const [theme,points] of [[snow,[[28,-27],[29,-16],[23.1,-11.5]]],[ruins,[[28,-19],[29,1],[37,16]]]]) {
    const dry = themeShoreline(theme);
    for (const point of points) {
      assert.ok(dry(...point,1.5,1.5),`${theme.id} paving at ${point} is clear of the waterway`);
      const hits = layers(theme.id,...point);
      assert.ok(hits.some(hit => hit.height > 0),`${theme.id} paving is rendered at ${point}`);
      assert.ok(hits.every(hit => hit.height > -.1),`${theme.id} paving has a dry surface at ${point}`);
    }
  }

  for (const theme of [themeFor('grassland'),forest,pirate,snow,ruins]) {
    const dry = themeShoreline(theme);
    const halfWidth = theme.id === 'pirate' ? 1.9 : 1.275;
    for (const path of theme.paths) {
      for (let i=1; i<path.length; i++) {
        const from = path[i-1], to = path[i];
        if (WATER_BRIDGES[theme.id].some(([start,end]) => from === start && to === end)) continue;
        const [dx,dz] = [to[0]-from[0],to[1]-from[1]];
        const point = t => [from[0]+dx*t,from[1]+dz*t];
        const length = Math.hypot(dx,dz), steps = Math.ceil(length*2);
        for (let step=0; step<=steps; step++) {
          assert.ok(dry(...point(step/steps),halfWidth,halfWidth),`${theme.id} trail has a dry footprint from ${from} to ${to}`);
        }
        const [x,z] = point(.5);
        for (const side of theme.id === 'pirate' ? [-1.75,0,1.75] : [0]) {
          const hits = layers(theme.id,x+dz*side/length,z-dx*side/length);
          assert.ok(hits.some(hit => hit.color === theme.path && hit.height > 0),
            `${theme.id} trail is rendered from ${from} to ${to} at offset ${side}`);
        }
      }
    }
  }
});

test('bank faces point into recesses and stay clear of waterway junctions', () => {
  const forest = THEMES.find(theme => theme.id === 'forest');
  const dry = themeShoreline(forest);
  const {positions,normals,indices} = themeGround(forest);
  let walls = 0;
  for (let i=0; i<indices.length; i+=3) {
    const [nx,ny,nz] = normals.slice(indices[i]*3,indices[i]*3+3);
    const vertices = indices.slice(i,i+3).map(index => positions.slice(index*3,index*3+3));
    if (Math.abs(ny) > 1e-6 || Math.min(...vertices.map(point => point[1])) > -.4) continue;
    const [[ax,,az],[bx,,bz],[cx,,cz]] = vertices;
    if (Math.max(Math.hypot(bx-ax,bz-az),Math.hypot(cx-ax,cz-az)) < .04) continue;
    const x = (ax+bx+cx)/(3*MAP_SCALE), z = (az+bz+cz)/(3*MAP_SCALE);
    assert.ok(dry(x-nx*.002,z-nz*.002,0,0),`land behind wall at ${x},${z}`);
    assert.ok(!dry(x+nx*.002,z+nz*.002,0,0),`water in front of wall at ${x},${z}`);
    walls++;
  }
  assert.ok(walls > 100);
});

test('fish start and reset at the lowered water level', () => {
  for (const id of ['forest','pirate']) {
    const {world} = createMapWorld(id);
    const fish = world.targets.filter(target => target.spawn.scenery?.shape === 'fish');
    assert.ok(fish.length > 0);
    assert.ok(fish.every(target => Math.abs(target.y-themeWaterElevation(id)) < .1));
    world.reset();
    assert.ok(fish.every(target => Math.abs(target.y-themeWaterElevation(id)) < .1));
  }
});

test('the west residential compound connects housing, parked cars and playgrounds with one path', () => {
  const spawns = createSpawns().filter(spawn => spawn.x > -84 && spawn.x < -29 && spawn.z > 5 && spawn.z < 23);
  assert.ok(spawns.some(spawn => spawn.kind === 'apartment' && spawn.x < -66));
  assert.ok(spawns.some(spawn => spawn.kind === 'car' && !spawn.route && spawn.x > -66 && spawn.x < -48));
  assert.ok(spawns.some(spawn => spawn.kind === 'gazebo' && spawn.x > -48));
  assert.ok(spawns.some(spawn => spawn.kind === 'slide' && spawn.x > -48));

  const { positions, uvs, indices } = groundGeometry();
  let sharedPath = false;
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = indices.slice(i, i+3);
    if (uvs[triangle[0]*2] !== 0 || positions[triangle[0]*3+1] !== .012) continue;
    const xs = triangle.map(vertex => positions[vertex*3]);
    const zs = triangle.map(vertex => positions[vertex*3+2]);
    if (Math.min(...xs) < -83.5*MAP_SCALE && Math.max(...xs) > -29.5*MAP_SCALE &&
        Math.min(...zs) > 19*MAP_SCALE && Math.max(...zs) < 23*MAP_SCALE) sharedPath = true;
  }
  assert.ok(sharedPath);
});

test('the map allows edge-of-map swallowing and a full town hall capture', () => {
  const w = World.fromLayout(createSpawns());
  const townHall = w.targets.find(target => target.spawn.kind === 'townHall' && target.x > 50*MAP_SCALE);
  w.x = townHall.x;
  w.z = townHall.z;
  w.start();
  step(w, .1);
  assert.equal(townHall.state, 'standing');
  w.reset('maximum');
  w.x = townHall.x;
  w.z = townHall.z;
  w.start();
  step(w, .7);
  assert.equal(townHall.state, 'gone');
  const edgeCar = w.targets.find(target => target.spawn.kind === 'car' && target.x > 93*MAP_SCALE);
  w.x = LIMIT;
  w.z = edgeCar.z;
  step(w, .5);
  assert.equal(edgeCar.state, 'gone');
});

test('the 15-second stress route turns repeatedly while vehicles and buildings fall together', () => {
  const { world } = createMapWorld('town');
  const stress = new CityStressTest(world, 0);
  assert.equal(world.diameter, MAX_DIAMETER);
  assert.equal(world.phase, 'ready');
  for (let frame = 0; frame <= 970 && !stress.finished; frame++) {
    const time = frame * dt * 1000;
    stress.move(world, time, dt);
    stress.record(world, time, 1, 110);
  }
  assert.equal(stress.finished, true);
  assert.ok(world.x > 50);
  assert.equal(world.diameter, MAX_DIAMETER);
  const result = stress.summary(world, 900000);
  assert.equal(result.durationSeconds, 15);
  assert.ok(result.frames >= 895);
  assert.ok(result.turns >= 8);
  assert.ok(result.mixedFrames > 15);
  assert.ok(result.peakFalls >= 5);
  assert.ok(result.swallowed >= 40);
});

test('the themed device stress routes cover their intended load and report frame timing independently', () => {
  for (const id of ['cyberpunk','farm']) {
    const { world } = createMapWorld(id);
    const stress = new CityStressTest(world,0,id);
    // Synthetic timestamps verify coverage, not device performance.
    for (let frame=0; frame<=970 && !stress.finished; frame++) {
      const time = frame * dt * 1000;
      stress.move(world,time,dt);
      stress.record(world,time,1,110);
    }
    const result = stress.summary(world,900000);
    assert.equal(result.loadCovered,true,id);
    assert.equal(result.frameTargetMet,true,id);
    assert.deepEqual(result.coverage,[true,true,true],id);
    assert.ok(result.turns >= 7 && result.peakFalls >= 10,id);
    if (id === 'farm') assert.ok(result.tripleFrames > 0);
  }
  const world = new World([]);
  const slow = new CityStressTest(world,0,'farm');
  for (let now=0; now<=16000; now+=40) slow.record(world,now,1,0);
  const result = slow.summary(world,900000);
  assert.equal(result.frameTargetMet,false);
  assert.equal(result.loadCovered,false);
});

test('real street layout supports separate west and east routes to a landmark', () => {
  const routes = [
    [[-12,2.2],[-15.3,2.2],[-18.6,2.2],[-19.4,4.45],[-5,2.3],[2.65,12],
      [-3.1,13],[-3.1,17.1],[-3.1,21.1],[-9,16.5],[-16,17.5],[-9,-8.9],
      [-16.9,-8.9],[-16.7,-17.6],[-20,-28.2],[-9,-28.2],[-17.5,-34.5]],
    [[-3.1,9],[-3.1,13],[-3.1,17.1],[-3.1,21.1],[2.65,12],[-5,2.3],
      [9,28.2],[16.3,28.2],[23.6,28.2],[9.5,9.75],[16.7,9.75],
      [9.4,-9.3],[16.7,-9.3],[9.8,-18.4],[16,17.8],[17.7,-17.7]],
  ];
  for (const route of routes) {
    const { world: w } = createMapWorld('town');
    const initialBuilding = w.targets.find(target => target.spawn.kind === 'shop');
    w.start();
    visitLayout(w, -14.8, 9);
    visitLayout(w, -8.4, 10.5);
    visitLayout(w, -15.2, 12.1);
    visitLayout(w, -8.8, 13.8);
    assert.equal(initialBuilding.state, 'standing');
    assert.ok(w.mass >= 25);
    for (const [x, z] of route) visitLayout(w, x, z);
    assert.ok(w.targets.some(target => target.spawn.kind === 'car' && target.state === 'gone'));
    assert.ok(w.targets.some(target => target.spawn.kind === 'bus' && target.state === 'gone'));
    assert.ok(w.targets.some(target => target.spawn.kind === 'shop' && target.state === 'gone'));
    assert.ok(w.targets.some(target => target.spawn.kind === 'tower' && target.state === 'gone'),
      `route ended with mass ${w.mass} and diameter ${w.diameter.toFixed(2)}`);
    for (const target of w.targets) {
      if (w.diameter >= MAX_DIAMETER) break;
      if (target.state === 'standing' && target.form.mass >= 45) visit(w, target.x, target.z);
    }
    assert.equal(w.diameter, MAX_DIAMETER);
  }
});

test('all generated geometry is indexed within its vertex and color buffers', () => {
  const meshes = [groundGeometry()];
  for (const theme of THEMES) {
    meshes.push(themeGround(theme));
    for (const prop of theme.props) meshes.push(sceneryGeometry(prop));
  }
  const variants = new Map(createSpawns().map(spawn => [`${spawn.kind}-${spawn.color}`, spawn]));
  for (const { kind, color } of variants.values()) {
    if (kind !== 'scenery') meshes.push(modelGeometry(kind, color));
  }
  for (const form of MAP_FEATURES.town.forms) meshes.push(sceneryGeometry(form));
  for (const mesh of meshes) {
    const vertices = mesh.positions.length / 3;
    assert.ok(vertices > 0 && mesh.indices.length > 0 && vertices < 65536);
    assert.equal(mesh.colors.length, vertices * 4);
    assert.equal(mesh.uvs.length, vertices * 2);
    assert.equal(mesh.normals.length, mesh.positions.length);
    for (let i = 0; i < mesh.normals.length; i += 3) {
      assert.ok(Math.abs(Math.hypot(mesh.normals[i], mesh.normals[i+1], mesh.normals[i+2]) - 1) < 1e-8);
    }
    assert.ok(mesh.indices.every(index => index >= 0 && index < vertices));
  }
});

test('ten themed maps have distinct layouts, local records and complete prop sets', () => {
  assert.equal(MAP_CHOICES.length, 11);
  assert.equal(new Set(MAP_CHOICES.map(map => map.id)).size, 11);
  assert.equal(new Set(MAP_CHOICES.map(map => mapScoreKey(map.id))).size, 11);
  assert.equal(mapScoreKey('town'), 'old-town-hole.score.v1');
  assert.equal(new Set(THEMES.map(theme => theme.rows.join('/'))).size, 10);
  for (const theme of THEMES) {
    assert.equal(theme.rows.length, 7, theme.name);
    assert.ok(theme.rows.every(row => row.length === 7 && /^[abs~*]+$/.test(row)), theme.name);
    assert.equal(theme.rows[3][3], 's', theme.name);
    const spawns = themeSpawns(theme);
    assert.ok(spawns.length > 2000, theme.name);
    assert.equal(theme.districts.length, theme.id === 'farm' ? 10 : 9, theme.name);
    const kinds = { cyberpunk: 81, desert: 72, farm: 82 }[theme.id] ?? 71;
    assert.equal(new Set(theme.props.map(prop => prop.label)).size, kinds+MAP_FEATURES[theme.id].forms.length, theme.name);
    assert.ok(new Set(theme.props.map(prop => prop.shape)).size >= 24, theme.name);
    const placed = new Set(spawns.map(spawn => spawn.scenery));
    assert.deepEqual(placed, new Set(theme.props), theme.name);
    for (const district of theme.districts) {
      const x = (district.col - 3) * THEME_CELL;
      const z = (district.row - 3) * THEME_CELL;
      assert.equal(districtAt(theme, district.col, district.row), district);
      assert.notEqual(theme.rows[district.row][district.col], '~');
      const local = new Set(spawns.filter(spawn =>
        Math.abs(spawn.x - x) < THEME_CELL/2 && Math.abs(spawn.z - z) < THEME_CELL/2).map(spawn => spawn.scenery));
      for (const prop of district.props) assert.ok(local.has(prop), `${theme.name} ${district.name} ${prop.label}`);
    }
    assert.ok(spawns.every(({x,z}) => Math.abs(x) <= LAYOUT_LIMIT && Math.abs(z) <= LAYOUT_LIMIT), theme.name);
    const base = themeGround(theme).positions;
    for (const axis of [0,2]) {
      const outer = base.filter((_,index) => index % 3 === axis);
      assert.ok(Math.min(...outer) <= -LIMIT-MAX_DIAMETER/2, theme.name);
      assert.ok(Math.max(...outer) >= LIMIT+MAX_DIAMETER/2, theme.name);
    }
  }
});

test('all eleven feature districts have clear footprints and targets for multiple growth stages', () => {
  function footprint(spawn) {
    const {width,length} = spawn.scenery ?? types[spawn.kind];
    const yaw = spawn.route?.yaw ?? spawn.yaw;
    const travel = spawn.route?.length ?? 0;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    return [spawn.x+sin*travel/2,spawn.z+cos*travel/2,
      (width*Math.abs(cos)+(length+travel)*Math.abs(sin))/2,
      (width*Math.abs(sin)+(length+travel)*Math.abs(cos))/2];
  }

  for (const map of MAP_CHOICES) {
    const feature = MAP_FEATURES[map.id];
    assert.ok(map.detail.startsWith(feature.name+' · '),map.name);
    const theme = THEMES.find(theme => theme.id === map.id);
    const spawns = theme ? themeSpawns(theme) : createSpawns();
    const local = spawns.filter(spawn => Math.abs(spawn.x-feature.x)<16 && Math.abs(spawn.z-feature.z)<16);
    const featured = new Set(feature.spawns);
    assert.ok(feature.spawns.length >= 12 && feature.spawns.length <= 20,map.name);
    assert.equal(local.filter(spawn => featured.has(spawn)).length,feature.spawns.length,map.name);
    assert.ok(feature.spawns.filter(spawn => spawn.scenery.diameter <= 1.5 && spawn.z >= feature.z+4).length >= 4,map.name);
    assert.ok(feature.spawns.some(spawn => spawn.scenery.diameter >= 4.5 && spawn.scenery.diameter <= 8),map.name);
    for (const spawn of feature.spawns) {
      const [x,z,w,l] = footprint(spawn);
      assert.ok(Math.abs(x)+w <= LAYOUT_LIMIT && Math.abs(z)+l <= LAYOUT_LIMIT,spawn.scenery.label);
      for (const other of local) {
        if (other === spawn) continue;
        const [ox,oz,ow,ol] = footprint(other);
        assert.ok(Math.abs(x-ox)+.025 >= w+ow || Math.abs(z-oz)+.025 >= l+ol,
          `${map.name} ${spawn.scenery.label} / ${other.scenery?.label ?? other.kind}`);
      }
    }

    const small = feature.spawns.find(spawn => spawn.scenery.diameter <= 1.5);
    const medium = feature.spawns.find(spawn => spawn.scenery.diameter === 2.45);
    const world = World.fromLayout([small,medium]);
    const [smallTarget,mediumTarget] = world.targets;
    world.start();
    world.x = smallTarget.x;
    world.z = smallTarget.z;
    step(world,.7);
    assert.equal(smallTarget.state,'gone',map.name);
    world.x = mediumTarget.x;
    world.z = mediumTarget.z;
    step(world,.7);
    assert.equal(mediumTarget.state,'standing',map.name);
    world.mass = 20;
    world.radius = radiusFor(world.mass);
    step(world,.7);
    assert.equal(mediumTarget.state,'gone',map.name);
  }
});

test('feature vehicles can be intercepted and lunar deliveries follow the round clock', () => {
  for (const id of ['grassland','cyberpunk','pirate','snow']) {
    const [spawn] = MAP_FEATURES[id].spawns.filter(spawn => spawn.route);
    const world = World.fromLayout([spawn]);
    world.reset('maximum');
    world.start();
    const [vehicle] = world.targets;
    const original = [vehicle.x,vehicle.z];
    step(world,.7);
    assert.notDeepEqual([vehicle.x,vehicle.z],original,id);
    world.x = vehicle.x;
    world.z = vehicle.z;
    step(world,1);
    assert.equal(vehicle.state,'gone',id);
    step(world,spawn.route.length/spawn.route.speed*2+.5);
    assert.equal(vehicle.state,'gone',id);
    assert.equal(world.count,1,id);
    world.reset();
    assert.equal(vehicle.state,'standing',id);
    assert.deepEqual([vehicle.x,vehicle.z],original,id);
  }

  const spawns = MAP_FEATURES.space.spawns.filter(spawn => spawn.route);
  const world = World.fromLayout(spawns);
  const [first,second] = world.targets;
  world.reset('maximum');
  world.start();
  world.time = 44;
  world.x = first.x;
  world.z = first.z;
  step(world,.25);
  assert.equal(first.present,false);
  assert.equal(world.activeFalls,0);
  [world.x,world.z] = [0,0];
  world.pause();
  const pausedAt = world.time;
  step(world,2);
  assert.equal(world.time,pausedAt);
  assert.equal(world.journeyNotice,'');
  world.resume();
  step(world,1);
  assert.ok(first.present && !second.present);
  assert.equal(world.journeyNotice,'月壤样本车正在返回回收站');
  world.x = first.x;
  world.z = first.z;
  step(world,.75);
  assert.equal(first.state,'gone');
  [world.x,world.z] = [0,0];
  world.time = 47;
  step(world,.2);
  assert.equal(second.present,true);
  assert.equal(world.journeyNotice,'月壤样本车正在返回回收站');
  step(world,spawns[1].route.length/spawns[1].route.speed);
  assert.equal(first.state,'gone');
  assert.equal(second.present,false);
  assert.equal(world.journeyNotice,'');
  assert.equal(world.count,1);
  world.reset();
  assert.ok(world.targets.every(target => !target.present && target.state === 'standing'));
});

test('map interactions arm, perform, and reset through normal world updates', () => {
  const names = new Set();
  for (const map of MAP_CHOICES) {
    const theme = THEMES.find(theme => theme.id === map.id);
    const spawns = theme ? themeSpawns(theme) : createSpawns();
    const interactions = mapInteractions(map.id,spawns);
    assert.equal(interactions.length,map.id === 'town' ? 3 : 2,map.name);
    for (const interaction of interactions) {
      names.add(interaction.name);
      const world = World.fromLayout(spawns,theme?.milestones,interactions);
      const authored = [...interaction.controls,...interaction.stages.map(stage => stage.spawn)];
      const bound = new Map(authored.map(spawn => [spawn,layoutTarget(world,spawn)]));
      const baseline = interaction.stages.map(({spawn}) => {
        const target = bound.get(spawn);
        return [target.present,target.x,target.y,target.z,target.pitch,target.yaw];
      });
      assert.ok(interaction.stages.every(({spawn}) => {
        const t = bound.get(spawn);
        return Math.abs(t.x) <= LIMIT && Math.abs(t.z) <= LIMIT &&
          t.interactionBounds?.every(([x,z]) => Math.abs(x) <= LIMIT && Math.abs(z) <= LIMIT);
      }),interaction.name);
      world.start();
      const prompt = interaction.controls[0];
      [world.x,world.z] = [bound.get(prompt).x,bound.get(prompt).z];
      assert.ok(world.interactionHint.startsWith(interaction.hint),interaction.name);

      if (interaction.mode === 'hold') {
        world.x += 1;
        step(world,.65);
        assert.ok(bound.get(prompt).present,interaction.name);
        world.x = bound.get(prompt).x;
        step(world,.31);
        assert.equal(world.interactionNotice,'',interaction.name);
        world.pause();
        step(world,1);
        assert.ok(bound.get(prompt).present,interaction.name);
        world.resume();
        step(world,.31);
        assert.ok(!bound.get(prompt).present,interaction.name);
      } else {
        for (const control of interaction.controls.slice(0,interaction.mode === 'all' ? undefined : 1)) {
          [world.x,world.z] = [bound.get(control).x,bound.get(control).z];
          step(world,.53);
          assert.equal(bound.get(control).state,'gone',interaction.name);
        }
      }
      assert.equal(world.interactionNotice,interaction.notice,interaction.name);
      [world.x,world.z] = [0,LIMIT];
      step(world,4.75);
      assert.ok(interaction.stages.some(({spawn},i) => {
        const t = bound.get(spawn);
        return t.present !== baseline[i][0] || t.scripted || !!t.routeOverride;
      }),interaction.name);
      assert.equal(world.interactionNotice,'',interaction.name);
      assert.equal(world.interactionHint,'',interaction.name);
      world.reset();
      for (const control of interaction.controls) {
        const t = bound.get(control);
        assert.ok(t.state === 'standing' && t.present,interaction.name);
      }
      assert.deepEqual(interaction.stages.map(({spawn}) => {
        const t = bound.get(spawn);
        return [t.present,t.x,t.y,t.z,t.pitch,t.yaw];
      }),baseline,interaction.name);
    }
  }
  assert.equal(names.size,23);
});

test('the town loading gate blocks crossing until the starting-size hole swallows its lock', () => {
  const { world, interactions } = createMapWorld('town');
  const shortcut = interactions.find(interaction => interaction.barriers?.length);
  const [door, left] = shortcut.barriers.map(spawn => layoutTarget(world,spawn));
  const key = layoutTarget(world,shortcut.controls[0]);
  const gate = door.spawn, lock = key.spawn;
  const laneX = gate.x+1.25*MAP_SCALE;

  world.start();
  [world.x,world.z] = [laneX,gate.z-2];
  world.step(dt,0,4);
  assert.ok(world.z < gate.z);
  assert.equal(key.state,'standing');
  [world.x,world.z] = [laneX,gate.z+2];
  world.step(dt,0,-4);
  assert.ok(world.z > gate.z);

  // From the fenced-off side, the player can go around the end.
  world.step(dt,0,1.5);
  world.step(dt,left.x-left.form.width/2-1-world.x,0);
  world.step(dt,0,-4);
  assert.ok(world.z < gate.z);

  world.time = ROUND_SECONDS-10;
  [world.x,world.z] = [lock.x,lock.z-1];
  assert.ok(world.interactionHint.includes('金色门锁'));
  assert.ok(world.diameter >= key.form.diameter);
  world.step(dt,0,.9);
  for (let i = 0; i < 60 && key.state !== 'gone'; i++) world.step(dt);
  assert.equal(key.state,'gone');
  assert.equal(world.interactionNotice,shortcut.notice);
  assert.equal(door.x,gate.x);
  world.pause();
  step(world,1);
  assert.equal(door.x,gate.x);
  world.resume();
  step(world,.7);
  assert.ok(door.x+door.form.width/2 < gate.x-door.form.width/2);

  [world.x,world.z] = [laneX,gate.z-2];
  world.step(dt,0,4);
  assert.ok(world.z > gate.z);
  world.step(dt,0,-4);
  assert.ok(world.z < gate.z);
  [world.x,world.z] = [left.x,gate.z-2];
  world.step(dt,0,4);
  assert.ok(world.z < gate.z);

  world.reset();
  assert.equal(key.state,'standing');
  assert.equal(door.x,gate.x);
  world.start();
  [world.x,world.z] = [laneX,gate.z-2];
  world.step(dt,0,4);
  assert.ok(world.z < gate.z);
});

test('ice stones can be intercepted mid-slide and vault rewards wait for the second key', () => {
  const get = id => {
    const theme = THEMES.find(theme => theme.id === id);
    const spawns = themeSpawns(theme);
    const interactions = mapInteractions(id,spawns);
    const world = World.fromLayout(spawns,theme.milestones,interactions);
    world.start();
    return { world, scene: interactions[0] };
  };
  const {world:snow,scene:curl} = get('snow');
  const goal = curl.stages[0];
  const stone = layoutTarget(snow,goal.spawn);
  [snow.x,snow.z] = [curl.x*MAP_SCALE,curl.z*MAP_SCALE];
  step(snow,.8);
  assert.ok(stone.present && stone.z < goal.spawn.z*MAP_SCALE && stone.z > goal.motion.to[1]*MAP_SCALE);
  [snow.x,snow.z] = [stone.x,stone.z];
  step(snow,.65);
  assert.equal(stone.state,'gone');
  step(snow,2);
  assert.equal(stone.state,'gone');

  const {world:ruins,scene:vault} = get('ruins');
  const reward = layoutTarget(ruins,vault.stages.find(stage => stage.hidden).spawn);
  const [first,second] = vault.controls;
  [ruins.x,ruins.z] = [first.x*MAP_SCALE,first.z*MAP_SCALE];
  step(ruins,.75);
  assert.equal(ruins.interactionNotice,'双石锁 1/2');
  assert.equal(reward.present,false);
  [ruins.x,ruins.z] = [second.x*MAP_SCALE,second.z*MAP_SCALE];
  step(ruins,1.75);
  assert.equal(reward.present,true);
});

test('rerouted robots stop at maintenance and an early moon choice parks only its selected rover', () => {
  const cyber = THEMES.find(theme => theme.id === 'cyberpunk');
  const spawns = themeSpawns(cyber);
  const interactions = mapInteractions('cyberpunk',spawns);
  const city = World.fromLayout(spawns,cyber.milestones,interactions);
  const [routing] = interactions;
  city.start();
  [city.x,city.z] = [routing.x*MAP_SCALE,routing.z*MAP_SCALE];
  step(city,3.5);
  const redirects = routing.stages.filter(stage => stage.spawn.route);
  for (const {spawn,motion} of redirects) {
    const t = layoutTarget(city,spawn);
    assert.deepEqual([t.x,t.z],motion.to.map(value => value*MAP_SCALE));
  }

  const moon = THEMES.find(theme => theme.id === 'space');
  const lunarSpawns = themeSpawns(moon);
  const scenes = mapInteractions('space',lunarSpawns);
  const space = World.fromLayout(lunarSpawns,moon.milestones,scenes);
  const [docks] = scenes;
  const [left,right] = docks.stages.filter(stage => stage.route);
  space.start();
  [space.x,space.z] = [docks.x*MAP_SCALE,docks.z*MAP_SCALE];
  step(space,.62);
  const a = layoutTarget(space,left.spawn);
  const b = layoutTarget(space,right.spawn);
  assert.ok(!a.present && !b.present);
  assert.equal(a.routeOverride.journey.startsAt,left.route.journey.startsAt);
  assert.equal(a.routeOverride.length,left.route.length*MAP_SCALE);
  assert.equal(b.routeOverride,undefined);
  [space.x,space.z] = [0,0];
  space.time = 45;
  step(space,15);
  assert.ok(a.present && !b.present);
  assert.ok(Math.abs(a.x-(docks.x-3.3)*MAP_SCALE) < .001);
  space.reset();
  assert.equal(a.routeOverride,undefined);
  space.start();
  space.time = 45;
  [space.x,space.z] = [docks.x*MAP_SCALE,docks.z*MAP_SCALE];
  step(space,.62);
  assert.equal(a.routeOverride,undefined);
  assert.equal(space.interactionNotice,'');
});

test('all eleven maps place one additional landmark and allow it to be swallowed and reset', () => {
  const shapes = new Set();
  for (const map of MAP_CHOICES) {
    const theme = THEMES.find(candidate => candidate.id === map.id);
    const spawns = theme ? themeSpawns(theme) : createSpawns();
    const sites = spawns.filter(spawn => theme ? spawn.scenery === theme.signature.form : spawn.kind === 'clockExchange');
    assert.equal(sites.length,1,map.name);
    const [site] = sites;
    const world = World.fromLayout([site],theme?.milestones);
    const [target] = world.targets;
    assert.ok(target.form.height >= 14 && target.form.diameter <= MAX_DIAMETER,map.name);
    shapes.add(site.scenery?.shape ?? site.kind);
    world.start();
    world.x = target.x;
    world.z = target.z;
    step(world,.15);
    assert.equal(target.state,'standing',map.name);
    world.reset('maximum');
    world.x = target.x;
    world.z = target.z;
    world.start();
    step(world,1.2);
    assert.equal(target.state,'gone',map.name);
    assert.equal(world.count,1,map.name);
    world.reset();
    assert.equal(target.state,'standing',map.name);
  }
  assert.equal(shapes.size,11);
});

test('all themed maps progress from small finds to a landmark and the cap within one round', () => {
  for (const theme of THEMES) {
    const { world } = createMapWorld(theme.id);
    const landmark = world.targets.filter(target => target.spawn.scenery === theme.props[6])
      .sort((a,b) => Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z))[0];
    assert.equal(world.nextMilestone, theme.props[2]);
    world.start();
    for (const z of [9.56,10.42,11.28]) {
      visitLayout(world,-8.7,z);
      visitLayout(world,-1.33,z);
    }
    assert.ok(world.count >= 30 && world.diameter >= 2.35, theme.name);
    for (const [x,z] of [[-28,0],[0,0],[28,0],[-28,28],[0,28],[28,28],[-28,-28],[0,-28],[28,-28]]) {
      for (const offset of [-8,0,8]) {
        visitLayout(world,x-9,z+offset);
        visitLayout(world,x+9,z+offset);
      }
      if (world.diameter >= 14.6) break;
    }
    assert.ok(world.diameter >= 14.6, theme.name);
    visit(world,landmark.x,landmark.z);
    assert.equal(landmark.state, 'gone', theme.name);
    for (const target of world.targets) {
      if (world.diameter === MAX_DIAMETER) break;
      if (target.state === 'standing' && target.form.mass >= 40) visit(world,target.x,target.z);
    }
    assert.equal(world.diameter, MAX_DIAMETER, theme.name);
    const finalForm = theme.milestones.at(-1);
    const landmarks = world.targets.filter(target => target.spawn.scenery === finalForm);
    assert.ok(finalForm.diameter > landmark.form.diameter && finalForm.diameter <= MAX_DIAMETER, theme.name);
    assert.equal(landmarks.length, 1, theme.name);
    const finalLandmark = landmarks[0];
    if (theme.id === 'cyberpunk') {
      assert.equal(finalForm.height,38);
      assert.equal(finalForm.diameter,21);
    }
    const dx = finalLandmark.x - world.x, dz = finalLandmark.z - world.z;
    const distance = Math.hypot(dx, dz);
    for (let i = 0; i < Math.ceil(distance / (MOVE_SPEED * dt)); i++) {
      world.step(dt, dx / distance * MOVE_SPEED * dt, dz / distance * MOVE_SPEED * dt);
    }
    step(world, 1.2);
    assert.equal(finalLandmark.state, 'gone', `${theme.name} ${finalLandmark.form.label} at ${world.time.toFixed(1)} s`);
    assert.equal(world.phase, 'running', theme.name);
    world.reset();
    assert.equal(world.diameter,1.5, theme.name);
    assert.equal(landmark.state,'standing', theme.name);
  }
});

test('the farm creek has three swallowable bridges and its livestock and harvesters travel', () => {
  const farm = THEMES.find(map => map.id === 'farm');
  const spawns = themeSpawns(farm);
  const bridges = spawns.filter(spawn => spawn.scenery.shape === 'farmBridge');
  const movers = spawns.filter(spawn => spawn.route?.length > 10);
  assert.equal(bridges.length,3);
  assert.equal(movers.filter(spawn => spawn.scenery.shape === 'cow').length,3);
  assert.equal(movers.filter(spawn => spawn.scenery.label === '收割车').length,2);
  const world = World.fromLayout([...bridges, ...movers], farm.milestones);
  world.reset('maximum');
  world.start();
  const cow = world.targets[3];
  const startX = cow.x;
  step(world, .7);
  assert.ok(cow.x > startX+.4);
  for (const bridge of world.targets.slice(0,3)) {
    world.x = bridge.x;
    world.z = bridge.z;
    step(world, .8);
    assert.equal(bridge.state, 'gone');
  }
});

test('farm orchard rows and market aisles give way to two timed convoys through the loading yard', () => {
  const farm = THEMES.find(map => map.id === 'farm');
  const spawns = themeSpawns(farm);
  const rows = spawns.filter(spawn => spawn.scenery.shape === 'fruitTree' && spawn.x >= -70 && spawn.x < -52 &&
    spawn.z >= -70 && spawn.z <= -45);
  assert.equal(rows.length,18);
  assert.equal(new Set(rows.map(spawn => spawn.x)).size,4);
  const stalls = spawns.filter(spawn => spawn.scenery.label === '条纹遮阳摊' && Math.abs(spawn.x-28)<14 &&
    Math.abs(spawn.z-28)<14);
  assert.equal(stalls.length,6);
  assert.ok(stalls.every(spawn => Math.abs(spawn.z-28)>6));
  assert.equal(spawns.filter(spawn => spawn.scenery.shape === 'loadingRamp').length,2);
  const trucks = spawns.filter(spawn => spawn.route?.journey);
  assert.equal(trucks.length,6);
  const depots = trucks.map(spawn => spawn.route.journey.startsAt);
  assert.deepEqual(depots.filter((_,i) => i%3===0),[24,91]);
  assert.ok(trucks.every(spawn => spawn.route.journey.legs.some(leg => leg.x === 28 && leg.z === 28)));
  const world = World.fromLayout(trucks,farm.milestones);
  world.reset('maximum');
  world.start();
  const first = world.targets[0], second = world.targets[3];
  world.x = first.x;
  world.z = first.z;
  step(world,1);
  assert.equal(first.present,false);
  assert.equal(world.activeFalls,0);
  world.x = world.z = 85*MAP_SCALE;
  world.time = 24;
  step(world,1.55);
  assert.equal(first.present,true);
  assert.equal(world.targets[1].present,true);
  assert.equal(second.present,false);
  assert.equal(world.journeyNotice,'运粮车队已从果园出发');
  assert.ok(first.z < world.targets[1].z);
  const route = first.route;
  const market = 28*MAP_SCALE;
  const marketLeg = route.journey.legs.findIndex(leg => leg.x === market && leg.z === market);
  const toMarket = route.journey.legs.slice(0,marketLeg).reduce((total,leg) => total+leg.length,0);
  world.time = 24+toMarket/route.speed;
  step(world,dt);
  assert.ok(Math.hypot(first.x-market,first.z-market)<.22);
  world.time = 24+route.length/route.speed;
  step(world,dt);
  assert.equal(first.present,false);
  world.time = 91;
  world.x = second.x;
  world.z = second.z;
  step(world,dt);
  assert.equal(second.state,'falling');
  step(world,.7);
  assert.equal(second.state,'gone');
  assert.equal(world.count,1);
  world.reset();
  assert.equal(world.journeyNotice,'');
  assert.ok(world.targets.every(target => !target.present && target.state === 'standing'));
});

test('desert caravans move along three routes and the gorge bridges and temple can be swallowed', () => {
  const desert = THEMES.find(map => map.id === 'desert');
  const spawns = themeSpawns(desert);
  const bridges = spawns.filter(spawn => spawn.scenery.shape === 'desertBridge');
  const caravans = spawns.filter(spawn => spawn.scenery.shape === 'camel' && spawn.route?.length > 10);
  const temple = spawns.filter(spawn => spawn.scenery.shape === 'rockTemple');
  assert.equal(bridges.length, 3);
  assert.equal(caravans.length, 9);
  assert.equal(temple.length, 1);
  assert.equal(desert.milestones.at(-1), temple[0].scenery);
  assert.equal(temple[0].scenery.diameter, 18.6);
  const world = World.fromLayout([...bridges, ...temple, ...caravans], desert.milestones);
  world.reset('maximum');
  world.start();
  const camel = world.targets[4];
  const initial = [camel.x, camel.z];
  step(world, .7);
  assert.ok(Math.hypot(camel.x-initial[0], camel.z-initial[1]) > .5);
  for (const target of world.targets.slice(0,4)) {
    world.x = target.x;
    world.z = target.z;
    step(world, 1.05);
    assert.equal(target.state, 'gone', target.form.label);
  }
});

test('the five elevated lines have separate train routes and colors, and trains turn back at swallowed track', () => {
  const theme = THEMES.find(map => map.id === 'cyberpunk');
  const spawns = themeSpawns(theme);
  const trains = spawns.filter(spawn => spawn.scenery.shape === 'railTrain');
  assert.equal(trains.length, 5);
  assert.equal(new Set(trains.map(spawn => spawn.color)).size, 5);
  const guides = trains.map(spawn => spawn.route.guideway);
  assert.deepEqual(guides.map(sections => sections.length), [9,9,9,8,11]);
  const allSections = guides.flat();
  assert.equal(new Set(allSections).size, allSections.length);
  const colors = trains.map(({scenery,color}) => sceneryGeometry(scenery,color).colors.join(','));
  assert.equal(new Set(colors).size, 5);
  const hoverCars = spawns.filter(spawn => spawn.scenery.shape === 'hover');
  assert.ok(new Set(hoverCars.map(spawn => spawn.color)).size >= 6);
  const [trainSpawn, otherTrainSpawn] = trains;
  const sections = trainSpawn.route.guideway;
  const world = World.fromLayout([...allSections, ...trains], theme.milestones);
  const train = layoutTarget(world,trainSpawn);
  const otherTrain = layoutTarget(world,otherTrainSpawn);
  const track = world.targets.slice(0, sections.length);

  world.mass = 550;
  world.radius = radiusFor(world.mass);
  world.start();
  world.x = track[3].x;
  world.z = track[3].z;
  assert.ok(world.diameter >= track[3].form.diameter && world.diameter < train.form.diameter);
  step(world, dt);
  assert.equal(track[3].state, 'standing');
  assert.equal(train.state, 'standing');

  world.reset('maximum');
  world.start();
  const gap = track[5];
  world.x = gap.x;
  world.z = gap.z;
  step(world, dt);
  assert.equal(gap.state, 'falling');
  world.x = 90*MAP_SCALE;
  world.z = 90*MAP_SCALE;
  step(world, 3);
  assert.equal(gap.state, 'gone');
  assert.equal(train.state, 'standing');
  assert.equal(train.yaw, trainSpawn.route.yaw + Math.PI);
  assert.equal(otherTrain.yaw, otherTrainSpawn.route.yaw);
  assert.ok(Math.hypot(otherTrain.x-otherTrain.spawn.x, otherTrain.z-otherTrain.spawn.z) > otherTrain.route.offset);
  const { x, z, yaw, length } = train.route;
  const travelled = (train.x - x) * Math.sin(yaw) + (train.z - z) * Math.cos(yaw);
  assert.ok(travelled + train.form.length/2 <= length * 5/sections.length);

  world.x = train.x;
  world.z = train.z;
  step(world, 1.2);
  assert.equal(train.state, 'gone');
  world.reset();
  assert.ok(track.every(target => target.state === 'standing'));
  assert.equal(train.state, 'standing');
  assert.equal(train.yaw, trainSpawn.route.yaw);
});

test('ground and box surfaces face outwards with back-face culling enabled', () => {
  function triangles(mesh, check) {
    const { positions, indices } = mesh;
    for (let i = 0; i < indices.length; i += 3) {
      const vertices = indices.slice(i, i + 3).map(j => positions.slice(j * 3, j * 3 + 3));
      const [a, b, c] = vertices;
      const u = b.map((v, j) => v - a[j]);
      const v = c.map((v, j) => v - a[j]);
      const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      check(a, normal);
    }
  }
  triangles(groundGeometry(), (_, normal) => assert.ok(normal[1] > 0));
  const box = new Geometry();
  box.box(0, 0, 0, 2, 2, 2, 0xcccccc);
  triangles(box.data, (a, n) => assert.ok(a[0] * n[0] + (a[1] - 1) * n[1] + a[2] * n[2] > 0));
});
