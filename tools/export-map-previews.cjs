const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { registerHooks } = require('node:module');

const root = path.join(__dirname, '..');
const output = path.join(root, 'map-previews');
const renderer = path.join(__dirname, 'render-map-preview.py');
const manifestFile = path.join(output, '.manifest.json');
const digest = value => createHash('sha256').update(value).digest('hex');

const resolution = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('/ThemeGeometry.ts') &&
        (specifier === './City' || specifier === './ThemeMaps')) {
      return next(specifier + '.ts', context);
    }
    return next(specifier, context);
  },
});
const { createSpawns, groundGeometry, modelGeometry } = require('../game-src/scripts/City.ts');
const { themeSpawns, THEMES, MAP_CHOICES } = require('../game-src/scripts/ThemeMaps.ts');
const { themeGround, sceneryGeometry } = require('../game-src/scripts/ThemeGeometry.ts');
const { Target, LIMIT, START_X, START_Z } = require('../game-src/scripts/World.ts');
resolution.deregister();

function mapData(choice) {
  const theme = THEMES.find(map => map.id === choice.id);
  const meshes = {};
  const kinds = {};
  const objects = (theme ? themeSpawns(theme) : createSpawns()).map(spawn => {
    const key = spawn.scenery?.id ?? spawn.kind + '-' + spawn.color;
    const group = spawn.scenery?.id ?? spawn.kind;
    const target = new Target(spawn);
    target.moveOnRoute(0);
    if (!meshes[key]) meshes[key] = spawn.scenery ? sceneryGeometry(spawn.scenery) : modelGeometry(spawn.kind, spawn.color);
    const entry = kinds[group] ??= { label: target.form.label, diameter: target.form.diameter, count: 0, key };
    entry.count++;
    return [key, target.x, target.z, target.yaw];
  });
  return {
    id: choice.id, name: choice.name, detail: choice.detail, accent: choice.accent,
    terrain: theme ? themeGround(theme) : groundGeometry(), limit: LIMIT, start: [START_X, START_Z],
    meshes, objects, kinds: Object.values(kinds).sort((a, b) => a.diameter - b.diameter),
  };
}

let prior = {};
try { prior = JSON.parse(fs.readFileSync(manifestFile, 'utf8')); }
catch (err) { if (err.code !== 'ENOENT' && !(err instanceof SyntaxError)) throw err; }
const rendererHash = digest(fs.readFileSync(renderer, 'utf8') + '\0' + (process.env.BLACKHOLE_MAP_FONT ?? ''));
const manifest = {};
const queue = [];

for (const choice of MAP_CHOICES) {
  const data = mapData(choice);
  const key = digest(rendererHash + JSON.stringify(data));
  const filename = path.join(output, choice.id + '.png');
  if (prior[choice.id]?.key === key && fs.existsSync(filename) &&
      digest(fs.readFileSync(filename)) === prior[choice.id].png) {
    manifest[choice.id] = prior[choice.id];
  } else {
    queue.push(data);
    manifest[choice.id] = { key };
  }
}

if (queue.length === 0) {
  console.log(`Map PNGs are up to date (${MAP_CHOICES.length} maps).`);
} else {
  fs.mkdirSync(output, { recursive: true });
  const staging = fs.mkdtempSync(path.join(output, '.render-'));
  try {
    const run = spawnSync(process.env.BLACKHOLE_PYTHON || 'python', [renderer, staging], {
      input: JSON.stringify(queue), stdio: ['pipe', 'inherit', 'inherit'],
    });
    if (run.error) throw run.error;
    if (run.status !== 0) throw new Error(`Map rendering failed (exit ${run.status})`);
    for (const map of queue) {
      const png = map.id + '.png';
      const stagingFile = path.join(staging, png);
      manifest[map.id].png = digest(fs.readFileSync(stagingFile));
      fs.renameSync(stagingFile, path.join(output, png));
    }
    const stagedManifest = path.join(staging, '.manifest.json');
    fs.writeFileSync(stagedManifest, JSON.stringify(manifest, null, 2) + '\n');
    fs.renameSync(stagedManifest, manifestFile);
    console.log(`Exported ${queue.length} map PNGs to ${output}`);
  } finally {
    for (const file of fs.readdirSync(staging)) fs.unlinkSync(path.join(staging, file));
    fs.rmdirSync(staging);
  }
}
