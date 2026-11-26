const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createReadStream } = require('node:fs');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { MOVE_SPEED, GROUND_UP_SCALE } = require('../game-src/scripts/DirectionControl.ts');

const browser = process.argv[2];
if (!browser) throw new Error('Pass the path to Chrome or Edge');
const pixelRatio = Number(process.argv[3] ?? 1);
const build = path.resolve(__dirname, '../build/web-mobile');
const output = path.resolve(__dirname, '../build');
const media = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
  '.css': 'text/css', '.wasm': 'application/wasm', '.png': 'image/png', '.wav': 'audio/wav' };
const missingFiles = new Set();
const server = http.createServer((req, res) => {
  const file = path.resolve(build, '.' + new URL(req.url, 'http://localhost').pathname.replace(/^\/$/, '/index.html'));
  if (!file.startsWith(build + path.sep)) { res.writeHead(404).end(); return; }
  const stream = createReadStream(file);
  stream.on('error', () => {
    missingFiles.add(req.url);
    res.writeHead(404).end();
  });
  stream.on('open', () => {
    res.setHeader('Content-Type', media[path.extname(file)] ?? 'application/octet-stream');
    stream.pipe(res);
  });
});

async function until(check, seconds = 15, interval = 100) {
  for (let i = 0; i < seconds * 1000 / interval; i++) {
    const result = await check();
    if (result) return result;
    await delay(interval);
  }
  throw new Error('Timed out waiting for game or browser');
}

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const profile = await fs.mkdtemp(path.join(output, 'browser-qa-'));
  const child = spawn(browser, [
    '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio',
    '--user-data-dir=' + profile, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  const errors = [];
  let socket;
  try {
    const port = await until(async () => {
      try { return (await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; }
      catch { return ''; }
    }, 25);
    const targets = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
    socket = new WebSocket(targets.find(item => item.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    let messageId = 0;
    const pending = new Map();
    const events = [];
    const requests = new Map();
    socket.addEventListener('message', event => {
      const reply = JSON.parse(event.data);
      if (reply.method === 'Runtime.exceptionThrown') {
        errors.push(reply.params.exceptionDetails.exception?.description ?? reply.params.exceptionDetails.text);
      } else if (reply.method === 'Runtime.consoleAPICalled' && reply.params.type === 'error') {
        errors.push(reply.params.args.map(arg => arg.value ?? arg.description).join(' '));
      } else if (reply.method === 'Runtime.consoleAPICalled') {
        events.push(reply.params.args.map(arg => arg.value ?? arg.description).join(' '));
      } else if (reply.method === 'Log.entryAdded' && reply.params.entry.level === 'error') {
        events.push(reply.params.entry.text);
      } else if (reply.method === 'Network.requestWillBeSent') {
        requests.set(reply.params.requestId, new URL(reply.params.request.url).pathname);
      } else if (reply.method === 'Network.loadingFailed') {
        events.push(`${requests.get(reply.params.requestId)} ${reply.params.errorText}`);
      }
      const callback = pending.get(reply.id);
      if (!callback) return;
      pending.delete(reply.id);
      if (reply.error) callback.reject(reply.error);
      else callback.resolve(reply.result);
    });
    const call = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++messageId;
      pending.set(id, {resolve, reject});
      socket.send(JSON.stringify({id, method, params}));
    });
    const evaluate = async expression =>
      (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
    const stats = () => evaluate('globalThis.cityHoleStats?.()');
    const screenshot = async name => {
      const {data} = await call('Page.captureScreenshot', {format: 'png'});
      await fs.writeFile(path.join(output, name), Buffer.from(data, 'base64'));
    };
    await call('Runtime.enable');
    await call('Page.enable');
    await call('Log.enable');
    await call('Network.enable');
    await call('Browser.setDownloadBehavior', {behavior: 'deny'});
    await call('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: pixelRatio, mobile: true});
    await call('Emulation.setTouchEmulationEnabled', {enabled: true, maxTouchPoints: 2});
    await call('Page.navigate', {url: 'http://127.0.0.1:' + server.address().port + '/'});
    try { await until(stats, 30); }
    catch (error) {
      await screenshot('qa-startup-failure.png');
      const state = await evaluate('({ title: document.title, url: location.href, scripts: document.scripts.length })');
      throw new Error([error.message, JSON.stringify(state), ...errors, ...events,
        ...missingFiles, ...[...requests.values()].slice(-25)].join('\n'));
    }
    await delay(350);
    await screenshot('qa-ready.png');
    const ready = await stats();
    assert.equal(ready.phase, 'ready');
    assert.ok(ready.scenePixels > 0 && ready.scenePixels <= 900000, JSON.stringify(ready));

    const touch = (type, x, y) => call('Input.dispatchTouchEvent',
      {type, touchPoints: type === 'touchEnd' ? [] : [{x, y, id: 1}]});
    const tap = async (x, y) => {
      await touch('touchStart', x, y);
      await touch('touchEnd');
    };
    async function visit(x, z) {
      const current = await stats();
      const dx = x - current.x, dz = z - current.z;
      const distance = Math.hypot(dx,dz);
      if (distance >= .17) {
        const dragX = .8 * dx - .6 * dz;
        const dragY = (.6 * dx + .8 * dz) / GROUND_UP_SCALE;
        const scale = 45 / Math.hypot(dragX, dragY);
        await touch('touchStart',195,423);
        try {
          await touch('touchMove',195 + dragX * scale,423 + dragY * scale);
          await until(async () => {
            const next = await stats();
            return ((x - next.x) * dx + (z - next.z) * dz) / distance <= .12;
          }, 2 + distance / MOVE_SPEED * 2, 14);
        } finally {
          await touch('touchEnd');
        }
      }
      await delay(330);
    }

    await visit(-14.8,9);
    await visit(-8.4,10.5);
    await visit(-15.2,12.1);
    await visit(-8.8,13.8);
    const starter = await stats();
    assert.ok(starter.mass >= 20, JSON.stringify(starter));
    await tap(323,48);
    await until(async () => (await stats()).phase === 'paused', 3);
    await screenshot('qa-pause.png');
    await tap(195,470);
    await until(async () => (await stats()).phase === 'running', 3);
    const route = [
      [-12,2.2],[-15.3,2.2],[-18.6,2.2],[-19.4,4.45],[-5,2.3],[2.65,12],
      [-3.1,13],[-3.1,17.1],[-3.1,21.1],[-9,16.5],[-16,17.5],[-9,-8.9],
    ];
    for (const [x,z] of route) await visit(x,z);
    const grown = await stats();
    assert.ok(grown.mass >= 191 && grown.diameter >= 7.2, JSON.stringify(grown));
    await screenshot('qa-grown.png');
    assert.deepEqual(errors.filter(item => !item.includes('favicon')), []);
    console.log(JSON.stringify({starter,grown}, null, 2));
  } finally {
    socket?.close();
    child.kill();
    server.close();
    const canonical = await fs.realpath(profile);
    if (path.dirname(canonical) === await fs.realpath(output)
      && path.basename(canonical).startsWith('browser-qa-')) {
      await fs.rm(canonical, {recursive: true, force: true, maxRetries: 3, retryDelay: 50}).catch(() => {});
    }
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
