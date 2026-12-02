import { _decorator, AudioClip, AudioSource, Component, EffectAsset, EventKeyboard, EventMouse, EventTouch,
  Game, Input, KeyCode, ResolutionPolicy, Vec2, game, input, resources, sys, view } from 'cc';
import { DEBUG } from 'cc/env';
import { createSpawns } from './City';
import { CityView } from './CityView';
import { MAP_CHOICES, THEMES, mapScoreKey, themeSpawns } from './ThemeMaps';
import { mapInteractions } from './MapInteractions';
import { CITY_DESIGN_SIZE, DirectionControl, MOVE_VECTORS, movementStep } from './DirectionControl';
import type { MoveDirection } from './DirectionControl';
import { Overlay } from './Overlay';
import { CityStressTest, MotionProbe, PerformanceMonitor } from './Performance';
import type { MotionSample } from './Performance';
import { START_X, START_Z, World } from './World';
import type { Target } from './World';

const { ccclass } = _decorator;
const MOUSE_ID = -1;
const MAP_KEY = 'old-town-hole.map.v1';
const SOUND_KEY = 'old-town-hole.mute.v1';
const DUST_BUDGET = [32, 12, 0];
const ARROWS: Partial<Record<KeyCode, MoveDirection>> = {
  [KeyCode.ARROW_LEFT]: 'left',
  [KeyCode.ARROW_RIGHT]: 'right',
  [KeyCode.ARROW_UP]: 'up',
  [KeyCode.ARROW_DOWN]: 'down',
};
const now = () => globalThis.performance?.now() ?? Date.now();
type DiagnosticHost = typeof globalThis & {
  cityHoleStats?: () => unknown;
  cityHoleProbe?: (mode?: 'auto' | 'drag' | 'stop') => string;
  wx?: {
    getDeviceInfo?: () => { platform: string };
    getSystemInfoSync?: () => { platform: string };
    getAccountInfoSync?: () => { miniProgram?: { envVersion?: string } };
  };
};

@ccclass('CityGame')
export class CityGame extends Component {
  private world = new World([]);
  private effect?: EffectAsset;
  private mapId = 'town';
  private readonly perf = new PerformanceMonitor();
  private readonly movement = { x: 0, z: 0 };
  private readonly directions = new DirectionControl();
  private readonly touchPoint = new Vec2();
  private readonly keys = new Set<KeyCode>();
  private keyDirection: MoveDirection | null = null;
  private city?: CityView;
  private overlay?: Overlay;
  private sound?: AudioSource;
  private small?: AudioClip;
  private large?: AudioClip;
  private best = 0;
  private muted = false;
  private lastAudio = 0;
  private lastPhase = '';
  private activePointer: number | null = null;
  private lastTouch = -1000;
  private tap: (() => void) | null = null;
  private pointerX = 0;
  private pointerY = 0;
  private skipFrame = false;
  private probe?: MotionProbe;
  private stress?: CityStressTest;
  private probeFromOverlay = false;
  private readonly probeSamples: MotionSample[] = [];

  start() {
    const windowSize = view.getFrameSize();
    const policy = windowSize.width / Math.max(1, windowSize.height) > .72
      ? ResolutionPolicy.FIXED_HEIGHT : ResolutionPolicy.FIXED_WIDTH;
    view.setDesignResolutionSize(...CITY_DESIGN_SIZE, policy);
    game.frameRate = 60;
    this.muted = sys.localStorage.getItem(SOUND_KEY) === '1';
    this.sound = this.node.addComponent(AudioSource);
    resources.load('swallow-light', AudioClip, (error, clip) => { if (!error) this.small = clip; });
    resources.load('swallow-heavy', AudioClip, (error, clip) => { if (!error) this.large = clip; });
    resources.load('city', EffectAsset, (error, effect) => {
      if (error) {
        console.error('城市材质加载失败', error);
        return;
      }
      if (!this.isValid) return;
      this.effect = effect;
      const saved = sys.localStorage.getItem(MAP_KEY);
      this.mapId = MAP_CHOICES.find(map => map.id === saved)?.id ?? 'town';
      this.city = this.createMapView(effect, this.mapId);
      this.overlay = new Overlay(this.node, this.city.camera, {
        pause: this.pauseRound, resume: this.resumeRound, reset: this.resetRound, sound: this.toggleSound,
        probe: this.startOverlayProbe, stress: this.startStressTest, map: this.changeMap,
      });
      this.overlay.setMap(this.mapId, this.city.camera);
      this.overlay.render(this.world, this.best, this.muted);
      const host = globalThis as DiagnosticHost;
      const platform = host.wx?.getDeviceInfo?.()?.platform ?? host.wx?.getSystemInfoSync?.()?.platform;
      const env = host.wx?.getAccountInfoSync?.()?.miniProgram?.envVersion;
      if (DEBUG || platform === 'devtools' || env === 'develop' || env === 'trial') {
        host.cityHoleStats = () => ({
          ...this.perf.summary(), map: this.mapId, phase: this.world.phase, score: this.world.score, mass: this.world.mass,
          diameter: +this.world.diameter.toFixed(2), captured: this.world.count,
          x: +this.world.x.toFixed(2), z: +this.world.z.toFixed(2),
          scenePixels: this.overlay?.scenePixels,
        });
        host.cityHoleProbe = this.startProbe;
      }
    });
    input.on(Input.EventType.TOUCH_START, this.onTouchStart, this);
    input.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
    input.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    input.on(Input.EventType.TOUCH_CANCEL, this.onTouchCancel, this);
    if (!sys.isMobile) {
      input.on(Input.EventType.MOUSE_DOWN, this.onMouseDown, this);
      input.on(Input.EventType.MOUSE_MOVE, this.onMouseMove, this);
      input.on(Input.EventType.MOUSE_UP, this.onMouseUp, this);
      input.on(Input.EventType.KEY_DOWN, this.onKeyDown, this);
      input.on(Input.EventType.KEY_UP, this.onKeyUp, this);
    }
    game.on(Game.EVENT_HIDE, this.pauseRound, this);
  }

  private createMapView(effect: EffectAsset, id: string) {
    const theme = THEMES.find(map => map.id === id);
    const spawns = theme ? themeSpawns(theme) : createSpawns();
    const world = World.fromLayout(spawns,theme?.milestones,mapInteractions(id,spawns));
    const city = new CityView(this.node, effect, world, theme);
    this.world.onCapture = undefined;
    this.world = world;
    world.onCapture = this.onCapture;
    this.best = +(sys.localStorage.getItem(mapScoreKey(id)) ?? 0) || 0;
    return city;
  }

  private changeMap = (id: string) => {
    if (!this.effect || !this.overlay || !this.city || this.probe || this.stress ||
        (this.world.phase !== 'ready' && this.world.phase !== 'results') ||
        !MAP_CHOICES.some(map => map.id === id)) return;
    this.clearInput();
    if (id === this.mapId) {
      if (this.world.phase === 'results') this.resetRound();
      return;
    }
    const previous = this.city;
    this.city = this.createMapView(this.effect, id);
    this.mapId = id;
    this.overlay.setMap(id, this.city.camera);
    previous.root.active = false;
    previous.destroy();
    this.perf.reset();
    this.lastPhase = '';
    this.skipFrame = true;
    sys.localStorage.setItem(MAP_KEY, id);
    this.overlay.render(this.world, this.best, this.muted);
  };

  private onCapture = (target: Target) => {
    this.city?.burst(target);
    const clip = target.form.mass >= 8 ? this.large : this.small;
    const time = now();
    if (!this.muted && clip && time - this.lastAudio >= 76) {
      this.lastAudio = time;
      this.sound?.playOneShot(clip, target.form.mass >= 8 ? .43 : .27);
    }
  };

  private clearInput = () => {
    this.activePointer = null;
    this.tap = null;
    this.directions.stop();
    this.keys.clear();
    this.keyDirection = null;
    this.probe?.releaseTouch();
  };

  private startProbe = (mode: 'auto' | 'drag' | 'stop' = 'auto') => {
    if (mode === 'stop') {
      this.finishProbe();
      return '已停止诊断';
    }
    if (mode !== 'auto' && mode !== 'drag') return "用法：cityHoleProbe() 或 cityHoleProbe('drag')";
    if (this.overlay?.mapPickerOpen) return '请先关闭地图选择';
    if (this.probe || this.stress) return '诊断正在进行';
    if (mode === 'auto' && this.world.phase !== 'ready') return '请重新编译，在开局画面运行自动诊断';
    if (mode === 'drag' && this.world.phase !== 'ready' && this.world.phase !== 'running') return '请回到游戏画面再测拖动';
    this.clearInput();
    this.probe = new MotionProbe(mode, now());
    return mode === 'auto' ? '约 12 秒，先静止，再两次自动移动。请暂时别拖动'
      : '回到预览画面，连续拖动约 6 秒。采样从第一次拖动开始';
  };

  private startOverlayProbe = () => {
    if (this.probe || this.stress || this.world.phase !== 'ready') return;
    this.probeFromOverlay = true;
    this.probeSamples.length = 0;
    this.startProbe('auto');
    this.overlay?.setProbeStatus('自动测试中 · 约 12 秒');
  };

  private startStressTest = () => {
    if (this.probe || this.stress || this.world.phase !== 'ready') return;
    this.clearInput();
    this.stress = new CityStressTest(this.world, now(), this.mapId);
    this.city?.reset(this.world);
    this.overlay?.setProbeStatus('压力测试中 · 请稍候');
  };

  private finishStressTest(showReport = false) {
    if (!this.stress) return;
    const overlay = this.overlay;
    const result = this.stress.summary(this.world, overlay?.scenePixels ?? 0);
    this.stress = undefined;
    this.world.reset();
    this.city?.reset(this.world);
    overlay?.setProbeStatus('');
    if (!showReport) return;
    console.info('黑洞压力测试 ' + JSON.stringify(result));
    this.world.pause();
    const load = result.mapId === 'cyberpunk' ? '轨段 / 列车 / 总部塔' :
      result.mapId === 'farm' ? '牲畜 / 农机 / 粮库' : '';
    const coverage = result.coverage.map(found => found ? '✓' : '—').join(' / ');
    const verdict = result.loadCovered ? (result.frameTargetMet ? '帧率达标' : '帧率待优化') : '压力负载未覆盖';
    overlay?.showProbeReport([
      `平均 ${result.averageFps ?? '—'} FPS · ${verdict}`,
      `P95 ${result.p95 ?? '—'} ms · 超过 25 ms ${result.slowPercent ?? '—'}%`,
      load ? `${load}  ${coverage}` : `15 秒采样 · ${result.frames ?? 0} 帧`,
      `吞噬 ${result.swallowed} 件 · 同时下落峰值 ${result.peakFalls ?? 0} 件`,
      result.mapId === 'farm' ? `牲畜、车辆和建筑同时下落 ${result.tripleFrames} 帧` :
        `车辆与建筑同时下落 ${result.mixedFrames} 帧`,
      `转向 ${result.turns} 次 · 同屏峰值 ${result.peakVisible ?? 0} 件`,
    ], '压力测试结果');
  }

  private finishProbe(complete = false) {
    if (!this.probe) return;
    const probe = this.probe;
    this.probe = undefined;
    if (probe.mode === 'auto') {
      this.world.x = START_X;
      this.world.z = START_Z;
      this.overlay?.setScenePixelBudget();
      this.city?.reset(this.world);
    }
    if (probe.results.length) console.info('黑洞拖动诊断 ' + JSON.stringify(probe.results));
    if (!this.probeFromOverlay) return;
    this.probeSamples.push(...probe.results);
    if (complete && probe.mode === 'auto') {
      this.startProbe('drag');
      this.overlay?.setProbeStatus('请按住来回拖动约 6 秒');
      return;
    }
    this.probeFromOverlay = false;
    this.overlay?.setProbeStatus('');
    if (!complete && probe.mode === 'auto') return;

    const titles = { idle: '静止', autoPan: '自动移动', lowResolutionPan: '低分辨率', manualDrag: '手动拖动' };
    const rows = this.probeSamples.map(sample =>
      `${titles[sample.stage]}　P95 ${sample.p95 ?? '—'} ms · 超25ms ${sample.slowPercent ?? '—'}%`);
    const drag = this.probeSamples.find(sample => sample.stage === 'manualDrag');
    if (drag) {
      rows.push(`触控间隔 P95 ${drag.inputGapP95 ?? '—'} ms · 无位移 ${drag.heldFramesWithoutMotion}/${drag.heldFrames}`);
      rows.push(`游戏脚本 P95 ${drag.updateP95 ?? '—'} ms`);
    } else {
      rows.push('手动拖动数据未采集');
    }
    this.clearInput();
    this.world.pause();
    this.overlay?.showProbeReport(rows);
  }

  private updateAutoProbe(probe: MotionProbe, city: CityView, overlay: Overlay, start: number, dt: number) {
    const stage = probe.stage;
    const phase = probe.elapsed(start) * Math.PI / 1800;
    this.world.x = stage === 'idle' ? START_X : START_X + 4 * Math.sin(phase);
    this.world.z = stage === 'idle' ? START_Z : START_Z + 4 * (Math.cos(phase) - 1);
    city.render(this.world, Math.min(dt, .05));
    overlay.render(this.world, this.best, this.muted);
    probe.record(start, now() - start, overlay.scenePixels, city.visibleCount, 0);
    if (probe.finished) this.finishProbe(true);
    else if (stage !== probe.stage && probe.stage === 'lowResolutionPan') {
      overlay.setScenePixelBudget(Math.floor(overlay.scenePixels / 3));
    }
  }

  private pauseRound = () => {
    this.overlay?.closeMapPicker();
    this.finishStressTest();
    this.finishProbe();
    this.clearInput();
    this.world.pause();
  };

  private resumeRound = () => {
    this.clearInput();
    this.skipFrame = true;
    this.world.resume();
  };

  private resetRound = () => {
    this.finishProbe();
    this.clearInput();
    this.world.reset();
    this.perf.reset();
    this.city?.reset(this.world);
  };

  private toggleSound = () => {
    this.muted = !this.muted;
    sys.localStorage.setItem(SOUND_KEY, this.muted ? '1' : '0');
  };

  private pointerDown(id: number, x: number, y: number) {
    if (this.activePointer !== null || !this.overlay || this.stress || this.probe?.mode === 'auto') return;
    this.tap = this.overlay.actionAt(x, y, this.world);
    if (!this.tap && (!this.overlay.boardAllows(y) || (this.world.phase !== 'ready' && this.world.phase !== 'running'))) return;
    this.activePointer = id;
    this.pointerX = x;
    this.pointerY = y;
    if (!this.tap) this.directions.begin(x, y);
  }

  private pointerMove(id: number, x: number, y: number) {
    if (id !== this.activePointer) return;
    if (this.tap) {
      if (Math.hypot(x - this.pointerX, y - this.pointerY) > 14) this.clearInput();
      return;
    }
    const dx = x - this.pointerX;
    const dy = y - this.pointerY;
    if (this.probe && (dx || dy)) this.probe.touch(now());
    this.directions.point(x, y);
    this.pointerX = x;
    this.pointerY = y;
  }

  private pointerUp(id: number) {
    if (id !== this.activePointer) return;
    const action = this.tap;
    this.activePointer = null;
    this.tap = null;
    this.directions.stop();
    this.probe?.releaseTouch();
    action?.();
  }

  private onTouchStart(event: EventTouch) {
    const id = event.getID();
    if (id === null) return;
    this.lastTouch = now();
    const pt = event.getUILocation(this.touchPoint);
    this.pointerDown(id, pt.x, pt.y);
  }
  private onTouchMove(event: EventTouch) {
    const id = event.getID();
    if (id === null || id !== this.activePointer) return;
    const pt = event.getUILocation(this.touchPoint);
    this.pointerMove(id,pt.x,pt.y);
  }
  private onTouchEnd(event: EventTouch) {
    const id = event.getID();
    if (id === null) return;
    this.lastTouch = now();
    this.pointerUp(id);
  }
  private onTouchCancel(event: EventTouch) {
    if (event.getID() === this.activePointer) this.clearInput();
  }
  private onMouseDown(event: EventMouse) {
    if (event.getButton() !== EventMouse.BUTTON_LEFT || now() - this.lastTouch < 420) return;
    const pt = event.getUILocation(this.touchPoint);
    this.pointerDown(MOUSE_ID, pt.x, pt.y);
  }
  private onMouseMove(event: EventMouse) {
    if (this.activePointer !== MOUSE_ID) return;
    const pt = event.getUILocation(this.touchPoint);
    this.pointerMove(MOUSE_ID, pt.x, pt.y);
  }
  private onMouseUp() { this.pointerUp(MOUSE_ID); }

  private onKeyDown(event: EventKeyboard) {
    if (this.overlay?.mapPickerOpen) {
      if (event.keyCode === KeyCode.ESCAPE) this.overlay.closeMapPicker();
      this.clearInput();
      return;
    }
    if (this.stress || this.probe?.mode === 'auto') return;
    if (event.keyCode === KeyCode.ESCAPE || event.keyCode === KeyCode.KEY_P) {
      if (this.world.phase === 'paused') this.resumeRound();
      else this.pauseRound();
      return;
    }
    if (event.keyCode === KeyCode.ENTER && this.world.phase === 'results') this.resetRound();
    const direction = ARROWS[event.keyCode];
    if (direction && !this.keys.has(event.keyCode)) {
      this.keys.add(event.keyCode);
      this.keyDirection = direction;
    }
  }
  private onKeyUp(event: EventKeyboard) {
    if (!this.keys.delete(event.keyCode)) return;
    this.keyDirection = null;
    for (const key of this.keys) this.keyDirection = ARROWS[key] ?? null;
  }

  update(dt: number) {
    if (!this.city || !this.overlay) return;
    if (this.overlay.mapPickerOpen) {
      this.overlay.render(this.world, this.best, this.muted);
      return;
    }
    const start = now();
    if (this.stress) {
      const stress = this.stress;
      this.city.dustLimit = DUST_BUDGET[stress.tier];
      stress.move(this.world, start, dt);
      this.city.render(this.world, Math.min(dt, .05));
      this.overlay.render(this.world, this.best, this.muted);
      stress.record(this.world, start, now() - start, this.city.visibleCount);
      if (stress.finished) this.finishStressTest(true);
      return;
    }
    if (this.probe?.mode === 'auto') {
      this.updateAutoProbe(this.probe, this.city, this.overlay, start, dt);
      return;
    }
    if (this.skipFrame) {
      this.skipFrame = false;
      dt = 0;
    }
    const keyboard = this.keyDirection ? MOVE_VECTORS[this.keyDirection] : null;
    const direction = this.activePointer === null ? keyboard : this.directions.direction;
    movementStep(direction, dt, this.movement);
    if (this.world.phase === 'ready' && (this.movement.x || this.movement.z)) this.world.start();
    const beforeX = this.world.x;
    const beforeZ = this.world.z;
    this.world.step(dt,this.movement.x,this.movement.z);
    if (this.world.phase !== 'paused' && (this.world.phase !== 'results' || this.lastPhase !== 'results')) {
      this.city.dustLimit = DUST_BUDGET[this.perf.tier];
      this.city.render(this.world,Math.min(dt,.05));
    }
    if (this.world.phase === 'results' && this.lastPhase !== 'results') {
      this.best = Math.max(this.best,this.world.score);
      sys.localStorage.setItem(mapScoreKey(this.mapId),String(this.best));
      if (DEBUG) console.info('吞噬黑洞帧统计',this.perf.summary());
    }
    this.lastPhase = this.world.phase;
    this.overlay.render(this.world,this.best,this.muted);
    if (this.world.phase === 'running' || this.world.phase === 'settling') {
      this.perf.record(dt, now() - start, this.city.visibleCount, this.world.activeFalls);
    }
    if (this.probe) {
      this.probe.record(start, now() - start, this.overlay.scenePixels, this.city.visibleCount,
        this.world.activeFalls, this.activePointer !== null && !this.tap,
        this.world.x !== beforeX || this.world.z !== beforeZ);
      if (this.probe.finished) this.finishProbe(true);
      else if (this.probe.elapsed(start) === 0 && start - this.probe.requestedAt > 15000) this.finishProbe();
    }
  }

  onDestroy() {
    input.off(Input.EventType.TOUCH_START, this.onTouchStart, this);
    input.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
    input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    input.off(Input.EventType.TOUCH_CANCEL, this.onTouchCancel, this);
    input.off(Input.EventType.MOUSE_DOWN, this.onMouseDown, this);
    input.off(Input.EventType.MOUSE_MOVE, this.onMouseMove, this);
    input.off(Input.EventType.MOUSE_UP, this.onMouseUp, this);
    input.off(Input.EventType.KEY_DOWN, this.onKeyDown, this);
    input.off(Input.EventType.KEY_UP, this.onKeyUp, this);
    game.off(Game.EVENT_HIDE, this.pauseRound, this);
    this.world.onCapture = undefined;
    const host = globalThis as DiagnosticHost;
    if (host.cityHoleProbe === this.startProbe) {
      delete host.cityHoleProbe;
      delete host.cityHoleStats;
    }
    this.overlay?.destroy();
    this.city?.destroy();
  }
}
