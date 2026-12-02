import type { Kind, Spawn } from './World';
import { GROUND_SPAN, LAYOUT_LIMIT, MAP_SCALE } from './World';
import { MAP_FEATURES, paintMapFeature } from './MapFeatures';
import { interactionLot, paintInteractionLot, TOWN_SHORTCUT } from './MapInteractions';

const pi = Math.PI;
const palette = [0xEF7960, 0xEABC62, 0x5C98BF, 0xF1EFE2, 0x72B1A1, 0xB889AA];
const wallPalette = [0xFCC6A6, 0xF3D09A, 0xA9C8BD, 0xADC4DB, 0xE3AF9B, 0xD7C7E5];
const ASPHALT = 1;
const PAINT = 2;
const GLASS = 3;
const UNTINTED_MODELS = new Set<Kind>(['cone', 'box', 'bin', 'bench', 'lamp', 'trafficLight', 'parkingSign',
  'basketballHoop', 'shelter', 'fuelPump', 'fuelCanopy', 'fountain', 'monument', 'townHall',
  'bollard', 'crate', 'greenhouse', 'recyclingBin', 'shoppingCart', 'trafficBarrier', 'picnicTable', 'gazebo']);

export function modelTint(kind: Kind, tint: number) {
  return UNTINTED_MODELS.has(kind) ? 0 : kind === 'planter' ? tint % 2 : tint;
}

const CITY_HALF = LAYOUT_LIMIT;
export const TOWN_LANDMARK = { x: 14, z: -38.5, accent: 0xF4C171 };
const ROAD_SEGMENTS = [[-96,-76],[-72,-53],[-49,-30],[-22,-6],[6,22],[30,49],[53,72],[76,96]] as const;
const ROADS = [-26,0,26].map(center => ({
  center, width: center === 0 ? 10 : 6,
}));
const LOT_EDGES = [[-CITY_HALF,-84],[-84,-66],[-66,-48],[-48,-29],
  [-23,-5],[5,23],[29,48],[48,66],[66,84],[84,CITY_HALF]] as const;

const DISTRICTS = {
  O: 'starter', X: 'mixed', H: 'housing', A: 'parking', P: 'park', L: 'plaza',
  C: 'civic', S: 'sports', M: 'market', F: 'fuel', T: 'transit', Y: 'yard', G: 'garden',
} as const;
type District = (typeof DISTRICTS)[keyof typeof DISTRICTS];
type Lot = { district: District; x: number; z: number; width: number; length: number; variant: number;
  reserved: boolean; compound: boolean };

// Outer blocks share paved courtyards and footpaths instead of another street grid.
const DISTRICT_ROWS = [
  'YHGTYHPSAY',
  'HGYMYHGATC',
  'PAHSHLMAFG',
  'TGYAXXCMHP',
  'YFMXOOXAGY',
  'HAGXOOXMHH',
  'SGMHLXPYTA',
  'MHTGYGCHPM',
  'GHPMLHFAYH',
  'AHGYPHSYTG',
];

// Each group occupies contiguous plots within one block of the road grid.
const COMPOUNDS = [
  { row: 5, column: 1, plots: ['HAP'] },
  { row: 2, column: 2, plots: ['HA','PH'] },
  { row: 6, column: 1, plots: ['HP','AH'] },
  { row: 6, column: 7, plots: ['AH','PH'] },
  { row: 1, column: 7, plots: ['HA','PH'] },
  { row: 4, column: 6, plots: ['HAP'] },
  { row: 8, column: 0, plots: ['HA','PH'] },
  { row: 4, column: 0, plots: ['MLX'] },
  { row: 8, column: 7, plots: ['PS','GP'] },
  { row: 0, column: 6, plots: ['TAF'] },
  { row: 8, column: 2, plots: ['YM','YY'] },
  { row: 3, column: 6, plots: ['CLG'] },
];
const COMPOUND_FOOTPRINTS = COMPOUNDS.map(({ row, column, plots }) => {
  const lowX = LOT_EDGES[column][0], highX = LOT_EDGES[column+plots[0].length-1][1];
  const lowZ = LOT_EDGES[row][0], highZ = LOT_EDGES[row+plots.length-1][1];
  return {
    x: (lowX + highX)/2, z: (lowZ + highZ)/2,
    width: highX-lowX, length: highZ-lowZ,
    walkZ: plots.length === 1 ? highZ-1.7 : LOT_EDGES[row][1],
    crossX: plots.length === 1 ? undefined : LOT_EDGES[column][1],
  };
});
const compoundLots = new Map<number, keyof typeof DISTRICTS>();
for (const { row, column, plots } of COMPOUNDS) {
  for (const [dz, line] of plots.entries()) {
    for (let dx = 0; dx < line.length; dx++) {
      const index = (row + dz) * LOT_EDGES.length + column + dx;
      compoundLots.set(index, line[dx] as keyof typeof DISTRICTS);
    }
  }
}

const LOTS: Lot[] = [];
for (const [row, [lowZ, highZ]] of LOT_EDGES.entries()) {
  for (const [column, [lowX, highX]] of LOT_EDGES.entries()) {
    const compound = compoundLots.get(row * LOT_EDGES.length + column);
    const district = compound ?? (DISTRICT_ROWS[row][column] as keyof typeof DISTRICTS);
    LOTS.push({
      district: DISTRICTS[district],
      x: (lowX + highX) / 2,
      z: (lowZ + highZ) / 2,
      width: highX - lowX,
      length: highZ - lowZ,
      variant: (column * 5 + row * 3 + row * column) % 6,
      reserved: (column === 4 && row === 3) || (column === 5 && row === 6),
      compound: compound !== undefined,
    });
  }
}

export type VertexData = { positions: number[]; normals: number[]; uvs: number[]; colors: number[]; indices: number[] };

export class Geometry {
  readonly data: VertexData = { positions: [], normals: [], uvs: [], colors: [], indices: [] };
  private readonly horizontalScale: number;

  constructor(horizontalScale = 1) {
    this.horizontalScale = horizontalScale;
  }

  face(vertices: number[], color: number, walkWeight = 0, surface = 0) {
    const points = this.horizontalScale === 1 ? vertices :
      vertices.map((coordinate, i) => i % 3 === 1 ? coordinate : coordinate * this.horizontalScale);
    const { positions, normals, uvs, colors, indices } = this.data;
    const first = positions.length / 3;
    const r = ((color >> 16) & 255) / 255;
    const g = ((color >> 8) & 255) / 255;
    const b = (color & 255) / 255;
    const ux = points[3] - points[0], uy = points[4] - points[1], uz = points[5] - points[2];
    const vx = points[6] - points[0], vy = points[7] - points[1], vz = points[8] - points[2];
    const nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
    const normalLength = Math.hypot(nx, ny, nz);
    let bottom = points[1], top = points[1];
    for (let i = 4; i < points.length; i += 3) {
      bottom = Math.min(bottom, points[i]);
      top = Math.max(top, points[i]);
    }
    const height = top - bottom;
    positions.push(...points);
    // The opaque city shader uses alpha to identify the limbs of a walking mesh.
    for (let i = 1; i < points.length; i += 3) {
      colors.push(r, g, b, .5 + .5 * walkWeight);
      normals.push(nx / normalLength, ny / normalLength, nz / normalLength);
      // U selects the surface; V runs from the bottom to the top of each face.
      uvs.push(surface, height ? (points[i] - bottom) / height : .5);
    }
    for (let i = 1; i < points.length / 3 - 1; i++) indices.push(first, first + i, first + i + 1);
  }

  plane(x: number, y: number, z: number, w: number, l: number, color: number, surface = 0) {
    this.face([x-w/2, y, z-l/2, x-w/2, y, z+l/2, x+w/2, y, z+l/2, x+w/2, y, z-l/2], color, 0, surface);
  }

  disk(x: number, y: number, z: number, radius: number, color: number, sides = 20) {
    const points: number[] = [];
    for (let i = 0; i < sides; i++) {
      const angle = i * 2 * pi / sides;
      points.push(x + Math.cos(angle) * radius, y, z - Math.sin(angle) * radius);
    }
    this.face(points, color);
  }

  gableRoof(x: number, y: number, z: number, w: number, rise: number, l: number, color: number) {
    const a = x-w/2, b = x+w/2, c = z-l/2, d = z+l/2, top = y+rise;
    this.face([a,y,c,a,y,d,x,top,d,x,top,c], color);
    this.face([x,top,c,x,top,d,b,y,d,b,y,c], color);
    this.face([a,y,d,b,y,d,x,top,d], color);
    this.face([b,y,c,a,y,c,x,top,c], color);
  }
  box(x: number, y: number, z: number, w: number, h: number, l: number, color: number, walkWeight = 0, surface = 0) {
    const a=x-w/2, b=x+w/2, c=y, d=y+h, e=z-l/2, f=z+l/2;
    this.face([a,d,e,a,d,f,b,d,f,b,d,e], color, walkWeight, surface);
    this.face([a,c,e,a,c,f,a,d,f,a,d,e], color, walkWeight, surface);
    this.face([b,c,f,b,c,e,b,d,e,b,d,f], color, walkWeight, surface);
    this.face([a,c,f,b,c,f,b,d,f,a,d,f], color, walkWeight, surface);
    this.face([b,c,e,a,c,e,a,d,e,b,d,e], color, walkWeight, surface);
    this.face([a,c,f,a,c,e,b,c,e,b,c,f], color, walkWeight, surface);
  }

  cylinder(x: number, y: number, z: number, base: number, top: number, height: number, color: number, sides = 8) {
    const cap: number[] = [];
    for (let i = 0; i < sides; i++) {
      const a = i * 2 * pi / sides;
      const b = (i + 1) * 2 * pi / sides;
      const ax = Math.cos(a), az = Math.sin(a), bx = Math.cos(b), bz = Math.sin(b);
      this.face([x+base*ax,y,z+base*az, x+top*ax,y+height,z+top*az,
        x+top*bx,y+height,z+top*bz, x+base*bx,y,z+base*bz], color);
      cap.unshift(x + top * ax, y + height, z + top * az);
    }
    this.face(cap, color);
  }
}

export function createSpawns(): Spawn[] {
  const spawns: Spawn[] = [];
  const place = (kind: Kind, x: number, z: number, color = spawns.length % 6, yaw = 0, repeatedProp = false) =>
    spawns.push({ kind, x, z, color, yaw, repeatedProp });
  const move = (kind: Kind, x: number, z: number, length: number, yaw: number, speed: number, offset: number) =>
    spawns.push({ kind, x, z, yaw, color: spawns.length % 6, route: { x, z, length, yaw, speed, offset } });

  const starter: Kind[] = ['cone', 'box', 'bin', 'cone', 'person', 'box', 'person', 'bin'];
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < starter.length; i++) {
      place(starter[i], -8.3 - i * .90 - row * .3, 8.85 + row * 1.57 + (i % 2) * .26);
    }
  }
  for (let i = 0; i < 7; i++) {
    place(i%3 === 1 ? 'flowerpot' : 'parcel', -8.75 - i*1.59, 7.48, i%2);
  }
  place('recyclingBin', -9.55, 7.47, 0);
  place('flowerpot', -7.13, 11.4, 1);
  place('parcel', -7.22, 12.68, 0);
  for (let i=0; i<5; i++) move('person', -15 + i * 1.95, 6.2, 6, pi, .71, i * .7);

  // Parked cars and a bus make the first progression route predictable.
  const firstCars = [[-12,2.2],[-15.3,2.2],[-18.6,2.2],[-10.6,-2.3],[-14.6,-2.3],
    [-19,-2.3],[-3.1,9],[-3.1,13],[-3.1,17.1],[-3.1,21.1]];
  firstCars.forEach(([x,z], i) => place('car', x, z, i % 6, i < 6 ? pi / 2 : 0));
  place('bus', -5, 2.3, 4, pi/2);
  place('bus', -19.4, 4.45, 2, pi/2);
  place('bus', 2.65, 12, 0);
  place('shop', -9, 16.5, 0);
  place('shop', -16, 17.5, 1);
  place('shop', -9, -8.9, 2, pi);
  place('shop', 9.5, 9.75, 4, pi/2);
  place('shop', 16.7, 9.75, 3, pi);
  place('shop', 9.4, -9.3, 5, pi/2);
  place('shop', 16.7, -9.3, 0, pi);
  place('shop', -16.9, -8.9, 1, pi);
  place('block', 16, 17.8, 2);
  place('block', -16.7, -17.6, 3);
  place('block', 9.8, -18.4, 5);
  place('tower', 17.7, -17.7, 4);
  place('tower', 17.5, 34.5, 3);
  place('tower', -17.5, -34.5, 1);

  move('bus', 5, 3.9, 24, pi/2, 1.05, 6);
  move('bus', 2.1, -10, 29, pi, 1.1, 5);
  move('bus', -25.2, -15, 32, 0, 1.15, 14);

  for (const side of [-1, 1]) {
    for (let i=0; i<8; i++) {
      const distance = 8 + i * 2;
      place(i%3 === 0 ? 'bin' : 'box', side * (6.15 + (i%2)*.10), -distance);
      place(i%3 === 0 ? 'cone' : 'bin', distance, side * (6.20 + (i%2)*.85));
      move('person', side * 5.72, -distance, i === 0 ? 1.6 : 5, 0, .56+i*.08, i*.9);
      move('person', distance, side * 6.6, 4.8, pi/2, .62+i*.07, i*.71);
    }
    for (let i=0; i<3; i++) {
      place('bus', side * (9 + i * 7.3), side * 28.12, i+2, pi/2);
    }
  }

  for (const { center: road, width } of ROADS) {
    for (const [i, [from, to]] of ROAD_SEGMENTS.entries()) {
      const lane = road === 0 ? (i % 2 ? -1.32 : 1.32) : Math.sign(road) * 1.2;
      const busBay = road === 0 && from === -22;
      move('car', from, road + (busBay ? -.44 : lane), to - from, pi/2, 1.56, i * 2.2 + 2);
      move('car', road + lane, from, to - from, 0, 1.42, i * 1.8 + 1);
    }
    for (const { center: crossing, width: crossingWidth } of ROADS) {
      if (road !== 0 && crossing !== 0) continue;
      for (const side of [-1,1]) {
        place('trafficLight', road + side*(width/2 + .7), crossing + side*(crossingWidth/2 + .9), 0);
      }
    }
  }
  place('trafficLight', -5.7, 5.9, 0);
  place('trafficLight', 5.7, -5.9, 0);

  for (const lot of LOTS) {
    if (lot.district === 'starter') continue;
    const { x, z, variant } = lot;
    if (x === MAP_FEATURES.town.x && z === MAP_FEATURES.town.z) {
      spawns.push(...MAP_FEATURES.town.spawns);
      continue;
    }
    const placedKinds = new Set<Kind>();
    const at = (kind: Kind, dx: number, dz: number, color = 0, yaw = 0) => {
      place(kind, x + dx, z + dz, color, yaw, placedKinds.has(kind));
      placedKinds.add(kind);
    };
    if (x === TOWN_LANDMARK.x && z === TOWN_LANDMARK.z) {
      at('clockExchange',0,0);
      for (const side of [-1,1]) {
        at('planter',side*7.35,6.8,1);
        at('lamp',side*7.8,-6.9);
        at('bench',side*7.54,2.1,0,side*pi/2);
      }
      continue;
    }
    if (lot.district === 'housing') {
      at('apartment', -3.4, -3.5, variant);
      at('apartment', 3.35, -3.5, (variant+1)%6);
      at('apartment', 3.35, 2.85, (variant+2)%6, pi);
      at('tree', -5.1, 3.75, 1);
      at('bench', -2.65, 4.4);
      at('planter', -5.5, -.15, 1);
      at('bin', .85, 4.85);
      at('lamp', -.9, -5.65, 0, pi/2);
      at('parcel', -3.84, -.65, 0);
      at('parcel', 3.87, -.72, 1);
      at('scooter', 2.63, -.63, 1);
      at('recyclingBin', -1.5, 4.75, 1);
      move('person', x - .48, z - 4.6, 9, 0, .65, 2.2);
      move('person', x - 3.7, z + 1.55, 4, pi/2, .7, 1);
    } else if (lot.district === 'parking') {
      for (const side of [-1,1]) {
        for (let slot = 0; slot < 5; slot++) {
          if ((slot + side + variant + 6) % 5 === 0) continue;
          at('car', (slot - 2)*2.22, side*3.69, (variant+slot+side+6)%6, side > 0 ? pi : 0);
        }
        at('parkingSign', side*6.0, 1.27, 0, side*pi/2);
        at('lamp', side*5.85, -4.8);
        at('cone', side*6.42, -1.38);
        at('trafficBarrier', side*6.45, -2.47, 0, pi/2);
        at('shoppingCart', side*6.09, 3.16, 0, pi/2);
      }
      at('bin', -5.9, 4.85);
      move('person', x - 4.9, z + 5.57, 8.3, pi/2, .68, 3.5);
    } else if (lot.district === 'park') {
      for (const side of [-1,1]) {
        at('tree', -5.25, side*5.1, side+1);
        at('tree', 5.25, side*5.1, 1);
        at('bench', side*2.55, -1.56, 0, pi);
        at('planter', side*1.33, 5.64, side+1);
        at('lamp', side*1.33, -5.5);
        at('picnicTable', side*3.63, -3.66);
        at('flowerpot', side*2.25, -5.24, side > 0 ? 1 : 0);
      }
      at('swing', 3.6, 3.45, variant);
      at('slide', -3.42, 3.45, (variant+2)%6);
      at('gazebo', 0, -3.38);
      at('bin', -3.34, -5.47);
      move('person', x - 5.15, z + .2, 10.3, pi/2, .59, 1.9);
      move('person', x + .4, z - 5, 10, 0, .61, 4.7);
    } else if (lot.district === 'plaza') {
      const [poolX,poolZ] = interactionLot('town');
      if (x !== poolX || z !== poolZ) at('fountain', 0, 0);
      at('monument', 0, -4.7);
      at('stall', 5.25, 4.3, 1);
      at('picnicTable', -4.60, 4.71);
      at('parcel', 4.64, 5.46);
      for (const side of [-1,1]) {
        at('lamp', side*5.6, -4.8);
        at('planter', side*4.95, -.65, 1, pi/2);
        at('bench', side*2.9, 1.85, 0, side*pi/2);
        at('bin', side*4.95, 3.1);
        move('person', x + side*3.5, z - 4.8, 8.9, 0, .63, 2.2 + side);
      }
    } else if (lot.district === 'civic') {
      at('townHall', 0, -3.47, variant);
      for (const side of [-1,1]) {
        at('planter', side*4.53, 1.75);
        at('lamp', side*4.8, 4.1, 0, -side*pi/2);
        at('tree', side*6.0, -2.5, 1);
        at('bench', side*3.9, 5.26);
      }
      move('person', x - 4.7, z + 3.03, 9.4, pi/2, .62, 2.4);
    } else if (lot.district === 'sports') {
      for (const side of [-1,1]) {
        at('basketballHoop', 0, side*5.45, 0, side > 0 ? pi : 0);
        at('bench', side*5.24, -.61, 0, -side*pi/2);
        at('lamp', side*5.52, -4.8);
        at('tree', side*5.58, 4.87, side+1);
        at('scooter', side*5.24, 1.84, side > 0 ? 1 : 0);
      }
      move('person', x - 3.57, z - 1.57, 6.7, pi/2, .85, 1);
      move('person', x + 1.54, z - 3.7, 6.8, 0, .77, 3.2);
    } else if (lot.district === 'market') {
      for (const side of [-1,1]) {
        for (let row = 0; row < 3; row++) {
          const dz = (row - 1) * 3.42;
          at('marketStall', side*3, dz, (variant+row+side+6)%6, -side*pi/2);
          at('box', side*1.74, dz + .56);
          at('parcel', side*1.53, dz - .57, row%2);
        }
        at('lamp', side*4.89, 4.9);
        at('bin', side*5.1, 1.1);
      }
      at('van', 5.65, -4.05, variant);
      at('bench', -5.65, 3.37, 0, pi/2);
      move('person', x+.28, z-5.15, 10.3, 0, .64, 2.4);
      move('person', x-.45, z-4.92, 10.61, 0, .67, 4.1);
    } else if (lot.district === 'fuel') {
      at('fuelCanopy', 0, -2.62);
      for (const side of [-1,1]) {
        at('fuelPump', side*1.39, -2.61, 0, side*pi/2);
        at('cone', side*3.22, -.95);
        at('lamp', side*5.45, 1.89);
      }
      at('car', -4.45, -2.52, variant);
      at('van', 3.56, 3.72, variant, pi/2);
      at('bin', -6.72, 2.06);
      at('shop', -4.53, 4.61, variant, pi);
    } else if (lot.district === 'transit') {
      for (const side of [-1,1]) {
        at('bus', side*4.22, -1.77, (variant+side+6)%6);
        at('shelter', side*3.49, 2.09, 0, pi/2);
        at('lamp', side*5.65, 5.35);
        at('bin', side*5.88, 2.02);
        at('cone', side*5.6, -4.77);
      }
      at('bus', 0, -1.77, (variant+2)%6);
      move('person', x-4.6, z+3.04, 9.21, pi/2, .68, 2.4);
      move('person', x-4.83, z+4.05, 9.34, pi/2, .58, 4.2);
    } else if (lot.district === 'yard') {
      for (const side of [-1,1]) {
        at('container', side*3.32, -3.67, (variant+side+6)%6);
        at('barrel', side*1.32, -3.92, (variant+1)%6);
        at('barrel', side*1.38, -2.73, variant);
        at('crate', side*2.15, -.98, 0);
        at('crate', side*3.28, .18, 0);
        at('cone', side*5.68, .97, 0);
        at('bollard', side*1.13, 5.19, 0);
        at('parcel', side*.74, 2.97, 0);
      }
      at('van', -3.9, 3.57, variant, pi/2);
      at('van', 3.9, 3.57, (variant+3)%6, -pi/2);
      at('bin', -5.74, -1.85, 0);
      move('person', x + .2, z - 4.81, 9.62, 0, .66, 2.1);
    } else if (lot.district === 'garden') {
      for (const side of [-1,1]) {
        at('greenhouse', side*3.03, -3.64, 0);
        at('tree', side*5.98, -4.7, side+1);
        at('barrel', side*5.03, -2.1, (variant+1)%6);
        for (const dz of [1.6,3.48]) {
          at('planter', side*2.52, dz, side+1);
          at('planter', side*4.53, dz, variant%2);
        }
        at('bench', side*3.5, 5.16, 0, pi);
      }
      move('person', x+.16, z-5.12, 10.21, 0, .59, 2.3);
    } else if (lot.reserved) {
      const openSide = -Math.sign(x);
      at('shop', openSide*4.73, 2.95, variant);
      at('tree', openSide*5.27, -4.97, 1);
      at('lamp', openSide*1.27, 5.82);
      at('bench', openSide*1.8, 4.44);
      at('bin', openSide*5.58, 5.77);
    } else {
      at(variant % 3 === 0 ? 'block' : variant % 3 === 1 ? 'apartment' : 'shop',
        -2.9, -2.58, variant, variant % 2 ? pi/2 : 0);
      at('shop', 3.55, 2.95, (variant+2)%6, variant % 2 ? 0 : -pi/2);
      at('tree', 5.5, -4.95, variant % 3);
      at('lamp', -5.85, 3.75);
      at(variant % 2 ? 'bench' : 'planter', -3.7, 4.7, variant % 3);
      at(variant % 2 ? 'box' : 'bin', -.8, 5.24);
      if (variant % 2) move('person', x - 4.7, z + 6.15, 9.4, pi/2, .72, 3.5);
    }

    // Keep small, early-game targets on the paths linking the courtyards.
    const pathSide = lot.width/2 - .62;
    const pathEnd = lot.length/2 - .64;
    at('bollard', -pathSide, 2.83, 0);
    at(variant % 2 ? 'crate' : 'box', -2.4, pathEnd, 0);
    at(variant % 3 ? 'bicycle' : 'barrel', 1.92, pathEnd, variant, pi/2);
    const retail = lot.district === 'market' || lot.district === 'mixed' || lot.district === 'plaza';
    at(retail ? 'shoppingCart' : 'parcel', -4.17, pathEnd, variant%2, pi/2);
    at('flowerpot', -1.43, pathEnd, variant%2);
    at('parcel', -.47, pathEnd, (variant+1)%2);
    at(variant % 2 ? 'recyclingBin' : 'flowerpot', .57, pathEnd, 0);
    at('flowerpot', 3.38, pathEnd, (variant+1)%2);
    at('flowerpot', -pathSide, 3.91, variant%2);
    at(lot.district === 'yard' ? 'crate' : 'scooter', -pathSide, 5.11, variant%2);
  }

  for (const { x, width, walkZ } of COMPOUND_FOOTPRINTS) {
    const laneLength = (width - 4)/2;
    move('person', x-width/2+1.2, walkZ-.28, laneLength, pi/2, .61, 3.2);
    move('person', x+.8, walkZ+.29, laneLength, pi/2, .65, 7.5);
  }

  for (const side of [-1,1]) {
    for (const offset of [-19,-9,9,19]) {
      place('lamp', side*22.56, offset, 0, side*pi/2);
      place('lamp', offset, side*22.56, 0, side > 0 ? 0 : pi);
      place('bin', side*22.53, offset+1.56, 0);
      place('bench', offset-1.46, side*22.56, 0);
    }
  }
  place('stall', -17.1, 14, 0);
  place('stall', -19.15, 14, 1);
  place('shelter', -20.6, 5.53, 0, pi/2);
  const [gateX,gateZ] = TOWN_SHORTCUT;
  place('parcel',gateX+.38,gateZ+2.2,0);
  place('crate',gateX-.35,gateZ+3.15,0);
  place('barrel',gateX+.22,gateZ+4.3,1);
  return spawns;
}

export function groundGeometry() {
  const g = new Geometry(MAP_SCALE);
  // The grass verge extends beyond the playable roads to support the hole at the boundary.
  const verge = GROUND_SPAN / MAP_SCALE;
  g.plane(0, -.022, 0, verge, verge, 0xB5C2A3);
  const asphalt = 0x637582;
  const curb = 0xFFF0D9;
  for (const { x, z, width, length } of COMPOUND_FOOTPRINTS) {
    g.plane(x,-.006,z,width,length,curb);
    g.plane(x,-.002,z,width-.26,length-.26,0xDBCDB9);
  }
  for (const { x, z, width, length, district, variant, compound } of LOTS) {
    if (!compound) {
      g.plane(x, -.006, z, width, length, curb);
      g.plane(x, -.002, z, width-.26, length-.26, 0xDBCDB9);
    }
    if (x === MAP_FEATURES.town.x && z === MAP_FEATURES.town.z) {
      paintMapFeature(g,'town');
    } else if (district === 'starter') {
      g.plane(x, .001, z, width-3.1, length-3.1, 0xCFAD91);
      for (let i=-6; i<=6; i+=3) {
        g.plane(x+i, .004, z, .036, length-.46, 0xC0AA98);
        g.plane(x, .004, z+i, width-.46, .036, 0xC0AA98);
      }
    } else if (district === 'parking') {
      g.plane(x,.005,z,width-.28,10.68,0x667482,ASPHALT);
      for (const side of [-1,1]) {
        g.plane(x+side*(width/2-.17),.006,z,.35,2.9,0x667482,ASPHALT);
        g.plane(x,.010,z+side*5.19,11.18,.062,0xF6ECD3);
        for (let slot=0; slot<6; slot++) {
          g.plane(x+(slot-2.5)*2.22,.011,z+side*3.59,.054,3.2,0xF6ECD3);
        }
      }
      for (const dx of [-4.8,0,4.8]) g.plane(x+dx,.011,z,.85,.062,0xE8C184);
    } else if (district === 'yard') {
      g.plane(x,.004,z,width-1.25,length-1.35,0xA6A39A);
      g.plane(x,.006,z,width-1.34,2.1,0xBCB4A5);
      for (const side of [-1,1]) {
        g.plane(x+side*3.32,.007,z-3.67,3.04,4.28,0x8D9B9A);
        g.plane(x+side*3.9,.009,z+2.11,4.29,.075,0xE9CD95);
      }
    } else if (district === 'garden') {
      g.plane(x,.004,z,width-1.25,length-1.35,0xA0B78A);
      g.plane(x,.006,z,1.35,length-1.6,0xD9C5A1);
      g.plane(x,.007,z-.78,width-1.28,1.25,0xD9C5A1);
      for (const side of [-1,1]) {
        g.plane(x+side*3.53,.006,z+2.51,4.2,4.44,0xAE977C);
        g.plane(x+side*3.03,.007,z-3.6,3.25,3.64,0xC5B69C);
      }
    } else if (district === 'sports') {
      g.plane(x,.004,z,width-1.65,length-1.65,0x9AB68C);
      g.plane(x,.007,z,10.6,13.35,0x578982);
      g.plane(x,.009,z,8.05,10.66,0xD09372);
      g.plane(x,.010,z,7.91,10.52,0xBA7961);
      g.plane(x,.011,z,7.89,.085,0xF7E6CB);
      for (const side of [-1,1]) {
        g.plane(x+side*3.97,.011,z,.086,10.62,0xF7E6CB);
        g.plane(x,.011,z+side*5.28,8.02,.086,0xF7E6CB);
        g.plane(x,.012,z+side*4.24,2.78,1.99,0x65958B);
        g.plane(x,.013,z+side*3.26,2.82,.078,0xF7E6CB);
      }
      g.disk(x,.013,z,1.08,0xF7E6CB,20);
      g.disk(x,.014,z,1.00,0xBA7961,20);
      g.plane(x,.015,z,2.03,.085,0xF7E6CB);
    } else if (district === 'market') {
      g.plane(x,.003,z,width-1.48,length-1.48,0xCFAB91);
      g.plane(x,.007,z,2.66,length-.9,0xE7CCAA);
      for (const dx of [-3.15,3.15]) {
        g.plane(x+dx,.008,z,2.45,11.42,0xB89E91);
        for (const dz of [-5.05,-1.7,1.7,5.05]) g.plane(x+dx,.010,z+dz,2.45,.064,0xF4DDB7);
      }
      g.plane(x+5.45,.007,z-3.66,2.55,5.68,0x788891,ASPHALT);
    } else if (district === 'fuel' || district === 'transit') {
      g.plane(x,.004,z,width-.52,length-1.02,0x697B85,ASPHALT);
      if (district === 'fuel') {
        g.plane(x,.007,z-2.65,5.38,1.62,0xD2B797);
        for (const side of [-1,1]) g.plane(x+side*3.25,.009,z-3.0,.087,4.16,0xE8D8BB);
      } else {
        g.plane(x,.007,z+2.24,width-.8,1.3,0xBCB4A2);
        for (const dx of [-6.27,-2.11,2.11,6.27]) {
          g.plane(x+dx,.010,z-1.8,.074,5.66,0xEFDEBA);
        }
      }
      g.plane(x,.010,z-.01,width-1.1,.092,0xE7BE77);
    } else if (district === 'park') {
      g.plane(x,.004,z,width-1.45,length-1.45,0x90B68C);
      for (const side of [-1,1]) {
        g.plane(x+side*3.65,.005,z-3.79,5.67,4.5,0xA1C296);
      }
      g.plane(x,.008,z,width-1.7,1.52,0xE8D7B6);
      g.plane(x,.009,z,1.52,length-1.7,0xE8D7B6);
      g.plane(x+3.6,.009,z+3.45,3.8,3.35,0xDAB386);
      g.disk(x,.010,z-3.38,2.19,0xC9BC9E);
    } else if (district === 'plaza' || district === 'civic') {
      g.plane(x,.004,z,width-1.05,length-1.05,district === 'plaza' ? 0xCBA79A : 0xD5BBA1);
      g.plane(x,.006,z,1.52,length-1.12,0xE9D4B9);
      g.plane(x,.007,z,width-1.12,1.52,0xE9D4B9);
      if (district === 'plaza') {
        g.disk(x,.009,z,3.55,0xE6CEB5);
        g.disk(x,.011,z,2.45,0xBDA399);
      } else {
        g.plane(x,.010,z+2.2,width-2.05,3.05,0xE5D4BB);
      }
    } else if (district === 'housing') {
      g.plane(x,.003,z,width-1.8,length-1.8,0xA7BE95);
      g.plane(x-.48,.007,z,1.72,length-1,0xDFCCAF);
      g.plane(x,.008,z+1.55,width-1.84,1.54,0xDFCCAF);
    } else {
      g.plane(x,.003,z,width-1.5,length-1.5,variant % 2 ? 0xC5AD95 : 0xB2BF9A);
      g.plane(x,.006,z+.55,width-1.3,1.62,0xE0D0B6);
      g.plane(x+3.55,.007,z+3.2,5.05,5.35,0xCEB497);
    }
  }
  for (const { x, z, width, length, walkZ, crossX } of COMPOUND_FOOTPRINTS) {
    g.plane(x,.012,walkZ,width-.45,1.68,0xEAD7B7);
    for (let dx = -width/2+1.5; dx < width/2-1.2; dx += 2.1) {
      g.plane(x+dx,.014,walkZ,.037,1.68,0xCCB89E);
    }
    if (crossX !== undefined) {
      g.plane(crossX,.013,z,1.65,length-.48,0xEAD7B7);
      for (let dz = -length/2+1.5; dz < length/2-1.2; dz += 2.1) {
        if (Math.abs(z+dz-walkZ) > 1.05) g.plane(crossX,.015,z+dz,1.65,.037,0xCCB89E);
      }
    }
  }
  const span = (CITY_HALF + 2.3) * 2;
  for (const { center: road, width } of ROADS) {
    g.plane(road, -.011, 0, width, span, asphalt, ASPHALT);
    g.plane(0, -.012, road, span, width, asphalt, ASPHALT);
    for (let i=-CITY_HALF+3; i<=CITY_HALF-3; i+=3.9) {
      if (ROADS.some(cross => Math.abs(i-cross.center) < cross.width/2 + 1.9)) continue;
      g.plane(road, .006, i, .078, 1.23, 0xF4CF92);
      g.plane(i,.006,road,1.23,.078,0xF4CF92);
    }
    for (const { center: cross, width: crossingWidth } of ROADS) {
      const edge = crossingWidth/2 + .66;
      const stripes = Math.floor((width/2 - .48)/.79);
      for (let i=-stripes; i<=stripes; i++) {
        for (const side of [-1,1]) {
          if (Math.abs(cross + side*edge) > CITY_HALF) continue;
          g.plane(road+i*.79,.008,cross+side*edge,.38,1.22,0xE9E4D5);
          g.plane(cross+side*edge,.009,road+i*.79,1.22,.38,0xE9E4D5);
        }
      }
    }
  }
  // Bus bay and breakfast plaza.
  g.plane(-19.7,.010,4.12,6.45,.085,0xF5C57B);
  g.plane(-19.7,.010,2.95,6.45,.085,0xF5C57B);
  g.plane(-14.4,.010,10.55,7.8,5.4,0xC8A98C);
  for (let i=0; i<10; i++) g.plane(-18.05+i*.79,.012,10.55,.03,5.35,0xBE9B80);
  const {x,z,accent} = TOWN_LANDMARK;
  g.plane(x,.014,z,17.6,17.8,0xDECCAE);
  g.disk(x,.015,z,8.3,0xA68068,28);
  g.disk(x,.016,z,7.93,accent,28);
  g.disk(x,.017,z,7.67,0xEEE0C5,28);
  paintInteractionLot(g,'town');
  return g.data;
}

export function modelGeometry(kind: Kind, tint: number) {
  const g = new Geometry(MAP_SCALE);
  const color = palette[tint];
  if (kind === 'clockExchange') {
    g.box(0,0,0,11.8,.6,9.5,0xA18169);
    g.box(0,.6,0,10.9,3.4,8.7,0xD29B76);
    g.box(0,4,0,11.1,.52,8.9,0xF2D2A0);
    g.box(0,4.52,-.48,5.4,7.64,5.6,0xBC795F);
    g.box(0,12.16,-.48,6.45,3.08,6.35,0xEFC48A);
    g.box(0,15.24,-.48,6.82,.68,6.63,0x7A5349);
    g.gableRoof(0,15.92,-.48,6.7,2.26,6.53,0xAA553F);
    for (const x of [-4,0,4]) g.box(x,.7,4.36,1.33,2.45,.095,0x647D80,GLASS);
    const dial = [];
    for (let i=0; i<16; i++) {
      const angle = i*pi/8;
      dial.push(Math.cos(angle)*1.22,13.73+Math.sin(angle)*1.22,2.72);
    }
    g.face(dial,0xFFF1CC);
    g.box(0,13.63,2.74,.13,.91,.055,0x664D49);
    g.box(.31,13.63,2.75,.69,.13,.055,0x664D49);
    g.box(3.228,12.57,-.48,.08,2.32,2.32,0xFFF1CC);
    g.box(3.28,13.65,-.48,.046,.90,.13,0x664D49);
    g.box(3.29,13.65,-.13,.046,.13,.75,0x664D49);
  } else if (kind === 'parcel') {
    g.box(0,0,0,.47,.265,.39,tint % 2 ? 0xBB986F : 0xD0A778);
    g.box(0,.265,0,.073,.005,.39,0xEDD0A1);
    g.box(.125,.265,.058,.108,.005,.073,0xF4E8CE);
  } else if (kind === 'flowerpot') {
    g.cylinder(0,0,0,.115,.172,.268,0xBD876C,6);
    g.cylinder(0,.246,0,.171,.194,.055,0xDBA181,6);
    g.cylinder(0,.300,0,.16,.164,.035,0x7B654F,6);
    g.cylinder(0,.323,0,.103,.159,.230,0x719C76,6);
    g.cylinder(0,.514,0,.091,.049,.136,tint % 2 ? 0xE8C16F : 0xDD9188,6);
  } else if (kind === 'cone') {
    g.box(0,0,0,.36,.07,.36,0x414957);
    g.cylinder(0,.07,0,.15,.087,.22,0xF28F5F);
    g.cylinder(0,.29,0,.087,.063,.08,0xF8EBD6);
    g.cylinder(0,.37,0,.063,.025,.15,0xF28F5F);
  } else if (kind === 'box') {
    g.box(0,0,0,.50,.43,.49,0xC79465);
    g.box(.02,.43,0,.098,.008,.49,0xF2C995);
  } else if (kind === 'bin') {
    g.cylinder(0,0,0,.24,.28,.69,0x619185,8);
    g.cylinder(0,.69,0,.30,.25,.08,0xBCD0AD,8);
  } else if (kind === 'recyclingBin') {
    g.box(0,0,0,.56,.78,.48,0x61958B);
    g.box(0,.75,0,.63,.15,.53,0x8CB1A0);
    g.box(0,.71,.253,.29,.062,.030,0x395F64);
    g.box(0,.43,.246,.17,.134,.015,0xD5DED0);
  } else if (kind === 'shoppingCart') {
    for (const x of [-.23,.23]) {
      for (const z of [-.30,.25]) g.box(x,0,z,.10,.14,.12,0x455762);
      g.box(x,.135,-.017,.06,.36,.08,0x819096);
      g.box(x,.47,-.03,.043,.29,.71,0x98A0A0);
      g.box(x,.55,-.39,.045,.33,.074,0x819096);
    }
    g.box(0,.405,-.025,.53,.07,.69,0x819096);
    g.box(0,.47,.325,.50,.28,.045,0x9BA29F);
    g.box(0,.869,-.39,.58,.041,.063,0xC18A70);
  } else if (kind === 'scooter') {
    for (const z of [-.43,.43]) g.box(0,0,z,.095,.16,.18,0x495762);
    g.box(0,.116,-.095,.21,.093,.78,0x788788);
    g.box(0,.126,.383,.082,.93,.086,tint % 2 ? 0x6A9E9C : 0xC78574);
    g.box(0,1.021,.383,.42,.056,.065,0x4B5D65);
    g.box(0,.13,-.454,.128,.028,.14,0x788788);
  } else if (kind === 'trafficBarrier') {
    for (const x of [-.52,.52]) {
      g.box(x,0,0,.15,.075,.43,0x646D72);
      g.box(x,.074,0,.091,.56,.115,0xCE805F);
    }
    g.box(0,.355,0,1.36,.255,.126,0xD78B67);
    for (const x of [-.43,0,.43]) g.box(x,.417,.064,.196,.123,.016,0xF3D7AD);
  } else if (kind === 'bollard') {
    g.cylinder(0,0,0,.16,.15,.095,0x777E76,8);
    g.cylinder(0,.09,0,.094,.094,.56,0x596F74,8);
    g.cylinder(0,.58,0,.097,.097,.115,0xE8BF72,8);
    g.cylinder(0,.695,0,.097,.070,.085,0x596F74,8);
  } else if (kind === 'crate') {
    g.box(0,0,0,.74,.53,.66,0xA77751);
    g.box(0,.45,0,.78,.10,.70,0xCD9F70);
    for (const x of [-.285,.285]) {
      g.box(x,.035,.333,.09,.445,.031,0xD3AA7C);
      g.box(x,.035,-.333,.09,.445,.031,0xD3AA7C);
    }
    g.box(0,.30,.335,.71,.026,.029,0x785E4A);
  } else if (kind === 'barrel') {
    g.cylinder(0,0,0,.302,.32,.079,0x596F74,8);
    g.cylinder(0,.075,0,.305,.305,.725,color,8);
    for (const y of [.22,.58,.793]) g.cylinder(0,y,0,.33,.33,.048,0x737E7C,8);
    g.cylinder(0,.824,0,.298,.277,.054,0x9EA79A,8);
  } else if (kind === 'person') {
    g.box(-.085,0,0,.12,.49,.14,0x4C5C72,1);
    g.box(.085,0,0,.12,.49,.14,0x4C5C72,-1);
    g.box(0,.44,0,.36,.40,.23,color);
    g.box(-.197,.49,0,.095,.28,.13,color,-.375);
    g.box(.197,.49,0,.095,.28,.13,color,.375);
    g.cylinder(0,.83,0,.114,.112,.24,0xCF9874,7);
    g.cylinder(0,1.015,-.015,.124,.09,.070,0x5F514A,7);
  } else if (kind === 'tree') {
    const canopy = .68 + tint / 9;
    g.box(0,0,0,.95,.15,.95,0xB8A291);
    g.cylinder(0,.15,0,.11,.06,1.12,0x8F6C52);
    g.cylinder(0,.84,0,.36,canopy,.64,0x6D9D78,7);
    g.cylinder(0,1.48,0,canopy,.14,.67,0x83B382,7);
  } else if (kind === 'trafficLight') {
    g.box(0,0,0,.23,1.75,.23,0x5F7880);
    g.box(0,1.54,0,.34,.63,.28,0x394B5A);
    g.box(0,1.66,.146,.15,.12,.016,0x7CD0A7);
    g.box(0,1.92,.146,.15,.12,.016,0xE77D64);
  } else if (kind === 'bench') {
    for (const x of [-.49,.49]) {
      g.box(x,0,0,.115,.34,.45,0x535F5F);
      g.box(x,.31,-.22,.09,.38,.075,0x535F5F);
    }
    for (const z of [-.16,0,.16]) g.box(0,.33,z,1.34,.062,.108,0xBA8B62);
    for (const y of [.50,.65]) g.box(0,y,-.245,1.34,.093,.066,0xC6996B);
  } else if (kind === 'picnicTable') {
    for (const x of [-.56,.56]) {
      for (const z of [-.49,.49]) g.box(x,0,z,.112,.73,.135,0x647771);
      g.box(x,.36,0,.11,.08,1.36,0x647771);
    }
    g.box(0,.407,-.585,1.68,.071,.31,0xB78964);
    g.box(0,.407,.585,1.68,.071,.31,0xB78964);
    for (const z of [-.245,0,.245]) g.box(0,.71,z,1.68,.08,.231,0xBF926A);
  } else if (kind === 'gazebo') {
    const frame = 0xA68970;
    g.box(0,0,0,2.98,.14,2.92,0xBDAA92);
    for (const x of [-1.30,1.30]) {
      for (const z of [-1.22,1.22]) g.box(x,.14,z,.16,1.97,.16,frame);
      g.box(x,2.032,0,.185,.155,2.71,frame);
    }
    for (const z of [-1.22,1.22]) g.box(0,2.032,z,2.85,.155,.176,frame);
    g.gableRoof(0,2.14,0,3.12,.71,3.02,0x719688);
  } else if (kind === 'lamp') {
    g.box(0,0,0,.30,.105,.30,0x516768);
    g.cylinder(0,.105,0,.076,.045,2.43,0x667D7B,6);
    g.box(0,2.48,.21,.10,.07,.48,0x516768);
    g.box(0,2.51,.40,.26,.10,.28,0x516768);
    g.box(0,2.488,.40,.205,.024,.226,0xFAE7BC);
  } else if (kind === 'planter') {
    g.box(0,0,0,1.31,.29,.75,0xA9886C);
    g.box(0,.28,0,1.43,.075,.88,0xCEAA86);
    g.box(0,.355,0,1.22,.017,.65,0x75624E);
    for (const x of [-.43,0,.43]) {
      g.cylinder(x,.36,0,.18,.28,.23,0x6E9A70,6);
      g.cylinder(x,.59,0,.12,.058,.126,tint % 2 ? 0xEBC56D : 0xD78A87,6);
    }
  } else if (kind === 'parkingSign') {
    g.box(0,0,0,.30,.095,.30,0x687579);
    g.box(0,.09,0,.087,1.3,.087,0x5A747D);
    g.box(0,1.14,0,.78,.54,.13,0x467C9D);
    g.box(-.11,1.23,.077,.065,.35,.024,0xF3F0DE);
    for (const y of [1.42,1.52]) g.box(.017,y,.077,.216,.058,.024,0xF3F0DE);
    g.box(.102,1.44,.077,.056,.10,.024,0xF3F0DE);
  } else if (kind === 'swing') {
    for (const x of [-1.24,1.24]) {
      for (const z of [-.52,.52]) g.box(x,0,z,.12,1.75,.12,0x5C8B83);
      g.box(x,1.71,0,.12,.10,1.16,0x5C8B83);
    }
    g.box(0,1.71,0,2.66,.12,.123,color);
    for (const x of [-.57,.57]) {
      for (const dx of [-.18,.18]) g.box(x+dx,.57,0,.032,1.14,.032,0x6C7479);
      g.box(x,.50,0,.51,.077,.33,color);
    }
  } else if (kind === 'slide') {
    const high = -.87, low = 1.22;
    for (const x of [-.43,.43]) {
      g.box(x,0,high,.11,1.51,.17,0x5D8883);
      g.box(x,0,-1.23,.11,1.25,.115,0x5D8883);
    }
    for (const y of [.24,.51,.78,1.05]) g.box(0,y,-1.22,.87,.07,.16,color);
    g.box(0,1.27,high,.95,.09,.41,0xE5BF71);
    g.face([-.40,1.35,high,-.40,.17,low,.40,.17,low,.40,1.35,high],0xE4BB71);
    g.face([-.40,1.29,high,.40,1.29,high,.40,.11,low,-.40,.11,low],0xAF875D);
    g.face([-.44,1.49,high,-.44,.30,low,-.44,.14,low,-.44,1.32,high],color);
    g.face([.44,1.32,high,.44,.14,low,.44,.30,low,.44,1.49,high],color);
    g.box(0,.08,1.19,1.06,.095,.19,0x5D8883);
    for (const x of [-.57,.57]) g.box(x,1.27,high,.115,.42,.28,0x5D8883);
  } else if (kind === 'basketballHoop') {
    g.box(0,0,-.02,.40,.13,.48,0x718287);
    g.box(0,.13,0,.135,2.57,.135,0x58767D);
    g.box(0,2.61,.24,.108,.105,.49,0x58767D);
    g.box(0,2.32,.489,1.61,.67,.085,0xF5E5C8);
    g.box(0,2.40,.54,.56,.34,.029,0xCB745F);
    g.box(0,2.45,.559,.45,.23,.022,0xF5E5C8);
    for (const x of [-.22,.22]) g.box(x,2.33,.765,.055,.053,.42,0xDF7B63);
    for (const z of [.57,.94]) g.box(0,2.33,z,.45,.053,.055,0xDF7B63);
    for (const x of [-.15,.15]) g.box(x,2.12,.82,.028,.20,.028,0xEEE0C8);
  } else if (kind === 'marketStall') {
    for (const x of [-1.02,1.02]) {
      for (const z of [-.58,.58]) g.box(x,0,z,.075,1.69,.075,0x8B715D);
    }
    g.box(0,.65,.14,2.19,.12,.76,0xBA8E68);
    g.box(0,.31,.39,2.11,.34,.14,0xC59A75);
    g.gableRoof(0,1.68,0,2.35,.31,1.48,color);
    for (let i=0; i<7; i++) {
      g.box((i-3)*.33,1.53,.693,.33,.15,.11,i % 2 ? 0xFFF0CF : color);
    }
    for (const x of [-.61,0,.61]) {
      g.box(x,.77,.20,.46,.085,.37,0x846C53);
      g.box(x,.849,.20,.40,.054,.31,x ? 0xD38C59 : 0x81A77A);
    }
  } else if (kind === 'fuelPump') {
    g.box(0,0,0,.84,.11,.66,0x7C8A8B);
    g.box(0,.11,0,.64,1.46,.50,0xE4D9C3);
    g.box(0,1.17,.265,.51,.23,.07,0x4A6975);
    g.box(0,.39,.254,.64,.21,.06,0x6C9F92);
    g.box(.359,.35,-.04,.062,.82,.10,0x4D6268);
    g.box(.373,1.08,.101,.076,.16,.062,0x4D6268);
  } else if (kind === 'fuelCanopy') {
    for (const x of [-1.99,1.99]) g.box(x,0,0,.24,2.35,.24,0xD8D6BB);
    g.box(0,2.29,0,4.52,.16,2.21,0xE6D8B6);
    g.box(0,2.43,0,4.65,.19,2.28,0x659888);
    g.box(0,2.48,1.144,4.51,.062,.025,0xE8DABF);
  } else if (kind === 'monument') {
    g.box(0,0,0,1.84,.18,1.84,0xB89C8D);
    g.box(0,.18,0,1.39,.23,1.39,0xD8C5AE);
    g.box(0,.41,0,.93,.51,.93,0xE4D0B5);
    g.cylinder(0,.92,0,.46,.27,.96,0x688F8D,8);
    g.cylinder(0,1.88,0,.27,.66,.59,0x7FA8A3,8);
    g.cylinder(0,2.47,0,.66,.08,.37,0x9CC1B7,8);
  } else if (kind === 'fountain') {
    g.cylinder(0,0,0,1.54,1.54,.20,0xB69D8C,16);
    g.cylinder(0,.20,0,1.49,1.46,.17,0xE3CCB2,16);
    g.disk(0,.373,0,1.32,0x5DAFBB,16);
    g.cylinder(0,.37,0,.30,.19,.75,0xE1C7AB);
    g.cylinder(0,1.08,0,.26,.70,.26,0xE1C7AB,12);
    g.disk(0,1.343,0,.60,0x83C8CF,12);
    g.cylinder(0,1.34,0,.09,.15,.22,0xB4DFDA,8);
  } else if (kind === 'greenhouse') {
    const leaf = 0x618C79;
    const glass = 0x91C3AE;
    g.box(0,0,0,2.83,.17,3.26,0xBAA48A);
    g.box(0,.17,0,2.70,1.44,3.12,glass,0,GLASS);
    g.gableRoof(0,1.59,0,2.80,.53,3.22,0xA9C9AE);
    for (const x of [-1.33,1.33]) {
      for (const z of [-1.54,0,1.54]) g.box(x,.17,z,.073,1.48,.079,leaf);
      g.box(x,.92,0,.076,.04,3.11,leaf);
    }
    g.box(0,.17,1.571,.60,1.22,.038,leaf);
    g.box(0,.26,1.596,.45,1.03,.024,glass,0,GLASS);
  } else if (kind === 'container') {
    g.box(0,0,0,2.22,.13,3.64,0x63757B);
    g.box(0,.13,0,2.13,1.63,3.58,color);
    g.box(0,1.75,0,2.22,.09,3.64,color);
    for (const side of [-1,1]) {
      for (let i=0; i<7; i++) g.box(side*1.073,.23,(i-3)*.47,.068,1.46,.085,color);
      g.box(side*.51,.19,1.803,.039,1.49,.039,0x5B6E72);
      g.box(side*.33,.84,1.826,.20,.039,.064,0xD5C5A6);
    }
  } else if (kind === 'bicycle') {
    for (const center of [-.535,.535]) {
      for (let i=0; i<10; i++) {
        const a = i*pi/5, b = (i+1)*pi/5;
        const outerA = [.322 + .320*Math.cos(a), center + .320*Math.sin(a)];
        const outerB = [.322 + .320*Math.cos(b), center + .320*Math.sin(b)];
        const innerA = [.322 + .239*Math.cos(a), center + .239*Math.sin(a)];
        const innerB = [.322 + .239*Math.cos(b), center + .239*Math.sin(b)];
        g.face([.041,...outerA,.041,...outerB,.041,...innerB,.041,...innerA],0x404F5A);
        g.face([-.041,...outerB,-.041,...outerA,-.041,...innerA,-.041,...innerB],0x404F5A);
        g.face([-.041,...outerA,-.041,...outerB,.041,...outerB,.041,...outerA],0x404F5A);
      }
      g.box(0,.297,center,.052,.05,.49,0x8F9A95);
      g.box(0,.082,center,.052,.48,.040,0x8F9A95);
    }
    g.box(0,.34,-.07,.075,.076,.98,color);
    g.box(0,.51,-.15,.071,.071,.68,color);
    g.box(0,.34,-.39,.066,.48,.08,color);
    g.box(0,.34,.39,.067,.69,.075,color);
    g.box(0,.79,-.39,.18,.069,.26,0x596768);
    g.box(0,1.065,.43,.53,.069,.082,0x596768);
  } else if (kind === 'stall') {
    for (const x of [-.69,.69]) g.box(x,0,0,.075,1.64,.075,0x826755);
    g.box(0,1.59,0,1.52,.13,.96,tint === 0 ? 0xDB7D68 : 0x80A299);
    g.box(0,.60,0,1.27,.12,.57,0xAA7E62);
  } else if (kind === 'shelter') {
    g.box(-.26,0,0,.10,1.32,3.25,0xA7C5BC);
    g.box(0,1.31,0,.73,.17,3.48,0x5E8290);
    for (const z of [-1.55,1.54]) g.box(.14,0,z,.09,1.32,.09,0x5E8290);
  } else if (kind === 'van') {
    g.box(0,.26,0,1.74,.29,4.11,0x5D747D);
    g.box(0,.47,-.66,1.84,1.81,2.87,0xF1E1C8);
    g.box(0,.46,1.36,1.74,.71,1.38,color,0,PAINT);
    g.box(0,1.05,1.17,1.61,.65,1.0,0x456A80,0,GLASS);
    g.box(0,1.69,1.14,1.71,.145,1.08,color,0,PAINT);
    g.box(0,.66,-2.112,.067,1.38,.031,0xA79D8E);
    for (const side of [-1,1]) {
      for (const z of [-1.33,1.22]) g.box(side*.82,0,z,.23,.44,.50,0x354454);
      g.box(side*.52,.68,2.061,.27,.148,.033,0xF7E8BD);
      g.box(side*.69,.68,-2.105,.19,.16,.044,0xDE7864);
      g.box(side*.922,1.04,-.66,.021,.33,2.10,color,0,PAINT);
    }
  } else if (kind === 'car' || kind === 'bus') {
    const bus = kind === 'bus';
    const w = bus ? 1.68 : 1.39;
    const l = bus ? 4.64 : 2.68;
    const h = bus ? 1.39 : .56;
    const glass = 0x466B80;
    g.box(0,.29,0,w,h,l,color,0,PAINT);
    g.box(0,.22,0,w*.96,.14,l+.045,0x485360);
    for (const x of [-1,1]) {
      for (const z of [-1,1]) {
        g.box(x*w*.46,0,z*l*.31,.24,.46,.48,0x343F52);
        g.box(x*w*.535,.115,z*l*.31,.028,.21,.23,0xA6AEB1);
        g.box(x*w*.34,.48,z*(l/2+.012),.17,.10,.034,z>0 ? 0xFFF1C5 : 0xEB6E54);
      }
    }
    if (bus) {
      for (const side of [-1,1]) {
        for (let j=0; j<4; j++) g.box(side*(w/2+.009),.97,-1.72+j*1.02,.022,.44,.84,glass,0,GLASS);
        g.box(side*(w/2+.013),.82,1.83,.022,.62,.65,glass,0,GLASS);
      }
      g.box(0,.95,l/2+.015,w*.83,.55,.032,glass,0,GLASS);
      g.box(0,1.68,-.1,.68,.08,1.36,0xE1E3D5);
    } else {
      g.box(0,.85,-.16,w*.86,.31,l*.54,glass,0,GLASS);
      g.box(0,1.15,-.19,w*.85,.07,l*.45,color,0,PAINT);
      g.box(0,.94,-.165,w*.89,.04,l*.51,color,0,PAINT);
    }
  } else if (kind === 'apartment') {
    const wall = wallPalette[tint];
    const roof = [0xA86153,0x8A715D,0x5B8279,0x647D94,0xA96058,0x877794][tint];
    g.box(0,0,0,4.49,.22,4.17,0xA99381);
    g.box(0,.22,0,4.35,4.14,4.03,wall);
    g.gableRoof(0,4.32,0,4.60,.83,4.30,roof);
    g.box(0,.22,2.035,.68,1.05,.09,0x6A796E);
    g.box(0,1.32,2.1,1.12,.125,.45,roof);
    for (const y of [1.65,2.87]) {
      for (const x of [-1.18,1.18]) {
        g.box(x,y,2.038,.74,.73,.06,0x537586,0,GLASS);
        g.box(x,y-.065,2.15,1.08,.092,.43,0xE6D4BF);
        g.box(x,y+.12,-2.035,.70,.64,.06,0x537586,0,GLASS);
      }
      for (const side of [-1,1]) g.box(side*2.19,y,.50,.06,.70,1.15,0x537586,0,GLASS);
    }
  } else if (kind === 'townHall') {
    const stone = 0xE0CFB4;
    const crown = 0x7B918D;
    g.box(0,0,0,8.96,.20,6.38,0xBDA48E);
    g.box(0,.20,-.35,8.58,3.69,5.56,stone);
    g.box(0,3.82,-.35,8.90,.25,5.87,crown);
    g.box(0,.20,3.18,4.47,.17,.54,0xBDA48E);
    g.box(0,.37,2.98,4.26,.17,.70,0xD6BFA7);
    g.box(0,.54,2.77,4.05,.13,.57,stone);
    g.box(0,.47,2.47,1.12,2.0,.095,0x526F75);
    for (const x of [-1.92,-.95,.95,1.92]) {
      g.box(x,.65,2.93,.37,.15,.37,0xEFE5D3);
      g.cylinder(x,.79,2.93,.139,.105,2.44,0xEFE5D3,8);
      g.box(x,3.20,2.93,.39,.15,.38,0xEFE5D3);
    }
    g.box(0,3.34,2.88,4.57,.25,1.11,0xEFE5D3);
    g.gableRoof(0,3.59,2.83,4.62,.83,1.16,crown);
    for (const side of [-1,1]) {
      for (const x of [2.63,3.52]) {
        g.box(side*x,1.29,2.448,.54,1.41,.065,0x5E8292,0,GLASS);
        g.box(side*x,1.29,-3.15,.54,1.41,.065,0x5E8292,0,GLASS);
      }
      for (const z of [-1.65,.43]) g.box(side*4.305,1.29,z,.061,1.41,.65,0x5E8292,0,GLASS);
    }
    g.box(0,4.03,-.28,2.08,1.92,1.83,stone);
    g.box(0,4.54,.651,.88,.87,.062,0xF6E9CF);
    g.box(-.028,4.92,.69,.063,.40,.027,0x4F6266);
    g.box(.105,4.92,.71,.279,.060,.027,0x4F6266);
    g.gableRoof(0,5.95,-.28,2.35,.93,2.06,crown);
  } else {
    const shop = kind === 'shop';
    const tower = kind === 'tower';
    const w = shop ? 4.3 : tower ? 7.9 : 6.4;
    const l = shop ? 3.9 : tower ? 7.3 : 6.1;
    const h = shop ? 3.35 : tower ? 9.85 : 6.55;
    const wall = wallPalette[tint];
    const glass = 0x52798A;
    g.box(0,0,0,w,h,l,wall);
    g.box(0,h,0,w+.18,.20,l+.18,shop ? color : 0xE8DED0);
    if (shop) {
      g.box(0,.23,l/2+.02,2.95,1.61,.055,glass,0,GLASS);
      g.box(0,.23,l/2+.058,.10,1.61,.055,0xF8E7C9);
      for (let i=0; i<8; i++) g.box(-1.72+i*.49,1.97,l/2+.26,.49,.155,.70,i%2 ? 0xFFF1D6 : color);
      g.box(0,2.49,l/2+.048,2.30,.40,.10,color);
      for (let i=0; i<3; i++) g.box(-.65+i*.65,2.64,l/2+.11,.35,.07,.03,0xFAF0D9);
      g.box(-.89,h+.20,-.67,1.09,.23,.95,0xA8998F);
      g.box(w/2+.011,1,.03,.032,1.15,1.84,glass,0,GLASS);
    } else {
      const rows = tower ? 7 : 5;
      const cols = tower ? 5 : 4;
      for (let row=0; row<rows; row++) {
        for (let col=0; col<cols; col++) {
          const y=.68+row*(h-1.1)/rows;
          const dx=(col-(cols-1)/2)*(w-.6)/cols;
          const dz=(col-(cols-1)/2)*(l-.6)/cols;
          const lit = (row+col+tint)%7 === 0;
          const pane = lit ? 0xEFD5A6 : glass;
          const surface = lit ? 0 : GLASS;
          g.box(dx,y,l/2+.017,.87,.72,.035,pane,0,surface);
          g.box(w/2+.017,y,dz,.035,.72,.87,pane,0,surface);
          g.box(dx,y,-l/2-.017,.87,.72,.035,pane,0,surface);
          g.box(-w/2-.017,y,dz,.035,.72,.87,pane,0,surface);
        }
      }
      g.box(0,h+.20,0,w*.44,tower ? .50 : .28,l*.40,wall);
      g.box(-w*.10,h+.56,0,.09,tower ? .67 : .21,.09,0x768B91);
    }
  }
  return g.data;
}
