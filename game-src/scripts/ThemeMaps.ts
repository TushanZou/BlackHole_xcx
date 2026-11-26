import type { Scenery, SceneryShape, Spawn } from './World';

type Point = readonly [number, number];
type Prop = readonly [label: string, shape: SceneryShape, main: number, accent: number, vehicle?: boolean];
type ThemeId = 'grassland' | 'forest' | 'desert' | 'cyberpunk' | 'pirate' | 'snow' | 'volcano' | 'farm' | 'space' | 'ruins';
type ThemeTemplate = {
  id: ThemeId; name: string; detail: string; ground: number; patch: number; terrain: number;
  path: number; sky: number; accent: number; rows: readonly string[];
  paths: readonly (readonly Point[])[]; props: readonly Prop[];
};
export type ThemeMap = Omit<ThemeTemplate, 'props'> & { props: readonly Scenery[] };
export type MapChoice = { id: string; name: string; detail: string; accent: number };

const TEMPLATES: ThemeTemplate[] = [
  {
    id: 'grassland', name: '风吹草原', detail: '牧草营地 · 风车磨坊',
    ground: 0x8DA75E, patch: 0xA8BC70, terrain: 0x5B9F9C, path: 0xD0BA82, sky: 0xAEC69A, accent: 0xDDE69A,
    rows: ['aa~~aab','aab~aba','a~a~a*a','abasaab','aaab~aa','a*a~~ab','abaa~aa'],
    paths: [[[-100,12],[-44,9],[-14,9],[16,18],[56,12],[100,33]], [[-54,-88],[-38,-36],[-36,10],[-52,64],[-72,93]]],
    props: [
      ['草籽袋','seed',0xCBB779,0xE8D59A], ['野花丛','flower',0x638A54,0xF1CA67],
      ['牧草卷','drum',0xD8B254,0xF5D38A], ['草原路碑','totem',0x92745A,0xE8CB88],
      ['游牧帐篷','tent',0xE8CFA2,0xBA775D], ['牧场木屋','hut',0xA87651,0x697D53],
      ['风车磨坊','windmill',0xCEAC86,0xF3E7C5],
    ],
  },
  {
    id: 'forest', name: '深绿森林', detail: '林中溪谷 · 巨杉',
    ground: 0x506C4B, patch: 0x67835A, terrain: 0x375F68, path: 0xAA8867, sky: 0x89A694, accent: 0xB5DC9E,
    rows: ['baabaa*','a~~~aba','a~aabaa','b~asbaa','a~aaaba','a~~abaa','ba~a*ab'],
    paths: [[[-92,-72],[-61,-40],[-27,-21],[-16,11],[24,27],[60,15],[96,45]], [[-20,-100],[-5,-60],[-15,-22],[-16,11],[-35,44],[0,95]]],
    props: [
      ['松果','seed',0x996348,0xC08A5E], ['红伞蘑菇','mushroom',0xE0A878,0xBD5D59],
      ['倒木','log',0x8C6D4D,0xCB9B67], ['林中小树','tree',0x476F54,0x729662],
      ['护林木屋','hut',0x81664C,0x4D6F5B], ['林间瞭望台','tower',0x937552,0xDBC39B],
      ['巨杉','pine',0x365A49,0x62855D],
    ],
  },
  {
    id: 'desert', name: '金砂沙漠', detail: '绿洲商道 · 金字塔',
    ground: 0xC5A064, patch: 0xDBBC7E, terrain: 0x65A797, path: 0xE4C798, sky: 0xD9C38B, accent: 0xFFE09D,
    rows: ['aaaab*a','abaaaab','aa~aaba','a~~sbaa','ab~~aaa','bbaaaba','a*aabba'],
    paths: [[[-98,31],[-56,40],[-19,13],[18,-15],[63,-30],[98,-18]], [[-66,-92],[-45,-57],[-15,-27],[-19,13],[-8,51],[25,99]]],
    props: [
      ['沙岩碎片','rock',0xB08255,0xE9BE84], ['陶罐','drum',0xB9704D,0xE0A678],
      ['仙人掌','cactus',0x5F906C,0xA4B46D], ['商旅棚','stall',0xDDB88E,0xB76F5B],
      ['砂岩拱门','arch',0xCA9A65,0xE8C889], ['绿洲石屋','hut',0xD1A97D,0xA87858],
      ['金字塔','pyramid',0xCCA56A,0xF3D596],
    ],
  },
  {
    id: 'cyberpunk', name: '霓虹城', detail: '赛博街巷 · 光塔',
    ground: 0x292C47, patch: 0x3E405E, terrain: 0x273357, path: 0x605377, sky: 0x464564, accent: 0x82EEE7,
    rows: ['abb~b*a','abaabbb','babaab~','bbbsabb','~abbaba','a*bbaba','bba~abb'],
    paths: [[[-100,9],[100,9]], [[-40,-100],[-40,100]], [[28,-100],[28,100]], [[-100,-49],[100,-49]], [[-100,56],[100,56]]],
    props: [
      ['数据方块','crate',0x4D6688,0x78E5DF], ['霓虹灯箱','lantern',0x594780,0xEC8DD3],
      ['能源柱','pillar',0x505A82,0x91ECE3], ['悬浮车','hover',0x5D538D,0x82F3E9,true],
      ['霓虹商亭','stall',0x545A86,0xE681CC], ['玻璃高塔','tower',0x4B5281,0x93DCE8],
      ['霓虹光塔','tower',0x53537F,0xF4A5DC],
    ],
  },
  {
    id: 'pirate', name: '海盗湾', detail: '岛屿栈桥 · 桅帆船',
    ground: 0x5EA6A0, patch: 0xD9C189, terrain: 0x46868D, path: 0xAD865E, sky: 0x8BC7C0, accent: 0xF0CD89,
    rows: ['aa~baa*','aba~aba','aa~a~aa','aabsaba','a~ab~ab','baab~aa','a*~aaba'],
    paths: [[[-100,11],[-42,11],[-10,11],[16,-8],[48,-8],[75,18],[98,18]], [[-55,-95],[-55,-37],[-42,-12],[-42,45],[-54,69],[-54,100]], [[57,-100],[57,10],[77,53],[77,100]]],
    props: [
      ['贝壳碎片','rock',0xE8C1A7,0xF5E5C9], ['绳索桶','drum',0x987153,0xD4AD73],
      ['藏宝箱','crate',0xAD7548,0xF1C972], ['码头灯','lantern',0x79584D,0xF3BF68],
      ['海盗快艇','ship',0x986246,0xF2DAC0,true], ['码头仓屋','barn',0xA07D5D,0x728276],
      ['桅帆船','ship',0x8B5746,0xF5E3BF],
    ],
  },
  {
    id: 'snow', name: '极光雪原', detail: '冻河营地 · 冰晶城堡',
    ground: 0xB8CFD9, patch: 0xE0E9E5, terrain: 0x77AABF, path: 0xB0B9C0, sky: 0xA7BFCF, accent: 0xDAF4F6,
    rows: ['aba~a*b','baa~~aa','abaaa~a','~basbab','aaabaa~','a*aa~ab','baa~aab'],
    paths: [[[-98,6],[-48,14],[-11,8],[21,-12],[63,-2],[100,12]], [[-65,91],[-46,56],[-11,8],[-22,-28],[-9,-56],[33,-100]]],
    props: [
      ['雪球','rock',0xEBF4EE,0xCEDDE4], ['冰晶簇','crystal',0x83B4CC,0xD7F4E9],
      ['雪人','snowman',0xEAF0E9,0xCB806A], ['积雪松','pine',0x5E8290,0xE3F0EB],
      ['雪地小屋','hut',0x9D8675,0xDDEAE7], ['补给站','barn',0x6A8B9E,0xCFDFE3],
      ['冰晶城堡','tower',0x8CB8D4,0xE6F6ED],
    ],
  },
  {
    id: 'volcano', name: '熔岩火山', detail: '玄武岩峡谷 · 熔核堡',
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
    id: 'farm', name: '丰收农场', detail: '田垄与果园 · 大谷仓',
    ground: 0xA0A769, patch: 0xA58660, terrain: 0x629E91, path: 0xDAC394, sky: 0xACC08D, accent: 0xF4DC92,
    rows: ['abaa~ba','abababa','aab*aba','aabsbaa','bbaaaba','ab~baba','aa~a*ba'],
    paths: [[[-100,9],[100,9]], [[-43,-100],[-43,100]], [[42,-100],[42,100]], [[-100,-53],[100,-53]], [[-100,61],[100,61]]],
    props: [
      ['南瓜','seed',0xDA9250,0x779557], ['果蔬箱','crate',0xA97852,0x9BAD55],
      ['干草捆','drum',0xD1AA56,0xF0D186], ['农用拖拉机','tractor',0x799266,0xD5BC81,true],
      ['农场温棚','dome',0xA7C8A1,0xD7CF99], ['粮仓','silo',0xC0BA93,0xA37A5C],
      ['大谷仓','barn',0xB06E59,0xE8C7A1],
    ],
  },
  {
    id: 'space', name: '月面基地', detail: '陨石坑与发射坪 · 运载火箭',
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
    id: 'ruins', name: '古代遗迹', detail: '苔石石阵 · 阶梯神庙',
    ground: 0x7F8B66, patch: 0xA39F80, terrain: 0x658F87, path: 0xC1B694, sky: 0xA7B29B, accent: 0xDCCCA1,
    rows: ['aa*abaa','bbaaa~b','aba~baa','abasaab','~~ababa','aaba~ab','baa*aab'],
    paths: [[[-100,-14],[-72,-14],[-72,11],[-10,11],[14,32],[44,32],[44,60],[97,60]], [[-37,99],[-37,54],[-10,11],[-10,-33],[17,-58],[55,-58],[55,-99]]],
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

export const THEME_CELL = 28;
export const THEMES: ThemeMap[] = TEMPLATES.map(template => ({
  ...template,
  props: template.props.map(([label, shape, main, accent, vehicle], tier) => {
    const [diameter, mass, width, length, height, duration] = SIZE[tier];
    return { id: template.id + '-' + tier, label, shape, main, accent, vehicle, diameter, mass, width, length, height, duration };
  }),
}));
export const MAP_CHOICES: readonly MapChoice[] = [
  { id: 'town', name: '老城区', detail: '住宅街区 · 镇政府', accent: 0xB8D0A4 },
  ...THEMES,
];

export function mapScoreKey(id: string) {
  return id === 'town' ? 'old-town-hole.score.v1' : 'old-town-hole.score.v1.' + id;
}

export function themeSpawns(theme: ThemeMap): Spawn[] {
  const spawns: Spawn[] = [];
  const place = (tier: number, x: number, z: number, yaw = 0, moving = false) => {
    const scenery = theme.props[tier];
    const route = moving ? { x, z, yaw, length: 4.2, speed: .82, offset: 1 } : undefined;
    spawns.push({ kind: 'scenery', scenery, color: 0, x, z, yaw, route });
  };
  for (const [row, cells] of theme.rows.entries()) {
    for (let col = 0; col < cells.length; col++) {
      const cell = cells[col];
      if (cell === '~') continue;
      const x = (col-3)*THEME_CELL, z = (row-3)*THEME_CELL;
      const variant = (row*5 + col*7 + theme.id.length) % 4;
      const mainTier = cell === '*' ? 6 : cell === 'b' ? 5 : 4;
      if (cell !== 's') place(mainTier, x, z, variant*Math.PI/2);
      for (let j = -4; j <= 4; j++) {
        for (let i = -4; i <= 4; i++) {
          if (cell !== 's' && Math.abs(i) <= 2 && Math.abs(j) <= 2) continue;
          const mix = ((i+4)*7 + (j+4)*3 + variant) % 14;
          let dx = i*2.68, dz = j*2.67;
          if (theme.id === 'forest' || theme.id === 'grassland') {
            dx += Math.sin(j*1.4+variant)*.48;
            dz += Math.cos(i*1.2+variant)*.39;
          } else if (theme.id === 'desert' || theme.id === 'volcano') {
            dz += Math.sin(i*.78+j*.16)*.64;
          } else if (theme.id === 'pirate' || theme.id === 'snow') {
            dx += (j%2)*.42;
            dz += (i%2)*.37;
          }
          if (cell === 's' && (dz > 7 || (dx < 0 && dz > 0) || mix < 4)) continue;
          const tier = mix < 4 ? 0 : mix < 8 ? 1 : mix < 12 ? 2 : 3;
          place(tier, x+dx, z+dz, ((i+j+8)%4)*Math.PI/2);
        }
      }
      if (cell !== 's') {
        const tier = variant % 2 ? 3 : 2;
        place(tier, x-5.55, z-3.25);
        place(tier, x+5.55, z+3.25, Math.PI);
        // Keep moving vehicles inside the clearing and off the dense prop rows.
        if (theme.props[3].vehicle) place(3, x-2.7, z+5.8, Math.PI/2, true);
      }
    }
  }
  // The first three lines give the initial hole small targets in both directions.
  for (let line = 0; line < 3; line++) {
    for (let i = 0; i < 12; i++) {
      place((line+i)%3 ? 0 : 1, -8.7 + i*.67, 9.56 + line*.86);
    }
  }
  return spawns;
}
