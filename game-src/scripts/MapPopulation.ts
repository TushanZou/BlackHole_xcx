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

const TOWN_WALKWAYS: readonly Lane[] = [
  [-5,7,-5,19],[5,7,5,19],[-55.5,-4,-40.5,-4],[45.5,-4,60.5,-4],
  [-29,-46.5,-29,-31.5],[31,-55,31,-43],[-31,34.5,-31,49.5],[41.5,31,56.5,31],
];

function fishLanes(ponds: readonly (readonly [x: number, z: number])[]): Lane[] {
  return ponds.flatMap(([x,z]) => [-3.6,-1.2,1.2,3.6].map(offset =>
    [x-5,z+offset,x+5,z+offset] as const));
}

// Coordinates are in the same layout space as the roads and water tiles.
const PATROLS: Record<ThemeMap['id'], PatrolPlan> = {
  grassland: {
    label:'草原野马', shape:'pony', speed:1.9, main:0xAF7950, accent:0xE6BD9A, size:[2.65,6,1,1.8,1.55],
    lanes:[[-1.5,12.7,7.1,15.3],[20.7,15.8,29.6,14.5],[-41.9,-48.8,-39.3,-40.2],
      [36.8,14.9,45.7,13.6],[-41.7,34.4,-44.3,43],[79.7,25,87.8,28.9],
      [-11.8,12.2,-3.2,14.8],[35.6,13.6,42.5,12.6],[-76.5,13.2,-67.5,12.7],[64.4,13.3,70.7,16.3],
      [-43,-43.8,-41.4,-38.5],[81.7,24.3,86.7,26.7],[-86.7,13.7,-79.7,13.3],[-71.7,8,-66.2,7.7],
      [-45.1,-59.1,-43.5,-53.8],[-52,-76.6,-50.4,-71.3],[-36.6,-4.3,-36.3,1.7],
      [35.6,16.6,41.5,15.7],[-61.4,13.5,-53.4,13.1],[81.9,28.3,87.3,30.9]],
  },
  forest: {
    label:'林溪鱼', shape:'fish', speed:1.7, main:0xE9BD66, accent:0xFCDEAA, size:[1.5,2,.63,1.35,.47],
    lanes:fishLanes([[-28,-56],[-56,-28],[-56,0],[0,-56],[-56,28]]),
  },
  desert: {
    label:'驮货骆驼', shape:'camel', speed:1.25, main:0xBD8A5D, accent:0xE5BC81, size:[3.8,12,1.2,2.4,2.1],
    lanes:[[-26.9,24,-20.5,17.6],[13.9,6.4,12.1,-2.4],[-56.1,-42.1,-55.7,-33.1],
      [83.7,-50.1,88.1,-58],[-73,11.7,-69.4,19.9],[51,52.6,46.9,44.6],
      [-17,11.4,-10.7,8.3],[13.4,-10.9,12,-17.8],[-63.6,-14.6,-68.3,-6.9],[44.4,46.5,41.9,41.6],
      [-67.8,-17.1,-70.7,-12.4],[27.4,-53.6,31,-57.7],[-71.4,11.5,-68.6,17.9],[83.6,-53.1,86.3,-57.9],
      [26.2,-85.4,33.2,-85.4],[-70.5,7.4,-68.3,12.4],[-88.6,-58.2,-83.1,-58],
      [-18.8,9.9,-13.4,7.2],[39.2,-0.1,43.9,-1],[-69,39.9,-64.4,41.3]],
  },
  cyberpunk: {
    label:'街道悬浮出租车', shape:'hover', speed:2.6, main:0xECAC4F, accent:0x80F5E0, vehicle:true,
    size:[3.6,14,1.45,2.3,1.15],
    lanes:[[12.5,-7,12.5,2],[14,13,14,22],[-42,-49,-42,-40],
      [49,-40.5,58,-40.5],[-63,44,-54,44],[53,42.5,62,42.5]],
  },
  pirate: {
    label:'珊瑚礁鱼', shape:'fish', speed:1.8, main:0xF29A66, accent:0xF7E6AF, size:[1.5,2,.65,1.42,.48],
    lanes:fishLanes([[-28,-28],[28,-28],[28,28],[-56,28],[28,56]]),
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
      [42,-64,42,-55],[-35.2,50.5,-27.7,45.5],[41.2,40.2,43.9,48.8],
      [-2.1,7,3.4,7.5],[9.7,9.1,15.2,9.6],[-25.7,14.3,-20.2,13.6],[28.5,14.2,33.8,15.6],
      [-78,-56.5,-69.1,-57.5],[43.4,-45.5,50.3,-44.4],[-76.7,13.1,-67.7,13.4],[40.1,41.8,42.8,50.4],
      [-9.4,-57.1,-2.5,-56.1],[-16.4,43.4,-9.8,41.2],[2.6,-56.5,8,-55.7],[68.9,70.8,69.2,79.8],
      [-61.6,14,-56.1,14.7],[42.1,-81,43.6,-72.1]],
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

// Short routes spread extra movers between the opening area and outlying districts.
const EXTRA_PATROLS: Record<ThemeMap['id'], PatrolPlan> = {
  grassland: {
    label:'草坡小牛', shape:'cow', speed:1.3, main:0xAE7956, accent:0xF0D8AD,
    size:[2.5,6,.8,1.35,1.1],
    lanes:[[-14,-1.5,-14,13.5],[8.5,-13,23.5,-13],[-61.5,-42,-46.5,-42],[39.5,-42,48.5,-42],
      [-42,45.5,-42,54.5],[56,52.5,56,61.5],[-54,-75.5,-54,-60.5],[9.5,66,18.5,66]],
  },
  forest: {
    label:'林间山羊', shape:'animal', speed:1.4, main:0x9C785A, accent:0xEEDBBD,
    size:[1.8,3,.67,1.1,.96],
    lanes:[[-14.5,8,-5.5,8],[13,-.5,13,14.5],[-40,-24.5,-40,-9.5],[42,-54.5,42,-39.5],
      [-48,46,-36,46],[43,41.5,43,56.5],[-21,-68,-9,-68],[13,44.5,13,59.5]],
  },
  desert: {
    label:'驿站手推车', shape:'wagon', speed:1.3, main:0xA76F49, accent:0xE5BC81, vehicle:true,
    size:[2.2,5,.8,1.25,1.05],
    lanes:[[-14,4.5,-14,-4.5],[13,9,13,21],[-43,-43.5,-43,-28.5],[34.5,-40,49.5,-40],
      [-42,56.5,-42,65.5],[43,49.5,43,58.5],[-16,50.5,-16,65.5],[62.5,12,77.5,12]],
  },
  cyberpunk: {
    label:'街区配送机器人', shape:'robot', speed:2.2, main:0x69A0D6, accent:0x43F7DC, vehicle:true,
    size:[1.7,3,.76,.88,.95],
    lanes:[[-11,4.5,-11,13.5],[15,1.5,15,10.5],[-43,-37,-43,-25],[43,-49.5,43,-34.5],
      [-60.5,42,-45.5,42],[38.5,40,53.5,40],[-6.5,-42,8.5,-42],[-4.5,54,4.5,54]],
  },
  pirate: {
    label:'岛上运货车', shape:'wagon', speed:1.05, main:0x87523E, accent:0xE9B067, vehicle:true,
    size:[2.1,5,.8,1.22,1],
    lanes:[[-8,-1,0,-1],[-13,23,-13,27],[-24,-3,-24,3],[4,-30,12,-30],
      [-30,24,-26,24],[65,28,69,28],[-30,-47,-26,-47],[-3,52,3,52]],
  },
  snow: {
    label:'雪地轻橇', shape:'snowSled', speed:2.1, main:0x526B8A, accent:0xF0C46C, vehicle:true,
    size:[1.8,4,.8,1.25,.76],
    lanes:[[-15.5,13,-.5,13],[10,-7.5,10,1.5],[-46.5,-43,-37.5,-43],[44,-49,44,-37],
      [-57.5,41,-42.5,41],[43,44,43,56],[-6.5,-43,8.5,-43],[14,50.5,14,65.5]],
  },
  volcano: {
    label:'工坊搬运叉车', shape:'forklift', speed:1.55, main:0xAF7451, accent:0xF5B460, vehicle:true,
    size:[2.4,6,.88,1.3,1.2],
    lanes:[[-16,8,-4,8],[13,-8,13,4],[-50,-42,-38,-42],[36.5,-43,51.5,-43],
      [-53,42,-41,42],[40.5,42,55.5,42],[-14.5,-44,.5,-44],[6.5,67,15.5,67]],
  },
  farm: {
    label:'果园运筐车', shape:'wagon', speed:1.2, main:0x8F6046, accent:0xE8AB69, vehicle:true,
    size:[2.1,5,.8,1.24,1.05],
    lanes:[[-4.5,3,4.5,3],[11.5,14,20.5,14],[-41.5,-42,-32.5,-42],[42,-43,54,-43],
      [-59.5,43,-50.5,43],[56,42,68,42],[-.5,-58,14.5,-58],[14,47.5,14,62.5]],
  },
  space: {
    label:'样本搬运机器人', shape:'robot', speed:1.75, main:0xB8CBD0, accent:0x79F2D5, vehicle:true,
    size:[1.7,4,.75,.96,.89],
    lanes:[[-11.5,0,3.5,0],[13,1.5,13,10.5],[-54.5,-42,-39.5,-42],[39.5,-40,54.5,-40],
      [-43,37.5,-43,52.5],[43,40,43,52],[-9.5,-70,5.5,-70],[13,51.5,13,66.5]],
  },
  ruins: {
    label:'发掘工具车', shape:'wagon', speed:1.15, main:0x9B7055, accent:0xD7956F, vehicle:true,
    size:[1.9,4,.72,1.13,.95],
    lanes:[[-12.5,8,-3.5,8],[12,-1.5,12,13.5],[-41,-49.5,-41,-34.5],[30.5,-43,39.5,-43],
      [-43,39.5,-43,54.5],[41,41.5,41,56.5],[-12.5,-57,2.5,-57],[-3.5,68,11.5,68]],
  },
};

function patrolScenery(id: string, plan: PatrolPlan): Scenery {
  const [diameter,mass,width,length,height] = plan.size;
  return { id, label:plan.label, shape:plan.shape, main:plan.main, accent:plan.accent,
    vehicle:plan.vehicle, duration:.38, diameter, mass, width, length, height };
}

function patrolsFor(themeId?: ThemeMap['id']): Spawn[] {
  const plan = themeId ? PATROLS[themeId] : undefined;
  const scenery = plan ? patrolScenery('patrol-'+themeId,plan) : undefined;
  const lanes = plan?.lanes ?? TOWN_LANES;
  return lanes.map(([x,z,toX,toZ], i) => {
    const yaw = Math.atan2(toX-x,toZ-z);
    const route = { x, z, yaw, length: Math.hypot(toX-x,toZ-z), speed: plan?.speed ?? 2.1, offset: .8+i*2.35 };
    return scenery ? { kind:'scenery', scenery, x, z, yaw, color:0, route } :
      { kind:'car', x, z, yaw, color:i, route };
  });
}

function extraPatrolsFor(themeId?: ThemeMap['id']): Spawn[] {
  const plan = themeId ? EXTRA_PATROLS[themeId] : undefined;
  const scenery = plan ? patrolScenery('patrol-extra-'+themeId,plan) : undefined;
  const lanes = plan?.lanes ?? TOWN_WALKWAYS;
  return lanes.map(([x,z,toX,toZ], i) => {
    const yaw = Math.atan2(toX-x,toZ-z);
    const route = { x, z, yaw, length: Math.hypot(toX-x,toZ-z), speed: plan?.speed ?? 1.35, offset: 0 };
    return scenery ? { kind:'scenery', scenery, x, z, yaw, color:0, route } :
      { kind:'person', x, z, yaw, color:i, route };
  });
}

export function createMapWorld(id: string) {
  const theme = THEMES.find(theme => theme.id === id);
  const authored = theme ? themeSpawns(theme) : createSpawns();
  const interactions = mapInteractions(id,authored);
  const patrols = [...patrolsFor(theme?.id),...extraPatrolsFor(theme?.id)];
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
