import type { Target } from './World';

const GROUND_HEIGHT = .018;
// Project away from the same slanted sunlight used by the city material.
const SUN_OFFSET_X = -.54 / .75;
const SUN_OFFSET_Z = .38 / .75;
const CORNERS = [-1, -1, -1, 1, 1, 1, 1, -1];

export class CityShadows {
  private readonly positions: Float32Array;
  private readonly uvs: Float32Array;
  private readonly colors: Float32Array;
  private readonly indices16: Uint16Array;
  count = 0;

  constructor(capacity: number) {
    this.positions = new Float32Array(capacity * 12);
    this.uvs = new Float32Array(capacity * 8);
    this.colors = new Float32Array(capacity * 16);
    this.indices16 = new Uint16Array(capacity * 6);
    for (let i = 0; i < capacity; i++) {
      const first = i * 4;
      this.uvs.set(CORNERS, i * 8);
      this.indices16.set([first, first + 1, first + 2, first, first + 2, first + 3], i * 6);
    }
  }

  add(target: Target) {
    const { form, spawn } = target;
    const person = spawn.kind === 'person';
    const vehicle = target.vehicle;
    const building = form.mass >= 45;
    if (!target.present || target.state === 'gone' || (spawn.y ?? 0) < 0 || (!person && !vehicle && !building)) return;

    const pitch = Math.abs(Math.sin(target.visualPitch));
    const roll = Math.abs(Math.sin(target.visualRoll));
    const lift = pitch * form.length * .36 + roll * form.width * .28;
    const y = target.visualY;
    const fade = 1 - Math.min(1, -y / (form.height * .68 + lift * .4));
    if (fade <= 0) return;

    const height = Math.max(0, form.height * .35 + lift + y);
    const castX = height * SUN_OFFSET_X;
    const castZ = height * SUN_OFFSET_Z;
    const x = target.x + castX * .62;
    const z = target.z + castZ * .62;
    const sin = Math.sin(target.yaw);
    const cos = Math.cos(target.yaw);
    const width = form.width * .62 + .10 + Math.abs(castX*cos - castZ*sin) * .43;
    const length = form.length * (.17 + .45 * Math.cos(target.visualPitch)) + .10
      + pitch * form.height * .24 + Math.abs(castX*sin + castZ*cos) * .43;
    const opacity = fade * (person ? .25 : building ? .34 : .35);
    const first = this.count++ * 4;
    for (let i = 0; i < 4; i++) {
      const side = CORNERS[i*2] * width;
      const forward = CORNERS[i*2+1] * length;
      const vertex = first + i;
      this.positions[vertex*3] = x + side*cos + forward*sin;
      this.positions[vertex*3+1] = GROUND_HEIGHT;
      this.positions[vertex*3+2] = z - side*sin + forward*cos;
      this.colors[vertex*4] = person ? 0 : 1;
      this.colors[vertex*4+3] = opacity;
    }
  }

  geometry(count = this.count) {
    return {
      positions: this.positions.subarray(0, count * 12),
      uvs: this.uvs.subarray(0, count * 8),
      colors: this.colors.subarray(0, count * 16),
      indices16: this.indices16.subarray(0, count * 6),
    };
  }
}
