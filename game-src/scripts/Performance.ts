import type { SceneryShape, World } from './World';
import { MAP_SCALE } from './World';

export class PerformanceMonitor {
  private readonly intervals = new Float32Array(32768);
  private readonly work = new Float32Array(32768);
  private samples = 0;
  private windowTime = 0;
  private windowFrames = 0;
  private busyFrames = 0;
  private stableWindows = 0;
  tier = 0;
  peakVisible = 0;
  peakFalls = 0;

  reset() {
    this.samples = this.windowTime = this.windowFrames = this.busyFrames = this.stableWindows = 0;
    this.peakVisible = this.peakFalls = 0;
  }

  record(dt: number, elapsedWork: number, visible: number, falls: number) {
    if (dt <= 0) return;
    const index = this.samples++ % this.intervals.length;
    this.intervals[index] = dt * 1000;
    this.work[index] = elapsedWork;
    this.peakVisible = Math.max(this.peakVisible, visible);
    this.peakFalls = Math.max(this.peakFalls, falls);
    this.windowTime += dt;
    this.windowFrames++;
    if (dt > .021) this.busyFrames++;
    if (this.windowTime < 2) return;
    const loaded = this.busyFrames / this.windowFrames > .12;
    this.stableWindows = loaded ? 0 : this.stableWindows + 1;
    if (loaded) this.tier = Math.min(2, this.tier + 1);
    if (this.stableWindows >= 5) {
      this.tier = Math.max(0, this.tier - 1);
      this.stableWindows = 0;
    }
    this.windowTime = this.windowFrames = this.busyFrames = 0;
  }

  summary() {
    const count = Math.min(this.samples, this.intervals.length);
    if (!count) return null;
    const frames = this.intervals.slice(0, count).sort();
    const work = this.work.slice(0, count).sort();
    let slow = 0;
    let total = 0;
    for (const ms of frames) {
      total += ms;
      if (ms > 25) slow++;
    }
    const value = (values: Float32Array, p: number) => +values[Math.ceil(p * count) - 1].toFixed(2);
    return {
      frames: count, averageFps: +(count * 1000 / total).toFixed(2),
      p50: value(frames, .50), p95: value(frames, .95), p99: value(frames, .99),
      longest: value(frames, 1), slowPercent: +(slow * 100 / count).toFixed(2),
      updateP95: value(work, .95), peakVisible: this.peakVisible, peakFalls: this.peakFalls, tier: this.tier,
    };
  }
}

const STRESS_WARMUP_MS = 1000;
const STRESS_SAMPLE_MS = 15000;
const STRESS_ROUTE = [
  [-12, 15], [-3, 13], [11, 12], [15, 20], [18, 29], [28, 24], [34, 14],
  [42, 17], [48, 11], [55, 14], [63, 18], [69, 25], [75, 18], [88, 15],
];
const THEMED_STRESS = {
  cyberpunk: {
    route: [[-12,-24],[2,-32],[16,-36],[30,-46],[45,-47],[56,-56],[55,-31],[78,-37],[89,-24],[82,-12]],
    targets: ['railGuideway','railTrain','headquarters'] as const,
  },
  farm: {
    route: [[49,74],[61,66],[46,59],[52,42],[40,30],[55,13],[49,-2],[59,-19],[56,-28],[42,-43],[52,-54]],
    targets: ['cow','tractor','millComplex'] as const,
  },
};

export class CityStressTest {
  private readonly frames = new PerformanceMonitor();
  private readonly initialTime: number;
  private waypoint = 1;
  private previousFrame: number | null = null;
  private mixedFrames = 0;
  private tripleFrames = 0;
  private turns = 0;
  private readonly route: readonly (readonly number[])[];
  private readonly required: readonly SceneryShape[];
  private readonly covered = new Set<SceneryShape>();
  private readonly mapId: string;
  finished = false;

  constructor(world: World, now: number, mapId = 'town') {
    this.initialTime = now;
    this.mapId = mapId;
    const profile = mapId === 'cyberpunk' || mapId === 'farm' ? THEMED_STRESS[mapId] : null;
    this.route = (profile?.route ?? STRESS_ROUTE).map(([x,z]) => [x*MAP_SCALE,z*MAP_SCALE]);
    this.required = profile?.targets ?? [];
    world.reset('maximum');
    [world.x, world.z] = this.route[0];
  }

  get tier() { return this.frames.tier; }

  move(world: World, now: number, dt: number) {
    if (now - this.initialTime < STRESS_WARMUP_MS) return;
    world.start();
    const [x, z] = this.route[this.waypoint];
    const dx = x - world.x;
    const dz = z - world.z;
    const distance = Math.hypot(dx, dz);
    const travel = 10 * MAP_SCALE * Math.min(dt, .05);
    if (distance <= travel) {
      world.step(dt, dx, dz);
      if (this.waypoint < this.route.length - 1) {
        this.waypoint++;
        this.turns++;
      }
    } else {
      const fraction = travel / distance;
      world.step(dt, dx * fraction, dz * fraction);
    }
  }

  record(world: World, now: number, workMs: number, visible: number) {
    const previous = this.previousFrame;
    this.previousFrame = now;
    if (previous !== null && previous - this.initialTime >= STRESS_WARMUP_MS) {
      this.frames.record((now - previous) / 1000, workMs, visible, world.activeFalls);
      let vehicle = false, building = false, livestock = false;
      for (const object of world.fallingTargets) {
        vehicle ||= object.vehicle;
        building ||= !object.vehicle && object.form.mass >= 45;
        if (object.spawn.kind === 'scenery') {
          const {shape} = object.spawn.scenery;
          livestock ||= shape === 'cow' || shape === 'chicken';
          if (this.required.indexOf(shape) >= 0) this.covered.add(shape);
        }
      }
      if (vehicle && building) this.mixedFrames++;
      if (vehicle && building && livestock) this.tripleFrames++;
    }
    this.finished = now - this.initialTime >= STRESS_WARMUP_MS + STRESS_SAMPLE_MS;
  }

  summary(world: World, scenePixels: number) {
    const stats = this.frames.summary();
    const loadCovered = this.required.length ? this.required.every(shape => this.covered.has(shape)) &&
      (this.mapId !== 'farm' || this.tripleFrames > 0) : this.mixedFrames > 0;
    return {
      ...stats,
      mapId: this.mapId,
      loadCovered,
      frameTargetMet: !!stats && stats.p95 <= 18 && stats.slowPercent < 1,
      coverage: this.required.map(shape => this.covered.has(shape)),
      durationSeconds: STRESS_SAMPLE_MS / 1000,
      scenePixels,
      turns: this.turns,
      mixedFrames: this.mixedFrames,
      tripleFrames: this.tripleFrames,
      swallowed: world.count,
    };
  }
}

type ProbeStage = 'idle' | 'autoPan' | 'lowResolutionPan' | 'manualDrag';
export type MotionSample = {
  stage: ProbeStage;
  scenePixels: number;
  p95?: number;
  slowPercent?: number;
  updateP95?: number;
  inputGapP95?: number | null;
  heldFrames?: number;
  heldFramesWithoutMotion?: number;
};
const AUTO_STAGES: ProbeStage[] = ['idle', 'autoPan', 'lowResolutionPan'];
const DRAG_STAGES: ProbeStage[] = ['manualDrag'];
const AUTO_WARMUP_MS = 650;
const AUTO_SAMPLE_MS = 3300;
const DRAG_SAMPLE_MS = 6000;

function percentile95(samples: number[]) {
  if (!samples.length) return null;
  const sorted = samples.slice().sort((a, b) => a - b);
  return +sorted[Math.ceil(sorted.length * .95) - 1].toFixed(1);
}

export class MotionProbe {
  private readonly frames = new PerformanceMonitor();
  private readonly stages: ProbeStage[];
  private readonly touchGaps: number[] = [];
  private stageIndex = 0;
  private start: number | null;
  private previousFrame: number | null = null;
  private previousTouch: number | null = null;
  private heldFrames = 0;
  private stillFrames = 0;
  private touchEvents = 0;
  readonly mode: 'auto' | 'drag';
  readonly requestedAt: number;
  readonly results: MotionSample[] = [];

  constructor(mode: 'auto' | 'drag', requestedAt: number) {
    this.mode = mode;
    this.requestedAt = requestedAt;
    this.stages = mode === 'auto' ? AUTO_STAGES : DRAG_STAGES;
    this.start = mode === 'auto' ? requestedAt : null;
  }

  get stage() { return this.stages[this.stageIndex]; }
  get finished() { return this.stageIndex >= this.stages.length; }

  elapsed(now: number) { return this.start === null ? 0 : now - this.start; }

  touch(now: number) {
    if (this.mode !== 'drag') return;
    if (this.start === null) this.start = now;
    if (this.previousTouch !== null && now > this.previousTouch) this.touchGaps.push(now - this.previousTouch);
    this.previousTouch = now;
    this.touchEvents++;
  }

  releaseTouch() { this.previousTouch = null; }

  record(now: number, workMs: number, pixels: number, visible: number, falls: number, held = false, moved = false) {
    if (this.start === null || this.finished) return;
    const previous = this.previousFrame;
    this.previousFrame = now;
    const warmup = this.mode === 'auto' ? AUTO_WARMUP_MS : 0;
    const duration = this.mode === 'auto' ? AUTO_SAMPLE_MS : DRAG_SAMPLE_MS;
    const elapsed = this.elapsed(now);
    // Clock-to-clock intervals also include Cocos submission, scheduling and display waits.
    if (previous !== null && previous - this.start >= warmup) {
      this.frames.record((now - previous) / 1000, workMs, visible, falls);
      if (held) {
        this.heldFrames++;
        if (!moved) this.stillFrames++;
      }
    }
    if (elapsed < warmup + duration) return;

    const { tier: _tier, ...frameSummary } = this.frames.summary() ?? {};
    this.results.push({
      stage: this.stage,
      scenePixels: pixels,
      ...frameSummary,
      ...(this.mode === 'drag' ? {
        moveEvents: this.touchEvents,
        inputGapP95: percentile95(this.touchGaps),
        heldFrames: this.heldFrames,
        heldFramesWithoutMotion: this.stillFrames,
      } : {}),
    });
    this.stageIndex++;
    this.start = this.previousFrame = now;
    this.frames.reset();
  }
}
