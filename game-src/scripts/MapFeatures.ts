import type { Geometry } from './City';
import type { Route, Scenery, SceneryShape, Spawn } from './World';

type Point = readonly [number, number];
type FeatureSpawn = Extract<Spawn, { kind: 'scenery' }>;
type Piece = readonly [label: string, shape: SceneryShape, points: readonly Point[], yaw?: number, height?: number];
type Vehicle = {
  label: string; shape: SceneryShape; from: Point; to: Point; speed: number;
  size: readonly [diameter: number, mass: number, width: number, length: number, height: number];
  offsets: readonly number[]; startsAt?: number; laneSpacing?: number; announcement?: string;
};
type Paint = readonly [x: number, z: number, width: number, length: number, color: number];
type Ring = readonly [x: number, z: number, radius: number, color: number];
type FeaturePlan = {
  name: string; center: Point; floor: number; main: number; accent: number;
  pieces: readonly [Piece, Piece, Piece, Piece, Piece];
  paving: readonly Paint[]; rings?: readonly Ring[]; vehicle?: Vehicle;
};

const FEATURES = {
  town: {
    name: '周末街角市集', center: [-57,38.5], floor: 0xDBC6A7, main: 0xB36456, accent: 0xCE7C6C,
    paving: [[-3.6,.2,2.5,14.5,0xF4E4C7],[3.6,.2,2.5,14.5,0xF4E4C7],
      [0,-6.2,15.4,2.4,0xF4E4C7],[0,6.6,15.4,1.7,0xF4E4C7],
      [-7,0,.17,12.5,0xBB7963],[7,0,.17,12.5,0xBB7963]],
    pieces: [
      ['市集纸袋','seed',[[-3.5,6.9],[-3.5,4.3],[3.5,6.9],[3.5,4.3],[-3.5,-5.7],[3.5,-5.7]]],
      ['市集花盆','flower',[[-5.7,5.7],[5.7,5.7],[-5.9,-5.9],[5.9,-5.9]]],
      ['摊贩货箱','crate',[[0,5.6],[-6,3],[6,3],[0,-5.3]]],
      ['市集手推车','wagon',[[0,-2.9]]],
      ['彩条市集摊棚','farmStand',[[-5.85,-1.3],[0,1.5],[5.85,-1.3]]],
    ],
  },
  grassland: {
    name: '赛马练习场', center: [56,-84], floor: 0x9DB36A, main: 0xB77955, accent: 0xF6DB91,
    paving: [[0,-2.8,16.4,2.5,0xC3986B],[0,2.8,16.4,2.5,0xC3986B],
      [0,0,15.2,.15,0xE3D59C],[-6.4,0,.22,8.8,0xF5E4BA],[6.4,0,.22,8.8,0xF5E4BA]],
    pieces: [
      ['练习马具包','crate',[[-6.5,7],[-4.8,7],[-3.1,7],[3.1,7],[4.8,7],[6.5,7]]],
      ['赛道奖带旗','flag',[[-7.4,4.7],[7.4,4.7],[-7.4,-4.7],[7.4,-4.7]]],
      ['马匹饮水桶','trough',[[-4,-6.2],[4,-6.2]]],
      ['马场木栏','fence',[[0,-4.2],[0,4.8]],Math.PI/2],
      ['鞍具看台','pergola',[[0,-6.7]]],
    ],
    vehicle: { label: '赛道练习马', shape: 'pony', from: [-5.75,-2.8], to: [5.75,-2.8],
      speed: 2.5, size: [3.5,12,.84,1.8,1.55], offsets: [1,5], laneSpacing: 5.6 },
  },
  forest: {
    name: '菌菇栈道', center: [28,56], floor: 0x6F8257, main: 0x8B634A, accent: 0xE7C58C,
    paving: [[0,5.9,3.1,4.2,0xBC946C],[0,3.7,13.5,2.2,0xBC946C],
      [-5,-.5,2.4,9,0xBC946C],[5,-.5,2.4,9,0xBC946C],
      ...[-4,-2.5,-1,.5,2].map(z => [-5,z,2.35,.13,0x795B49] as const),
      ...[-4,-2.5,-1,.5,2].map(z => [5,z,2.35,.13,0x795B49] as const)],
    rings: [[-6,-5.4,1.7,0x526B4B],[1,-1,2.8,0x566D49],[5.8,6,1.6,0x536B4D]],
    pieces: [
      ['栈道松果','seed',[[-1.2,7],[1.2,7],[-1.1,5.4],[1.1,5.4],[-2.5,3.6],[2.5,3.6]]],
      ['栈道小菌菇','mushroom',[[-5.8,2.3],[-5.8,.5],[-5.8,-1.5],[-5.8,-3.5],[6.6,5.4],[6.5,6.7]]],
      ['菌菇采集筐','basket',[[5.6,1.8],[5.6,-.2],[5.6,-2.4]]],
      ['晾菌木架','saltRack',[[-5.8,-6.1],[.4,-.9]]],
      ['采菇木棚','farmStand',[[5.3,-5.9]]],
    ],
  },
  desert: {
    name: '彩盐晒场', center: [28,56], floor: 0xCDB69C, main: 0xBC877A, accent: 0xF5E3DA,
    paving: [[-4.8,-3.4,6,6,0xF3EBDD],[4.8,-3.4,6,6,0xDBB2AF],
      [-4.8,3.4,6,5.7,0xD8B5B1],[4.8,3.4,6,5.7,0xE9E7DB],
      [0,0,2.7,15.7,0xB6A18C],[0,0,16,.52,0xB6A18C],
      [-4.8,-4.5,5.2,.19,0xDECEBE],[4.8,1.6,5.2,.17,0xC8C8BF]],
    pieces: [
      ['彩盐盐晶','crystal',[[-.8,7.3],[.8,7.3],[-.8,5.4],[.8,5.4],[-.8,3.6],[.8,3.6]]],
      ['晒场盐筐','basket',[[-.85,1.5],[.85,1.5],[-2.8,.3],[2.8,.3]]],
      ['晒场运盐盘','drum',[[-7.2,5.7],[7.2,-5.8]]],
      ['彩盐晾晒架','saltRack',[[-6.2,-3.6],[6.2,3.5]],Math.PI/2],
      ['彩盐结晶堆','saltMound',[[-5.2,3.1],[4.8,-3.2]]],
    ],
  },
  cyberpunk: {
    name: '夜间快递站', center: [56,-84], floor: 0x403B56, main: 0x596BA5, accent: 0x7BEBE6,
    paving: [[0,-3,15.9,2.5,0x555287],[0,3,15.9,2.5,0x515E7E],
      [0,-4.35,15.9,.16,0xD98FFC],[0,4.35,15.9,.16,0x76E8E4],
      [-7.1,0,1.2,13.4,0x675775],[7.1,0,1.2,13.4,0x675775],
      ...[-5,-2.5,0,2.5,5].map(x => [x,0,.8,.15,0xD98FFC] as const)],
    pieces: [
      ['快递小包','crate',[[-6.6,7],[-4.7,7],[-2.8,7],[2.8,7],[4.7,7],[6.6,7]]],
      ['投递识别灯','lantern',[[-6.4,-6.6],[-3.6,-6.6],[3.6,-6.6],[6.4,-6.6]]],
      ['取件柜','locker',[[-4.4,0],[4.4,0]]],
      ['配送换电机','generator',[[-2.5,-.1],[2.5,-.1]]],
      ['快递分拣台','droneDock',[[0,0]]],
    ],
    vehicle: { label: '地面快递机器人', shape: 'deliveryRover', from: [-6,-3], to: [6,-3],
      speed: 2.1, size: [2.8,9,1.2,1.35,1.4], offsets: [0,7], laneSpacing: 6 },
  },
  pirate: {
    name: '沉船打捞泊位', center: [-84,-56], floor: 0xB8A17A, main: 0x8E634D, accent: 0xEACB8F,
    paving: [[0,-3.1,16.2,8.5,0x5E948E],[0,-3.5,15.4,7.1,0x478C96],
      [0,2.35,3.2,9,0xAE8059],[0,6.05,16,2.65,0xA87354],
      ...[-.9,.5,1.9,3.3,4.7].map(z => [0,z,3.15,.12,0xDCB284] as const),
      [-4,-5.3,4,.13,0x74ABA8],[4,-2.2,4,.13,0x74ABA8]],
    pieces: [
      ['打捞绳结','seed',[[-7.1,6.9],[-5.7,6.9],[-4.3,6.9],[4.3,6.9],[5.7,6.9],[7.1,6.9]]],
      ['打捞浮标','lantern',[[-1.25,1.4],[1.25,1.4],[-1.25,3.3],[1.25,3.3]]],
      ['打捞绳桶','drum',[[-2.6,5.3],[2.6,5.3],[-6.3,4.3]]],
      ['打捞货箱','cargo',[[-4.75,4.4],[7.15,2.5]]],
      ['打捞绞架','gantry',[[5.5,4.55]]],
    ],
    vehicle: { label: '港湾打捞拖船', shape: 'salvageTug', from: [-5.7,-3.65], to: [5.7,-3.65],
      speed: 1.35, size: [5.2,25,1.82,3.4,1.65], offsets: [2.5] },
  },
  snow: {
    name: '冰壶与雪橇场', center: [0,-28], floor: 0xCEE0E6, main: 0x769CB1, accent: 0xDE8A74,
    paving: [[-2,0,7.4,14.8,0x93BED2],[5.5,0,3,14.8,0xA5C8D8],
      [-6.1,0,.16,14.7,0xF0F1ED],[2.6,0,.18,14.7,0xF0F1ED],
      [7.2,0,.19,14.7,0xF0F1ED],[-2,3.4,7,.1,0xE5F6F7]],
    rings: [[-2,-3.8,3.1,0x657AA9],[-2,-3.8,2.45,0xECF2ED],
      [-2,-3.8,1.72,0xE18877],[-2,-3.8,.62,0xEAF5EF]],
    pieces: [
      ['彩把冰壶','curlingStone',[[-4.4,6.7],[-3,6.7],[-1.6,6.7],[-.2,6.7],[-3,2.1],[-1.7,.2],[-2,-3.8]],0,.34],
      ['雪道小旗','flag',[[-6.7,5.5],[-6.7,2.2],[-6.7,-1.45],[-6.7,-4.8]]],
      ['雪场装备筐','basket',[[.35,4.4],[.8,-4.8]]],
      ['冰壶备件架','fence',[[-7.45,3.85],[-7.45,-3.1]]],
      ['雪橇出发棚','pergola',[[4.7,-6.5]]],
    ],
    vehicle: { label: '练习雪橇', shape: 'snowSled', from: [5.45,-4.2], to: [5.45,5.7],
      speed: 2.6, size: [3.8,13,1.22,2.05,1.0], offsets: [1.3] },
  },
  volcano: {
    name: '黑曜石铸件冷却场', center: [56,-56], floor: 0x534C57, main: 0x675365, accent: 0xF8945F,
    paving: [[-5,0,4.2,13.7,0x6C626F],[5,0,4.2,13.7,0x6C626F],
      [-2.15,0,.5,14.6,0xBC6550],[2.15,0,.5,14.6,0xBC6550],
      [-2.15,0,.17,14.5,0xFFAE6F],[2.15,0,.17,14.5,0xFFAE6F],
      [0,-6.85,14,.4,0xB77A65],[0,6.85,14,.4,0xB77A65]],
    pieces: [
      ['黑曜石碎料','rock',[[-6.5,7.1],[-5.1,7.1],[-3.7,7.1],[3.7,7.1],[5.1,7.1],[6.5,7.1]]],
      ['冷却测温栓','pipe',[[-3.05,4.4],[3.05,4.4],[-3.05,-3.9],[3.05,-3.9]]],
      ['冷却黑曜石铸件','pillar',[[-5.25,3.3],[5.25,3.3],[-5.25,.6],[5.25,.6]]],
      ['冷却液分流器','generator',[[0,4.3],[0,-2]]],
      ['黑曜石大型铸模','platform',[[-5.1,-4.8],[5.1,-4.8]]],
    ],
  },
  farm: {
    name: '蜂蜜装箱场', center: [-84,-1], floor: 0xA9AA68, main: 0x9B718D, accent: 0xF6C66C,
    paving: [[-6.7,-.8,2.25,12.8,0x9B7F9F],[6.7,-.8,2.25,12.8,0xDBB560],
      [0,1.9,3.8,10.5,0xDFBF8E],[-3.6,-1.2,3,8.2,0x8D9D61],[3.6,-1.2,3,8.2,0x8D9D61],
      ...[-5.8,-3,-.2,2.6,5.4].map(z => [-6.7,z,2.15,.25,0xC08BB5] as const),
      ...[-5.8,-3,-.2,2.6,5.4].map(z => [6.7,z,2.15,.25,0xF9D776] as const)],
    pieces: [
      ['装箱蜂蜜罐','pot',[[-1.2,7],[1.2,7],[-1.2,5.6],[1.2,5.6],[-1.2,4.2],[1.2,4.2]]],
      ['蜂场花丛','flower',[[-6.8,5.2],[6.8,5.2],[-6.8,1.1],[6.8,1.1],[-6.8,-3.9],[6.8,-3.9]]],
      ['装箱场蜂箱','hive',[[-3.65,2],[3.65,2],[-3.65,-.4],[3.65,-.4],[-3.65,-2.8],[3.65,-2.8]]],
      ['蜂蜜装货推车','wagon',[[0,-.95]]],
      ['蜂蜜装箱棚','packingShed',[[0,-5.4]]],
    ],
  },
  space: {
    name: '月壤样本回收站', center: [-56,28], floor: 0x777D92, main: 0x858DA7, accent: 0xF3D38D,
    paving: [[-2.55,0,2.7,15.5,0x565F75],[2.55,0,2.7,15.5,0x565F75],
      [-4.0,0,.16,15.2,0xDEBF83],[4.0,0,.16,15.2,0xDEBF83],
      [0,-5.7,10.5,3.7,0xB4A47D],[-6.25,1.4,3.5,8.4,0x908B9F],[6.25,1.4,3.5,8.4,0x908B9F],
      ...[-4.2,-1.4,1.4,4.2,7].map(z => [0,z,.2,1.05,0xDADCE0] as const)],
    pieces: [
      ['月壤样本盒','crate',[[-7.2,7.2],[-5.7,7.2],[-5.1,5.6],[5.1,5.6],[5.7,7.2],[7.2,7.2]]],
      ['回收导航信标','lantern',[[-4.95,3.7],[4.95,3.7],[-5.4,-4.6],[5.4,-4.6]]],
      ['样本保温罐','tank',[[-6.4,1.7],[6.4,1.7],[-6.2,-2],[6.2,-2]]],
      ['月壤采样机械手','robot',[[0,3]]],
      ['双道样本卸货棚','packingShed',[[0,-6.5]]],
    ],
    vehicle: { label: '月壤样本回收车', shape: 'deliveryRover', from: [-2.55,7.1], to: [-2.55,-4],
      speed: 1.75, size: [4.2,18,1.55,2.25,1.65], offsets: [0,2], laneSpacing: 5.1, startsAt: 45,
      announcement: '月壤样本车正在返回回收站' },
  },
  ruins: {
    name: '拼花发掘庭', center: [56,28], floor: 0xB6A688, main: 0xA0886F, accent: 0xDCC7A3,
    paving: [[-5,-.5,4.5,12.3,0x968875],[5,-.5,4.5,12.3,0x968875],
      [0,-1.1,4.6,9.9,0xD4BF9D],[0,6.1,14.75,2.7,0xCDC09C],
      ...Array.from({length: 15}, (_,i) => [i%3*1.25-1.25,Math.floor(i/3)*1.25-4.0,1.07,1.07,
        [0x9E8069,0x7F9185,0xEEE0BC,0x9D6056][(i+Math.floor(i/3))%4]] as const)
        .filter((_,i) => i !== 2 && i !== 8 && i !== 12)],
    pieces: [
      ['发掘碎陶片','rock',[[-6.5,7],[-4.9,7],[-3.3,7],[3.3,7],[4.9,7],[6.5,7]]],
      ['发掘毛刷盒','crate',[[-6.4,4.7],[6.4,4.7],[-6.4,2.9],[6.4,2.9]]],
      ['出土拼花石板','totem',[[-4.95,1.4],[4.95,1.4],[-4.95,-1.7],[4.95,-1.7]]],
      ['石片发掘筛','saltRack',[[-7.1,-3.65],[7.1,-3.65]],Math.PI/2],
      ['出土残纹浮雕墙','mosaicWall',[[0,-6.1]]],
    ],
  },
} satisfies Record<string, FeaturePlan>;

type FeatureMapId = keyof typeof FEATURES;
export const FEATURE_HALF_WIDTH = 8.65;
export const FEATURE_HALF_LENGTH = 7.8;

// Diameter, mass, width, length, height, fall duration for the five local tiers.
const PIECE_SIZES = [
  [.92,1,.55,.54,.47,.25], [1.38,2,.66,.60,.9,.30], [2.45,6,1.15,.95,1.05,.36],
  [3.7,14,1.65,1.65,1.52,.43], [5.8,30,3.25,2.35,2.35,.51],
] as const;

function compileFeature(id: FeatureMapId, plan: FeaturePlan) {
  const [x,z] = plan.center;
  const forms: Scenery[] = [];
  const spawns: FeatureSpawn[] = [];
  const place = (scenery: Scenery, px: number, pz: number, yaw: number, route?: Route) => {
    spawns.push({ kind: 'scenery', scenery, x: x+px, z: z+pz, yaw, color: 0, route });
  };
  for (const [tier,[label,shape,points,yaw = 0,heightOverride]] of plan.pieces.entries()) {
    const [diameter,mass,width,length,height,duration] = PIECE_SIZES[tier];
    const form = { id: `${id}-feature-${tier}`, label, shape, diameter, mass, width, length,
      height: heightOverride ?? height, duration,
      main: plan.main, accent: plan.accent };
    forms.push(form);
    for (const [px,pz] of points) place(form,px,pz,yaw);
  }
  const vehicle = plan.vehicle;
  if (vehicle) {
    const [diameter,mass,width,length,height] = vehicle.size;
    const form = { id: `${id}-feature-vehicle`, label: vehicle.label, shape: vehicle.shape,
      diameter, mass, width, length, height, duration: .46, main: plan.main, accent: plan.accent, vehicle: true };
    forms.push(form);
    const [fromX,fromZ] = vehicle.from;
    const [toX,toZ] = vehicle.to;
    const lengthOfRoute = Math.hypot(toX-fromX,toZ-fromZ);
    const dx = (toX-fromX)/lengthOfRoute, dz = (toZ-fromZ)/lengthOfRoute;
    const yaw = Math.atan2(dx,dz);
    for (const [index,offset] of vehicle.offsets.entries()) {
      const lane = index*(vehicle.laneSpacing ?? 0);
      const px = fromX+Math.abs(dz)*lane, pz = fromZ+Math.abs(dx)*lane;
      const route: Route = { x: x+px, z: z+pz, length: lengthOfRoute, speed: vehicle.speed, yaw, offset };
      if (vehicle.startsAt !== undefined) {
        route.journey = { startsAt: vehicle.startsAt+offset,
          legs: [{ x: route.x, z: route.z, dx, dz, length: route.length, yaw }],
          announcement: index === 0 ? vehicle.announcement : undefined };
      }
      place(form,px,pz,yaw,route);
    }
  }
  return { name: plan.name, x, z, accent: plan.accent, forms, spawns, paint: plan };
}

export const MAP_FEATURES = {} as Record<FeatureMapId, ReturnType<typeof compileFeature>>;
for (const id of Object.keys(FEATURES) as FeatureMapId[]) {
  MAP_FEATURES[id] = compileFeature(id,FEATURES[id]);
}

export function paintMapFeature(g: Geometry, id: FeatureMapId) {
  const { x,z,paint } = MAP_FEATURES[id];
  g.plane(x,.017,z,FEATURE_HALF_WIDTH*2,FEATURE_HALF_LENGTH*2,paint.floor);
  paint.paving.forEach(([px,pz,w,l,color],i) => g.plane(x+px,.0175+i*.0001,z+pz,w,l,color));
  paint.rings?.forEach(([px,pz,radius,color],i) => g.disk(x+px,.02+i*.00015,z+pz,radius,color,32));
}
