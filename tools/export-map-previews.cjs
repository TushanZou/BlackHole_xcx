const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { registerHooks } = require('node:module');
const { parseArgs } = require('node:util');

const root = path.join(__dirname, '..');
const { values: options } = parseArgs({
  options: { map: { type: 'string' }, output: { type: 'string' }, view: { type: 'string' } },
});
const output = options.output ? path.resolve(options.output) : path.join(root, 'map-previews');
const manifestFile = path.join(output, '.manifest.json');
const digest = value => createHash('sha256').update(value).digest('hex');
const views = [
  { name: 'annotated', suffix: '', renderer: path.join(__dirname, 'render-map-preview.py'), queue: [] },
  { name: 'game', suffix: '-game', renderer: path.join(__dirname, 'render-game-map.py'), queue: [] },
].filter(view => !options.view || view.name === options.view);
if (!views.length) throw new Error('Unknown map preview view: ' + options.view);

const resolution = registerHooks({
  resolve(specifier, context, next) {
    if (['./MapFeatures', './MapInteractions', './World'].includes(specifier) ||
        ((context.parentURL?.endsWith('/ThemeGeometry.ts') || context.parentURL?.endsWith('/MapPopulation.ts')) &&
          (specifier === './City' || specifier === './ThemeMaps')) ||
        (context.parentURL?.endsWith('/ThemeMaps.ts') && specifier === './ThemeDistricts')) {
      return next(specifier + '.ts', context);
    }
    return next(specifier, context);
  },
});
const { groundGeometry, modelGeometry, modelTint, TOWN_LANDMARK } = require('../game-src/scripts/City.ts');
const { MAP_FEATURES } = require('../game-src/scripts/MapFeatures.ts');
const { createMapWorld } = require('../game-src/scripts/MapPopulation.ts');
const { CityShadows } = require('../game-src/scripts/CityShadows.ts');
const { CITY_CAMERA_OFFSET, CITY_CAMERA_START_HALF_HEIGHT, CITY_DESIGN_SIZE } = require('../game-src/scripts/DirectionControl.ts');
const { MAP_CHOICES, THEME_CELL, CYBER_RAIL_LINES } = require('../game-src/scripts/ThemeMaps.ts');
const { themeGround, sceneryGeometry, sceneryMeshKey } = require('../game-src/scripts/ThemeGeometry.ts');
const { LIMIT, MAP_SCALE, START_X, START_Z, radiusFor, types } = require('../game-src/scripts/World.ts');
resolution.deregister();
const choices = MAP_CHOICES.filter(choice => !options.map || choice.id === options.map);
if (!choices.length) throw new Error('Unknown map: ' + options.map);

function mapData(choice, game) {
  const { world, theme, interactions } = createMapWorld(choice.id);
  const shadows = game ? new CityShadows(world.targets.length) : null;
  const meshes = {};
  const kinds = {};
  let targetCount = 0;
  const objects = world.targets.flatMap(target => {
    if (!target.present) return [];
    const { spawn } = target;
    const tint = game && !spawn.scenery ? modelTint(spawn.kind, spawn.color) : spawn.color;
    const key = spawn.scenery ? sceneryMeshKey(spawn.scenery,tint) : spawn.kind + '-' + tint;
    const group = spawn.scenery?.id ?? spawn.kind;
    shadows?.add(target);
    if (!meshes[key]) meshes[key] = spawn.scenery ? sceneryGeometry(spawn.scenery,tint) : modelGeometry(spawn.kind, tint);
    if (!spawn.decorative) {
      const entry = kinds[group] ??= { label: target.form.label, diameter: target.form.diameter, count: 0, key };
      entry.count++;
      targetCount++;
    }
    return [[key, target.x, target.z, target.yaw]];
  });
  const districts = theme?.districts.map(({ name, col, row, accent }) => ({
    name, accent, x: (col - 3) * THEME_CELL, z: (row - 3) * THEME_CELL,
  })) ?? [];
  if (theme) {
    const {x,z,form} = theme.signature;
    districts.push({ name: form.label, accent: form.accent, x, z });
  } else {
    districts.push({ name: types.clockExchange.label, ...TOWN_LANDMARK });
  }
  const { name, accent, x, z } = MAP_FEATURES[choice.id];
  districts.push({ name, accent, x, z });
  districts.push(...interactions.map(({name,accent,x,z}) => ({ name,accent,x,z,mechanism: true })));
  if (theme?.id === 'cyberpunk') {
    for (const { name, from, to, accent } of CYBER_RAIL_LINES) {
      districts.push({ name, accent, x: (from[0]+to[0])/2, z: (from[1]+to[1])/2 });
    }
  }
  const data = {
    id: choice.id, name: choice.name, detail: choice.detail, accent: choice.accent,
    terrain: theme ? themeGround(theme) : groundGeometry(), limit: LIMIT, start: [START_X, START_Z],
    districts: districts.map(marker => ({ ...marker, x: marker.x*MAP_SCALE, z: marker.z*MAP_SCALE })),
    meshes, objects, targetCount, kinds: Object.values(kinds).sort((a, b) => a.diameter - b.diameter),
  };
  if (!game) return data;
  const { positions, colors } = shadows.geometry();
  return {
    ...data,
    camera: { offset: CITY_CAMERA_OFFSET, halfHeight: CITY_CAMERA_START_HALF_HEIGHT, viewport: CITY_DESIGN_SIZE },
    sky: theme?.sky ?? 0xA3BAAD,
    hole: { radius: radiusFor(0), rim: theme ? null : [.40, .82, .72] },
    shadows: Array.from({ length: shadows.count }, (_, i) => [
      Array.from(positions.subarray(i*12, i*12+12)), colors[i*16], colors[i*16+3],
    ]),
  };
}

let prior = {};
try { prior = JSON.parse(fs.readFileSync(manifestFile, 'utf8')); }
catch (err) { if (err.code !== 'ENOENT' && !(err instanceof SyntaxError)) throw err; }
const manifest = options.map || options.view ? { ...prior } : {};

for (const { suffix, renderer, queue } of views) {
  const rendererHash = digest(fs.readFileSync(renderer, 'utf8') + '\0' + (suffix ? '' : (process.env.BLACKHOLE_MAP_FONT ?? '')));
  for (const choice of choices) {
    const data = mapData(choice, Boolean(suffix));
    const id = choice.id + suffix;
    const key = digest(rendererHash + JSON.stringify(data));
    const filename = path.join(output, id + '.png');
    if (prior[id]?.key === key && fs.existsSync(filename) &&
        digest(fs.readFileSync(filename)) === prior[id].png) {
      manifest[id] = prior[id];
    } else {
      queue.push(data);
      manifest[id] = { key };
    }
  }
}

const pending = views.reduce((count, view) => count + view.queue.length, 0);
if (pending === 0) {
  console.log(`Map PNGs are up to date (${choices.length * views.length} files).`);
} else {
  fs.mkdirSync(output, { recursive: true });
  const staging = fs.mkdtempSync(path.join(output, '.render-'));
  try {
    for (const { renderer, queue } of views) {
      if (!queue.length) continue;
      const run = spawnSync(process.env.BLACKHOLE_PYTHON || 'python', [renderer, staging], {
        input: JSON.stringify(queue), stdio: ['pipe', 'inherit', 'inherit'],
      });
      if (run.error) throw run.error;
      if (run.status !== 0) throw new Error(`Map rendering failed (exit ${run.status})`);
    }
    for (const { suffix, queue } of views) {
      for (const map of queue) {
        const id = map.id + suffix;
        const png = id + '.png';
        const stagingFile = path.join(staging, png);
        manifest[id].png = digest(fs.readFileSync(stagingFile));
        fs.renameSync(stagingFile, path.join(output, png));
      }
    }
    const stagedManifest = path.join(staging, '.manifest.json');
    fs.writeFileSync(stagedManifest, JSON.stringify(manifest, null, 2) + '\n');
    fs.renameSync(stagedManifest, manifestFile);
    console.log(`Exported ${pending} map PNGs to ${output}`);
  } finally {
    for (const file of fs.readdirSync(staging)) fs.unlinkSync(path.join(staging, file));
    fs.rmdirSync(staging);
  }
}
