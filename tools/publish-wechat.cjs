const fs = require('node:fs');
const path = require('node:path');
const { matchesWindowAdapter, patchWindowAdapter } = require('./cocos-wechat-window-cache.cjs');

// Keep the generated game at the root so WeChat's loader resolves game.js and all assets there.
const root = fs.realpathSync(path.resolve(__dirname, '..'));
const buildRoot = fs.realpathSync(path.join(root, 'build'));
if (path.dirname(buildRoot) !== root) throw new Error('build must be inside the project');
const source = fs.realpathSync(path.join(buildRoot, 'wechatgame'));
if (path.dirname(source) !== buildRoot) throw new Error('wechatgame must be inside build');
const directories = ['assets', 'cocos-js', 'src'];
const files = [
  'application.js', 'engine-adapter.js', 'first-screen.js', 'game.js',
  'game.json', 'logo.png', 'slogan.png', 'web-adapter.js',
];

for (const name of directories) {
  if (!fs.statSync(path.join(source, name)).isDirectory()) throw new Error(`Missing build directory: ${name}`);
}
for (const name of files) {
  if (!fs.statSync(path.join(source, name)).isFile()) throw new Error(`Missing build file: ${name}`);
}
const platform = JSON.parse(fs.readFileSync(path.join(source, 'project.config.json'), 'utf8'));
if (platform.compileType !== 'game') throw new Error('Expected a Cocos WeChat game build');
for (const name of [...directories, ...files]) {
  const destination = path.join(root, name);
  if (!fs.existsSync(destination)) continue;
  const resolved = fs.realpathSync(destination);
  if (path.dirname(resolved) !== root || path.basename(resolved) !== name) {
    throw new Error(`Refusing to overwrite an unexpected path: ${destination}`);
  }
}

const settings = JSON.parse(fs.readFileSync(path.join(source, 'src', 'settings.json'), 'utf8'));
if (settings.CocosEngine === '3.8.8') {
  const engine = path.join(source, 'cocos-js');
  const candidates = fs.readdirSync(engine, { withFileTypes: true })
    .filter(file => file.isFile() && file.name.endsWith('.js'))
    .map(file => {
      const entry = path.join(engine, file.name);
      return { entry, code: fs.readFileSync(entry, 'utf8') };
    })
    .filter(candidate => matchesWindowAdapter(candidate.code));
  if (candidates.length !== 1) {
    throw new Error(`Expected one Cocos 3.8.8 WeChat window adapter, found ${candidates.length}`);
  }
  const { entry, code } = candidates[0];
  const patched = patchWindowAdapter(code);
  if (patched !== code) fs.writeFileSync(entry, patched, 'utf8');
}

for (const name of directories) {
  const destination = path.join(root, name);
  fs.rmSync(destination, { recursive: true, force: true });
  fs.cpSync(path.join(source, name), destination, { recursive: true });
}
for (const name of files) fs.copyFileSync(path.join(source, name), path.join(root, name));
console.log(`WeChat runtime ready in ${root}`);
