const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const plugin = readFileSync(path.join(__dirname, '../unity/Assets/Plugins/GameRecords.jslib'), 'utf8');
const score = 'old-town-hole.score.v1';
const map = 'old-town-hole.map.v1';
const mute = 'old-town-hole.mute.v1';

function load(wx) {
  const library = {};
  const context = { LibraryManager: { library }, mergeInto: Object.assign, UTF8ToString: value => value };
  if (wx) context.wx = wx;
  vm.runInNewContext(plugin, context);
  return library;
}

test('Unity uses the original per-map keys and writes values readable by Cocos', () => {
  const saves = new Map([[score, '1200'], [score + '.farm', '840'], [map, 'farm'], [mute, '1']]);
  const api = load({ getStorageSync: key => saves.get(key) ?? '', setStorageSync: (key, value) => saves.set(key, value) });
  assert.equal(api.BlackHoleReadRecord(score), 1200);
  assert.equal(api.BlackHoleReadRecord(score + '.farm'), 840);
  assert.equal(api.BlackHoleReadRecord(mute), 1);
  assert.equal(api.BlackHoleMatchRecord(map, 'farm'), 1);
  assert.equal(api.BlackHoleMatchRecord(map, 'town'), 0);
  assert.equal(api.BlackHoleWriteRecord(score + '.farm', '940'), 1);
  assert.equal(saves.get(score + '.farm'), '940');
  assert.equal(saves.get(score), '1200');
  assert.equal(api.BlackHoleReadRecord(score + '.space'), 0);
});

test('The Unity bridge allows local fallback when the host storage is unavailable', () => {
  for (const api of [load(), load({
    getStorageSync() { throw new Error('unavailable'); },
    setStorageSync() { throw new Error('unavailable'); },
  })]) {
    assert.equal(api.BlackHoleReadRecord(score), -1);
    assert.equal(api.BlackHoleMatchRecord(map, 'town'), -1);
    assert.equal(api.BlackHoleWriteRecord(score, '5'), 0);
  }
});
