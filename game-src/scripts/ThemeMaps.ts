import type { JourneyLeg, Route, Scenery, SceneryShape, Spawn } from './World';
import { DISTRICT_PLANS } from './ThemeDistricts';
import type { DistrictLayout, DistrictPlan } from './ThemeDistricts';
import { FEATURE_HALF_LENGTH, FEATURE_HALF_WIDTH, MAP_FEATURES } from './MapFeatures';
import { interactionLot } from './MapInteractions';

type Point = readonly [number, number];
type ScenerySpawn = Extract<Spawn, { kind: 'scenery' }>;
type Prop = readonly [label: string, shape: SceneryShape, main: number, accent: number, vehicle?: boolean];
type ThemeId = 'grassland' | 'forest' | 'desert' | 'cyberpunk' | 'pirate' | 'snow' | 'volcano' | 'farm' | 'space' | 'ruins';
type ThemeTemplate = {
  id: ThemeId; name: string; ground: number; patch: number; terrain: number;
  path: number; sky: number; accent: number; rows: readonly string[];
  paths: readonly (readonly Point[])[]; props: readonly Prop[];
};
export type ThemeDistrict = Omit<DistrictPlan, 'pieces'> & { props: readonly Scenery[] };
type Landform = {
  path: readonly Point[]; width: number; edge: number; bed: number; trim: number;
  surface: 'stream' | 'reef' | 'glacier' | 'lava' | 'moonway' | 'ruins';
};
export type ThemeMap = Omit<ThemeTemplate, 'props'> & {
  detail: string; props: readonly Scenery[]; milestones: readonly Scenery[];
  districts: readonly ThemeDistrict[]; landform?: Landform;
  signature: { x: number; z: number; form: Scenery };
};
export type MapChoice = { id: string; name: string; detail: string; accent: number };

const GRASSLAND_BRIDGE = [[6,9],[19,9]] as const;
const FOREST_BRIDGE = [[-64,-41.75],[-40.2,-28.3]] as const;
const PIRATE_WEST_BRIDGE = [[-51.5,11],[-31.5,11]] as const;
const PIRATE_EAST_BRIDGE = [[66.25,29.9],[76.75,52.4]] as const;
const SNOW_LAKE_BRIDGE = [[-96,6.32],[-71,10.32]] as const;
const SNOW_GLACIER_BRIDGE = [[35,-7],[48,-7]] as const;
const RUINS_BRIDGE = [[32,32],[45,32]] as const;
const FARM_SOUTH_BRIDGE = [[-49.4,42.15],[-37.4,41.05]] as const;
const FOREST_WATER = 0x375F68;
export const DESERT_CANYON: readonly Point[] = [[-20,-100],[-12,-79],[0,-64],[14,-50],[30,-45],[54,-34],[75,-17],[99,-16]];
export const DESERT_BRIDGE_DECK = .815;
const DESERT_BRIDGE: Scenery = { id: 'desert-canyon-bridge', label: '峡谷石拱桥', shape: 'desertBridge',
  main: 0xBD865F, accent: 0xF0C68D, diameter: 12.6, mass: 97, width: 3.55, length: 11.55, height: 2.06, duration: .71 };
const CANYON_SEGMENTS = pathSegments(DESERT_CANYON);
export const DESERT_CROSSINGS = [1,3,5].map(index => {
  const { from, dx, dz, length } = CANYON_SEGMENTS[index];
  const x = from[0]+dx*length/2, z = from[1]+dz*length/2;
  const halfSpan = DESERT_BRIDGE.length/2, approach = halfSpan+4.3;
  const halfEntranceWidth = DESERT_BRIDGE.width*.37;
  const deckY = DESERT_BRIDGE.height*DESERT_BRIDGE_DECK;
  const road: readonly Point[] = [[x-dz*approach,z+dx*approach],[x,z],[x+dz*approach,z-dx*approach]];
  return { x, z, yaw: Math.atan2(dz,-dx), road, approach, halfSpan, halfEntranceWidth, deckY };
});

export const WATER_BRIDGES: Partial<Record<ThemeId, readonly (readonly [Point,Point])[]>> = {
  grassland: [GRASSLAND_BRIDGE],
  forest: [FOREST_BRIDGE],
  pirate: [PIRATE_WEST_BRIDGE,PIRATE_EAST_BRIDGE],
  snow: [SNOW_LAKE_BRIDGE,SNOW_GLACIER_BRIDGE],
  volcano: [[[-40.8,41.9],[-35,35.5]]],
  ruins: [RUINS_BRIDGE],
};

const TEMPLATES: ThemeTemplate[] = [
  {
    id: 'grassland', name: '风吹草原',
    ground: 0x8DA75E, patch: 0xA8BC70, terrain: 0x5B9F9C, path: 0xD0BA82, sky: 0xAEC69A, accent: 0xDDE69A,
    rows: ['aa~~aab','aab~aba','a~a~a*a','abasaab','aaab~aa','a*a~~ab','abaa~aa'],
    paths: [[[-100,12],[-44,9],[-14,9],...GRASSLAND_BRIDGE,[56,12],[100,33]], [[-54,-88],[-38,-36],[-36,10],[-52,64],[-72,93]]],
    props: [
      ['草籽袋','seed',0xCBB779,0xE8D59A], ['野花丛','flower',0x638A54,0xF1CA67],
      ['牧草卷','drum',0xD8B254,0xF5D38A], ['草原路碑','totem',0x92745A,0xE8CB88],
      ['游牧帐篷','tent',0xE8CFA2,0xBA775D], ['牧场木屋','hut',0xA87651,0x697D53],
      ['风车磨坊','windmill',0xCEAC86,0xF3E7C5],
    ],
  },
  {
    id: 'forest', name: '深绿森林',
    ground: 0x506C4B, patch: 0x67835A, terrain: FOREST_WATER, path: 0xAA8867, sky: 0x89A694, accent: 0xB5DC9E,
    rows: ['baabaa*','a~~~aba','a~aabaa','b~asbaa','a~aaaba','a~~abaa','ba~a*ab'],
    paths: [
      [[-92,-72],...FOREST_BRIDGE,[-27,-21],[-16,11],[24,27],[60,15],[96,45]],
      [[-20,-100],[-4,-82],[15,-71],[18,-53],[16,-42],[-15,-26],[-16,11],[-9,36],[-10,80],[0,95]],
    ],
    props: [
      ['松果','seed',0x996348,0xC08A5E], ['红伞蘑菇','mushroom',0xE0A878,0xBD5D59],
      ['倒木','log',0x8C6D4D,0xCB9B67], ['林中小树','tree',0x476F54,0x729662],
      ['护林木屋','hut',0x81664C,0x4D6F5B], ['林间瞭望台','tower',0x937552,0xDBC39B],
      ['巨杉','pine',0x365A49,0x62855D],
    ],
  },
  {
    id: 'desert', name: '金砂沙漠',
    ground: 0xD0A66D, patch: 0xDDB984, terrain: 0x559D91, path: 0xE9CC9C, sky: 0xD9BE89, accent: 0xFFE1A0,
    rows: ['aaaab*a','abaaaab','aa~aabb','a~~sbaa','ab~~aaa','bbaaa~~','a*aabb~'],
    paths: [
      [[-98,31],[-59,43],[-40,35],[-19,14],[-7,8],[14,1],[46,-5],...DESERT_CROSSINGS[2].road,[78,-43],[88,-61]],
      [[-95,-57],[-63,-56],[-39,-45],[-16,-54],...DESERT_CROSSINGS[0].road,[13,-84],[51,-84]],
      [[61,92],[51,56],[37,29],[16,9],[10,-20],...DESERT_CROSSINGS[1].road,[33,-60],[52,-67]],
      [[-58,-51],[-57,-30],[-76,1],[-62,33],[-52,68],[-72,90]],
    ],
    props: [
      ['沙岩碎片','rock',0xB08255,0xE9BE84], ['陶罐','drum',0xB9704D,0xE0A678],
      ['仙人掌','cactus',0x5F906C,0xA4B46D], ['商旅棚','stall',0xDDB88E,0xB76F5B],
      ['砂岩拱门','arch',0xCA9A65,0xE8C889], ['绿洲石屋','hut',0xD1A97D,0xA87858],
      ['金字塔','pyramid',0xCCA56A,0xF3D596],
    ],
  },
  {
    id: 'cyberpunk', name: '霓虹城',
    ground: 0x292634, patch: 0x3E405E, terrain: 0x243750, path: 0x514B56, sky: 0x44394F, accent: 0x8EEDEB,
    rows: ['abbaba*','abaabbb','babaabb','bbbsabb','~abbaba','a*bbaba','bba~abb'],
    paths: [[[-100,9],[100,9]], [[-42,-100],[-42,100]], [[14,-100],[14,100]], [[-100,-42],[100,-42]], [[-100,44],[100,44]]],
    props: [
      ['数据方块','crate',0x4D6688,0x78E5DF], ['霓虹灯箱','lantern',0x594780,0xEC8DD3],
      ['能源柱','pillar',0x505A82,0x91ECE3], ['悬浮车','hover',0x5D538D,0x82F3E9,true],
      ['霓虹商亭','stall',0x545A86,0xE681CC], ['玻璃高塔','tower',0x4B5281,0x93DCE8],
      ['霓虹光塔','tower',0x53537F,0xF4A5DC],
    ],
  },
  {
    id: 'pirate', name: '海盗湾',
    ground: 0x5EA6A0, patch: 0xD9C189, terrain: 0x46868D, path: 0xAD865E, sky: 0x8BC7C0, accent: 0xF0CD89,
    rows: ['aa~baa*','aba~aba','aa~a~aa','aabsaba','a~ab~ab','baab~aa','a*~aaba'],
    paths: [
      [[-93,2],[-84,5],[-76,2]],
      [[-63,1],[-57,6],[-53.7,11],...PIRATE_WEST_BRIDGE,[-27,11],[-22,4]],
      [[-8,6],[0,1],[8,-5]], [[20,-5],[28,-4],[36,-2]], [[49,-7],[56,0],[63,6]], [[77,26],[84,28],[91,26]],
      [[-56,-92],[-55,-77]], [[-55,-64],[-55,-49]], [[-56,-37],[-55,-29],[-51,-21]],
      [[-34,24],[-28,28],[-23,34]], [[-49,51],[-55,57],[-57,63]], [[-55,77],[-55,91]],
      [[57,-93],[56,-77]], [[56,-64],[56,-48]], [[56,-36],[56,-20]], [[57,-8],[56,9]],
      [[53,21],[57,26],[64.85,26.9],...PIRATE_EAST_BRIDGE,[78.15,55.4],[81,56],[84,63]],
      [[83,76],[84,92]],
    ],
    props: [
      ['贝壳碎片','rock',0xE8C1A7,0xF5E5C9], ['绳索桶','drum',0x987153,0xD4AD73],
      ['藏宝箱','crate',0xAD7548,0xF1C972], ['码头灯','lantern',0x79584D,0xF3BF68],
      ['海盗快艇','ship',0x986246,0xF2DAC0,true], ['码头仓屋','barn',0xA07D5D,0x728276],
      ['桅帆船','ship',0x8B5746,0xF5E3BF],
    ],
  },
  {
    id: 'snow', name: '极光雪原',
    ground: 0xB8CFD9, patch: 0xE0E9E5, terrain: 0x77AABF, path: 0xB0B9C0, sky: 0xA7BFCF, accent: 0xDAF4F6,
    rows: ['aba~a*b','baa~~aa','abaaa~a','~basbab','aaabaa~','a*aa~ab','baa~aab'],
    paths: [
      [[-98,6],...SNOW_LAKE_BRIDGE,[-48,14],[-11,8],[21,-12],...SNOW_GLACIER_BRIDGE,[63,-2],[100,12]],
      [[-65,91],[-46,56],[-11,8],[-22,-28],[-23,-54],[-29,-76],[-40,-100]],
    ],
    props: [
      ['雪球','rock',0xEBF4EE,0xCEDDE4], ['冰晶簇','crystal',0x83B4CC,0xD7F4E9],
      ['雪人','snowman',0xEAF0E9,0xCB806A], ['积雪松','pine',0x5E8290,0xE3F0EB],
      ['雪地小屋','hut',0x9D8675,0xDDEAE7], ['补给站','barn',0x6A8B9E,0xCFDFE3],
      ['冰晶城堡','tower',0x8CB8D4,0xE6F6ED],
    ],
  },
  {
    id: 'volcano', name: '熔岩火山',
    ground: 0x514944, patch: 0x685551, terrain: 0xE87848, path: 0x80635C, sky: 0x856359, accent: 0xFFC385,
    rows: ['ba~a*a~','a~b~baa','aabaaa~','~~asbaa','baba~~a','a*a~aba','baa~aab'],
    paths: [[[-100,-16],[-66,-10],[-40,-6],[-11,9],[24,14],[57,37],[99,22]], [[-54,93],[-52,62],[-40,41],[-11,9],[7,-28],[52,-64],[94,-79]]],
    props: [
      ['火山渣','rock',0x635150,0xBA7E65], ['余烬结晶','crystal',0xD28357,0xFFCA78],
      ['熔岩石柱','pillar',0x575250,0xCE8066], ['玄武岩块','rock',0x544E52,0xA16D65],
      ['岩谷拱门','arch',0x615155,0xD39A7F], ['地热塔','silo',0x886D64,0xE0A169],
      ['熔核堡','shrine',0x625054,0xF29B6B],
    ],
  },
  {
    id: 'farm', name: '丰收农场',
    ground: 0x9AA665, patch: 0xA58660, terrain: 0x589F9B, path: 0xDCC393, sky: 0xB9C994, accent: 0xF6DA89,
    rows: ['abaa~ba','abababa','aab*aba','aabsbaa','bbaaaba','ab~baa~','aa~a*b~'],
    paths: [
      [[-100,10],[-66,11],[-42.5,14],[-19,11],[-7,9],[26,12],[57,20],[97,20]],
      [[-96,-53],[-61,-57],[-50,-64],[-42,-65.5],[-26,-58],[24,-51],[56,-46],[93,-51]],
      [[-100,55],[-65,63],...FARM_SOUTH_BRIDGE,[-28,38.5],[-20,42],[1,35],[29,32],[52,40],[66,56],[67,91]],
      [[37,-97],[42,-67],[42,-30],[42,-7],[31,13],[44,54],[31,98]],
    ],
    props: [
      ['南瓜','seed',0xDA9250,0x779557], ['果蔬箱','crate',0xA97852,0x9BAD55],
      ['干草捆','drum',0xD1AA56,0xF0D186], ['农用拖拉机','tractor',0x799266,0xD5BC81,true],
      ['农场温棚','dome',0xA7C8A1,0xD7CF99], ['粮仓','silo',0xC0BA93,0xA37A5C],
      ['大谷仓','barn',0xB06E59,0xE8C7A1],
    ],
  },
  {
    id: 'space', name: '月面基地',
    ground: 0x6F7788, patch: 0x888F9D, terrain: 0x514F68, path: 0x9BA5AE, sky: 0x62677D, accent: 0xADE4F4,
    rows: ['~ab~a*b','babaaba','a~aba~a','abbsbaa','baa~~ab','a*abbaa','ba~aaba'],
    paths: [[[-100,11],[-49,11],[-49,-18],[-12,-18],[-12,11],[55,11],[55,43],[99,43]], [[15,-100],[15,-54],[42,-54],[42,68],[68,68],[68,100]]],
    props: [
      ['陨石碎块','rock',0x777784,0xA8ADC0], ['补给箱','crate',0xADB7BE,0xE1AF75],
      ['导航信标','lantern',0x8297A9,0xA4E1EA], ['月球车','tractor',0x9CA9BA,0xBEE5E1,true],
      ['基地雷达','antenna',0xA4B2C4,0xE0E8DB], ['居住舱','dome',0x8CA3B3,0xD5E6DF],
      ['运载火箭','rocket',0xD1DEDC,0xCF8F75],
    ],
  },
  {
    id: 'ruins', name: '古代遗迹',
    ground: 0x7F8B66, patch: 0xA39F80, terrain: 0x658F87, path: 0xC1B694, sky: 0xA7B29B, accent: 0xDCCCA1,
    rows: ['aa*abaa','bbaaa~b','aba~baa','abasaab','~~ababa','aaba~ab','baa*aab'],
    paths: [
      [[-100,-14],[-72,-14],[-72,11],[-10,11],[14,32],...RUINS_BRIDGE,[44,60],[97,60]],
      [[-37,99],[-37,54],[-10,11],[-19,-8],[-19,-39],[-11,-48],[31,-58],[39,-68],[55,-89],[55,-99]],
    ],
    props: [
      ['浮雕碎片','rock',0xA79878,0xDBCA9E], ['遗迹陶罐','drum',0xA9765C,0xCBAC84],
      ['苔石碑','totem',0x8A896C,0xB1AE85], ['整根石柱','pillar',0xB4A587,0xD2C3A1],
      ['古道石拱','arch',0xA59D81,0xDBCAA3], ['守门遗址','shrine',0x9E9478,0xCABC96],
      ['阶梯神庙','shrine',0xB3A181,0xDFCAA0],
    ],
  },
];

const SIZE = [
  [.9, 1, .50, .48, .45, .25],
  [1.4, 2, .73, .70, .79, .30],
  [2.35, 6, 1.56, 1.48, 1.92, .36],
  [3.6, 14, 2.32, 2.55, 2.65, .43],
  [6.8, 40, 4.22, 4.48, 3.48, .53],
  [10, 85, 6.12, 5.85, 5.6, .57],
  [14.6, 195, 8.4, 7.5, 8.2, .60],
] as const;

const DISTRICT_SIZE = [
  [.95, 1, .48, .44, .47, .25],
  [1.4, 2, .76, .73, .80, .30],
  [2.15, 4, 1.30, 1.20, 1.46, .34],
  [3.2, 10, 2.11, 2.10, 2.00, .40],
  [5.3, 26, 3.34, 3.56, 2.96, .49],
  [7.8, 55, 4.68, 4.62, 4.26, .55],
  [11.8, 110, 6.34, 5.64, 5.86, .59],
] as const;

// The axes here affect both the model and the footprint used for placement.
const PROPORTIONS: Partial<Record<SceneryShape, readonly [number, number, number]>> = {
  animal: [.76, 1, .68], bench: [1, .49, .51], bridge: [1.12, .53, .63],
  capsule: [.78, 1.08, .68], fence: [1.28, .38, .72], flag: [.85, .57, 1.28],
  lighthouse: [.75, .68, 1.19], obelisk: [.58, .62, 1.22],
  panels: [1.04, .86, .54], palm: [.86, .84, 1.22], pergola: [1, .91, .74],
  platform: [1.05, .94, .64], raft: [.78, 1.22, .39], rug: [1, .93, .19],
  sign: [1.1, .65, 1.05],
  tram: [.68, 1.16, .76], trough: [1.11, .68, .51], wagon: [.78, 1, .73],
  cargo: [1.14, .66, .68], forklift: [.84, 1, .84], gantry: [1.34, .80, 1.63],
  motorbike: [.55, 1.17, .66], office: [.90, .90, 2.72], growRack: [.94, .96, 1.97],
  camel: [.61,1.22,1.48], adobeHouse: [1,.91,1.12], mesa: [.87,.85,1.47],
  saltRack: [1.16,1.05,.47], fossil: [1.09,.90,.81], aqueduct: [1.24,.59,1.23],
  chicken: [.56,.67,.68], cow: [.67,1.18,.91], dairyBarn: [1.04,1.02,.91],
  farmStand: [1.12,.81,.91], fruitTree: [1,1,1.13], hive: [.83,.84,.91],
  fishPen: [1.08,1.05,.34], packingShed: [1,.91,.84], coldStore: [1.04,1,.82],
  pony: [.65,1.15,1.33], poleGauge: [.75,.63,1.23], mosaicWall: [1.18,.45,.90],
};

const LANDMARK_SIZES: Partial<Record<SceneryShape, readonly [number,number,number,number,number,number]>> = {
  headquarters: [21,500,13.8,11.8,38,1.14],
  rockTemple: [18.6,350,11.4,9.3,13.4,.96],
  millComplex: [19.2,370,12.7,10.9,13.2,.96],
  pastureArena: [18.8,310,13.2,11.0,6.8,.83],
  canopyTower: [18.7,330,10.4,10.3,16.0,.91],
  harborDrydock: [20.1,395,13.6,11.4,12.3,1.03],
  auroraStation: [19.2,344,11.0,10.3,13.7,.94],
  thermalPlant: [20.4,425,13.3,10.9,14.4,1.06],
  orbitalDome: [20.8,455,13.4,12.3,12.2,1.08],
  amphitheater: [19,350,13.3,11.3,7.5,.92],
};

const SIGNATURES: Record<ThemeId, readonly [string,SceneryShape,number,number,number,number,number,number,number,number]> = {
  // Name, shape, plot, facade, trim, minimum diameter, width, depth and height.
  grassland: ['千帆风门','windGate',2,3,0x8A7460,0xF5E1A9,17.8,12.8,9.4,14.3],
  forest: ['树海藏书楼','canopyLibrary',4,3,0x6D6654,0xD5B37E,17.7,12.9,11.0,15.6],
  desert: ['金顶太阳方碑','sunObelisk',4,2,0xBC774A,0xFFDF83,17.8,10.0,10.0,19.2],
  cyberpunk: ['绯光环塔','neonRing',2,3,0x373856,0xFC75C6,19.5,12.8,9.4,20.2],
  pirate: ['罗盘灯塔','compassBeacon',3,4,0xAF6255,0xF8E1AC,18.9,10.6,10.6,17.5],
  snow: ['蓝晶主峰馆','glacierSpire',2,4,0x6CAACD,0xDBF5F1,18.4,12.0,10.8,18.3],
  volcano: ['熔冠铸造炉','calderaForge',4,3,0x5A4A53,0xFFAE67,19.3,12.1,10.8,17.4],
  farm: ['红帆大风车','harvestMill',4,3,0xAD6654,0xF7DCAB,18.3,12.4,10.7,16.0],
  space: ['深空巨型天线','deepSpaceDish',4,3,0x677F9F,0xC9EEF2,19.8,13.6,11.9,15.7],
  ruins: ['三重凯旋门','tripleArch',2,4,0xB19274,0xE3C598,18.1,13.2,9.5,14.2],
};

export const THEME_CELL = 28;
export const WATER_LEVEL = .009;
const WATER_ELEVATIONS: Record<ThemeId,number> = {
  grassland: -.95, forest: -1.24, desert: -1.32, cyberpunk: -1.4, pirate: -.88,
  snow: -1.10, volcano: -1.65, farm: -.72, space: WATER_LEVEL, ruins: -1.18,
};
export const themeWaterElevation = (id: ThemeId) => WATER_ELEVATIONS[id];
const LAKE_RADII = [13.4, 12.6] as const;
const DESERT_LAKE_RADII = [13.1, 11.8] as const;
export const ISLAND_RADII = [14.7, 13.5] as const;
export const POND_OFFSET = 4;
const POND_RADII = [5.4, 9.1] as const;
export const LAKE_CHANNEL_WIDTH = 16;

export function patchOutline(x: number, z: number, width: number, length: number, seed: number): Point[] {
  return Array.from({ length: 16 }, (_, i) => {
    const angle = i * Math.PI / 8;
    const edge = 1 + Math.sin(angle*3 + seed) * .09 + Math.sin(angle*5 - seed) * .06;
    return [x+Math.cos(angle)*width*edge, z-Math.sin(angle)*length*edge];
  });
}

export function pirateIslandOutline(row: number, col: number) {
  return patchOutline((col-3)*THEME_CELL,(row-3)*THEME_CELL,...ISLAND_RADII,row*3.1+col*1.7);
}

export function ribbonOutline([ax,az]: Point, [bx,bz]: Point, width: number): Point[] {
  const length = Math.hypot(bx-ax,bz-az);
  const x = (az-bz)*width/(2*length), z = (bx-ax)*width/(2*length);
  return [[ax-x,az-z],[ax+x,az+z],[bx+x,bz+z],[bx-x,bz-z]];
}

function basinOutline(width: number, length: number, seed: number): Point[] {
  const tilt = Math.sin(seed*.93)*.48, cos = Math.cos(tilt), sin = Math.sin(tilt);
  return Array.from({ length: 40 }, (_, i) => {
    const theta = i*Math.PI/20;
    const radius = 1 + .11*Math.sin(theta*2+seed) + .07*Math.sin(theta*3-seed*.6) + .035*Math.cos(theta*5+seed);
    const x = Math.cos(theta)*width*radius, z = -Math.sin(theta)*length*radius;
    return [x*cos-z*sin,x*sin+z*cos];
  });
}

export function lakeOutline(x: number, z: number, seed: number, desert: boolean): Point[] {
  const [w,l] = desert ? DESERT_LAKE_RADII : LAKE_RADII;
  const outline = basinOutline(w,l,seed+(desert ? .65 : 0));
  // Fit the whole contour into the tile without flattening individual shoreline vertices.
  const extent = Math.max(...outline.flatMap(([px,pz]) => [Math.abs(px),Math.abs(pz)]));
  const scale = Math.min(1,(THEME_CELL/2-.25)/extent);
  return outline.map(([px,pz]) => [x+px*scale,z+pz*scale]);
}

export function pondOutline(x: number, z: number, seed: number, bank = 0): Point[] {
  return basinOutline(POND_RADII[0]+bank,POND_RADII[1]+bank,seed)
    .map(([px,pz]) => [x+POND_OFFSET+px,z+pz]);
}

export const isSaltLake = (row: number, col: number) => row >= 5 && col >= 5;

export function lakeJoins(theme: ThemeMap, row: number, col: number, bank = 0): Point[][] {
  const x = (col-3)*THEME_CELL, z = (row-3)*THEME_CELL;
  const joins: Point[][] = [];
  for (const [dc,dr] of [[1,0],[0,1]]) {
    if (theme.rows[row+dr]?.[col+dc] !== '~') continue;
    if (theme.id === 'desert' && isSaltLake(row,col) !== isSaltLake(row+dr,col+dc)) continue;
    const seed = (row*7+col)*1.73 + dr*.57;
    const sides = Array.from({ length: 13 }, (_, i) => {
      const t = i/12;
      const belly = Math.sin(t*Math.PI);
      const offset = belly*(Math.sin(seed)*2.1+.65*Math.sin(t*2*Math.PI));
      const half = 2.1 + belly*(4.3+.9*Math.sin(seed+t*4)) + bank;
      const px = x + dc*THEME_CELL*t + dr*offset;
      const pz = z + dr*THEME_CELL*t - dc*offset;
      const right: Point = [px+dr*half,pz-dc*half];
      const left: Point = [px-dr*half,pz+dc*half];
      return [right,left] as const;
    });
    for (let i=1; i<sides.length; i++) {
      joins.push([sides[i-1][0],sides[i-1][1],sides[i][1],sides[i][0]]);
    }
  }
  return joins;
}

export function waterwayOutlines(path: readonly Point[], width: number, sides: number): Point[][] {
  return path.flatMap(([x,z],i) => {
    const cap: Point[] = Array.from({ length: sides }, (_, vertex) => {
      const angle = vertex*2*Math.PI/sides;
      return [x+Math.cos(angle)*width/2,z-Math.sin(angle)*width/2];
    });
    return i ? [ribbonOutline(path[i-1],path[i],width),cap] : [cap];
  });
}

export function themeBasins(theme: ThemeMap) {
  const basins: { outline: Point[]; center?: Point }[] = [];
  if (theme.id === 'space') return basins; // Lunar craters are dry terrain.
  for (const [row, cells] of theme.rows.entries()) {
    for (const [col, cell] of [...cells].entries()) {
      const x = (col-3)*THEME_CELL, z = (row-3)*THEME_CELL, seed = row*3.1+col*1.7;
      if (cell === '~') {
        basins.push({ outline: lakeOutline(x,z,seed,theme.id === 'desert'), center: [x,z] });
        for (const outline of lakeJoins(theme,row,col)) basins.push({ outline });
      } else if (!(theme.id === 'farm' && Object.values(FARM_YARDS).some(([px,pz]) => x === px && z === pz)) &&
        districtAt(theme,col,row).layout === 'fishPonds') {
        basins.push({ outline: pondOutline(x,z,seed), center: [x+POND_OFFSET,z] });
      }
    }
  }
  return basins;
}

export const FARM_CREEK: readonly Point[] = [[-38,-100],[-43,-75],[-41,-56],[-47,-36],[-39,-17],
  [-40,4],[-45,24],[-43,46],[-34,63],[-30,83],[-28,100]];
export const FARM_CREEK_WIDTH = 4.3;
export const FARM_YARDS = {
  orchard: [-56,-56], market: [28,28], depot: [56,-28],
} as const;
export const FARM_DELIVERY_ROUTE: readonly Point[] = [
  [-50,-51],[-50,-61],[-47.6,-64.91],[-42,-65.5],[-34.5,-66.3],[-28,-64],
  [-23,-51],[-18,-32],[-17,-11],[-11,11],[2,22],[14,25],[28,28],
  [41,28],[46,18],[46,-4],[46,-17],[51,-21],[66,-21],
];
export const FARM_DELIVERY_WIDTH = 4.5;
export const FARM_DELIVERY_DEPARTURES = [24,91] as const;
const FARM_BRIDGE: Scenery = { id: 'farm-creek-bridge', label: '水渠木桥', shape: 'farmBridge',
  main: 0x8D694D, accent: 0xDBB77D, diameter: 8.6, mass: 61, width: 3.8, length: 7.35, height: 1.42, duration: .63 };
const FARM_TRUCK: Scenery = { id: 'farm-grain-truck', label: '运粮卡车', shape: 'grainTruck',
  main: 0xA8895D, accent: 0xEAC779, diameter: 6.9, mass: 32, width: 2.18, length: 5.12, height: 2.86, duration: .54, vehicle: true };
const FARM_RAMP: Scenery = { id: 'farm-loading-ramp', label: '装卸坡道', shape: 'loadingRamp',
  main: 0x7C8786, accent: 0xCFB577, diameter: 5.4, mass: 27, width: 3.05, length: 3.85, height: .84, duration: .45 };
const FARM_FEED: Scenery = { id: 'farm-feed-stack', label: '成叠粮袋', shape: 'feedStack',
  main: 0xC19E75, accent: 0xE3C393, diameter: 2.9, mass: 7, width: 1.48, length: 1.25, height: 1.06, duration: .32 };
export const FARM_STREET_PAINT = [
  [0x7E9A56,0xDB9C69], [0xB59056,0xF2D38B], [0xB47865,0xEAC69F], [0x6B9681,0xC6D9A3],
  [0x9E8056,0xDCC494], [0x9B8865,0xD8B581], [0x7A8D9B,0xD7B371], [0xAF8068,0xE9B977],
  [0x886798,0xEBCD86], [0x668E8A,0xACCDC0],
] as const;

const LANDFORMS: Partial<Record<ThemeId, Landform>> = {
  grassland: { surface: 'stream', width: 5.7, edge: 0x91B69B, bed: 0x57A4A2, trim: 0xB2D1A2,
    path: [[-20,-100],[-11,-68],[-23,-41],[-2,-17],[9,2],[18,24],[27,45],[28,72],[27,100]] },
  forest: { surface: 'stream', width: 5.4, edge: 0x72958B, bed: FOREST_WATER, trim: 0x9AB7A2,
    path: [[-73,-99],[-68,-76],[-52,-56],[-58,-38],[-47,-15],[-63,8],[-58,33],[-56,55],[-47,75],[-35,100]] },
  pirate: { surface: 'reef', width: 6.6, edge: 0x75BFB1, bed: 0x429B9F, trim: 0xA9D4B7,
    path: [[-100,14],[-73,14],[-64,20],[-43,41],[-36,43],[-17,42],[-4,40],[0,42],
      [9,44],[40,44],[54,42.5],[60,41.25],[67,41],[100,42]] },
  snow: { surface: 'glacier', width: 7.0, edge: 0xDFEDF1, bed: 0x8CBED5, trim: 0xC7E5F0,
    path: [[-30,-100],[-9,-77],[11,-64],[29,-47],[39,-37],[41,-12],[42,18],[42,36],[35,48],[31,52],[38,73],[32,99]] },
  volcano: { surface: 'lava', width: 5.2, edge: 0xA36A59, bed: 0xD86343, trim: 0xF3A15F,
    path: [[-73,-100],[-61,-78],[-48,-58],[-56,-39],[-51,-15],[-67,2],[-49,24],[-34,44],[-5,55],[17,63],[41,69],[68,87],[97,91]] },
  space: { surface: 'moonway', width: 6.0, edge: 0x758EA3, bed: 0x505F77, trim: 0xD9B378,
    path: [[-86,79],[-57,49],[-29,31],[-15,0],[-3,-22],[19,-36],[35,-62],[65,-78],[94,-78]] },
  ruins: { surface: 'ruins', width: 4.65, edge: 0xA9B3A0, bed: 0x719E99, trim: 0xC7C6AA,
    path: [[81,-100],[66,-80],[59,-64],[47,-46],[42,-34],[42,18],[39,32],[35,44],[27,51],[16,67],[21,100]] },
};

function pathSegments(path: readonly Point[]) {
  return path.slice(1).map(([x,z], i) => {
    const from = path[i];
    const length = Math.hypot(x-from[0],z-from[1]);
    return { from, length, dx: (x-from[0])/length, dz: (z-from[1])/length };
  });
}

const FARM_CREEK_SEGMENTS = pathSegments(FARM_CREEK);
const FARM_DELIVERY_SEGMENTS = pathSegments(FARM_DELIVERY_ROUTE);
export const DESERT_GORGE_WIDTH = 7.2;
export const DESERT_STREET_PAINT = [
  [0x68876D,0xC6D79B], [0xB67B55,0x6DA89A], [0xA55F4B,0xDE9268],
  [0xBF986E,0xF3D7A3], [0xAD7954,0xE9BD78], [0xC7D1CE,0x9DAAC2],
  [0xA66554,0xE4A77C], [0x9C865D,0xA6BB78], [0xAF8970,0xD8B98F],
] as const;
export const CYBER_CANAL = { x: 70, from: 17, to: 100, width: 5.2 };
const RAIL_SPAN = Math.hypot(93,48)/9;
export const RAIL_DECK = 6.28;
const RAIL_WIDTH = 4.35;

function railLine(name: string, from: Point, toward: Point, sections: number,
  main: number, accent: number, paving: number, speed: number, offset: number) {
  const aim = Math.hypot(toward[0]-from[0],toward[1]-from[1]);
  const dx = (toward[0]-from[0])/aim, dz = (toward[1]-from[1])/aim;
  const length = sections*RAIL_SPAN;
  const to: Point = [from[0]+dx*length,from[1]+dz*length];
  return { name, from, to, sections, main, accent, paving, length, dx, dz, yaw: Math.atan2(dx,dz), speed, offset };
}

export const CYBER_RAIL_LINES = [
  railLine('青线·总部',[-51,-4],[42,-52],9,0x376B7F,0x72E7F1,0x2E4B5A,6.8,44),
  railLine('橙线·夜市',[-65,35],[-79,-70],9,0x995444,0xFFD06D,0x674439,6.2,27),
  railLine('紫线·广告广场',[-62,-77],[43,-80],9,0x7152A1,0xD4A0FF,0x4B3F64,7.4,58),
  railLine('绿线·能源厂',[-29,26],[62,47],8,0x54763D,0xD7F574,0x465538,6.0,19),
  railLine('红线·货运码头',[87.5,-51],[90,76],11,0x9B4F62,0xFF8292,0x673C50,7.1,78),
];
type RailLine = (typeof CYBER_RAIL_LINES)[number];

export const CYBER_STREET_PAINT = [
  [0x9B557B,0xFF9CCB], [0x457B9D,0x8BE1F9], [0xA56457,0xFFBA95],
  [0x677B43,0xCCE97D], [0x7658A1,0xCCAEFF], [0xA86A43,0xFFBB65],
  [0x727F95,0xFFF0C4], [0x357F79,0x75E2C8], [0x527E52,0xA9EFAE],
] as const;

const RAIL_LIBRARY: readonly (readonly [string, SceneryShape, number, number, number, number, number, number, number, number])[] = [
  // label, shape, main, accent, diameter, mass, width, length, height, duration
  ['高架磁轨桥墩','railPier',0x37485C,0x9BCFCF,4.1,17,1.85,1.76,5.55,.51],
  ['高架磁轨段','railGuideway',0x46516B,0x9EEAE6,13.4,96,RAIL_WIDTH,RAIL_SPAN-.06,RAIL_DECK,.86],
  ['高架磁轨列车','railTrain',0x647C92,0xF0B7E7,14.4,138,2.62,7.9,8.65,.96],
  ['高架站台棚','railStop',0x425474,0x86D9D7,8.6,64,3.15,8.1,7.55,.67],
  ['街角义体诊所','clinic',0x657584,0xE9A6D2,5.6,29,4.55,3.68,3.5,.49],
  ['桥下便利店','cornerStore',0x746381,0xF7C49B,5.2,26,4.48,3.60,3.15,.48],
  ['义体维修盒','crate',0x737C89,0xEDB6D7,.94,1,.52,.43,.38,.23],
  ['便利店饮料瓶','pot',0x64A98F,0xF5D69A,.80,1,.28,.24,.46,.23],
  ['诊所挂号机','generator',0x786C85,0xEDBEDD,1.9,4,.74,.71,1.52,.32],
  ['便利店冷藏柜','locker',0x77818A,0xE8D9B7,2.7,8,1.18,.95,1.82,.36],
];

const RAIL_FORMS = RAIL_LIBRARY.map(([label, shape, main, accent, diameter, mass, width, length, height, duration], i): Scenery =>
  ({ id: `cyberpunk-rail-${i}`, label, shape, main, accent, diameter, mass, width, length, height, duration,
    vehicle: shape === 'railTrain' }));

function railPoint(line: RailLine, distance: number, side = 0): Point {
  const { from, dx, dz } = line;
  return [from[0] + dx*distance + dz*side, from[1] + dz*distance - dx*side];
}

function railSpawns(line: RailLine, tint: number): ScenerySpawn[] {
  const [pier, deck, train, stop, clinic, store, repairBox, bottle, checkIn, cooler] = RAIL_FORMS;
  const spawns: ScenerySpawn[] = [];
  const place = (form: Scenery, distance: number, side = 0, yaw = line.yaw, route?: Route) => {
    const [x,z] = railPoint(line, distance, side);
    const spawn: ScenerySpawn = { kind: 'scenery', scenery: form, x, z, yaw, color: tint, route };
    spawns.push(spawn);
    return spawn;
  };
  const guideway: Spawn[] = [];
  for (let i=0; i<line.sections; i++) {
    const distance = (i+.5)*RAIL_SPAN;
    guideway.push(place(deck,distance));
    place(pier,distance);
  }
  // The orange line starts alongside a lake. Its first platform belongs on the inland side.
  place(stop,4.7,tint === 2 ? -3.88 : 3.88,tint === 2 ? line.yaw+Math.PI : line.yaw);
  place(stop,line.length-4.7,-3.88,line.yaw+Math.PI);
  place(train,0,0,line.yaw, {
    x: line.from[0], z: line.from[1], length: line.length, yaw: line.yaw,
    speed: line.speed, offset: line.offset, guideway,
  });
  const services = tint === 1 ? [13,26,39,49,64,77,91] : [.19,.43,.66,.84].map(fraction => line.length*fraction);
  for (const [i, distance] of services.entries()) {
    const isClinic = (i+tint)%2 === 1;
    const side = isClinic ? -1 : 1;
    const yaw = line.yaw-side*Math.PI/2;
    place(isClinic ? clinic : store,distance,side*3.82,yaw);
    place(isClinic ? checkIn : cooler,distance+3.05,side*2.8,yaw);
    for (const shift of [-1.52,-.51,.51,1.52]) {
      place(isClinic ? repairBox : bottle,distance+shift,side*1.54,yaw);
    }
  }
  return spawns;
}

function desertSpawns(theme: ThemeMap): ScenerySpawn[] {
  const spawns: ScenerySpawn[] = DESERT_CROSSINGS.map(({x,z,yaw}) =>
    ({ kind: 'scenery', scenery: DESERT_BRIDGE, color: 0, x, z, yaw }));
  const camel = theme.props.find(form => form.shape === 'camel')!;
  const caravans: readonly (readonly [Point, Point])[] = [
    [[-76,-44],[-61,-45]], [[18,12],[35,15]], [[-57,45],[-43,52]],
  ];
  for (const [[fromX,fromZ],[toX,toZ]] of caravans) {
    const dx = toX-fromX, dz = toZ-fromZ, length = Math.hypot(dx,dz);
    const yaw = Math.atan2(dx,dz);
    for (const line of [-1,0,1]) {
      const x = fromX+line*dz/length*1.65, z = fromZ-line*dx/length*1.65;
      const route = { x, z, yaw, length, speed: 1.33, offset: 5+line*2.4 };
      spawns.push({ kind: 'scenery', scenery: camel, color: 0, x, z, yaw, route });
    }
  }
  return spawns;
}

function farmSpawns(theme: ThemeMap): ScenerySpawn[] {
  const spawns: ScenerySpawn[] = [1,5].map(index => {
    const { from, dx, dz, length } = FARM_CREEK_SEGMENTS[index];
    return { kind: 'scenery', scenery: FARM_BRIDGE, color: 0, x: from[0]+dx*length/2,
      z: from[1]+dz*length/2, yaw: Math.atan2(dz,-dx) };
  });
  const [[westX,westZ],[eastX,eastZ]] = FARM_SOUTH_BRIDGE;
  spawns.push({ kind: 'scenery', scenery: FARM_BRIDGE, color: 0, x: (westX+eastX)/2, z: (westZ+eastZ)/2,
    yaw: Math.atan2(eastX-westX,eastZ-westZ) });
  const cow = theme.props.find(form => form.shape === 'cow')!;
  const harvester = theme.props.find(form => form.label === '收割车')!;
  for (let lane=0; lane<3; lane++) {
    const x = 45+lane*1.1, z = 69+lane*2.15, yaw = Math.PI/2;
    const route = { x, z, yaw, length: 17, speed: .87, offset: 2+lane*2.6 };
    spawns.push({ kind: 'scenery', scenery: cow, x, z, yaw, color: 0, route });
  }
  for (const [x,z] of [[17,-65],[10,-77]]) {
    const yaw = Math.PI/2;
    const route = { x, z, yaw, length: 13, speed: 1.4, offset: 4 };
    spawns.push({ kind: 'scenery', scenery: harvester, x, z, yaw, color: 0, route });
  }
  const put = (scenery: Scenery,x: number,z: number,yaw = 0) =>
    spawns.push({ kind: 'scenery', scenery, x, z, yaw, color: 0 });
  const [apples, baskets, benches, trees, farmStand, greenhouse, sorting] = theme.districts[0].props;
  for (const [row,z] of [-66.5,-61.8,-57,-52.6,-48.3].entries()) {
    for (const [column,x] of [-67,-63,-59,-55].entries()) {
      if (row === 0 && column >= 2) continue;
      put(trees,x,z);
      for (const offset of [-.49,.48]) put(apples,x+1.24,z+offset);
      if ((column+row)%2 === 0) put(baskets,x-1.32,z+1.3);
    }
  }
  put(sorting,-57.3,-66.1);
  put(greenhouse,-65.5,-44.6);
  put(farmStand,-49,-45.5,Math.PI);
  for (const x of [-59,-55,-53]) put(benches,x,-45.1,Math.PI);

  const [jars, flowers, signs, delivery, stall, bakery, hall] = theme.districts[7].props;
  for (const [index,x] of [18,23,28,33].entries()) {
    put(stall,x,20.4);
    put(jars,x-1.1,23.17);
    put(flowers,x+1.1,23.15);
    put(signs,x+.95,17.8,Math.PI);
    if (index%2 === 0) put(jars,x,24);
  }
  for (const x of [18,38.5]) {
    put(stall,x,34.3,Math.PI);
    put(jars,x-.93,31.65);
    put(flowers,x+1.05,31.65);
    put(signs,x,37.45,Math.PI);
  }
  put(hall,28,38.4,Math.PI);
  put(bakery,38.25,18);
  put(delivery,18.45,38.3,Math.PI/2);

  const [labels, crates, milk, carts, packing, cold, mill] = theme.districts[6].props;
  put(mill,56,-34.2);
  put(packing,46.3,-34.6);
  put(cold,66.25,-34.4);
  for (const x of [48.7,63.9]) put(FARM_RAMP,x,-28.9);
  for (const x of [50.8,54.2,57.5,60.9]) {
    put(FARM_FEED,x,-26.85);
    put(labels,x-.41,-25.35);
    put(crates,x+.4,-28);
  }
  for (const x of [45.6,48.3,51.2]) {
    put(crates,x,-16.4);
    put(milk,x-.4,-15.4);
  }
  put(carts,47.7,-26.2,Math.PI/2);
  put(carts,66.9,-26.2,Math.PI/2);
  for (const x of [56.8,62.7]) put(FARM_TRUCK,x,-16.1,Math.PI/2);

  // A ring of small cargo around the windmill gives the landmark an early-game route.
  for (const x of [19.6,36.4]) {
    for (const z of [-7,-3.9,3.7,6.7]) {
      put(FARM_FEED,x,z);
      put(apples,x+(x<28 ? -.92 : .91),z+.72);
    }
  }
  put(delivery,29.3,9.1,Math.PI/2);

  const legs: JourneyLeg[] = FARM_DELIVERY_SEGMENTS.map(leg => ({
    x: leg.from[0], z: leg.from[1], dx: leg.dx, dz: leg.dz,
    length: leg.length, yaw: Math.atan2(leg.dx,leg.dz),
  }));
  const { x, z, yaw } = legs[0];
  const length = legs.reduce((total,leg) => total+leg.length,0);
  for (const [index, departure] of FARM_DELIVERY_DEPARTURES.entries()) {
    for (let truck=0; truck<3; truck++) {
      const route = { x, z, yaw, length, speed: 5.7, offset: 0,
        journey: { startsAt: departure+truck*1.45, legs,
          announcement: truck === 0 ? '运粮车队已从果园出发' : undefined } };
      spawns.push({ kind: 'scenery', scenery: FARM_TRUCK, x, z, yaw, color: index, route });
    }
  }
  return spawns;
}

export const THEMES: ThemeMap[] = TEMPLATES.map(template => {
  const milestones: Scenery[] = template.props.map(([label, shape, main, accent, vehicle], tier) => {
    const [diameter, mass, width, length, height, duration] = SIZE[tier];
    return { id: template.id + '-' + tier, label, shape, main, accent, vehicle, diameter, mass, width, length, height, duration };
  });
  const sites: Point[] = [];
  for (const [row, cells] of template.rows.entries()) {
    for (let col = 0; col < cells.length; col++) {
      if (cells[col] !== '~' && cells[col] !== 's') sites.push([col, row]);
    }
  }
  const districts = DISTRICT_PLANS[template.id].map(({ pieces, ...plan }, index) => {
    sites.sort(([a,b],[c,d]) =>
      (a-plan.col)**2 + (b-plan.row)**2 - (c-plan.col)**2 - (d-plan.row)**2 || a-c || b-d);
    const [col, row] = sites.shift()!;
    const props = pieces.map(([label, shape, vehicle], tier) => {
      const [diameter, mass, width, length, height, duration] = LANDMARK_SIZES[shape] ?? DISTRICT_SIZE[tier];
      const [w, l, h] = PROPORTIONS[shape] ?? [1, 1, 1];
      return { id: `${template.id}-${index+1}-${tier}`, label, shape, main: plan.main, accent: plan.accent,
        diameter, mass, width: width*w, length: length*l, height: height*h, duration, vehicle };
    });
    return { ...plan, col, row, props };
  });
  const props: Scenery[] = [...milestones];
  for (const district of districts) props.push(...district.props);
  if (template.id === 'cyberpunk') {
    props.push(...RAIL_FORMS);
    milestones.push(...RAIL_FORMS.filter(form => form.shape === 'railGuideway' || form.shape === 'railTrain'));
    milestones.sort((a,b) => a.diameter-b.diameter);
  }
  if (template.id === 'desert') props.push(DESERT_BRIDGE);
  if (template.id === 'farm') props.push(FARM_BRIDGE,FARM_TRUCK,FARM_RAMP,FARM_FEED);
  milestones.push(...props.filter(form => LANDMARK_SIZES[form.shape]));
  const [label,shape,col,row,main,accent,diameter,width,length,height] = SIGNATURES[template.id];
  const form: Scenery = { id: template.id+'-signature', label, shape, main, accent, diameter, width, length,
    height, mass: 350, duration: 1.02 };
  const signature = { x: (col-3)*THEME_CELL, z: (row-3)*THEME_CELL, form };
  props.push(form);
  props.push(...MAP_FEATURES[template.id].forms);
  milestones.push(form);
  milestones.sort((a,b) => a.diameter-b.diameter);
  return { ...template, detail: MAP_FEATURES[template.id].name+' · '+label,
    milestones, districts, props, signature, landform: LANDFORMS[template.id] };
});
export const MAP_CHOICES: readonly MapChoice[] = [
  { id: 'town', name: '老城区', detail: MAP_FEATURES.town.name+' · 琥珀钟楼', accent: 0xB8D0A4 },
  ...THEMES,
];

export function mapScoreKey(id: string) {
  return id === 'town' ? 'old-town-hole.score.v1' : 'old-town-hole.score.v1.' + id;
}

export function districtAt(theme: ThemeMap, col: number, row: number): ThemeDistrict {
  let best = theme.districts[0], distance = Infinity;
  for (const district of theme.districts) {
    const square = (district.col-col)**2 + (district.row-row)**2;
    if (square < distance) {
      best = district;
      distance = square;
    }
  }
  return best;
}

type Bounds = readonly [minX: number, minZ: number, maxX: number, maxZ: number];

const WATER_STRUCTURES = new Set<SceneryShape>(['ship','raft','bridge','waterwheel','fishPen','farmBridge',
  'desertBridge','aqueduct','railPier','railGuideway','railTrain','salvageTug']);
const LAND_SCENERY = new Set<SceneryShape>(['tent','hut','stall','dome','farmStand','farmhouse',
  'tower','silo','pergola','packingShed','greenhouse','cottage','lodge','marketHall','hall','barn',
  'shrine','factory','hangar','clinic','cornerStore','office','railStop','tree','pine','fruitTree',
  'palm','cactus','mushroom','antenna','crate']);

export function requiresDryFoundation(form: Scenery) {
  return !WATER_STRUCTURES.has(form.shape) && (form.mass >= 26 || LAND_SCENERY.has(form.shape));
}

function inOutline(x: number, z: number, outline: readonly Point[]) {
  let inside = false;
  for (let i=0, j=outline.length-1; i<outline.length; j=i++) {
    const [ax,az] = outline[j], [bx,bz] = outline[i];
    if ((az > z) !== (bz > z) && x < ax+(bx-ax)*(z-az)/(bz-az)) inside = !inside;
  }
  return inside;
}

function shoreCrosses(outline: readonly Point[], [left,near,right,far]: Bounds) {
  for (let i=0; i<outline.length; i++) {
    const [ax,az] = outline[i], [bx,bz] = outline[(i+1)%outline.length];
    if (ax >= left && ax <= right && az >= near && az <= far) return true;
    for (const x of [left,right]) {
      if ((ax < x) === (bx < x)) continue;
      const z = az+(bz-az)*(x-ax)/(bx-ax);
      if (z >= near && z <= far) return true;
    }
    for (const z of [near,far]) {
      if ((az < z) === (bz < z)) continue;
      const x = ax+(bx-ax)*(z-az)/(bz-az);
      if (x >= left && x <= right) return true;
    }
  }
  return false;
}

// Build reservations from the same outlines and dimensions used by the ground mesh.
export function themeShoreline(theme: ThemeMap) {
  const water: { outline: readonly Point[]; bounds: Bounds }[] = [];
  const islands: typeof water = [];
  const bounded = (outline: readonly Point[]) => {
    const xs = outline.map(([x]) => x), zs = outline.map(([,z]) => z);
    const bounds: Bounds = [Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)];
    return { outline, bounds };
  };
  const add = (outline: readonly Point[]) => water.push(bounded(outline));
  const rectangle = (x: number, z: number, width: number, length: number) =>
    add(ribbonOutline([x,z-length/2],[x,z+length/2],width));
  for (const { outline } of themeBasins(theme)) add(outline);
  if (theme.id === 'pirate' || theme.id === 'desert') {
    for (const [row, cells] of theme.rows.entries()) {
      for (const [col, cell] of [...cells].entries()) {
        if (cell === '~') continue;
        const x = (col-3)*THEME_CELL, z = (row-3)*THEME_CELL;
        if (theme.id === 'pirate') islands.push(bounded(pirateIslandOutline(row,col)));
        if (theme.id === 'desert' && districtAt(theme,col,row).layout === 'garden') rectangle(x+2.2,z,1.1,25);
      }
    }
  }
  if (theme.landform && theme.landform.surface !== 'moonway' && theme.landform.surface !== 'reef') {
    waterwayOutlines(theme.landform.path,theme.landform.width,14).forEach(add);
  }
  if (theme.id === 'farm') waterwayOutlines(FARM_CREEK,FARM_CREEK_WIDTH,12).forEach(add);
  if (theme.id === 'cyberpunk') {
    const { x, from, to, width } = CYBER_CANAL;
    rectangle(x,(from+to)/2,width,to-from);
  }

  return (x: number, z: number, hw: number, hl: number) => {
    const footprint: Bounds = [x-hw,z-hl,x+hw,z+hl];
    const [left,near,right,far] = footprint;
    for (const { outline, bounds: [ax,az,bx,bz] } of water) {
      if (right < ax || left > bx || far < az || near > bz) continue;
      if (inOutline(x,z,outline) || shoreCrosses(outline,footprint)) return false;
    }
    if (theme.id !== 'pirate') return true;
    return islands.some(({outline,bounds: [ax,az,bx,bz]}) =>
      left >= ax && near >= az && right <= bx && far <= bz && inOutline(x,z,outline) && !shoreCrosses(outline,footprint));
  };
}

const BUILDING_SITES: Record<DistrictLayout, readonly Point[]> = {
  court: [[-7,-7],[7,-7],[7,7],[-7,7],[-8,0],[8,0],[0,8],[0,-8]],
  lanes: [[-7,-8],[7,-7],[-7,7],[7,8],[-7,0],[7,0],[0,9],[0,-9]],
  grove: [[-6,-4],[5,-8],[6,5],[-5,8],[-9,5],[9,-1],[1,9],[1,-9]],
  yard: [[-7,-7],[1,-7],[8,-7],[-6,7],[6,7],[9,1],[-9,0],[0,9]],
  dock: [[-7,-5],[1,-7],[8,-4],[-7,7],[1,7],[8,7],[-9,0],[7,0]],
  terrace: [[-7,-8],[2,-8],[8,-6],[-8,2],[7,2],[-6,8],[1,8],[8,8]],
  alley: [[-8,-7],[8,-7],[-8,7],[8,7],[-8,0],[8,0],[0,-9],[0,9]],
  plaza: [[0,0],[-9,-8],[9,-7],[0,-9],[-8,8],[8,8],[-9,0],[9,0]],
  canal: [[3,0],[6,-8],[6,8],[-5,-7],[-5,7],[1,-8],[1,8],[-5,0]],
  garden: [[-6,-7],[6,-7],[0,7],[-9,3],[8,4],[0,-8],[-6,7],[6,7]],
  saltworks: [[-7,-8],[5,-8],[-7,5],[5,7],[8,0],[-8,0],[0,8],[0,-8]],
  canyon: [[0,0],[7,-8],[-8,-7],[-7,7],[8,8],[8,1],[-8,-1],[0,-8]],
  farmMarket: [[-7,-7],[8,-7],[-7,7],[7,7],[0,-9],[-9,0],[9,0],[0,8]],
  fishPonds: [[-7,-6],[-7,6],[-6,0],[-3,7],[-3,-7],[0,9],[0,-9],[7,0]],
};

const CLUSTERS: Record<DistrictLayout, readonly Point[]> = {
  court: [[-8,-8],[8,-8],[-8,8],[8,8],[0,-9],[0,9],[-9,0],[9,0]],
  lanes: [[-9,-8],[-5,-2],[-8,6],[8,-8],[5,1],[9,7]],
  grove: [[-7,-7],[7,-6],[-5,7],[7,6],[-10,2],[1,0]],
  yard: [[-8,-7],[0,-8],[8,-8],[-8,5],[0,6],[8,5]],
  dock: [[-8,-8],[0,-8],[8,-8],[-8,1],[0,2],[8,2],[-6,9],[6,9]],
  terrace: [[-8,-9],[-1,-9],[7,-7],[-8,0],[5,0],[-6,8],[1,7],[8,8]],
  alley: [[-8,-8],[-7,-1],[-8,8],[7,-8],[6,1],[7,8],[0,-10],[0,9]],
  plaza: [[-10,-7],[9,-7],[-9,8],[9,8],[0,-11],[0,10],[-10,0],[10,0]],
  canal: [[-6,-8],[1,-9],[8,-8],[-6,2],[6,1],[-6,9],[1,9],[8,8]],
  garden: [[-7,-7],[7,-7],[-8,1],[7,2],[-6,8],[6,8],[0,5]],
  saltworks: [[-8,-8],[0,-8],[8,-8],[-8,7],[0,7],[8,7]],
  canyon: [[-9,-8],[-6,-2],[-9,6],[7,9],[9,4],[7,-7]],
  farmMarket: [[-8,-8],[0,-10],[8,-8],[-8,0],[8,0],[-8,8],[0,9],[8,8]],
  fishPonds: [[-8,-7],[-5,2],[-8,8],[6,-8],[6,8],[8,0]],
};

const LANDMARK_EDGE_SITES: readonly Point[] = [
  [-10,-10],[10,-10],[-10,10],[10,10],[-10,0],[10,0],[0,-10],[0,10],
];

export function themeSpawns(theme: ThemeMap): Spawn[] {
  const spawns: Spawn[] = [];
  const dryFoundation = themeShoreline(theme);
  const place = (scenery: Scenery, x: number, z: number, yaw = 0, moving = false, color = 0, repeatedProp = false) => {
    const route = moving ? { x, z, yaw, length: 4.2, speed: .82, offset: 1 } : undefined;
    const afloat = (scenery.shape === 'raft' || scenery.shape === 'ship') &&
      (route ? [0,.25,.50,.75,1] : [0]).every(t =>
        !dryFoundation(x+Math.sin(yaw)*t*(route?.length ?? 0),z+Math.cos(yaw)*t*(route?.length ?? 0),0,0));
    const y = afloat ? themeWaterElevation(theme.id) : undefined;
    spawns.push({ kind: 'scenery', scenery, color, x, z, y, yaw, route, repeatedProp });
  };
  const base = theme.props;
  const cyber = theme.id === 'cyberpunk';
  const desert = theme.id === 'desert';
  const farm = theme.id === 'farm';
  const common = base.slice(0,7);
  const landform = theme.landform;
  const cut = landform && landform.surface !== 'glacier' && landform.surface !== 'moonway' && landform.surface !== 'reef'
    ? pathSegments(landform.path) : [];
  // Starter pickups follow the existing intro route and reserve that route from district props.
  for (let line = 0; line < 3; line++) {
    for (let i = 0; i < 12; i++) {
      place(base[(line+i)%3 ? 0 : 1], -8.7+i*.67, 9.56+line*.86, 0, false, cyber ? (line+i)%5+1 : 0);
    }
  }
  const authored: ScenerySpawn[] = [];
  if (cyber) {
    CYBER_RAIL_LINES.forEach((line, index) => authored.push(...railSpawns(line,index+1)));
  }
  if (desert) authored.push(...desertSpawns(theme));
  if (farm) authored.push(...farmSpawns(theme));
  const { signature } = theme;
  authored.push({ kind: 'scenery', scenery: signature.form, x: signature.x, z: signature.z, yaw: 0, color: 0 });
  spawns.push(...authored);
  const authoredFootprints = authored.filter(spawn =>
    !spawn.route?.journey && spawn.scenery.shape !== 'railTrain' && spawn.scenery.shape !== 'railGuideway')
    .map(spawn => {
      const form = spawn.scenery;
      const cos = Math.cos(spawn.yaw), sin = Math.sin(spawn.yaw), sweep = spawn.route?.length ?? 0;
      const padding = form === signature.form ? 2.5 : .16;
      return [spawn.x+sin*sweep*.5,spawn.z+cos*sweep*.5,
        (form.width*Math.abs(cos)+(form.length+sweep)*Math.abs(sin))*.5+padding,
        (form.width*Math.abs(sin)+(form.length+sweep)*Math.abs(cos))*.5+padding] as const;
    });
  const feature = MAP_FEATURES[theme.id];
  spawns.push(...feature.spawns);
  authoredFootprints.push([feature.x,feature.z,FEATURE_HALF_WIDTH,FEATURE_HALF_LENGTH]);
  const [interactionX,interactionZ,interactionWidth,interactionLength] = interactionLot(theme.id);
  authoredFootprints.push([interactionX,interactionZ,interactionWidth,interactionLength]);
  for (const [row, cells] of theme.rows.entries()) {
    for (let col = 0; col < cells.length; col++) {
      const cell = cells[col];
      if (cell === '~') continue;
      const x = (col-3)*THEME_CELL, z = (row-3)*THEME_CELL, start = cell === 's';
      if (farm && [FARM_YARDS.orchard,FARM_YARDS.market,FARM_YARDS.depot]
        .some(([yardX,yardZ]) => x === yardX && z === yardZ)) continue;
      const district = districtAt(theme, col, row);
      const districtTint = theme.districts.indexOf(district)+1;
      const anchor = district.col === col && district.row === row;
      const bounds: [number, number, number, number][] = [];
      const countBefore = spawns.length;
      if (start) bounds.push([-5,10.3,5.8,2.2]);
      if (cyber) {
        const { x: channelX, from, to, width } = CYBER_CANAL;
        bounds.push([channelX-x,(from+to)*.5-z,width*.5+.45,(to-from)*.5]);
      }
      for (const [px,pz,pw,pl] of authoredFootprints) {
        if (Math.abs(px-x) < THEME_CELL/2+pw && Math.abs(pz-z) < THEME_CELL/2+pl) bounds.push([px-x,pz-z,pw,pl]);
      }
      let blockedByWater = false;
      const tryPlace = (form: Scenery, dx: number, dz: number, turn = 0, moving = false, repeatedProp = false) => {
        const hw = (turn % 2 ? form.length : form.width)*.5+.20 + (moving ? 2.1*(turn%2) : 0);
        const hl = (turn % 2 ? form.width : form.length)*.5+.20 + (moving ? 2.1*(1-turn%2) : 0);
        const centerX = dx + (moving ? 2.1*Math.sin(turn*Math.PI/2) : 0);
        const centerZ = dz + (moving ? 2.1*Math.cos(turn*Math.PI/2) : 0);
        if (Math.abs(centerX)+hw > 13.4 || Math.abs(centerZ)+hl > 13.4 ||
            bounds.some(([px,pz,pw,pl]) => Math.abs(centerX-px)<hw+pw && Math.abs(centerZ-pz)<hl+pl)) return false;
        if (!moving && requiresDryFoundation(form) && !dryFoundation(x+centerX,z+centerZ,hw,hl)) {
          blockedByWater = true;
          return false;
        }
        const corridors = desert ? CANYON_SEGMENTS : farm ? FARM_CREEK_SEGMENTS :
          cyber && form.height > RAIL_DECK-.75 ? CYBER_RAIL_LINES :
          form.shape === 'raft' || form.shape === 'ship' || form.shape === 'bridge' ? [] : cut;
        const corridorWidth = desert ? DESERT_GORGE_WIDTH : farm ? FARM_CREEK_WIDTH :
          landform ? landform.width : RAIL_WIDTH;
        for (const line of corridors) {
            const px = x+centerX-line.from[0], pz = z+centerZ-line.from[1];
            const along = px*line.dx+pz*line.dz, side = px*line.dz-pz*line.dx;
            const alongMargin = hw*Math.abs(line.dx)+hl*Math.abs(line.dz);
            const sideMargin = hw*Math.abs(line.dz)+hl*Math.abs(line.dx);
            if (along > -alongMargin && along < line.length+alongMargin &&
                Math.abs(side) < corridorWidth/2 + sideMargin) return false;
        }
        if (farm) {
          for (const line of FARM_DELIVERY_SEGMENTS) {
            const px = x+centerX-line.from[0], pz = z+centerZ-line.from[1];
            const along = px*line.dx+pz*line.dz, side = px*line.dz-pz*line.dx;
            const alongMargin = hw*Math.abs(line.dx)+hl*Math.abs(line.dz);
            const sideMargin = hw*Math.abs(line.dz)+hl*Math.abs(line.dx);
            if (along > -alongMargin && along < line.length+alongMargin &&
                Math.abs(side) < FARM_DELIVERY_WIDTH/2 + sideMargin) return false;
          }
        }
        bounds.push([centerX,centerZ,hw,hl]);
        let tint = 0;
        if (districtTint && common.indexOf(form) >= 0) {
          const swatch = Math.abs(Math.round((x+dx)*17.3+(z+dz)*31.7));
          tint = !cyber || swatch%4 < 2 ? districtTint : (swatch%CYBER_STREET_PAINT.length)+1;
        }
        place(form,x+dx,z+dz,turn*Math.PI/2,moving,tint,repeatedProp);
        return true;
      };
      const variant = (row*5 + col*7 + theme.id.length) % 4;
      if (cell === '*') tryPlace(base[6],0,0,variant);
      const sites = BUILDING_SITES[district.layout];
      const structures = anchor ? [district.props[6],district.props[5],district.props[4],base[cell==='b'?5:4]] :
        start ? [district.props[4]] :
        [base[cell==='b'?5:4],district.props[4],district.props[5]];
      // Place the unique landmark before the smaller structures claim its site.
      const landmark = anchor && LANDMARK_SIZES[structures[0].shape];
      const centeredLandmark = landmark && tryPlace(structures[0],0,0,0);
      if (anchor && district.props[3].vehicle) {
        tryPlace(district.props[3],-2.1,9.2,1,true) || tryPlace(district.props[3],2,-8.5,0,true);
      }
      if (base[3].vehicle && !start && cell !== '*') tryPlace(base[3],0,1.8,0,true);
      if (base[4].vehicle && !start && cell !== '*') tryPlace(base[4],0,0,0,true);
      for (const [index, form] of structures.entries()) {
        if (centeredLandmark && index === 0) continue;
        blockedByWater = false;
        const offset = anchor ? 0 : variant;
        let placed = false;
        for (let i=0; i<sites.length; i++) {
          const [dx,dz] = sites[(i+index+offset)%sites.length];
          if (tryPlace(form,dx,dz,variant)) {
            placed = true;
            break;
          }
        }
        if (!placed && anchor && (farm || landform)) {
          placed = LANDMARK_EDGE_SITES.some(([dx,dz]) => tryPlace(form,dx,dz,variant));
        }
        if (!placed && blockedByWater) {
          // Search both banks of the same lot before giving up its building.
          for (const dx of [-8,-4,0,4,8]) {
            if ([-8,-4,0,4,8].some(dz => tryPlace(form,dx,dz,variant))) break;
          }
        }
      }
      const clusters = CLUSTERS[district.layout];
      const local = [...district.props.slice(0,4), ...base.slice(0,4)];
      let seed = 1 + (row*7+col)*5519 + theme.id.length*1091;
      const random = () => {
        seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
        return seed / 4294967296;
      };
      // Cycle through the roster on successful placements so small objects cannot crowd it out.
      let next = 3;
      const placedForms = new Set<Scenery>();
      const limit = start ? 42 : 60+Math.floor(random()*12);
      for (let attempt=0; attempt<480 && spawns.length-countBefore<limit; attempt++) {
        const [cx,cz] = clusters[Math.floor(random()*clusters.length)];
        const dx = cx+(random()-.5)*8, dz = cz+(random()-.5)*8;
        const form = local[next];
        if (tryPlace(form,dx,dz,Math.floor(random()*4),false,!start && placedForms.has(form))) {
          placedForms.add(form);
          next = (next+1)%local.length;
        }
      }
    }
  }
  return spawns;
}
