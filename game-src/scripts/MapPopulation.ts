import { createSpawns } from './City';
import { mapInteractions } from './MapInteractions';
import { THEMES, themeSpawns } from './ThemeMaps';
import type { ThemeMap } from './ThemeMaps';
import { World } from './World';
import type { Scenery, SceneryShape, Spawn } from './World';

type Lane = readonly [fromX: number, fromZ: number, toX: number, toZ: number];
type PatrolPlan = {
  label: string; shape: SceneryShape; speed: number; main: number; accent: number; vehicle?: boolean;
  size: readonly [diameter: number, mass: number, width: number, length: number, height: number];
  lanes: readonly Lane[];
};

const TOWN_LANES: readonly Lane[] = [
  [-1.4,-3,-1.4,6],[13,-1.4,22,-1.4],[-49,-1.4,-40,-1.4],
  [1.4,-61,1.4,-52],[-65,1.4,-56,1.4],[41,1.4,50,1.4],
];

// Coordinates are in the same layout space as the roads and water tiles.
const PATROLS: Record<ThemeMap['id'], PatrolPlan> = {
  grassland: {
    label:'草原野马', shape:'pony', speed:1.9, main:0xAF7950, accent:0xE6BD9A, size:[2.65,6,1,1.8,1.55],
    lanes:[[-1.5,12.7,7.1,15.3],[20.7,15.8,29.6,14.5],[-41.9,-48.8,-39.3,-40.2],
      [36.8,14.9,45.7,13.6],[-41.7,34.4,-44.3,43],[79.7,25,87.8,28.9]],
  },
  forest: {
    label:'林溪鱼', shape:'fish', speed:1.7, main:0xE9BD66, accent:0xFCDEAA, size:[1.5,2,.63,1.35,.47],
    lanes:[[-33,-58,-23,-58],[-32,-54,-24,-54],[-62,-28,-51,-28],
      [-61,-24,-52,-24],[-62,-2,-51,-2],[-61,3,-52,3]],
  },
  desert: {
    label:'驮货骆驼', shape:'camel', speed:1.25, main:0xBD8A5D, accent:0xE5BC81, size:[3.8,12,1.2,2.4,2.1],
    lanes:[[-26.9,24,-20.5,17.6],[13.9,6.4,12.1,-2.4],[-56.1,-42.1,-55.7,-33.1],
      [83.7,-50.1,88.1,-58],[-73,11.7,-69.4,19.9],[51,52.6,46.9,44.6]],
  },
  cyberpunk: {
    label:'街道悬浮出租车', shape:'hover', speed:2.6, main:0xECAC4F, accent:0x80F5E0, vehicle:true,
    size:[3.6,14,1.45,2.3,1.15],
    lanes:[[12.5,-7,12.5,2],[14,13,14,22],[-42,-49,-42,-40],
      [49,-40.5,58,-40.5],[-63,44,-54,44],[53,42.5,62,42.5]],
  },
  pirate: {
    label:'珊瑚礁鱼', shape:'fish', speed:1.8, main:0xF29A66, accent:0xF7E6AF, size:[1.5,2,.65,1.42,.48],
    lanes:[[-33,-30,-23,-30],[-32,-25,-24,-25],[23,-30,33,-30],
      [23,-25,33,-25],[23,26,33,26],[23,30,33,30]],
  },
  snow: {
    label:'雪地运货橇', shape:'snowSled', speed:1.9, main:0x8E6955, accent:0xED9A67, vehicle:true,
    size:[2.5,6,1.2,2.05,1.1],
    lanes:[[-11.6,.9,-14.2,-7.7],[-33,13.1,-24.1,11.7],[-16.5,-39.8,-12.7,-48],
      [9.3,-73,15.5,-79.5],[-61.7,13.3,-52.8,14.7],[-5.8,-57.1,.4,-63.6]],
  },
  volcano: {
    label:'地热巡检车', shape:'tractor', speed:1.7, main:0x826F53, accent:0xF5B460, vehicle:true,
    size:[3.75,11,1.45,2.5,1.6],
    lanes:[[7.6,13.2,16.5,14.5],[26.5,15.7,33.9,20.8],[-50.9,-9.2,-42,-7.8],
      [40.6,-54.9,47.6,-60.5],[-77.6,-10.5,-68.7,-8.9],[60.3,37.4,68.8,34.4]],
  },
  farm: {
    label:'散养母鸡', shape:'chicken', speed:1.05, main:0xA97650, accent:0xEAC37D, size:[1.2,2,.56,.72,.7],
    lanes:[[-37.5,13.4,-28.6,12.3],[37,13.3,45.7,15.5],[40.5,-48,40.5,-39],
      [42,-64,42,-55],[-35.2,50.5,-27.7,45.5],[41.2,40.2,43.9,48.8]],
  },
  space: {
    label:'基地巡检月球车', shape:'deliveryRover', speed:1.65, main:0x9CA6B1, accent:0x7CE2D8, vehicle:true,
    size:[2.95,8,1.45,2,1.3],
    lanes:[[-13.5,-1,-13.5,8],[7,12.5,16,12.5],[-46,-16.5,-37,-16.5],
      [42,-51,42,-42],[-65,12.5,-56,12.5],[58,41.5,67,41.5]],
  },
  ruins: {
    label:'遗址运货手车', shape:'wagon', speed:1.2, main:0x986D52, accent:0xC4AD82, vehicle:true,
    size:[2.9,7,1.08,1.7,1.28],
    lanes:[[-21,12.5,-12,12.5],[25,30.5,34,30.5],[-83,-14,-74,-14],
      [42,-59.5,51,-59.5],[-65,12.5,-56,12.5],[42.5,45,42.5,54]],
  },
};

function patrolsFor(themeId?: ThemeMap['id']): Spawn[] {
  const plan = themeId ? PATROLS[themeId] : undefined;
  let scenery: Scenery | undefined;
  if (plan) {
    const [diameter,mass,width,length,height] = plan.size;
    scenery = { id:`patrol-${themeId}`, label:plan.label, shape:plan.shape, main:plan.main, accent:plan.accent,
      vehicle:plan.vehicle, duration:.38, diameter, mass, width, length, height };
  }
  const lanes = plan?.lanes ?? TOWN_LANES;
  return lanes.map(([x,z,toX,toZ], i) => {
    const yaw = Math.atan2(toX-x,toZ-z);
    const route = { x, z, yaw, length: Math.hypot(toX-x,toZ-z), speed: plan?.speed ?? 2.1, offset: .8+i*2.35 };
    return scenery ? { kind:'scenery', scenery, x, z, yaw, color:0, route } :
      { kind:'car', x, z, yaw, color:i, route };
  });
}

export function createMapWorld(id: string) {
  const theme = THEMES.find(theme => theme.id === id);
  const authored = theme ? themeSpawns(theme) : createSpawns();
  const interactions = mapInteractions(id,authored);
  const patrols = patrolsFor(theme?.id);
  const mechanismSpawns = new Set(interactions.flatMap(({controls,stages,barriers}) =>
    [...controls,...stages.map(stage => stage.spawn),...(barriers ?? [])]));
  const original = new Set([...authored,...mechanismSpawns]);
  const edible = [...original].filter(spawn => !spawn.decorative).length;
  const targetCount = Math.round(edible*.7);
  const removeCount = edible + patrols.length - targetCount;
  const repeated = new Set(authored.filter(spawn => spawn.repeatedProp && !spawn.decorative && !mechanismSpawns.has(spawn)));
  if (removeCount > repeated.size) throw new Error(`Not enough repeated props to set target density on ${id}`);

  // Spread removals across the ordered lots, keeping the first instance of each prop in each lot.
  let removalQuota = 0;
  const retained = authored.filter(spawn => {
    if (!repeated.has(spawn)) return true;
    removalQuota += removeCount;
    if (removalQuota < repeated.size) return true;
    removalQuota -= repeated.size;
    return false;
  });
  const world = World.fromLayout([...retained,...patrols],theme?.milestones,interactions);
  return { theme, interactions, world };
}
