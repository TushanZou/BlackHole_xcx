import { Geometry } from './City';
import { CYBER_CANAL, CYBER_RAIL_LINES, CYBER_STREET_PAINT, DESERT_CANYON,
  DESERT_BRIDGE_DECK, DESERT_CROSSINGS, DESERT_GORGE_WIDTH, DESERT_STREET_PAINT, FARM_CREEK, FARM_CREEK_WIDTH, FARM_STREET_PAINT,
  FARM_DELIVERY_ROUTE, FARM_DELIVERY_WIDTH, FARM_YARDS, RAIL_DECK, THEME_CELL, THEMES, WATER_BRIDGES, WATER_LEVEL,
  POND_OFFSET, LAKE_CHANNEL_WIDTH,
  districtAt, isSaltLake, lakeJoins, lakeOutline, patchOutline, pirateIslandOutline, pondOutline, ribbonOutline,
  themeBasins, themeWaterElevation, waterwayOutlines } from './ThemeMaps';
import type { ThemeMap } from './ThemeMaps';
import type { Scenery } from './World';
import { GROUND_SPAN, MAP_SCALE } from './World';
import { paintMapFeature } from './MapFeatures';
import { paintInteractionLot } from './MapInteractions';

type Point = readonly [number, number];
type Bounds = readonly [number, number, number, number];
type Contour = { outline: readonly Point[]; center?: Point };
type TerrainLayer = { contours: readonly Contour[]; masks: readonly Point[][]; level: number; bank: number };
type Interval = readonly [number, number];
const SHORE_EPSILON = 1e-8;
const BASE_LEVEL = -.022;
const CANYON_FLOOR = -3.15;
const GARDEN_WATER = -.46;

function basinFaces(center: Point, outline: readonly Point[]) {
  return outline.map((point,i) => [center,point,outline[(i+1)%outline.length]]);
}

function outlineBounds(points: readonly Point[]): Bounds {
  const xs = points.map(([x]) => x), zs = points.map(([,z]) => z);
  return [Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)];
}

function overlaps([left,near,right,far]: Bounds, [ax,az,bx,bz]: Bounds) {
  return right > ax && left < bx && far > az && near < bz;
}

function edgeSide([ax,az]: Point, [bx,bz]: Point, [x,z]: Point) {
  return (bx-ax)*(z-az)-(bz-az)*(x-ax);
}

function basinMasks(center: Point, outline: readonly Point[]) {
  const masks: Point[][] = [];
  let section = [center,outline[0],outline[1]];
  for (let i=2; i<=outline.length; i++) {
    const point = outline[i%outline.length], previous = outline[i-1];
    if (edgeSide(outline[i-2],previous,point) >= -SHORE_EPSILON ||
        edgeSide(point,center,section[1]) >= -SHORE_EPSILON) {
      masks.push(section);
      section = [center,previous,point];
    } else {
      section.push(point);
    }
  }
  masks.push(section);
  return masks;
}

function terrainLayer(contours: readonly Contour[], level: number, bank: number): TerrainLayer {
  return { contours, level, bank, masks: contours.flatMap(({outline,center}) =>
    center ? basinMasks(center,outline) : [[...outline]]) };
}

function segmentWithin(from: Point, to: Point, outline: readonly Point[]): Interval | undefined {
  let start = 0, end = 1;
  for (let i=0; i<outline.length; i++) {
    const a = outline[i], b = outline[(i+1)%outline.length];
    const first = edgeSide(a,b,from), last = edgeSide(a,b,to);
    if (first > 0 && last > 0) return;
    if (first > 0) start = Math.max(start,first/(first-last));
    if (last > 0) end = Math.min(end,first/(first-last));
    if (start >= end) return;
  }
  return [start,end];
}

function paintTerrainWalls(g: Geometry, layers: readonly TerrainLayer[], groundLevel: number) {
  const masks = layers.flatMap(({masks},layer) => masks.map(outline => ({ outline, layer, bounds: outlineBounds(outline) })));
  for (const [index,{contours,level,bank}] of layers.entries()) {
    for (const {outline} of contours) {
      for (let i=0; i<outline.length; i++) {
        const a = outline[i], b = outline[(i+1)%outline.length];
        const dx = b[0]-a[0], dz = b[1]-a[1], length = Math.hypot(dx,dz);
        const nx = dz/length, nz = -dx/length, probe = .00002;
        const bounds: Bounds = [Math.min(a[0],b[0])-probe,Math.min(a[1],b[1])-probe,
          Math.max(a[0],b[0])+probe,Math.max(a[1],b[1])+probe];
        const breaks = [0,1];
        // Probe both sides so joined basins share water without an internal wall.
        const sides = [1,-1].map(side => {
          const offset = (p: Point): Point => [p[0]+nx*probe*side,p[1]+nz*probe*side];
          const from = offset(a), to = offset(b);
          return masks.flatMap(mask => {
            if (!overlaps(bounds,mask.bounds)) return [];
            const interval = segmentWithin(from,to,mask.outline);
            if (!interval) return [];
            breaks.push(...interval);
            return [{ layer: mask.layer, interval }];
          });
        });
        const intervals = breaks.sort((a,b) => a-b);
        let lastStart = 0, lastEnd = 0, lastNeighbor = -1;
        for (let j=1; j<intervals.length; j++) {
          const from = intervals[j-1], to = intervals[j];
          if ((to-from)*length < .00008) continue;
          const t = (from+to)/2;
          const [inside,outside] = sides.map(side => side.find(({interval: [lo,hi]}) => lo < t && t < hi)?.layer ?? layers.length);
          const neighbor = inside === index && outside > index ? outside : -1;
          if (neighbor !== lastNeighbor || Math.abs(from-lastEnd)*length > .00008) {
            if (lastNeighbor >= 0) wall(lastStart,lastEnd,lastNeighbor);
            lastStart = from;
            lastNeighbor = neighbor;
          }
          lastEnd = to;
        }
        if (lastNeighbor >= 0) wall(lastStart,lastEnd,lastNeighbor);

        function wall(from: number, to: number, neighbor: number) {
          const otherLevel = layers[neighbor]?.level ?? groundLevel;
          if (level === otherLevel) return;
          const lower = Math.min(level,otherLevel), upper = Math.max(level,otherLevel);
          const facing = level < otherLevel ? 1 : -1;
          const light = .48+.18*facing*(nx*.54-nz*.38);
          const lip = blendColor(bank,0x252934,1-light);
          const foot = blendColor(bank,0x20232C,.65);
          const point = (t: number, y: number) => [a[0]+dx*t,y,a[1]+dz*t];
          const left = facing > 0 ? from : to, right = facing > 0 ? to : from;
          const band = (bottom: number, top: number, color: number) =>
            g.face([...point(left,top),...point(right,top),...point(right,bottom),...point(left,bottom)],color);
          const step = lower+(upper-lower)*.38;
          band(lower,step,foot);
          band(step,upper,lip);
        }
      }
    }
  }
}

// The clockwise mask keeps its interior to the right of each edge.
function clipOutline(subject: readonly Point[], mask: readonly Point[], keepInside: boolean) {
  const pieces: (readonly Point[])[] = [];
  let inside = subject;
  for (let i=0; i<mask.length; i++) {
    const a = mask[i], b = mask[(i+1)%mask.length];
    const nextInside: Point[] = [], outside: Point[] = [];
    for (let j=0; j<inside.length; j++) {
      const p = inside[j], q = inside[(j+1)%inside.length];
      const side = edgeSide(a,b,p), nextSide = edgeSide(a,b,q);
      if (side <= SHORE_EPSILON) nextInside.push(p);
      if (side >= -SHORE_EPSILON) outside.push(p);
      if (side > SHORE_EPSILON && nextSide < -SHORE_EPSILON ||
          side < -SHORE_EPSILON && nextSide > SHORE_EPSILON) {
        const t = side/(side-nextSide);
        const crossing: Point = [p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
        nextInside.push(crossing);
        outside.push(crossing);
      }
    }
    if (nextInside.length < 3) return keepInside ? [] : [subject];
    if (outside.length >= 3) pieces.push(outside);
    inside = nextInside;
  }
  return keepInside ? [inside] : pieces;
}

class ClippedGround extends Geometry {
  private readonly mesh: Geometry;
  private readonly masks: { outline: readonly Point[]; bounds: Bounds }[];
  private readonly islands: { outline: readonly Point[]; bounds: Bounds }[];

  constructor(mesh: Geometry, outlines: readonly (readonly Point[])[], islands: readonly (readonly Point[])[] = []) {
    super();
    this.mesh = mesh;
    this.masks = outlines.map(outline => ({ outline, bounds: outlineBounds(outline) }));
    this.islands = islands.map(outline => ({ outline, bounds: outlineBounds(outline) }));
  }

  face(vertices: number[], color: number, walkWeight = 0, surface = 0) {
    const outline: Point[] = [];
    for (let i=0; i<vertices.length; i+=3) outline.push([vertices[i],vertices[i+2]]);
    const bounds = outlineBounds(outline);
    const masks = this.masks.filter(mask => overlaps(bounds,mask.bounds));
    if (!masks.length && !this.islands.length) {
      this.mesh.face(vertices,color,walkWeight,surface);
      return;
    }

    // Match Geometry.face's fan for concave patches before cutting convex pieces.
    const convex = outline.every((point,i) =>
      edgeSide(point,outline[(i+1)%outline.length],outline[(i+2)%outline.length]) <= SHORE_EPSILON);
    let pieces: (readonly Point[])[] = convex ? [outline] : outline.slice(2).map((point,i) => [outline[0],outline[i+1],point]);
    if (this.islands.length) {
      const islands = this.islands.filter(island => overlaps(bounds,island.bounds));
      pieces = pieces.flatMap(piece => islands.flatMap(island =>
        overlaps(outlineBounds(piece),island.bounds) ? clipOutline(piece,island.outline,true) : []));
    }
    for (const mask of masks) {
      pieces = pieces.flatMap(piece => overlaps(outlineBounds(piece),mask.bounds) ? clipOutline(piece,mask.outline,false) : [piece]);
    }
    for (const piece of pieces) {
      if (piece === outline) {
        this.mesh.face(vertices,color,walkWeight,surface);
        continue;
      }
      const corners = piece.filter((point,i) =>
        edgeSide(piece[(i+piece.length-1)%piece.length],point,piece[(i+1)%piece.length]) < -SHORE_EPSILON);
      if (corners.length >= 3) this.mesh.face(corners.flatMap(([x,z]) => [x,vertices[1],z]),color,walkWeight,surface);
    }
  }
}

function blendColor(from: number, to: number, weight: number) {
  const mix = (shift: number) => Math.round((from >> shift & 255)*(1-weight) + (to >> shift & 255)*weight);
  return mix(16) << 16 | mix(8) << 8 | mix(0);
}

function fillOutline(g: Geometry, outline: readonly Point[], y: number, color: number) {
  g.face(outline.flatMap(([x,z]) => [x,y,z]),color);
}

function fillBasin(g: Geometry, center: Point, outline: readonly Point[], y: number, color: number) {
  for (const face of basinFaces(center,outline)) fillOutline(g,face,y,color);
}

function ribbon(g: Geometry, a: Point, b: Point, y: number, width: number, color: number) {
  fillOutline(g,ribbonOutline(a,b,width),y,color);
}

function patch(g: Geometry, x: number, z: number, y: number, width: number, length: number, color: number, seed: number) {
  fillOutline(g,patchOutline(x,z,width,length,seed),y,color);
}

function paintBase(g: Geometry, span: number, level: number, color: number, tiled: boolean) {
  const count = tiled ? Math.ceil(span/THEME_CELL) : 1;
  const size = span/count;
  for (let row=0; row<count; row++) {
    for (let col=0; col<count; col++) {
      g.plane((col+.5)*size-span/2,level,(row+.5)*size-span/2,size,size,color);
    }
  }
}

function paintBridge(g: Geometry, [ax,az]: Point, [bx,bz]: Point, width: number, path: number, accent: number, waterLevel: number) {
  const length = Math.hypot(bx-ax,bz-az), dx = (bx-ax)/length, dz = (bz-az)/length;
  const half = width/2, ramp = 1.4, deckY = .44, endY = .0125;
  const deck = blendColor(path,accent,.36), frame = blendColor(path,0x322D30,.50);
  const face = (points: readonly (readonly [number,number,number])[], color: number) =>
    g.face(points.flatMap(([x,y,z]) => [ax+dz*x+dx*z,y,az-dx*x+dz*z]),color);
  const top = (left: number, right: number, near: number, far: number, startY: number, finishY: number, color: number) =>
    face([[left,startY,near],[left,finishY,far],[right,finishY,far],[right,startY,near]],color);

  top(-half,half,0,ramp,endY,deckY,deck);
  top(-half,half,ramp,length-ramp,deckY,deckY,deck);
  top(-half,half,length-ramp,length,deckY,endY,deck);
  for (const side of [-1,1]) {
    const x = side*half;
    const near = side < 0 ? ramp : length-ramp, far = length-near;
    face([[x,deckY-.18,near],[x,deckY-.18,far],[x,deckY,far],[x,deckY,near]],frame);
    top(x-.075,x+.075,ramp,length-ramp,.77,.77,frame);
    for (let z=ramp; z<=length-ramp; z+=2.2) {
      g.cylinder(ax+dz*x+dx*z,deckY,az-dx*x+dz*z,.105,.10,.35,frame,6);
    }
    for (let z=ramp+2.4; z<length-ramp; z+=4.8) {
      const pier = x*.76;
      const foundation = waterLevel-.2;
      g.cylinder(ax+dz*pier+dx*z,foundation,az-dx*pier+dz*z,.23,.18,deckY-.18-foundation,frame,8);
    }
  }
  for (let z=ramp+.45; z<length-ramp; z+=.65) {
    top(-half+.10,half-.10,z,z+.055,deckY+.001,deckY+.001,frame);
  }
}

function paintDesertBridgeApproaches(g: Geometry, width: number, color: number) {
  const bankColor = blendColor(color,0x916045,.52), halfRoad = width*.5, bankY = .011;
  for (const {x,z,yaw,halfSpan,approach,halfEntranceWidth,deckY} of DESERT_CROSSINGS) {
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const point = (along: number, across: number, y: number) =>
      [x+along*dx+across*dz,y,z+along*dz-across*dx];
    for (const end of [-1,1]) {
      const foot = end*approach, lip = end*(halfSpan-.015);
      const outerLeft = point(foot,-halfRoad,bankY), outerRight = point(foot,halfRoad,bankY);
      const innerLeft = point(lip,-halfEntranceWidth,deckY-.002), innerRight = point(lip,halfEntranceWidth,deckY-.002);
      const corners = end < 0 ? [outerLeft,innerLeft,innerRight,outerRight] : [innerLeft,outerLeft,outerRight,innerRight];
      g.face(corners.flat(),color);
      for (const side of [-1,1]) {
        const outer = side < 0 ? outerLeft : outerRight, inner = side < 0 ? innerLeft : innerRight;
        const atBank = point(lip,side*halfEntranceWidth,BASE_LEVEL);
        const wall = end*side > 0 ? [outer,atBank,inner] : [outer,inner,atBank];
        g.face(wall.flat(),bankColor);
      }
    }
  }
}

function farmYardGround(g: Geometry, x: number, z: number) {
  if (x === FARM_YARDS.orchard[0] && z === FARM_YARDS.orchard[1]) {
    g.plane(x,.003,z,27.8,27.8,0x9EAE73);
    for (const dx of [-11,-7,-3,1]) {
      g.plane(x+dx,.005,z-1.7,2.49,23.0,0x76925C);
      g.plane(x+dx-.98,.0052,z-1.7,.12,23.0,0xB4BB86);
    }
    g.plane(x-1.85,.007,z+9.8,24.3,3.15,0xCCB58A);
    g.plane(x+6,.0073,z+2.4,4.29,23.0,0xB8A37E);
    return true;
  }
  if (x === FARM_YARDS.market[0] && z === FARM_YARDS.market[1]) {
    g.plane(x,.003,z,27.8,27.8,0xCA9B78);
    g.plane(x,.005,z,26.5,24.8,0xE3BD96);
    for (const dz of [-11,-7,6.4,10.5]) g.plane(x,.006,z+dz,24.8,.18,0xB17E64);
    for (const dx of [-10,-5,0,5,10]) {
      g.plane(x+dx,.0063,z-8.1,.17,5.1,0xBC8C6D);
      g.plane(x+dx,.0063,z+8.5,.17,5.1,0xBC8C6D);
    }
    g.plane(x,.009,z,25.6,7.6,0xEBD0A7);
    return true;
  }
  if (x === FARM_YARDS.depot[0] && z === FARM_YARDS.depot[1]) {
    g.plane(x,.003,z,27.8,27.8,0x9DAFA7);
    g.plane(x,.005,z+1.1,25.7,24.4,0x758989);
    g.plane(x,.006,z-4,25.3,6.2,0x8F9C91);
    for (const dx of [-10.2,-5.4,-.6,4.2,9]) {
      g.plane(x+dx,.007,z+9.1,.17,6.0,0xDDC68F);
      g.plane(x+dx+2.2,.007,z+6.1,4.57,.16,0xDDC68F);
    }
    for (const dx of [-9,0,9]) {
      for (const mark of [-1,0,1]) g.plane(x+dx+mark*.48,.008,z-1.46,.25,1.16,0xE1B66E);
    }
    return true;
  }
  return false;
}

export function themeGround(theme: ThemeMap) {
  const mesh = new Geometry(MAP_SCALE);
  const cyber = theme.id === 'cyberpunk';
  const desert = theme.id === 'desert';
  const farm = theme.id === 'farm';
  const forest = theme.id === 'forest';
  const wetChannel = theme.landform && theme.landform.surface !== 'moonway' ? theme.landform : undefined;
  const pirate = theme.id === 'pirate';
  const waterLevel = themeWaterElevation(theme.id);
  const canal = CYBER_CANAL;
  const flows = wetChannel ? waterwayOutlines(wetChannel.path,wetChannel.width,14)
    : farm ? waterwayOutlines(FARM_CREEK,FARM_CREEK_WIDTH,12)
    : cyber ? [ribbonOutline([canal.x,canal.from],[canal.x,canal.to],canal.width)] : [];
  const tiles = (contour: (tile: string, x: number, z: number, row: number, col: number) => Contour[]) =>
    theme.rows.flatMap((cells,row) => [...cells].flatMap((tile,col) =>
      contour(tile,(col-3)*THEME_CELL,(row-3)*THEME_CELL,row,col)));
  const bank = cyber ? 0x72929E : pirate ? 0xD6B279 : desert ? 0xD9B48D : blendColor(theme.ground,wetChannel?.edge ?? theme.patch,.50);
  const basins = terrainLayer(themeBasins(theme),waterLevel,bank);
  // The reef marks shallow sea between islands. Inland channels carve into the terrain.
  const water = pirate ? basins : {
    ...basins, contours: [...basins.contours,...flows.map(outline => ({outline}))], masks: [...basins.masks,...flows],
  };
  const gorge = terrainLayer(desert ? waterwayOutlines(DESERT_CANYON,DESERT_GORGE_WIDTH,16).map(outline => ({outline})) : [],CANYON_FLOOR,0xB88158);
  const ditches = terrainLayer(desert ? tiles((tile,x,z,row,col) => tile !== '~' && districtAt(theme,col,row).layout === 'garden'
    ? [{ outline: ribbonOutline([x+2.2,z-12.5],[x+2.2,z+12.5],1.1) }] : []) : [],GARDEN_WATER,0xA89A6B);
  const islands = terrainLayer(pirate ? tiles((tile,x,z,row,col) => {
    return tile === '~' ? [] : [{ center: [x,z], outline: pirateIslandOutline(row,col) }];
  }) : [],BASE_LEVEL,0xD6B279);
  const cuts = [...gorge.masks,...water.masks,...ditches.masks];
  const dry = cuts.length ? new ClippedGround(mesh,cuts) : mesh;
  const land = pirate ? new ClippedGround(mesh,cuts,islands.masks) : dry;
  const base = pirate ? new ClippedGround(mesh,[...cuts,...islands.masks,...flows]) : dry;
  const lake = desert ? new ClippedGround(mesh,gorge.masks) : mesh;
  const channel = flows.length ? new ClippedGround(mesh,[...basins.masks,...islands.masks]) : mesh;
  const baseLevel = pirate ? waterLevel : BASE_LEVEL;
  paintBase(base,GROUND_SPAN / MAP_SCALE,baseLevel,theme.ground,cuts.length > 0);
  // The deeper canyon owns any intersections with lakes and small irrigation ditches.
  paintTerrainWalls(mesh,[gorge,water,ditches,islands].filter(layer => layer.contours.length),baseLevel);
  if (desert) {
    const ditch = new ClippedGround(mesh,[...gorge.masks,...water.masks]);
    for (const {outline} of ditches.contours) fillOutline(ditch,outline,GARDEN_WATER,0x6EADA4);
  }
  for (const [row, cells] of theme.rows.entries()) {
    for (let col=0; col<cells.length; col++) {
      const x = (col-3)*THEME_CELL, z = (row-3)*THEME_CELL, tile = cells[col];
      const seed = row*3.1 + col*1.7;
      if (tile === '~') {
        const g = mesh;
        if (desert) {
          const salt = isSaltLake(row,col);
          const basin = salt ? 0xC1C8CE : 0x46988D;
          const bed = salt ? 0xE5DDDB : 0x8FC296;
          const outline = lakeOutline(x,z,seed,true);
          const bank = salt ? 1.3 : 1.22;
          const shore: Point[] = outline.map(([px,pz]) => [x+(px-x)*bank,z+(pz-z)*bank]);
          for (const join of lakeJoins(theme,row,col,3)) fillOutline(land,join,.001,bed);
          fillBasin(land,[x,z],shore,.002,bed);
          for (const join of lakeJoins(theme,row,col)) fillOutline(lake,join,waterLevel,basin);
          fillBasin(lake,[x,z],outline,waterLevel,basin);
          for (const side of [-1,0,1]) {
            ribbon(lake,[x-8,z+side*4],[x-2,z+side*4+1.5],waterLevel+.001,side ? .21 : .53,salt ? 0xF1EDE6 : 0x85C4AD);
            ribbon(lake,[x+2,z+side*4-2.7],[x+7,z+side*4-1.9],waterLevel+.002,.23,salt ? 0xDBD7DE : 0x6FB7A6);
          }
          continue;
        }
        const level = theme.id === 'space' ? .001 : waterLevel;
        if (theme.id === 'space') {
          patch(g,x,z,level,15.2,14.4,theme.terrain,seed);
          if (cells[col+1] === '~') ribbon(g,[x,z],[x+THEME_CELL,z],level-.0003,LAKE_CHANNEL_WIDTH,theme.terrain);
          if (theme.rows[row+1]?.[col] === '~') ribbon(g,[x,z],[x,z+THEME_CELL],level-.0002,LAKE_CHANNEL_WIDTH,theme.terrain);
        } else {
          for (const join of lakeJoins(theme,row,col)) fillOutline(g,join,level,theme.terrain);
          fillBasin(g,[x,z],lakeOutline(x,z,seed,false),level,theme.terrain);
        }
        const trace = theme.id === 'volcano' ? 0xFFB06C : theme.id === 'space' ? 0x64697D : theme.sky;
        for (let j=-1; j<=1; j++) {
          g.plane(x+j*4.1,theme.id === 'space' ? .004 : level+.0004,z+j*2.7,3.9+j*.7,.21,trace);
        }
        continue;
      }
      const g = land;
      if (farm && farmYardGround(g,x,z)) continue;
      const { layout, floor, main, accent, col: centerCol, row: centerRow } = districtAt(theme,col,row);
      const hub = col === centerCol && row === centerRow;
      const pavingTrim = cyber || theme.landform ? blendColor(floor,accent,.57) : theme.path;
      if (theme.id === 'pirate') {
        fillBasin(dry,[x,z],pirateIslandOutline(row,col),BASE_LEVEL,0xEAD7A5);
        patch(g,x,z,.003,12.9,11.85,floor,seed);
      } else if (cyber) {
        const slab = blendColor(floor,main,(row+col)%2 ? .18 : .34);
        g.plane(x,.001,z,26.2,25.8,slab);
        for (const side of [-1,1]) g.plane(x+side*12.45,.002,z,1.15,25.3,blendColor(slab,accent,.21));
      } else if (farm && layout === 'fishPonds') {
        patch(g,x,z,.001,13.5,12.9,blendColor(theme.ground,0xA6A478,.32),seed);
      } else if (farm || theme.id === 'space') {
        g.plane(x,.001,z,THEME_CELL,THEME_CELL,farm ? blendColor(floor,main,(row+col)%2 ? .1 : .22) : floor);
      } else {
        const spread = layout === 'grove' ? 12.8 : 11.4;
        patch(g,x,z,.002,spread+(tile === '*' ? 2 : 0),12.8,desert || theme.landform ? floor : theme.patch,seed);
      }

      switch (theme.id) {
      case 'grassland':
      case 'forest':
        for (let i=0; i<6; i++) {
          patch(g,x+(i%3-1)*7.3,z+(i<3 ? -7 : 7),.004,2.6,1.3,
            i%2 ? blendColor(floor,theme.ground,.58) : blendColor(floor,accent,.27),seed+i);
        }
        break;
      case 'desert':
        if (layout !== 'grove' && layout !== 'garden' && layout !== 'saltworks') {
          const ridge = blendColor(floor,accent,.48);
          const shadow = blendColor(floor,0x966244,.35);
          for (const dz of [-7,2,8]) {
            const dx = Math.sin(seed+dz)*2.3;
            patch(g,x+dx,z+dz,.0043,9.3,2.65,ridge,seed+dz);
            patch(g,x+dx-1.6,z+dz+.60,.0044,7.5,1.28,shadow,seed+dz+.6);
          }
        } else if (layout === 'grove') {
          patch(g,x,z,.005,11.6,10.2,0x7EAC8F,seed);
          patch(g,x-4,z+2,.0053,6.6,5.8,0x608F78,seed+2);
        }
        break;
      case 'cyberpunk':
        if (layout === 'court' || layout === 'lanes' || layout === 'terrace' || layout === 'yard') {
          const strip = (row+col)%2 ? -1 : 1;
          g.plane(x+strip*10.7,.005,z+3.2,2.65,12.2,blendColor(floor,accent,.23));
          g.plane(x+strip*11.9,.0052,z+3.2,.18,12.2,pavingTrim);
          g.plane(x-strip*6.2,.0054,z-7.8,8.7,5.0,blendColor(floor,theme.ground,.39));
          for (const k of [-1,0,1]) g.plane(x-strip*6.2+k*2.1,.0057,z-7.8,.15,4.6,pavingTrim);
        }
        break;
      case 'pirate':
        for (let i=-2; i<=2; i++) g.plane(x+i*.94,.006,z+4.3,.055,8.5,0xB39669);
        break;
      case 'snow':
        patch(g,x-5,z+3.6,.005,4.4,2.1,0xEFF3EB,seed);
        patch(g,x+6,z-5.3,.0051,3.1,2.5,0x9BBFCC,seed+2);
        break;
      case 'volcano':
        ribbon(g,[x-9,z+7],[x-2,z+4],.005,.63,0xB9664C);
        ribbon(g,[x-2,z+4],[x+4.9,z+5.2],.0053,.42,0x866052);
        break;
      case 'farm':
        if (layout === 'lanes' || layout === 'grove' || layout === 'yard') {
          for (let i=-4; i<=4; i++) {
            const color = layout === 'grove' ? 0x729258 : layout === 'lanes' ? 0x617F66 : blendColor(floor,0x835F38,.43);
            g.plane(x+i*2.43,.005,z,layout === 'grove' ? .94 : .51,22,color);
            if (layout === 'grove') g.plane(x+i*2.43+.50,.0052,z,.12,21.5,0x729453);
          }
        }
        break;
      case 'space':
        if (tile === '*') {
          g.disk(x,.004,z,8,0xB3BEBF);
          g.disk(x,.005,z,7.5,0x646D81);
          g.plane(x,.0055,z,.22,14.9,0xD2B47F);
          g.plane(x,.0056,z,14.9,.22,0xD2B47F);
        } else {
          g.disk(x-4,.004,z+4.4,3.6,0x6C687B);
          g.disk(x-4,.005,z+4.4,3.03,0x79778C);
        }
        break;
      case 'ruins':
        if (layout === 'court' || layout === 'lanes') {
          for (let i=-3; i<=3; i++) {
            g.plane(x+i*2.9,.004,z,.055,21.8,0x8C896D);
            g.plane(x,.0045,z+i*2.9,21.8,.055,0x8C896D);
          }
        }
        break;
      }

      switch (layout) {
      case 'court': {
        const span = hub ? 14.6 : 10.8;
        g.plane(x,.0062,z,span,span,floor);
        for (const offset of [-span*.46,span*.46]) {
          g.plane(x+offset,.007,z,.19,span,pavingTrim);
          g.plane(x,.0071,z+offset,span,.19,pavingTrim);
        }
        if (hub) {
          g.disk(x,.0072,z,3.8,pavingTrim);
          g.disk(x,.0076,z,3.5,floor);
        }
        break;
      }
      case 'lanes':
        g.plane(x,.0062,z,9.2,26,floor);
        for (const offset of [-3.8,3.8]) g.plane(x+offset,.007,z,.22,25.5,pavingTrim);
        for (const offset of [-9,-3,3,9]) g.plane(x,.0071,z+offset,.14,2.8,pavingTrim);
        break;
      case 'grove':
        for (const [dx,dz,w,l] of [[-6,-6,5,4],[6,-3,5.7,4],[-1,7,7,3.4]]) {
          patch(g,x+dx,z+dz,.0062,w,l,floor,seed+dx);
        }
        break;
      case 'yard':
        g.plane(x,.0062,z,19.8,13.8,floor);
        for (const offset of [-7,-3.5,0,3.5,7]) {
          g.plane(x+offset,.007,z-4,.14,4.3,pavingTrim);
          g.plane(x+offset,.007,z+4,.14,4.3,pavingTrim);
        }
        break;
      case 'dock':
        for (const offset of [-7,7]) {
          g.plane(x,.0062,z+offset,pirate ? 19 : 22,4.8,floor);
          for (let i=-4; i<=4; i++) g.plane(x+i*2.2,.007,z+offset,.10,4.6,theme.path);
        }
        g.plane(x,.0065,z,3.8,13.6,floor);
        break;
      case 'terrace':
        for (const [dx,dz,w] of [[-2,-8,21],[2,0,21],[-2,8,19]]) {
          g.plane(x+dx,.0062,z+dz,w,4.2,floor);
          g.plane(x+dx,.007,z+dz+2,w,.22,pavingTrim);
        }
        break;
      case 'alley':
        g.plane(x,.0062,z,5.6,27,0x3F332D);
        for (const dx of [-2.9,2.9]) g.plane(x+dx,.007,z,.22,27,0xEAB67A);
        for (const dz of [-10,-5,0,5,10]) {
          g.plane(x-4.8,.0065,z+dz,3.4,3.9,0x79513B);
          g.plane(x+4.8,.0065,z+dz,3.4,3.9,0x79513B);
        }
        break;
      case 'plaza':
        g.plane(x,.0062,z,26,25.8,cyber ? 0x697289 : floor);
        for (const dx of [-10,-5,0,5,10]) g.plane(x+dx,.0067,z,.078,25.7,cyber ? 0x42485F : pavingTrim);
        for (const dz of [-10,-5,0,5,10]) g.plane(x,.0068,z+dz,25.7,.078,cyber ? 0x42485F : pavingTrim);
        if (hub) {
          g.disk(x,.0072,z,10.7,cyber ? 0x76644E : main,32);
          g.disk(x,.0074,z,10.3,cyber ? 0xE9CE9C : accent,32);
          g.disk(x,.0076,z,10.0,cyber ? 0x596478 : blendColor(floor,main,.33),32);
          g.plane(x,.008,z+11.4,4.9,4.6,cyber ? 0x69768A : floor);
        }
        break;
      case 'canal':
        for (const dz of [-7,5]) {
          g.plane(x,.0062,z+dz,24,6.9,blendColor(floor,theme.ground,.5));
          for (const dx of [-9,-4.5,0,4.5,9]) g.plane(x+dx,.007,z+dz,.20,6.6,0xD5A570);
        }
        break;
      case 'garden':
        g.plane(x,.0062,z,24,24,desert ? 0x9FA778 : farm ? 0x849D68 : cyber ? 0x3A5B55 : floor);
        for (const side of [-1,1]) {
          g.plane(x+side*7,.0067,z,8,20,desert ? 0x788F63 : farm ? 0x999C7D : cyber ? 0x4C6961 : blendColor(floor,main,.40));
          for (const dz of [-8,-4,0,4,8]) {
            g.plane(x+side*7,.007,z+dz,6.4,desert ? .92 : farm ? 1.05 : .24,
              desert ? 0xAFB184 : farm ? (dz%8 ? 0xB392BD : 0xD5B969) : cyber ? 0x709980 : pavingTrim);
          }
        }
        g.plane(x,.0072,z,3.2,pirate ? 24 : 27,desert || farm ? 0xC7B58C : 0x76837D);
        g.plane(x,.0073,z,25,2.8,desert || farm ? 0xC7B58C : 0x76837D);
        break;
      case 'saltworks':
        patch(g,x,z,.005,13.0,13.0,desert ? 0xE5DBD1 : 0xBD9F62,seed);
        for (const dx of [-8,0,8]) {
          for (const dz of [-6,6]) {
            g.plane(x+dx,.006,z+dz,6.9,9.9,desert ? 0xEDE5DA : 0xD5B16F);
            const pale = (row + col + dx/8 + dz/6)%2;
            const brine = desert ? (pale ? 0xBFC5D0 : 0xD3B9C1) : (pale ? 0xAC8D51 : 0xAA8061);
            patch(g,x+dx,z+dz,.0065,2.7,3.85,brine,seed+dx*.23+dz*.17);
          }
        }
        g.plane(x,.007,z,23.0,1.35,0xCABBA8);
        break;
      case 'canyon':
        for (const dz of [-7,5]) {
          patch(g,x-3,z+dz,.0052,11.2,4.2,desert ? 0xC77F61 : floor,seed+dz);
          patch(g,x+2,z+dz+.8,.0054,10.6,1.2,desert ? 0xA8604C : blendColor(floor,0x5E576E,.44),seed+dz+.3);
        }
        break;
      case 'farmMarket':
        g.plane(x,.0062,z,24.5,23.2,0xD6AA82);
        for (const dz of [-8,-4,0,4,8]) {
          g.plane(x,.0071,z+dz,24.3,.14,0xAA8067);
          for (const dx of [-9,-3,3,9]) g.plane(x+dx,.0073,z+dz-1.9,.15,3.9,0xBC8A71);
        }
        g.plane(x,.0074,z,4.1,23.2,0xE5C19B);
        break;
      case 'fishPonds':
        fillBasin(lake,[x+POND_OFFSET,z],pondOutline(x,z,seed),waterLevel,forest ? theme.terrain : 0x6CABA5);
        for (const dz of [-6,0,6]) {
          const width = dz !== 0 ? 3.0 : 4.1;
          lake.plane(x+4.45,waterLevel+.001,z+dz,width,.20,0xA6CEC1);
        }
        g.plane(x-4.1,WATER_LEVEL+.0002,z,1.9,25.5,0xD0BB90);
        break;
      }
    }
  }
  if (theme.landform) {
    const { path, width, surface, edge, bed, trim } = theme.landform;
    // Natural waterways end at their own outline, with no painted bank across the land.
    const level = surface === 'moonway' ? .0083 : waterLevel;
    const bendLevel = forest || pirate ? level : level+.00005;
    for (let i=1; i<path.length; i++) {
      const a = path[i-1], b = path[i];
      if (!wetChannel) ribbon(land,a,b,level-.0002,width+2.7,edge);
      ribbon(channel,a,b,level,width,bed);
      if (!wetChannel) land.disk(a[0],level-.00016,a[1],width*.5+1.35,edge,14);
      channel.disk(a[0],bendLevel,a[1],width*.5,bed,14);
      const length = Math.hypot(b[0]-a[0],b[1]-a[1]);
      const dx = (b[0]-a[0])/length, dz = (b[1]-a[1])/length;
      for (let s=2.7; s<length-1.4; s+=surface === 'reef' ? 5.5 : 4.8) {
        const x = a[0]+dx*s, z = a[1]+dz*s;
        const reach = surface === 'glacier' ? width*.32 : width*.20;
        if (surface === 'moonway' || surface === 'lava') {
          ribbon(channel,[x-dx,z-dz],[x+dx,z+dz],level+.00025,.25,trim);
        } else {
          ribbon(channel,[x-dz*reach,z+dx*reach],[x+dz*reach+dx*.75,z-dx*reach+dz*.75],level+.00025,.16,trim);
        }
      }
    }
    const [x,z] = path[path.length-1];
    if (!wetChannel) land.disk(x,level-.00016,z,width*.5+1.35,edge,14);
    channel.disk(x,bendLevel,z,width*.5,bed,14);
  }
  const width = cyber ? 6.0 : theme.id === 'pirate' ? 3.8 : 2.55;
  for (const path of theme.paths) {
    for (let i=1; i<path.length; i++) {
      const a = path[i-1], b = path[i];
      ribbon(land,a,b,.010,width,theme.path);
      land.disk(a[0],.0101,a[1],width/2,theme.path,12);
      if (theme.id === 'pirate' || cyber || theme.id === 'space') {
        const dx = b[0]-a[0], dz = b[1]-a[1], length = Math.hypot(dx,dz);
        for (let t=1.25; t<length; t+=theme.id === 'pirate' ? 1.2 : 3.4) {
          const x = a[0]+dx*t/length, z = a[1]+dz*t/length;
          if (theme.id === 'pirate') {
            ribbon(land,[x-dz*.47*width/length,z+dx*.47*width/length],
              [x+dz*.47*width/length,z-dx*.47*width/length],.012,.08,0xD0AD7F);
          } else {
            ribbon(land,[x-dx*.48/length,z-dz*.48/length],
              [x+dx*.48/length,z+dz*.48/length],.012,.14,cyber ? 0xD2BC9F : theme.accent);
          }
        }
      }
    }
    if (pirate && path.length > 1) {
      const [x,z] = path[path.length-1];
      land.disk(x,.0101,z,width/2,theme.path,12);
    }
  }
  for (const [from,to] of WATER_BRIDGES[theme.id] ?? []) {
    paintBridge(mesh,from,to,width,theme.path,theme.accent,waterLevel);
  }
  const g = mesh;
  if (desert) {
    paintDesertBridgeApproaches(g,width,theme.path);
    for (const {outline} of gorge.contours) fillOutline(g,outline,CANYON_FLOOR,0x70443E);
    for (let i=1; i<DESERT_CANYON.length; i++) {
      const a = DESERT_CANYON[i-1], b = DESERT_CANYON[i];
      const length = Math.hypot(b[0]-a[0],b[1]-a[1]), dx = (b[0]-a[0])/length, dz = (b[1]-a[1])/length;
      for (const side of [-1,1]) {
        const shift = side*(DESERT_GORGE_WIDTH*.30);
        ribbon(g,[a[0]+dx*2+dz*shift,a[1]+dz*2-dx*shift],
          [b[0]-dx*2+dz*shift,b[1]-dz*2-dx*shift],CANYON_FLOOR+.003,.32,0x87573F);
      }
    }
  }
  if (farm) {
    for (let i=1; i<FARM_DELIVERY_ROUTE.length; i++) {
      const a = FARM_DELIVERY_ROUTE[i-1], b = FARM_DELIVERY_ROUTE[i];
      ribbon(land,a,b,.011,FARM_DELIVERY_WIDTH+.84,0xAC9270);
      ribbon(land,a,b,.0113,FARM_DELIVERY_WIDTH,0xD3B88B);
      land.disk(a[0],.0111,a[1],(FARM_DELIVERY_WIDTH+.84)/2,0xAC9270,12);
      land.disk(a[0],.0114,a[1],FARM_DELIVERY_WIDTH/2,0xD3B88B,12);
      const length = Math.hypot(b[0]-a[0],b[1]-a[1]), dx = (b[0]-a[0])/length, dz = (b[1]-a[1])/length;
      for (let s=1.15; s<length-1; s+=4.2) {
        const x = a[0]+dx*s, z = a[1]+dz*s;
        ribbon(land,[x-dx*.37,z-dz*.37],[x+dx*.37,z+dz*.37],.0117,.17,0xF0D6A6);
      }
    }
    for (const outline of flows) fillOutline(channel,outline,waterLevel,0x569E9B);
    for (let i=1; i<FARM_CREEK.length; i++) {
      const a = FARM_CREEK[i-1], b = FARM_CREEK[i];
      for (const fraction of [.28,.66]) {
        const x = a[0]+(b[0]-a[0])*fraction, z = a[1]+(b[1]-a[1])*fraction;
        channel.plane(x,waterLevel+.002,z,.21,2.2,0x8BC6B7);
      }
    }
  }
  if (cyber) {
    const { x, from, to, width } = CYBER_CANAL;
    const middle = (from+to)*.5;
    channel.plane(x,waterLevel,middle,width,to-from,0x345D6A);
    for (const side of [-1,1]) land.plane(x+side*(width*.5+.12),.005,middle,.24,to-from,0x6A9D9F);
    for (let z=from+3; z<to-1; z+=3.6) channel.plane(x+Math.sin(z)*.7,waterLevel+.002,z,1.7,.14,0x5A8F99);
    for (const z of [28,56,84]) {
      g.box(x,-.14,z,width+2,.22,3.2,0x596777);
      for (const side of [-1,1]) g.plane(x,.082,z+side*1.45,width+2,.16,0xE8B980);
    }
    const walkways: readonly (readonly Point[])[] = [
      [[-56,-76],[-56,-14]],
      [[28,-80],[28,-72],[56,-72],[56,-64]],
      [[33,-28],[54,-28]],
      [[61,56],[77,56]],
    ];
    for (const path of walkways) {
      for (let i=1; i<path.length; i++) ribbon(land,path[i-1],path[i],.0095,2.5,0x776B7F);
    }
    for (const [index, line] of CYBER_RAIL_LINES.entries()) {
      const { from: railFrom, to: railTo, dx, dz, accent, paving } = line;
      const extension = index === 0 ? 7 : 1.8;
      const underpass: Point = [railTo[0]+dx*extension,railTo[1]+dz*extension];
      ribbon(land,railFrom,underpass,.008,10.8,paving);
      const edge = blendColor(paving,accent,.6);
      for (const side of [-4.8,4.8]) {
        ribbon(land,[railFrom[0]+dz*side,railFrom[1]-dx*side],
          [underpass[0]+dz*side,underpass[1]-dx*side],.0081,.18,edge);
      }
      for (let s=2; s<line.length; s+=2.8) {
        const x = railFrom[0]+dx*s, z = railFrom[1]+dz*s;
        ribbon(land,[x-dx*.45,z-dz*.45],[x+dx*.45,z+dz*.45],.0084,.14,edge);
      }
    }
  }
  const { x, z, form } = theme.signature;
  const radius = Math.hypot(form.width,form.length)*.5+1.8;
  land.disk(x,.0144,z,radius,blendColor(theme.ground,form.accent,.36),28);
  land.disk(x,.0151,z,radius-.43,form.accent,28);
  land.disk(x,.0157,z,radius-.68,blendColor(form.main,form.accent,.26),28);
  for (const dx of [-radius*.68,radius*.68]) {
    land.plane(x+dx,.0165,z,.19,radius*1.03,form.accent);
  }
  paintMapFeature(land,theme.id);
  paintInteractionLot(land,theme.id);
  return g.data;
}

export function sceneryMeshKey(form: Scenery, tint: number) {
  return tint ? `${form.id}@${tint}` : form.id;
}

export function sceneryGeometry(form: Scenery, tint = 0) {
  const g = new Geometry(MAP_SCALE);
  const { width, height, length } = form;
  const rail = form.id.startsWith('cyberpunk-rail-') ? CYBER_RAIL_LINES[tint-1] : undefined;
  const street = !rail && form.id.startsWith('cyberpunk-') ? CYBER_STREET_PAINT[tint-1] :
    form.id.startsWith('desert-') ? DESERT_STREET_PAINT[tint-1] :
    form.id.startsWith('farm-') ? FARM_STREET_PAINT[tint-1] : undefined;
  const district = tint && !rail && !street
    ? THEMES.find(theme => form.id.startsWith(theme.id+'-'))?.districts[tint-1] : undefined;
  const trackPart = rail && form.shape.startsWith('rail');
  const main = rail ? (trackPart ? rail.main : blendColor(form.main,rail.main,.54)) :
    street?.[0] ?? (district ? blendColor(form.main,district.main,.62) : form.main);
  const accent = rail ? (trackPart ? rail.accent : blendColor(form.accent,rail.accent,.62)) :
    street?.[1] ?? (district ? blendColor(form.accent,district.accent,.65) : form.accent);
  const span = Math.min(width,length);
  const wood = 0x8E6E57, dark = 0x4F5662, cloth = 0xE3D1AB;
  const b = (x: number,y: number,z: number,w: number,h: number,l: number,color = main, surface = 0) =>
    g.box(x*width,y*height,z*length,w*width,h*height,l*length,color,0,surface);
  const c = (x: number,y: number,z: number,base: number,top: number,h: number,color = main,sides = 7) =>
    g.cylinder(x*width,y*height,z*length,base*span,top*span,h*height,color,sides);
  const roof = (y: number,w: number,h: number,l: number,color = accent) =>
    g.gableRoof(0,y*height,0,w*width,h*height,l*length,color);
  const sheet = (points: readonly (readonly number[])[], color: number) => {
    const scaled = points.map(([x,y,z]) => [x*width,y*height,z*length]);
    g.face(([] as number[]).concat(...scaled),color);
    g.face(([] as number[]).concat(...scaled.reverse()),color);
  };
  const ring = (y: number, z: number, rx: number, ry: number, band: number, color: number) => {
    for (let i=0; i<20; i++) {
      const a = i*Math.PI/10, end = (i+1)*Math.PI/10;
      const point = (angle: number, inset: number) =>
        [Math.cos(angle)*(rx-inset),y+Math.sin(angle)*(ry-inset),z];
      sheet([point(a,0),point(end,0),point(end,band),point(a,band)],color);
    }
  };

  switch (form.shape) {
  case 'seed':
    c(0,0,0,.24,.46,.31);
    c(0,.31,0,.46,.32,.51);
    b(0,.78,0,.24,.19,.23,accent);
    break;
  case 'flower':
    c(0,0,0,.35,.43,.26);
    for (const x of [-.22,.22]) {
      c(x,.22,0,.12,.08,.40);
      c(x,.62,0,.21,.13,.28,accent,5);
    }
    break;
  case 'rock':
    c(-.024,0,0,.38,.46,.38);
    c(-.024,.38,0,.46,.16,.60,accent,7);
    break;
  case 'crate':
    b(0,0,0,.96,.86,.93);
    b(0,.86,0,1,.12,.96,accent);
    for (const x of [-.31,.31]) b(x,.17,.469,.12,.61,.045,accent);
    break;
  case 'mushroom':
    c(0,0,0,.15,.13,.64);
    c(0,.55,0,.31,.49,.14,accent);
    c(0,.69,0,.49,.19,.31,accent);
    break;
  case 'grass':
    for (const x of [-.22,0,.22]) c(x,0,0,.16,.045,x ? .66 : 1, x ? main : accent,5);
    break;
  case 'log':
    b(0,0,0,.84,.68,.96);
    b(0,.67,0,.62,.23,.92);
    for (const z of [-.48,.48]) b(0,.13,z,.69,.53,.043,accent);
    break;
  case 'crystal':
    c(0,0,0,.34,.30,.66,main,5);
    c(0,.66,0,.30,.035,.34,accent,5);
    c(-.25,.02,.14,.16,.028,.55,accent,5);
    break;
  case 'tree':
    c(0,0,0,.13,.06,.64,wood);
    c(0,.37,0,.35,.48,.30);
    c(0,.67,0,.48,.16,.33,accent);
    break;
  case 'pine':
    c(0,0,0,.16,.075,.61,wood);
    c(0,.19,0,.49,.035,.46);
    c(0,.41,0,.40,.025,.41,accent);
    c(0,.61,0,.29,.018,.39,accent);
    break;
  case 'cactus':
    c(0,0,0,.18,.16,.88);
    c(0,.88,0,.16,.07,.11,accent);
    for (const x of [-.29,.29]) {
      b(x*.52,.32,0,.35,.12,.18);
      c(x,.34,0,.10,.10,x<0 ? .33 : .44);
    }
    break;
  case 'tent':
    b(0,0,0,.91,.12,.91,wood);
    roof(.12,1,.87,1,main);
    b(0,.08,.49,.36,.44,.02,accent);
    break;
  case 'hut':
  case 'barn':
    b(0,0,0,.9,.68,.88);
    roof(.67,1,.33,1);
    b(0,.018,.449,form.shape === 'barn' ? .42 : .22,.45,.04,wood);
    for (const x of [-.29,.29]) b(x,.33,.449,.18,.16,.035,cloth,3);
    break;
  case 'windmill':
    c(0,0,0,.40,.28,.68);
    c(0,.68,0,.29,.045,.26,accent);
    b(0,.40,.40,.15,.59,.046,wood);
    b(0,.64,.43,1,.12,.075,accent);
    b(0,.04,.34,.18,.24,.065,dark);
    break;
  case 'pyramid': {
    const x = width*.49, z = length*.49;
    b(0,0,0,1,.08,1,accent);
    g.face([-x,.08*height,z,x,.08*height,z,0,height,0],main);
    g.face([x,.08*height,z,x,.08*height,-z,0,height,0],main);
    g.face([x,.08*height,-z,-x,.08*height,-z,0,height,0],accent);
    g.face([-x,.08*height,-z,-x,.08*height,z,0,height,0],main);
    b(0,.08,.472,.16,.16,.045,wood);
    break;
  }
  case 'arch':
    for (const x of [-.34,.34]) {
      b(x,0,0,.30,.82,.76);
      b(x,.76,0,.31,.12,.82,accent);
    }
    b(0,.85,0,1,.15,.87,accent);
    break;
  case 'pillar':
  case 'totem':
    b(0,0,0,.88,.16,.86,accent);
    c(0,.14,0,.32,.25,.68);
    b(0,.79,0,.78,.21,.76,accent);
    break;
  case 'ship':
    b(0,0,0,.70,.23,.81);
    b(0,.16,0,.95,.13,.94,wood);
    b(0,.275,.36,.55,.16,.21,accent);
    b(0,.26,-.07,.083,.73,.061,wood);
    b(0,.52,-.08,.76,.38,.065,accent);
    b(0,.58,-.075,.89,.056,.088,wood);
    if (!form.vehicle) {
      b(0,.29,-.33,.073,.53,.052,wood);
      b(0,.47,-.33,.52,.29,.057,accent);
      b(0,.32,.44,.45,.10,.079,main);
    }
    break;
  case 'tower':
    b(0,0,0,.94,.78,.89);
    b(0,.77,0,.77,.12,.77,accent);
    for (const x of [-.31,.31]) b(x,.86,0,.17,.14,.32);
    for (const y of [.21,.41,.61]) {
      b(0,y,.45,.75,.055,.034,accent,3);
      b(.477,y,0,.032,.055,.74,accent,3);
    }
    break;
  case 'hover':
  case 'tractor': {
    const hover = form.shape === 'hover';
    b(0,hover ? .24 : .18,0,.91,.34,.93,main,2);
    b(0,.52,-.10,.65,.38,.54,accent,3);
    for (const side of [-1,1]) {
      for (const z of [-.31,.31]) b(side*.40,hover ? .11 : 0,z,.19,.27,.26,hover ? accent : dark);
      b(side*.28,.36,.475,.20,.073,.042,cloth);
    }
    break;
  }
  case 'rocket':
    c(0,0,0,.23,.25,.12,dark);
    c(0,.12,0,.25,.26,.57);
    c(0,.69,0,.26,.05,.31,accent);
    for (const x of [-.30,.30]) b(x,.06,0,.23,.30,.35,accent);
    b(0,.49,.23,.23,.10,.04,0x6B9DAE,3);
    break;
  case 'silo':
    c(0,0,0,.43,.43,.18,accent);
    c(0,.18,0,.42,.42,.65);
    c(0,.82,0,.43,.09,.18,accent);
    break;
  case 'dome':
    c(0,0,0,.49,.49,.19,accent,12);
    c(0,.19,0,.49,.39,.49,main,12);
    c(0,.68,0,.39,.09,.32,accent,12);
    b(0,.10,.43,.27,.37,.12,main,3);
    break;
  case 'shrine':
    b(0,0,0,1,.13,1);
    b(0,.13,0,.85,.18,.83,accent);
    b(0,.31,0,.74,.17,.73);
    for (const x of [-.27,.27]) b(x,.47,0,.20,.38,.43);
    b(0,.82,0,.73,.18,.67,accent);
    break;
  case 'antenna':
    c(0,0,0,.24,.17,.14);
    c(0,.14,0,.12,.062,.59);
    b(0,.66,0,.82,.093,.11,accent);
    b(0,.72,0,.61,.19,.31,accent);
    c(0,.87,0,.15,.05,.13,main);
    break;
  case 'stall':
    for (const x of [-.38,.38]) for (const z of [-.33,.33]) b(x,0,z,.052,.77,.058,wood);
    b(0,.28,0,.81,.12,.77);
    roof(.74,1,.26,1,accent);
    break;
  case 'lantern':
    c(0,0,0,.34,.23,.23);
    b(0,.23,0,.46,.58,.49,accent,3);
    roof(.80,.88,.20,.82);
    break;
  case 'drum':
    c(0,0,0,.4,.43,.19);
    c(0,.19,0,.43,.43,.63);
    c(0,.82,0,.43,.37,.18,accent);
    for (const y of [.18,.67]) c(0,y,0,.48,.48,.09,accent);
    break;
  case 'snowman':
    c(0,0,0,.27,.45,.22);
    c(0,.22,0,.45,.29,.27);
    c(0,.49,0,.26,.29,.24);
    c(0,.73,0,.29,.18,.20);
    b(0,.55,.27,.085,.08,.14,accent);
    b(0,.47,0,.53,.057,.53,accent);
    break;
  case 'basket':
    c(0,0,0,.34,.47,.59);
    c(0,.58,0,.49,.49,.10,accent);
    b(0,.88,0,.76,.11,.12,accent);
    for (const x of [-.33,.33]) b(x,.59,0,.10,.35,.12,accent);
    break;
  case 'pot':
    c(0,0,0,.28,.43,.26);
    c(0,.26,0,.43,.37,.41);
    c(0,.67,0,.37,.23,.16);
    c(0,.83,0,.26,.26,.12,accent);
    break;
  case 'rug':
    b(0,0,0,.98,.63,.90);
    for (const z of [-.32,0,.32]) b(0,.63,z,.94,.14,.14,accent);
    for (const x of [-.32,0,.32]) for (const z of [-.46,.46]) b(x,0,z,.09,.37,.07,accent);
    break;
  case 'fence':
    for (const x of [-.43,0,.43]) b(x,0,0,.13,.95,.27);
    for (const y of [.26,.65]) b(0,y,0,1,.13,.13,accent);
    break;
  case 'trough':
    for (const x of [-.33,.33]) b(x,0,0,.13,.25,.76,wood);
    b(0,.24,0,.87,.33,.71);
    for (const z of [-.39,.39]) b(0,.53,z,1,.44,.17,accent);
    for (const x of [-.45,.45]) b(x,.53,0,.10,.44,.68,accent);
    break;
  case 'animal':
    b(0,.30,-.10,.69,.42,.70,accent);
    for (const x of [-.24,.24]) for (const z of [-.31,.17]) b(x,0,z,.18,.34,.13);
    b(0,.56,.26,.39,.36,.23);
    b(0,.62,.41,.44,.21,.18);
    for (const x of [-.21,.21]) b(x,.87,.29,.17,.12,.15,accent);
    b(0,.39,-.46,.16,.30,.08);
    break;
  case 'wagon':
    b(0,.21,-.08,.88,.31,.75);
    b(0,.51,-.04,.82,.18,.65,accent);
    b(0,.15,.32,.52,.11,.33,wood);
    for (const x of [-.43,.43]) for (const z of [-.31,.15]) b(x,0,z,.13,.39,.32,dark);
    roof(.65,.79,.35,.72,accent);
    break;
  case 'bench':
    for (const x of [-.33,.33]) b(x,0,0,.11,.42,.80,wood);
    b(0,.37,0,1,.15,.93);
    b(0,.49,-.38,.93,.45,.17,accent);
    break;
  case 'well':
    c(0,0,0,.44,.45,.36,main,10);
    c(0,.36,0,.39,.39,.06,0x556F77,10);
    for (const x of [-.37,.37]) b(x,.12,0,.09,.63,.12,wood);
    roof(.71,.94,.29,.78);
    break;
  case 'palm':
    c(0,0,0,.14,.06,.74,wood);
    for (const [x,z] of [[1,0],[0,1],[-1,0],[0,-1]]) {
      b(.23*x,.78,.23*z,x ? .51 : .18,.075,z ? .51 : .18,main);
      b(.37*x,.68,.37*z,x ? .23 : .14,.10,z ? .23 : .14,accent);
    }
    c(0,.80,0,.21,.04,.19,main);
    break;
  case 'flag':
    c(-.27,0,0,.13,.06,.87,wood,5);
    b(.08,.56,0,.67,.40,.16,accent);
    break;
  case 'lodge':
    for (const x of [-.37,.37]) for (const z of [-.30,.30]) b(x,0,z,.13,.22,.13,wood);
    b(0,.20,0,.98,.075,.99,wood);
    b(0,.275,-.07,.76,.47,.74);
    roof(.74,1,.25,.91);
    b(0,.28,.315,.28,.29,.043,wood);
    for (const x of [-.24,.24]) b(x,.49,.315,.15,.14,.033,cloth,3);
    b(0,0,.46,.38,.10,.08,wood);
    b(0,.10,.40,.38,.10,.14,accent);
    break;
  case 'cottage':
    b(-.09,0,-.06,.72,.61,.73);
    g.gableRoof(-.09*width,.61*height,-.06*length,.84*width,.36*height,.86*length,accent);
    b(.26,0,.28,.43,.34,.38,accent);
    b(.26,.34,.28,.48,.075,.43,wood);
    b(-.10,0,.321,.19,.33,.035,wood);
    b(-.32,.33,.321,.18,.15,.04,cloth,3);
    break;
  case 'hall':
    b(0,0,0,1,.10,.96,accent);
    b(0,.10,-.12,.89,.59,.68);
    for (const x of [-.36,-.12,.12,.36]) {
      b(x,.11,.37,.12,.59,.12,accent);
      b(x,.37,.228,.15,.20,.028,0x758E99,3);
    }
    roof(.67,1,.33,.98);
    break;
  case 'bridge':
    b(0,.38,0,.98,.16,.79);
    for (const x of [-.39,.39]) b(x,0,0,.17,.39,.75,wood);
    for (const z of [-.43,.43]) {
      for (const x of [-.42,0,.42]) b(x,.46,z,.086,.45,.09,wood);
      b(0,.78,z,1,.13,.12,accent);
    }
    break;
  case 'waterwheel':
    b(.18,0,-.07,.53,.63,.81);
    g.gableRoof(.18*width,.61*height,-.07*length,.60*width,.37*height,.90*length,accent);
    for (let step=0; step<8; step++) {
      const angle = step*Math.PI/4;
      b(-.32, .41 + Math.sin(angle)*.30, .08 + Math.cos(angle)*.29,.24,.17,.17,accent);
    }
    b(-.31,.32,.08,.21,.19,.20,wood);
    b(-.32,.40,.08,.09,.082,.66,wood);
    b(-.32,.10,.08,.09,.66,.082,wood);
    break;
  case 'lighthouse':
    c(0,0,0,.45,.39,.14,accent,10);
    c(0,.14,0,.37,.23,.52,main,10);
    c(0,.55,0,.27,.26,.10,accent,10);
    c(0,.66,0,.38,.38,.08,wood,10);
    c(0,.73,0,.25,.25,.14,0xF5D0A0,10);
    c(0,.87,0,.32,.05,.13,accent,10);
    break;
  case 'fort':
    b(0,0,0,.99,.17,.99);
    b(0,.17,0,.73,.40,.74,accent);
    b(0,.57,-.06,.39,.25,.37);
    b(0,.16,.377,.27,.30,.038,dark);
    for (const x of [-.37,.37]) for (const z of [-.37,.37]) {
      b(x,.16,z,.24,.61,.24);
      b(x,.77,z,.28,.10,.28,accent);
      b(x,.87,z,.16,.13,.17,accent);
    }
    break;
  case 'hangar':
    b(0,0,0,.95,.49,.90);
    roof(.48,1,.34,.96);
    b(0,.017,.455,.73,.41,.035,dark);
    for (const x of [-.29,0,.29]) b(x,.025,.477,.055,.39,.037,accent);
    b(0,.71,-.29,.12,.25,.12,accent);
    break;
  case 'factory':
    b(0,0,0,.95,.45,.93);
    for (const x of [-.27,.27]) {
      g.gableRoof(x*width,.45*height,.095*length,.45*width,.25*height,.77*length,accent);
      b(x,.08,.47,.26,.20,.049,dark,3);
      c(x,.45,-.30,.121,.096,x<0 ? .55 : .41,main);
      c(x,x<0 ? .94 : .80,-.30,.123,.123,.057,accent);
    }
    break;
  case 'crane':
    b(-.28,0,0,.35,.17,.66,dark);
    b(-.28,.15,0,.19,.76,.19);
    b(0,.78,0,.98,.13,.16,accent);
    b(-.32,.80,-.19,.29,.17,.31);
    b(.43,.38,0,.038,.44,.045,dark);
    b(.37,.32,0,.15,.085,.087,accent);
    break;
  case 'marketHall':
    b(0,0,0,1,.12,.94,wood);
    b(0,.12,-.20,.92,.54,.54);
    roof(.63,1,.37,1);
    for (const x of [-.37,-.12,.12,.37]) {
      b(x,.12,.38,.065,.50,.065,wood);
      b(x,.49,.37,.22,.08,.26,x<0 ? accent : cloth);
      b(x,.20,.21,.15,.16,.074,accent);
    }
    break;
  case 'greenhouse':
    b(0,0,0,1,.13,1);
    b(0,.13,0,.94,.53,.92,accent,3);
    roof(.65,.99,.35,.98,0x9EBFB5);
    for (const z of [-.45,-.14,.14,.45]) {
      for (const x of [-.46,.46]) b(x,.15,z,.049,.52,.038);
      b(0,.61,z,1,.054,.043);
    }
    b(0,.13,.47,.21,.43,.046,main,3);
    break;
  case 'panels':
    for (const x of [-.30,.30]) b(x,0,0,.085,.57,.25,main);
    for (const x of [-.25,.25]) {
      b(x,.37,.24,.45,.08,.45,main,3);
      b(x,.56,-.23,.45,.08,.45,main,3);
      for (const z of [-.40,-.23,-.05,.06,.23,.41]) b(x,z<0 ? .64 : .45,z,.44,.027,.035,accent);
    }
    break;
  case 'satellite':
    c(0,0,0,.28,.25,.15);
    c(0,.15,0,.15,.09,.32);
    c(0,.47,0,.20,.42,.19,main,10);
    c(0,.66,0,.43,.43,.053,accent,10);
    c(0,.71,0,.25,.16,.047,dark,10);
    b(0,.71,0,.046,.26,.052,accent);
    break;
  case 'capsule':
    b(0,0,0,.85,.17,.84,dark);
    c(0,.17,0,.39,.41,.49,main,8);
    c(0,.66,0,.41,.22,.32,accent,8);
    b(0,.32,.37,.37,.23,.057,0x6DABB5,3);
    break;
  case 'tank':
    c(0,0,0,.49,.47,.12,accent);
    c(0,.12,0,.44,.44,.66,main,10);
    c(0,.78,0,.44,.23,.17,accent,10);
    b(.34,.25,.23,.18,.05,.17,dark);
    for (const y of [.29,.61]) c(0,y,0,.461,.46,.064,accent,10);
    break;
  case 'generator':
    b(0,0,0,.94,.72,.93);
    b(0,.72,0,1,.22,1,accent);
    b(0,.32,.47,.64,.25,.043,dark,3);
    for (const z of [-.27,0,.27]) b(.48,.21,z,.039,.37,.10,accent);
    break;
  case 'gate':
    for (const x of [-.34,.34]) {
      b(x,0,0,.32,.70,.81);
      b(x,.52,.412,.15,.13,.03,accent);
      b(x,.68,0,.36,.10,.88,accent);
    }
    b(0,.64,0,.75,.12,.62);
    roof(.75,1,.25,.98);
    break;
  case 'obelisk':
    b(0,0,0,.99,.14,.97);
    c(0,.14,0,.41,.25,.65,main,4);
    c(0,.79,0,.25,.02,.21,accent,4);
    b(0,.40,.246,.15,.27,.026,accent);
    break;
  case 'fountain':
    c(0,0,0,.49,.49,.20,main,12);
    c(0,.20,0,.47,.46,.07,accent,12);
    c(0,.27,0,.38,.38,.025,0x649EA9,12);
    c(0,.29,0,.14,.09,.31,main);
    c(0,.60,0,.14,.31,.13,accent,9);
    c(0,.73,0,.29,.29,.025,0x86BAC4,9);
    c(0,.75,0,.07,.025,.25,0x86BAC4,5);
    break;
  case 'statue':
    b(0,0,0,.99,.20,.89,accent);
    for (const x of [-.17,.17]) b(x,.20,0,.19,.32,.26);
    b(0,.49,0,.49,.28,.36);
    b(-.25,.52,0,.17,.22,.27,accent);
    b(.29,.62,.03,.16,.29,.21);
    c(0,.77,0,.22,.16,.22,accent,6);
    break;
  case 'pergola':
    for (const x of [-.40,.40]) for (const z of [-.39,.39]) b(x,0,z,.08,.86,.08);
    for (const z of [-.39,.39]) b(0,.78,z,.95,.11,.11,wood);
    for (const x of [-.42,-.21,0,.21,.42]) b(x,.88,0,.07,.11,1,accent);
    break;
  case 'brazier':
    c(0,0,0,.35,.18,.28);
    c(0,.28,0,.20,.46,.30);
    c(0,.58,0,.47,.45,.07,dark);
    c(0,.65,0,.29,.05,.35,accent,5);
    break;
  case 'tram':
    b(0,.10,0,.91,.71,.94,main,2);
    b(0,.80,0,.98,.18,.87,accent);
    for (const x of [-.46,.46]) for (const z of [-.28,0,.28]) b(x,.44,z,.049,.26,.19,0x729AAE,3);
    for (const z of [-.30,.30]) b(0,0,z,.85,.15,.23,dark);
    b(0,.42,.48,.64,.23,.034,0x729AAE,3);
    break;
  case 'sign':
    b(0,0,0,.55,.14,.92);
    for (const x of [-.27,.27]) b(x,.14,0,.11,.67,.14);
    b(0,.54,0,1,.45,.27,accent);
    for (const y of [.64,.80]) b(0,y,.142,.66,.055,.047,main);
    break;
  case 'pipe':
    c(-.27,0,0,.21,.21,.12,dark);
    c(-.27,.12,0,.15,.15,.70);
    b(.04,.66,0,.56,.17,.30);
    c(.34,.53,0,.16,.16,.38,accent);
    break;
  case 'shrub':
    for (const x of [-.27,0,.27]) {
      c(x,0,0,.14,.24,.35);
      c(x,.35,0,.22,.05,x ? .40 : .65,accent,6);
    }
    break;
  case 'platform':
    b(0,0,0,.40,.20,.49);
    for (const x of [-.37,.37]) for (const z of [-.36,.36]) b(x,0,z,.14,.56,.13);
    b(0,.53,0,.99,.18,.93,accent);
    for (const x of [-.44,.44]) b(x,.70,0,.09,.29,.93);
    b(0,.70,-.43,.82,.29,.08);
    break;
  case 'raft':
    for (const x of [-.37,-.19,0,.19,.37]) b(x,0,0,.18,.39,.97);
    for (const z of [-.31,.31]) b(0,.41,z,.97,.12,.14,accent);
    b(-.28,.43,.12,.09,.56,.09,wood);
    b(-.03,.60,.12,.46,.37,.13,accent);
    break;
  case 'robot':
    for (const x of [-.27,.27]) b(x,0,0,.20,.25,.77,dark);
    b(0,.22,0,.73,.34,.64);
    c(-.15,.53,0,.13,.10,.37);
    b(.08,.77,0,.59,.16,.23,accent);
    b(.36,.44,0,.16,.35,.22,accent);
    b(.28,.42,.12,.11,.18,.10,0xBDDAD3);
    break;
  case 'motorbike':
    for (const z of [-.36,.35]) {
      b(0,0,z,.64,.42,.24,dark);
      b(0,.12,z,.73,.16,.15,main,2);
    }
    b(0,.28,-.02,.64,.27,.77,main,2);
    b(0,.53,-.16,.67,.16,.33,dark);
    b(0,.46,.27,.53,.32,.22,main,2);
    b(0,.73,.26,1,.09,.17,accent);
    b(0,.60,.398,.41,.09,.032,0xFFF0C8);
    break;
  case 'droneDock':
    b(0,0,0,.98,.22,.97,dark);
    b(0,.20,0,.79,.24,.74,main);
    b(0,.44,0,.68,.06,.64,accent);
    for (const x of [-.32,.32]) for (const z of [-.28,.28]) b(x,.49,z,.13,.14,.13,0xB9E9DF);
    b(0,.54,0,.35,.15,.47,dark);
    b(0,.62,0,.91,.065,.15,main);
    for (const x of [-.42,.42]) c(x,.68,0,.075,.075,.07,accent);
    b(0,.45,.26,.13,.11,.13,accent);
    break;
  case 'workshop':
    b(0,0,0,.98,.09,.97,dark);
    b(0,.09,-.04,.93,.48,.89);
    b(.13,.56,-.17,.64,.33,.65);
    b(.13,.89,-.17,.70,.09,.71,dark);
    b(-.03,.08,.412,.62,.44,.051,0x505267);
    for (const y of [.15,.23,.31,.39]) b(-.03,y,.446,.56,.022,.015,main);
    b(-.03,.52,.438,.82,.075,.08,accent);
    b(.15,.67,.164,.52,.14,.04,0x66828D,3);
    b(-.36,.57,-.30,.14,.25,.22,accent,2);
    break;
  case 'locker':
    b(0,0,0,.88,.91,.88);
    b(0,.91,0,.97,.085,.91,accent);
    for (const x of [-.24,.24]) for (const y of [.15,.51]) {
      b(x,y,.446,.36,.30,.048,0x5B7080);
      b(x+.103,y+.11,.472,.045,.055,.018,accent);
    }
    break;
  case 'turnstile':
    for (const x of [-.33,.33]) {
      b(x,0,0,.29,.86,.89,main,2);
      b(x,.86,0,.29,.12,.83,accent);
      b(x,.57,.45,.13,.15,.04,0x6AA0A4,3);
    }
    b(0,.50,0,.57,.07,.12,accent);
    break;
  case 'hologram': {
    const rings = [[.31,.25,-.15],[.39,.29,0],[.28,.23,.16]];
    c(0,0,0,.48,.48,.12,main,10);
    c(0,.12,0,.39,.28,.14,accent,10);
    for (const [rx,ry,z] of rings) {
      const point = (angle: number, inset: number) =>
        [(Math.cos(angle)*(rx-inset)+Math.sin(angle)*z)*width,
          (.61+Math.sin(angle)*(ry-inset))*height,(z+Math.cos(angle)*.16)*length];
      for (let i=0; i<12; i++) {
        const a = i*Math.PI/6, next = (i+1)*Math.PI/6;
        const corners = [point(a,0),point(next,0),point(next,.031),point(a,.031)];
        g.face(([] as number[]).concat(...corners),accent);
        g.face(([] as number[]).concat(...corners.reverse()),accent);
      }
    }
    break;
  }
  case 'office':
    b(0,0,0,1,.10,.99,dark);
    b(.03,.10,-.02,.77,.72,.74,main);
    b(.03,.82,-.02,.68,.13,.68);
    b(.29,.15,.27,.33,.37,.43,main,2);
    for (const y of [.18,.31,.44,.57,.70]) {
      b(.03,y,.357,.67,.079,.049,accent,3);
      b(.426,y,-.02,.056,.079,.64,accent,3);
    }
    b(.03,.95,-.02,.42,.05,.38,accent);
    break;
  case 'headquarters': {
    const facade = 0x303A51, glint = 0x516982, seam = 0x5E8093;
    b(0,0,0,1,.028,1,0x242E45);
    b(0,.028,0,.97,.014,.98,accent);
    b(0,.042,0,.85,.087,.82,glint,3);
    b(0,.129,0,.94,.022,.90,main);
    b(0,.049,.435,.40,.054,.077,0xA9DBDA,3);
    b(-.205,.151,-.05,.43,.64,.69,facade);
    b(.17,.151,.04,.53,.57,.67,main);
    b(-.195,.791,-.07,.37,.126,.58,facade);
    b(.155,.721,.045,.43,.101,.56,glint);
    b(-.195,.907,-.07,.25,.047,.43,main);
    b(.155,.814,.045,.32,.020,.45,accent);
    b(0,.59,0,.84,.060,.74,0x262F46);
    b(0,.637,0,.85,.014,.75,seam);
    for (const y of [.18,.23,.28,.33,.38,.43,.48,.53,.69]) {
      b(-.208,y,.300,.365,.018,.024,glint,3);
      b(.172,y,.379,.435,.018,.018,glint,3);
      b(.441,y,.04,.016,.018,.55,glint,3);
    }
    for (const y of [.77,.83,.88]) b(-.195,y,.225,.29,.016,.024,glint,3);
    b(-.405,.16,.308,.025,.61,.024,accent);
    b(.389,.158,.381,.022,.53,.026,accent);
    b(.443,.156,.268,.034,.54,.027,seam);
    b(-.188,.953,-.085,.035,.043,.036,0xD4F1E9);
    b(-.188,.991,-.085,.078,.009,.065,accent);
    break;
  }
  case 'cargo':
    b(0,0,0,.95,.91,.92);
    for (const x of [-.25,0,.25]) {
      for (const z of [-.466,.466]) b(x,.12,z,.035,.68,.022,accent);
    }
    b(0,.885,0,.99,.105,.96,dark);
    b(.482,.19,0,.025,.61,.52,main,2);
    break;
  case 'forklift':
    b(0,.18,-.12,.83,.32,.63);
    for (const x of [-.43,.43]) for (const z of [-.33,.11]) b(x,0,z,.12,.28,.22,dark);
    for (const x of [-.24,.24]) {
      b(x,.43,-.13,.065,.44,.16,dark);
      b(x,.095,.36,.073,.070,.28,accent);
      b(x,.17,.23,.080,.82,.10,main);
    }
    b(0,.87,-.17,.64,.10,.49,accent);
    b(0,.51,-.10,.48,.22,.38,0x7CB3B3,3);
    break;
  case 'pumpStation':
    b(0,0,0,.97,.14,.95,dark);
    b(-.23,.14,-.13,.47,.53,.62);
    c(.22,.14,-.09,.20,.20,.70,main,9);
    c(.22,.81,-.09,.20,.18,.16,accent,9);
    for (const x of [-.26,.20]) {
      b(x,.13,.26,.19,.16,.43,accent);
      b(x,.16,.425,.16,.31,.13,main,2);
    }
    break;
  case 'gantry':
    for (const x of [-.40,.40]) {
      for (const z of [-.28,.28]) b(x,0,z,.13,.91,.14);
      b(x,.12,0,.17,.11,.88,dark);
    }
    for (const z of [-.25,.25]) b(0,.86,z,1,.14,.19,accent);
    b(.15,.80,0,.20,.15,.57,dark);
    b(.16,.44,0,.032,.38,.040,accent);
    b(.16,.30,0,.19,.15,.30,main);
    break;
  case 'growRack':
    b(0,0,0,.95,.10,.94,dark);
    b(0,.10,-.24,.66,.83,.45,main,3);
    for (const y of [.10,.37,.64]) {
      b(0,y,0,.96,.063,.93,main);
      b(0,y+.047,.29,.87,.095,.30,0x426456);
      for (const x of [-.30,0,.30]) c(x,y+.13,.29,.10,.069,.105,accent,6);
    }
    for (const x of [-.43,.43]) b(x,.12,.35,.065,.83,.065,accent);
    b(0,.91,0,1,.078,.93,0x7CB3B3,3);
    break;
  case 'railPier':
    b(0,0,0,1,.090,.99,0x303A4D);
    b(0,.09,0,.69,.73,.73,main);
    b(0,.81,0,.94,.11,.94,main);
    b(0,.92,0,.94,.07,.92,accent,2);
    for (const x of [-.24,.24]) b(x,.16,.374,.065,.60,.025,0x6D909F);
    break;
  case 'railGuideway':
    b(0,.88,0,.87,.088,.998,main);
    b(0,.968,0,.92,.018,.998,blendColor(main,0x252937,.68));
    for (const x of [-.44,.44]) {
      b(x,.943,0,.116,.037,1,main);
      b(x,.977,0,.078,.021,1,accent);
    }
    for (const x of [-.25,.25]) b(x,.984,0,.051,.016,1,blendColor(main,accent,.73));
    for (const z of [-.35,-.11,.11,.35]) b(0,.985,z,.48,.009,.027,0x626A7E);
    break;
  case 'railTrain': {
    const floor = (RAIL_DECK + .045)/height;
    for (const z of [-.247,.247]) {
      b(0,floor,z,.90,.116,.476,0x3B4A63);
      b(0,floor+.10,z,.94,.104,.467,main,2);
      b(0,floor+.203,z,.84,.058,.422,accent,2);
      for (const side of [-1,1]) {
        for (const offset of [-.12,.04,.16]) b(side*.473,floor+.115,z+offset,.049,.075,.075,0x82ABB6,3);
        b(side*.466,floor+.066,z,.042,.018,.435,accent);
      }
    }
    b(0,floor+.033,0,.72,.112,.115,0x394159);
    for (const z of [-.481,.481]) {
      b(0,floor+.113,z,.65,.088,.022,0x87B9C4,3);
      for (const x of [-.29,.29]) b(x,floor+.064,z,.14,.024,.033,0xD1FBF0);
    }
    break;
  }
  case 'railStop':
    b(0,0,0,.95,.072,.95,0x343E57);
    for (const x of [-.33,.33]) for (const z of [-.38,.38]) b(x,.075,z,.105,.85,.088,main);
    b(0,.784,0,.96,.064,.98,accent);
    b(0,.944,0,.98,.054,1,main,2);
    b(.474,.962,0,.049,.035,.96,accent);
    b(-.397,.833,0,.055,.107,.70,0x78A4B2,3);
    for (let stair=0; stair<8; stair++) {
      b(.19,.057,-.42+stair*.091,.45,.094*(stair+1),.098,stair%2 ? 0x687382 : main);
    }
    break;
  case 'clinic':
    b(0,0,0,.99,.083,.96,0x38475A);
    b(0,.083,-.04,.94,.74,.86,main);
    b(0,.82,-.035,1,.095,.89,blendColor(main,accent,.29));
    b(-.23,.23,.398,.35,.40,.041,0x83B5BE,3);
    b(.223,.085,.399,.27,.54,.046,0x41495F,3);
    b(0,.642,.413,.92,.092,.125,accent,2);
    b(-.29,.747,.452,.061,.14,.038,0xF6BDED);
    b(-.29,.798,.452,.17,.042,.039,0xF6BDED);
    b(.25,.915,-.21,.36,.077,.35,0x8A9AA8);
    break;
  case 'cornerStore':
    b(0,0,0,.99,.06,.98,0x45425A);
    b(0,.06,-.052,.96,.72,.86,main);
    b(0,.77,-.061,1,.19,.87,blendColor(main,accent,.21));
    b(0,.688,.421,.96,.122,.16,accent,2);
    b(-.23,.193,.393,.39,.42,.047,0x8BAAB1,3);
    b(.27,.06,.385,.26,.56,.052,0x4A4F61);
    for (const y of [.25,.39]) {
      b(-.24,y,.42,.31,.026,.037,0xD3B58D);
      for (const x of [-.34,-.20,-.13]) b(x,y+.02,.425,.046,.061,.037,accent);
    }
    b(.15,.881,-.18,.35,.10,.37,main);
    break;
  case 'camel':
    b(0,.26,-.075,.76,.35,.70,main);
    for (const x of [-.27,.27]) {
      for (const z of [-.33,.14]) {
        b(x,0,z,.15,.32,.123,main);
        b(x,0,z+.025,.16,.054,.149,0x765743);
      }
    }
    c(0,.55,-.25,.35,.18,.18,accent,7);
    c(0,.56,.006,.31,.16,.19,main,7);
    b(0,.44,.26,.34,.43,.22,main);
    b(0,.78,.37,.43,.16,.23,accent);
    b(0,.65,-.12,.85,.056,.32,0xA64F3E);
    for (const x of [-.37,.37]) b(x,.42,-.08,.22,.24,.32,0x865B43);
    break;
  case 'desertBazaar':
    b(0,0,0,1,.15,1,0xC99F72);
    b(0,.15,-.22,.92,.55,.52,main);
    for (const x of [-.39,-.13,.13,.39]) {
      b(x,.15,.38,.065,.58,.065,wood);
      b(x,.31,.20,.21,.13,.35,wood);
    }
    for (const [i,x] of [-.41,-.25,-.09,.09,.25,.41].entries()) {
      b(x,.72,.21,.161,.095,.55,i%2 ? accent : 0xD18463);
    }
    b(0,.67,-.22,.96,.30,.51,main);
    b(0,.94,-.24,.97,.048,.53,0xEFD0A0);
    break;
  case 'adobeHouse':
    b(0,0,0,1,.09,.98,accent);
    b(.02,.09,-.037,.91,.60,.84,main);
    b(.02,.69,-.035,.94,.10,.87,main);
    for (const x of [-.36,-.13,.13,.37]) {
      b(x,.79,.37,.11,.09,.065,accent);
      b(x,.34,.388,.11,.14,.032,0x756353);
    }
    b(.07,.10,.393,.21,.25,.057,wood);
    b(.29,.68,-.22,.29,.27,.28,main);
    for (const x of [.22,.35]) b(x,.81,-.075,.046,.134,.030,0x817566);
    b(.29,.94,-.22,.34,.052,.34,accent);
    break;
  case 'mesa':
    c(0,0,0,.48,.42,.14,0x945949,7);
    c(0,.14,0,.42,.39,.22,main,7);
    c(0,.36,0,.39,.32,.08,accent,7);
    c(0,.44,0,.32,.30,.28,main,7);
    c(0,.72,0,.30,.21,.08,accent,7);
    c(0,.80,0,.21,.11,.18,main,7);
    break;
  case 'saltRack':
    for (const x of [-.42,.42]) for (const z of [-.38,.38]) b(x,0,z,.065,.62,.060,wood);
    b(0,.53,0,.97,.13,.93,main);
    for (const z of [-.33,-.11,.11,.33]) {
      b(0,.66,z,.85,.11,.17,0xEFE3D5);
      b(0,.77,z,.64,.18,.14,accent);
    }
    break;
  case 'saltMound':
    c(0,0,0,.49,.35,.22,main,9);
    c(0,.22,0,.35,.17,.32,0xF0E2D9,9);
    c(0,.54,0,.17,.05,.41,0xF7EDE1,7);
    for (const x of [-.33,.31]) c(x,0,.08,.136,.028,.38,accent,6);
    break;
  case 'rockTemple':
    b(0,0,0,1,.09,1,0x945A4C);
    b(0,.09,-.044,.91,.10,.88,accent);
    b(0,.19,-.137,.92,.56,.65,main);
    b(-.323,.19,.164,.31,.71,.58,main);
    b(.333,.19,.126,.30,.65,.60,main);
    b(-.24,.87,-.069,.38,.105,.49,main);
    b(.17,.75,-.16,.45,.10,.47,0xBA6852);
    b(0,.19,.19,.303,.385,.020,0x553D3C);
    for (const x of [-.175,.175]) {
      b(x,.18,.366,.071,.49,.13,accent);
      b(x,.63,.366,.105,.070,.16,0xE5AB78);
    }
    b(0,.65,.357,.48,.082,.178,accent);
    for (const y of [.35,.54]) {
      b(-.328,y,.457,.265,.036,.027,0xCF885F);
      b(.338,y,.439,.259,.036,.026,0xCF885F);
    }
    for (let stair=0; stair<3; stair++) {
      b(0,.061+stair*.042,.47-stair*.078,.385,.048,.066,0xE7B17B);
    }
    break;
  case 'aqueduct':
    for (const x of [-.43,-.15,.15,.43]) {
      b(x,0,0,.105,.82,.80,main);
      b(x,0,0,.137,.106,.89,accent);
      b(x,.62,0,.163,.13,.86,main);
    }
    b(0,.78,0,.98,.106,.84,main);
    b(0,.886,0,.98,.052,.87,0x78A99D);
    for (const z of [-.36,.36]) b(0,.925,z,1,.075,.13,accent);
    break;
  case 'fossil': {
    const bone = 0xE9D4AF;
    b(0,0,0,1,.105,1,main);
    b(0,.62,-.03,.13,.14,.86,bone);
    for (const z of [-.34,-.20,-.06,.08,.22]) {
      for (const x of [-.28,.28]) {
        b(x,.19,z,.049,.39,.044,bone);
        b(x*.72,.54,z,.21,.085,.05,bone);
      }
    }
    b(0,.44,.369,.40,.26,.238,bone);
    b(0,.31,.414,.37,.065,.167,0xC6AD91);
    for (const x of [-.11,0,.11]) b(x,.36,.478,.048,.10,.035,0xF5DFBB);
    b(0,.57,.18,.093,.17,.15,accent);
    break;
  }
  case 'desertBridge':
    for (const z of [-.415,.415]) b(0,0,z,.91,.67,.17,main);
    for (const z of [-.28,-.15,0,.15,.28]) {
      b(0,.32+(1-Math.abs(z)*3)*.24,z,.83,.28,.153,main);
    }
    b(0,DESERT_BRIDGE_DECK-.105,0,1,.105,1,accent);
    for (const x of [-.435,.435]) {
      b(x,DESERT_BRIDGE_DECK,0,.13,.115,.997,main);
      for (const z of [-.45,-.207,0,.207,.45]) b(x,.925,z,.131,.072,.034,accent);
    }
    for (const z of [-.29,-.15,0,.15,.29]) b(0,DESERT_BRIDGE_DECK,z,.69,.016,.012,0xC49265);
    break;
  case 'fruitTree':
    c(0,0,0,.13,.073,.69,0x896849,6);
    c(0,.42,0,.34,.43,.31,main,9);
    c(0,.73,0,.43,.17,.27,main,9);
    for (const [x,z] of [[-.32,.18],[.18,.33],[.36,-.09],[-.16,-.36]]) c(x,.58,z,.073,.05,.105,accent,5);
    break;
  case 'farmStand':
    for (const x of [-.41,.41]) for (const z of [-.37,.37]) b(x,0,z,.06,.78,.065,wood);
    b(0,.31,0,.92,.14,.78,main);
    for (const [i,x] of [-.4,-.2,0,.2,.4].entries()) b(x,.75,0,.20,.099,1,i%2 ? accent : 0xF5DAB7);
    for (const x of [-.3,0,.3]) b(x,.454,.19,.193,.11,.27,x ? accent : 0x7E965D);
    break;
  case 'farmhouse':
    b(0,0,0,1,.07,.98,0xBAA081);
    b(-.07,.07,-.09,.83,.65,.74,0xE2C7A5);
    g.gableRoof(-.07*width,.72*height,-.09*length,.92*width,.25*height,.79*length,main);
    b(.255,.68,-.27,.15,.32,.15,0x997566);
    b(0,.41,.374,.90,.077,.235,main);
    for (const x of [-.36,.36]) {
      b(x,.05,.42,.055,.38,.067,accent);
      b(x*.68,.49,.286,.135,.12,.037,0x6A8B8E,3);
    }
    b(0,.07,.287,.185,.29,.038,wood);
    break;
  case 'chicken':
    for (const x of [-.15,.15]) b(x,0,0,.055,.25,.093,0x9A6A42);
    c(0,.21,-.07,.46,.41,.43,0xDAD3BA,7);
    c(0,.55,.20,.26,.18,.32,0xEADCC7,7);
    b(0,.67,.29,.23,.085,.23,0xD19C52);
    b(0,.86,.17,.11,.13,.25,0xA95649);
    b(0,.38,-.35,.38,.28,.23,main);
    break;
  case 'cow':
    b(0,.32,-.08,.75,.45,.72,0xE3D5BC);
    for (const x of [-.265,.265]) for (const z of [-.34,.15]) b(x,0,z,.17,.36,.12,0x66594E);
    b(-.37,.44,-.13,.035,.25,.35,0x746354);
    b(.371,.45,.03,.035,.27,.31,0x65564C);
    b(.17,.764,-.19,.31,.016,.38,0x716050);
    b(0,.57,.323,.47,.32,.242,0xDDCCB3);
    b(0,.556,.447,.38,.16,.099,0xAE887B);
    for (const x of [-.25,.25]) b(x,.84,.27,.16,.12,.12,accent);
    break;
  case 'dairyBarn':
    b(0,0,0,1,.08,1,0xB1A28B);
    b(0,.08,0,.92,.61,.88,main);
    roof(.68,1,.31,1,0x907260);
    b(0,.08,.448,.45,.45,.043,0x695B50);
    for (const x of [-.34,.34]) b(x,.31,.447,.14,.17,.048,accent,3);
    b(0,.68,-.05,.18,.205,.79,accent);
    break;
  case 'packingShed':
    b(0,0,0,1,.11,.98,0xAC9881);
    b(0,.11,-.11,.92,.64,.75,main);
    roof(.72,1,.28,.94,accent);
    for (const x of [-.29,.29]) {
      b(x,.12,.264,.33,.38,.055,0x5B5D57);
      b(x,.48,.37,.40,.077,.25,accent);
    }
    break;
  case 'coldStore':
    b(0,0,0,.98,.11,.98,0xA59685);
    b(0,.11,-.017,.97,.67,.94,0xD5DACD);
    b(0,.77,-.014,1,.084,.97,main);
    for (const x of [-.26,.26]) {
      b(x,.11,.46,.37,.43,.046,main);
      b(x,.565,.46,.42,.089,.041,accent);
      b(x,.853,-.17,.31,.128,.38,main);
    }
    break;
  case 'millComplex':
    b(0,0,0,1,.08,1,0xAA9481);
    b(-.22,.08,.021,.55,.55,.87,main);
    g.gableRoof(-.22*width,.63*height,.021*length,.55*width,.18*height,.89*length,0xB76858);
    b(-.21,.08,.458,.27,.27,.039,0x6F6356);
    b(.257,.08,-.235,.38,.79,.43,0xD2C6AA);
    b(.257,.87,-.235,.45,.08,.49,0xAD6555);
    b(.257,.95,-.232,.35,.05,.34,accent);
    c(.20,.08,.27,.151,.146,.45,0xBEC0B0,10);
    c(.20,.53,.27,.146,.071,.107,main,10);
    c(.37,.08,.28,.112,.112,.37,0xD2C7AB,10);
    c(.37,.45,.28,.11,.048,.08,main,10);
    b(.246,.58,-.009,.35,.14,.026,0x749398,3);
    break;
  case 'hive':
    for (const x of [-.34,.34]) b(x,0,0,.1,.22,.64,wood);
    for (const y of [.22,.44,.66]) {
      b(0,y,0,.91,.20,.90,accent);
      b(0,y+.12,.447,.28,.048,.03,0xBE985E);
    }
    b(0,.86,0,1,.12,.98,main);
    break;
  case 'fish': {
    const head = [0,.5,.49], tail = [0,.48,-.31];
    const body = [[0,.88,.04],[.49,.48,.04],[0,.12,.04],[-.49,.48,.04]];
    for (let i=0; i<body.length; i++) {
      const edge = body[(i+1)%body.length];
      const color = i === 1 || i === 2 ? accent : main;
      sheet([head,body[i],edge],color);
      sheet([tail,edge,body[i]],color);
    }
    sheet([tail,[0,.88,-.5],[0,.14,-.5]],accent);
    sheet([[0,.82,.16],[0,1,-.06],[0,.69,-.25]],accent);
    for (const x of [-.2,.2]) b(x,.54,.28,.083,.10,.04,dark);
    break;
  }
  case 'fishPen':
    b(0,0,0,.91,.19,.88,0x73A6A3);
    for (const side of [-1,1]) {
      b(side*.44,.13,0,.102,.44,.98,wood);
      b(0,.13,side*.44,.95,.44,.102,main);
      for (const x of [-.43,0,.43]) b(x,.12,side*.43,.077,.85,.078,accent);
    }
    break;
  case 'farmBridge':
    for (const z of [-.36,.36]) b(0,0,z,.86,.43,.145,main);
    b(0,.39,0,.99,.23,.99,main);
    for (const z of [-.43,-.27,-.12,.03,.18,.34,.47]) b(0,.62,z,.93,.087,.104,accent);
    for (const x of [-.43,.43]) {
      b(x,.864,0,.086,.10,.95,main);
      for (const z of [-.45,-.14,.14,.45]) b(x,.65,z,.105,.32,.047,main);
    }
    break;
  case 'pony':
    b(0,.33,-.08,.72,.37,.69,main);
    for (const x of [-.26,.26]) for (const z of [-.32,.15]) {
      b(x,0,z,.14,.38,.13,0x83624E);
      b(x,0,z+.029,.15,.036,.15,0x685746);
    }
    b(0,.59,.261,.32,.34,.19,main);
    b(0,.79,.35,.31,.18,.24,accent);
    for (const x of [-.095,.095]) b(x,.945,.245,.061,.055,.082,main);
    b(0,.59,-.442,.16,.17,.105,wood);
    b(0,.69,-.102,.78,.055,.31,0xB8795E);
    break;
  case 'pastureArena':
    b(0,0,0,1,.08,.98,0xB29664);
    b(0,.08,.02,.60,.044,.72,0x85A969);
    for (const x of [-.355,.355]) {
      b(x,.12,0,.044,.13,.86,accent);
      for (const z of [-.39,-.16,.16,.39]) b(x,.08,z,.063,.22,.062,wood);
    }
    b(0,.10,-.36,.80,.235,.25,main);
    for (const z of [-.429,-.35,-.27]) b(0,.324,z,.77,.077,.067,accent);
    for (const x of [-.38,.38]) {
      b(x,.08,-.36,.091,.70,.088,wood);
      b(x,.08,.39,.112,.40,.092,main);
    }
    b(0,.78,-.34,.92,.14,.285,main);
    b(0,.40,.39,.84,.058,.078,accent);
    b(.35,.86,-.345,.10,.14,.10,accent);
    break;
  case 'canopyTower':
    for (const x of [-.27,.27]) for (const z of [-.27,.27]) {
      b(x,0,z,.085,.76,.085,wood);
      b(x,.37,z,.18,.075,.18,accent);
    }
    c(0,0,0,.15,.087,.68,0x765747,7);
    b(0,.39,0,.78,.047,.78,main);
    b(0,.66,0,1,.058,.97,wood);
    b(0,.715,-.07,.61,.17,.65,accent);
    g.gableRoof(0,.875*height,-.057*length,.68*width,.12*height,.72*length,0x625C48);
    for (const x of [-.275,.0,.275]) b(x,.777,.266,.135,.059,.031,0x809E91,3);
    for (const z of [-.44,.44]) b(0,.718,z,.93,.071,.052,main);
    for (const [x,z] of [[-.37,-.27],[.34,.22]]) {
      c(x,.40,z,.123,.223,.11,0x628062,7);
      c(x,.505,z,.223,.077,.14,0x779675,7);
    }
    break;
  case 'harborDrydock':
    for (const x of [-.37,.37]) {
      b(x,0,0,.26,.14,.98,wood);
      b(x,.14,-.18,.22,.22,.59,main);
      for (const z of [-.34,.04,.38]) b(x,.12,z,.113,.48,.095,accent);
    }
    b(0,.15,-.361,.68,.21,.223,main);
    b(0,.569,.011,.91,.102,.15,accent);
    b(-.31,.67,.01,.19,.22,.24,main);
    b(.29,.33,.01,.042,.27,.065,0xBB9D77);
    b(.29,.294,.01,.147,.075,.18,accent);
    b(0,.08,.18,.43,.117,.62,0x845E4C);
    b(0,.197,.18,.48,.058,.64,0xAE8E69);
    b(0,.25,.116,.036,.70,.052,wood);
    b(0,.67,.119,.31,.22,.047,0xE9D3AD);
    break;
  case 'poleGauge':
    b(0,0,0,.86,.11,.89,main);
    b(-.12,.1,0,.142,.81,.19,main);
    b(.063,.76,0,.69,.15,.43,accent);
    b(.302,.91,0,.10,.085,.25,main);
    b(.17,.42,.073,.27,.205,.081,0x84A8AA,3);
    break;
  case 'auroraStation':
    b(0,0,0,1,.12,1,0xA9BDD0);
    b(0,.12,-.08,.71,.48,.71,main);
    b(0,.17,.281,.61,.26,.32,0x83A3BE,3);
    c(-.035,.60,-.09,.37,.38,.109,0xC4D7E9,12);
    c(-.035,.709,-.09,.38,.27,.18,0x89AAC2,12);
    c(-.035,.889,-.09,.27,.071,.091,accent,12);
    for (const x of [-.28,.27]) {
      b(x,.465,.28,.16,.074,.08,accent,3);
      b(x,.145,.452,.055,.24,.049,0xD8DDD7);
    }
    b(.39,.12,-.29,.16,.63,.16,0x778FA8);
    b(.39,.73,-.29,.21,.18,.20,accent);
    break;
  case 'thermalPlant':
    b(0,0,0,.993,.09,.999,0x574B4C);
    b(-.17,.09,-.024,.60,.34,.86,main);
    g.gableRoof(-.17*width,.43*height,-.024*length,.64*width,.20*height,.90*length,0x897064);
    b(-.17,.119,.409,.29,.227,.043,0x57484B);
    for (const [z,size,h] of [[-.22,.19,.75],[.244,.152,.61]]) {
      c(.283,.091,z,size,size*.76,h,0x766163,10);
      c(.283,.095+h,z,size*.78,size*.88,.068,accent,10);
      b(.26,.35,z,.44,.057,.11,accent);
    }
    c(-.367,.39,-.277,.09,.078,.53,0x64545B,7);
    c(-.367,.92,-.277,.09,.09,.059,0xE89B75,7);
    b(-.186,.365,.407,.42,.028,.067,accent);
    break;
  case 'orbitalDome':
    b(0,0,0,1,.10,.99,0x7B919A);
    for (const x of [-.375,.375]) {
      b(x,.10,.07,.23,.34,.69,0xC6D8D2);
      b(x,.42,.07,.24,.162,.71,main,3);
      b(x,.555,.07,.24,.031,.73,accent);
      b(x,.264,.42,.19,.095,.035,0x7CB3B5,3);
    }
    c(0,.10,-.064,.368,.38,.19,main,14);
    c(0,.29,-.064,.38,.372,.32,0x7DB6AD,14);
    c(0,.61,-.064,.372,.273,.23,main,14);
    c(0,.84,-.064,.273,.071,.15,accent,14);
    b(0,.10,.339,.31,.29,.278,0xAFD4C4,3);
    b(0,.375,.354,.33,.030,.287,accent);
    break;
  case 'mosaicWall':
    b(0,0,0,.99,.13,.96,0xA6917C);
    b(0,.13,0,.91,.72,.80,main);
    b(0,.84,0,.96,.10,.91,accent);
    for (const [i,x] of [-.36,-.24,-.12,0,.12,.24,.36].entries()) {
      for (const y of [.32,.46,.60]) {
        b(x,y,.41,.107,.086,.037,i%2 ? accent : 0x82A19A);
      }
    }
    break;
  case 'amphitheater': {
    b(0,0,0,.99,.10,.98,0xA38E78);
    b(0,.10,.23,.89,.163,.49,main);
    b(0,.263,.32,.83,.105,.25,accent);
    for (const x of [-.34,0,.34]) {
      b(x,.26,.424,.085,.61,.081,main);
      b(x,.83,.424,.113,.102,.102,accent);
    }
    b(0,.918,.42,.83,.071,.103,main);
    // Stepped seating follows an open semicircle around the stage.
    for (const [tier,r] of [.22,.31,.40,.47].entries()) {
      const y = (.12 + .103*tier) * height;
      for (let i=0; i<12; i++) {
        const a = Math.PI*i/12, d = Math.PI*(i+1)/12;
        const x = Math.cos(a), z = -Math.sin(a), nx = Math.cos(d), nz = -Math.sin(d);
        const inner = r-.093;
        g.face([inner*x*width,y,z*inner*length, r*x*width,y,z*r*length,
          r*nx*width,y,r*nz*length, inner*nx*width,y,inner*nz*length],tier%2 ? main : accent);
        g.face([inner*nx*width,y,inner*nz*length,inner*x*width,y,inner*z*length,
          inner*x*width,y-.10*height,inner*z*length,inner*nx*width,y-.10*height,inner*nz*length],main);
      }
    }
    b(0,.1,.021,.28,.071,.33,0xBEA485);
    break;
  }
  case 'windGate':
    b(0,0,0,1,.08,.99,0xA59570);
    for (const x of [-.36,.36]) {
      b(x,.08,0,.185,.67,.57,main);
      b(x,.70,0,.215,.078,.64,accent);
      b(x,.12,.296,.09,.45,.031,0xAC8269);
    }
    b(0,.64,0,.88,.091,.23,0x976F51);
    for (const [i,x] of [-.33,0,.33].entries()) {
      b(x,.71,-.081,.038,.26,.07,wood);
      sheet([[x-.11,.77,.15],[x+.11,.77,.15],[x+.075,.99,-.03],[x-.035,.93,-.03]],
        i === 1 ? 0xE4A376 : accent);
    }
    break;
  case 'canopyLibrary':
    b(0,0,0,.95,.08,.98,0x69745B);
    for (const x of [-.33,.33]) {
      for (const z of [-.39,.28]) c(x,.08,z,.082,.058,.68,0x765848,8);
      b(x,.12,-.09,.31,.33,.73,main);
    }
    b(0,.48,0,.98,.07,.87,accent);
    b(0,.55,-.01,.83,.22,.77,0x97B294,3);
    for (const x of [-.38,-.19,0,.19,.38]) b(x,.55,.389,.036,.22,.046,main);
    c(0,.77,-.01,.49,.465,.08,0x5E7F70,12);
    c(0,.85,-.01,.465,.115,.15,0x82A17B,12);
    b(0,.11,.23,.24,.13,.53,accent);
    break;
  case 'sunObelisk':
    b(0,0,0,1,.061,1,0xAC714D);
    b(0,.061,0,.87,.067,.87,0xD9A064);
    b(0,.128,0,.61,.073,.57,accent);
    c(0,.201,-.035,.235,.155,.582,main,4);
    c(0,.783,-.035,.157,.157,.057,0xC18D4F,4);
    c(0,.84,-.035,.161,.028,.159,accent,4);
    for (const x of [-.35,.35]) {
      b(x,.128,.23,.13,.29,.14,main);
      b(x,.411,.23,.14,.075,.15,accent);
    }
    b(0,.215,.142,.067,.49,.049,accent);
    break;
  case 'neonRing':
    b(0,0,0,1,.09,1,0x22263E);
    b(0,.09,0,.89,.087,.81,0x51527A,3);
    for (const x of [-.327,.327]) {
      b(x,.177,-.055,.182,.55,.54,main);
      b(x,.225,.222,.038,.49,.052,accent);
      b(x,.72,-.051,.22,.066,.56,0x55D9DC);
    }
    ring(.66,.24,.405,.33,.054,accent);
    ring(.66,.285,.31,.255,.022,0xF5B6E1);
    b(0,.45,-.15,.18,.235,.29,0x72C9DB,3);
    b(0,.175,.383,.35,.058,.073,0xEA96D0);
    break;
  case 'compassBeacon':
    c(0,0,0,.49,.49,.091,0xA88A68,12);
    c(0,.091,0,.29,.214,.205,main,10);
    c(0,.296,0,.214,.204,.095,0xF0E1C1,10);
    c(0,.391,0,.204,.185,.192,main,10);
    c(0,.583,0,.185,.18,.104,0xF0E1C1,10);
    c(0,.687,0,.275,.275,.041,0x526F70,12);
    c(0,.728,0,.175,.175,.115,0xE9C783,10);
    c(0,.843,0,.249,.063,.142,0x4F7A7B,10);
    for (const x of [-.37,.37]) b(x,.094,0,.17,.048,.10,accent);
    b(0,.093,.395,.10,.049,.17,accent);
    b(0,.12,.265,.152,.19,.042,0x634F48);
    break;
  case 'glacierSpire':
    b(0,0,0,.99,.089,.98,0x749CB1);
    b(0,.089,-.008,.89,.19,.88,0x9FC7D9,3);
    c(-.08,.279,-.04,.35,.23,.408,main,6);
    c(-.08,.687,-.04,.23,.018,.308,accent,6);
    c(.27,.184,.14,.17,.12,.34,0xAFD7E5,5);
    c(.27,.524,.14,.12,.019,.201,accent,5);
    c(-.35,.184,.24,.13,.085,.23,0x80B8D4,5);
    c(-.35,.414,.24,.085,.015,.112,accent,5);
    b(0,.10,.445,.20,.165,.05,0x537C95,3);
    break;
  case 'calderaForge':
    c(0,0,0,.49,.47,.12,0x6D5250,10);
    b(0,.119,0,.93,.16,.93,main);
    c(0,.28,0,.42,.34,.245,main,10);
    c(0,.525,0,.35,.30,.09,accent,10);
    c(0,.615,0,.30,.243,.213,0x4F4046,10);
    c(0,.828,0,.27,.28,.073,accent,10);
    c(0,.901,0,.242,.233,.052,0x403740,10);
    for (const [x,z] of [[-.34,-.27],[.34,-.27],[-.34,.27],[.34,.27]]) {
      b(x,.18,z,.13,.441,.13,0x73605E);
      b(x,.616,z,.15,.075,.15,main);
    }
    b(0,.122,.47,.31,.119,.049,accent);
    break;
  case 'harvestMill': {
    b(0,0,0,.98,.07,.98,0xA48A62);
    c(0,.07,.03,.31,.237,.604,main,10);
    c(0,.674,.03,.272,.049,.303,0x864F44,10);
    b(0,.09,.357,.16,.225,.057,wood);
    b(0,.55,.35,.22,.074,.191,0x755648);
    for (let i=0; i<4; i++) {
      const a = i*Math.PI/2+.52;
      const point = (reach: number, edge: number) =>
        [Math.cos(a)*reach-Math.sin(a)*edge,.59+(Math.sin(a)*reach+Math.cos(a)*edge)*.83,.435];
      sheet([point(.035,-.024),point(.452,-.038),point(.433,.118),point(.09,.052)],i%2 ? accent : 0xE48866);
    }
    break;
  }
  case 'deepSpaceDish':
    b(0,0,0,1,.076,.99,0x6D7A91);
    for (const x of [-.345,.345]) {
      b(x,.076,.126,.194,.22,.63,main,3);
      b(x,.296,.126,.204,.051,.65,accent);
    }
    c(0,.076,-.075,.17,.108,.40,main,10);
    for (let i=0; i<16; i++) {
      const a = i*Math.PI/8, end = (i+1)*Math.PI/8;
      const point = (angle: number, radius: number) => {
        const near = Math.sin(angle)*radius;
        return [Math.cos(angle)*radius,.49+radius*radius*1.14-near*.45,-.074+near*.79];
      };
      sheet([point(a,.18),point(a,.32),point(end,.32),point(end,.18)],0x899EBA);
      sheet([point(a,.32),point(a,.469),point(end,.469),point(end,.32)],accent);
    }
    c(0,.47,-.075,.16,.12,.11,0x8299AC,10);
    b(0,.54,-.074,.084,.34,.079,main);
    b(0,.87,-.074,.153,.12,.141,0xF5DC97);
    break;
  case 'tripleArch':
    b(0,0,0,1,.11,.98,0xA18E78);
    for (const x of [-.435,-.149,.149,.435]) {
      b(x,.11,0,.123,.57,.70,main);
      b(x,.11,0,.144,.055,.75,accent);
      b(x,.651,0,.145,.059,.74,accent);
    }
    for (const x of [-.294,0,.294]) {
      const top = x === 0 ? .87 : .716;
      b(x,.622,0,.16,.112,.56,main);
      b(x,top-.075,0,.295,.077,.73,main);
      b(x,top,0,.311,.057,.78,accent);
      b(x,top-.063,.373,.096,.045,.035,0x77918A);
    }
    for (const x of [-.125,.125]) b(x,.695,0,.076,.115,.68,main);
    b(0,.926,0,.17,.071,.45,main);
    break;
  case 'grainTruck':
    b(0,.17,0,.79,.22,.95,0x536061);
    for (const x of [-.39,.39]) for (const z of [-.31,.31]) {
      b(x,0,z,.19,.31,.244,0x4F534B);
      b(x,.093,z,.20,.113,.108,0x8E9180);
    }
    b(0,.33,.25,.97,.55,.46,main,2);
    b(0,.61,.484,.72,.162,.031,0x7C9FA6,3);
    b(0,.879,.235,.92,.076,.43,accent);
    b(0,.37,-.241,.95,.205,.495,main);
    for (const x of [-.425,.425]) {
      b(x,.507,-.23,.097,.172,.51,accent);
      b(x,.618,-.23,.08,.047,.49,main);
    }
    b(0,.56,-.245,.72,.21,.42,0xCBA975);
    for (const z of [-.37,-.229,-.085]) b(0,.731,z,.66,.093,.115,0xF3D1A0);
    b(0,.234,.483,.89,.074,.032,0xDDD3B7);
    break;
  case 'loadingRamp': {
    const x = width*.49, z = length*.48, y = height*.89;
    g.face([-x,.04*height,z,x,.04*height,z,x,y,-z,-x,y,-z],main);
    g.face([-x,0,z,-x,.04*height,z,-x,y,-z,-x,0,-z],0x6D7776);
    g.face([x,0,-z,x,y,-z,x,.04*height,z,x,0,z],0x6D7776);
    b(0,0,-.461,.97,.89,.051,main);
    for (const side of [-1,1]) b(side*.443,.025,.405,.08,.045,.12,accent);
    break;
  }
  case 'feedStack':
    b(0,0,0,.99,.111,.96,wood);
    for (const x of [-.24,.24]) for (const z of [-.22,.22]) {
      b(x,.11,z,.44,.34,.411,main);
      b(x,.43,z,.41,.184,.385,accent);
    }
    b(0,.59,-.17,.78,.26,.39,main);
    b(0,.833,-.17,.71,.107,.36,accent);
    b(-.20,.925,-.169,.098,.063,.301,0xEFD1A4);
    break;
  case 'deliveryRover':
    for (const x of [-.39,.39]) for (const z of [-.32,.31]) {
      b(x,0,z,.21,.28,.27,dark);
      b(x,.076,z,.22,.126,.129,main);
    }
    b(0,.14,0,.78,.23,.94,dark);
    b(0,.34,-.07,.78,.37,.74,main,2);
    b(0,.71,-.07,.82,.10,.78,accent);
    b(0,.377,.38,.73,.19,.22,main,2);
    for (const x of [-.24,.24]) b(x,.43,.487,.18,.07,.024,0xDBF5ED,3);
    b(.245,.81,-.28,.047,.115,.054,dark);
    b(.245,.925,-.28,.081,.067,.075,accent);
    break;
  case 'salvageTug':
    b(0,0,-.03,.72,.21,.79,dark);
    b(0,.11,-.045,.97,.20,.80,main);
    b(0,.115,.398,.63,.19,.19,main);
    b(0,.277,-.032,.88,.072,.87,accent);
    b(0,.34,.16,.64,.47,.43,main);
    b(0,.84,.16,.77,.074,.49,accent);
    b(0,.60,.378,.53,.18,.034,0x84A8AA,3);
    for (const x of [-.326,.326]) b(x,.60,.16,.04,.18,.28,0x84A8AA,3);
    c(.29,.336,-.16,.086,.072,.56,dark);
    b(0,.35,-.30,.51,.15,.24,wood);
    break;
  case 'curlingStone':
    c(0,0,0,.29,.441,.22,0x737F8B,12);
    c(0,.22,0,.441,.326,.34,0xB2B9BC,12);
    c(0,.56,0,.326,.265,.116,accent,12);
    for (const x of [-.106,.106]) b(x,.67,0,.067,.24,.102,accent);
    b(0,.89,0,.315,.095,.118,accent);
    break;
  case 'snowSled':
    for (const x of [-.36,.36]) {
      b(x,.024,-.061,.108,.075,.83,dark);
      b(x,.08,.396,.108,.16,.151,dark);
      for (const z of [-.28,.23]) b(x,.1,z,.075,.23,.08,accent);
    }
    b(0,.307,-.057,.85,.13,.8,main);
    for (const x of [-.28,0,.28]) b(x,.436,-.057,.225,.074,.78,accent);
    b(0,.51,-.33,.79,.32,.13,main);
    b(0,.83,-.33,.86,.095,.14,accent);
    break;
  case 'mechanismPad': {
    const radius = width*.5;
    g.disk(0,.028,0,radius,main,24);
    g.disk(0,.030,0,radius*.91,accent,24);
    g.disk(0,.032,0,radius*.76,main,24);
    for (const side of [-1,1]) {
      g.plane(side*.28,.034,0,.10,.56,accent);
      g.plane(0,.035,side*.28,.56,.10,accent);
    }
    g.disk(0,.036,0,.13,accent,8);
    break;
  }
  case 'mechanismKey':
    c(0,0,0,.49,.44,.15,main,8);
    c(0,.15,0,.44,.32,.45,main,8);
    c(0,.60,0,.35,.35,.10,accent,8);
    for (const side of [-1,1]) b(side*.21,.70,0,.13,.21,.17,accent);
    b(0,.91,0,.55,.08,.19,accent);
    g.disk(0,.027,0,width*.78,accent,16);
    break;
  case 'mechanismSlab':
    b(0,0,0,.96,.93,.97,main);
    b(0,.92,0,1,.08,1,accent);
    for (const y of [.24,.49,.74]) b(0,y,.491,.84,.045,.018,accent);
    break;
  case 'mechanismPool':
    g.disk(0,.065,0,width*.50,accent,28);
    g.disk(0,.069,0,width*.448,main,28);
    for (const z of [-.98,.25,.97]) g.plane(.22,.072,z,1.93,.06,accent);
    break;
  }
  return g.data;
}
