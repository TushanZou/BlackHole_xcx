import { MAP_FEATURES } from './MapFeatures';
import type { Geometry } from './City';
import type { InteractionMotion, InteractionPoint as Point, MapInteraction, Route, SceneryShape, Spawn } from './World';

type MapId = keyof typeof MAP_FEATURES;
type Size = readonly [diameter: number, mass: number, width: number, length: number, height: number];
const SMALL: Size = [1.15,2,.61,.56,.56];
const MEDIUM: Size = [2.6,7,1.12,1.05,1.15];
const LARGE: Size = [4.2,19,2.03,1.65,1.48];
const CART: Size = [3.7,14,1.27,1.65,1.06];
const SLAB: Size = [3.9,13,2.3,.22,1.32];
const GOLD = 0xFFCD77;
const AQUA = 0x73E4D6;
const CREAM = 0xFFE8B1;
export const TOWN_SHORTCUT: Point = [-12.6, 14.7];

// Center, half-width and half-length of the second interaction's reserved lot.
const LOTS: Record<MapId, readonly [x: number,z: number,w: number,l: number,color: number]> = {
  town: [14,-57,4.8,4.5,0xD1C4AB], grassland: [84,-56,5.5,5.8,0xA6AC75],
  forest: [-84,-3,5.5,5.8,0x607D71], desert: [28,-68,5.3,5.4,0xBC9579],
  cyberpunk: [29,-66,5.4,5.1,0x403958], pirate: [56,70,5.5,5.7,0x756D60],
  snow: [-84,-42,5.7,5.6,0xA3BECA], volcano: [83,-14,5.4,5.7,0x6E5C5C],
  farm: [51,64,5.7,3.8,0x98A968], space: [84,-42,5.6,5.4,0x7A8795],
  ruins: [-27,-43,5.4,5.6,0xABA08A],
};

export const interactionLot = (id: MapId) => LOTS[id];

export function paintInteractionLot(g: Geometry, id: MapId) {
  const [x,z,w,l,color] = LOTS[id];
  g.plane(x,.022,z,w*2,l*2,color);
  for (const side of [-1,1]) {
    g.plane(x+side*(w-.25),.0224,z,.11,l*1.79,CREAM);
    g.plane(x+side*(w-.6),.0224,z+l-.55,.71,.19,CREAM);
  }
  if (id === 'town') {
    g.disk(x,.024,z,2.75,0xAA9787,28);
    g.disk(x,.025,z,2.50,0xC8B6A6,28);
    g.disk(x,.026,z,2.26,0xB5A797,28);
    const [gateX,gateZ] = TOWN_SHORTCUT;
    g.plane(gateX,.022,gateZ+1.05,3.4,5.7,0xA89C89);
    for (const side of [-1,1]) {
      g.plane(gateX+side*1.6,.023,gateZ+1.05,.09,5.7,CREAM);
      g.plane(gateX,.023,gateZ+side*.65,3.0,.08,GOLD);
    }
  }
  if (id === 'forest') {
    g.plane(x,.023,z-1.72,8.65,6.7,0x416D73);
    g.plane(x,.024,z+1.40,8.65,1.6,0xA18360);
    for (const offset of [-2.8,-1.4,0,1.4,2.8]) g.plane(x+offset,.025,z+1.40,.08,1.57,0x785F4B);
  }
}

function scene(id: MapId, index: number, name: string, hint: string, notice: string,
  mode: MapInteraction['mode'], { deadline, center }: { deadline?: number; center?: Point } = {}) {
  const {x,z,accent} = MAP_FEATURES[id];
  const [cx,cz] = center ?? (index ? LOTS[id] : [x,z]);
  const controls: Spawn[] = [];
  const stages: MapInteraction['stages'][number][] = [];
  let serial = 0;
  const world = ([px,pz]: Point): Point => [cx+px,cz+pz];
  const piece = (label: string, shape: SceneryShape, point: Point, size: Size = SMALL,
    main = accent, trim = CREAM, yaw = 0, decorative = false): Spawn => {
    const [x,z] = world(point);
    const [diameter,mass,width,length,height] = size;
    return { kind: 'scenery', x, z, yaw, color: 0, decorative, scenery: {
      id: `${id}-mechanism-${index}-${serial++}`, label, shape, diameter, mass, width, length, height,
      main, accent: trim, duration: mass > 10 ? .44 : .31,
      vehicle: shape === 'wagon' || shape === 'pony' || shape === 'tractor' || shape === 'deliveryRover',
    } };
  };
  const key = (point: Point, label: string, color = GOLD, height = .68) => {
    controls.push(piece(label,'mechanismKey',point,[1.32,2,.70,.68,height],0x425966,color));
  };
  const pad = (point: Point) => {
    controls.push(piece(name,'mechanismPad',point,[0,0,2.12,2.12,.024],0x273F49,AQUA,0,true));
  };
  const motion = (spawn: Spawn, to: Point, seconds: number,
    options: Omit<InteractionMotion,'to' | 'seconds'> & {hidden?: boolean; delay?: number; choice?: number} = {}) => {
    const {hidden,delay,choice,...movement} = options;
    stages.push({ spawn, hidden, delay, choice, motion: { to: world(to), seconds, ...movement } });
  };
  const reveal = (label: string, shape: SceneryShape, point: Point, size: Size, delay: number,
    color = accent) => {
    const reward = piece(label,shape,point,size,color);
    motion(reward,point,.31,{hidden:true,delay,fromY:-.075,arc:.22});
  };
  const route = (spawn: Spawn, points: readonly Point[], choice: number) => {
    if (!spawn.route?.journey) throw new Error(`${name} requires a scheduled route`);
    const legs = [ [spawn.x,spawn.z] as Point, ...points.map(world) ];
    const journey: Route['journey'] = { ...spawn.route.journey, park: true, legs: legs.slice(1).map(([x,z],i) => {
      const [fromX,fromZ] = legs[i];
      const length = Math.hypot(x-fromX,z-fromZ);
      const dx = (x-fromX)/length, dz = (z-fromZ)/length;
      return { x: fromX, z: fromZ, length, dx, dz, yaw: Math.atan2(dx,dz) };
    }) };
    stages.push({spawn,choice,route:{...spawn.route,journey,length:journey.legs.reduce((sum,leg) => sum+leg.length,0)}});
  };
  const finish = (barriers?: readonly Spawn[]): MapInteraction => ({ name, x: controls[0].x, z: controls[0].z,
    accent: mode === 'hold' ? AQUA : GOLD, hint, notice, mode, controls, stages, deadline, barriers });
  return { key,pad,piece,motion,reveal,route,finish };
}

const MAP_INTERACTIONS: Record<MapId, (spawns: readonly Spawn[]) => readonly MapInteraction[]> = {
  town: () => {
    const market = scene('town',0,'市集开张','吞掉配重 · 推车出摊','市集开张，两辆推车出摊','any');
    market.key([0,7.2],'摊棚卷帘配重');
    for (const [i,x] of [-3.6,3.6].entries()) {
      const shutter = market.piece('市集卷帘','mechanismSlab',[x,-5],SLAB,0xA97A62,0xF3CEAA);
      market.motion(shutter,[x,-5],.55,{toY:1.35});
      const cart = market.piece('市集送货推车','wagon',[x,-4.4],CART,0xA76A54);
      market.motion(cart,[x,3.15],2.4,{hidden:true,delay:.63+i*.28,faceTravel:true});
    }
    const fountain = scene('town',1,'喷泉寻物','吞掉排水塞 · 找池底藏物','喷泉退水，池底藏物显露','any');
    fountain.key([0,3.25],'喷泉排水塞');
    const water = fountain.piece('喷泉水面','mechanismPool',[0,0],[0,0,5,5,.12],0x67B7C6,0xD0ECD9,0,true);
    fountain.motion(water,[0,0],.9,{toY:-.16,vanish:true});
    for (const x of [-1.45,0,1.45]) fountain.reveal('许愿硬币','drum',[x,1.1],[.9,1,.38,.38,.16],.88,GOLD);
    fountain.reveal('喷泉许愿盒','crate',[0,-1.15],MEDIUM,1.03,0x9B7C56);

    const loading = scene('town',2,'卸货捷径','吞掉金色门锁 · 打开卸货侧门','卸货侧门已解锁','any',
      { center: TOWN_SHORTCUT });
    loading.key([0,-.43],'卸货侧门锁',GOLD,1.48);
    const gate = loading.piece('卸货侧门','mechanismSlab',[0,0],[0,0,3.4,.24,1.2],0x648982,GOLD,0,true);
    const left = loading.piece('卸货围栏','mechanismSlab',[-3.47,0],
      [0,0,3.72,.48,1.56],0x847467,0xD0B49A,0,true);
    const right = loading.piece('卸货围栏','mechanismSlab',[2.55,0],
      [0,0,1.8,.48,1.56],0x847467,0xD0B49A,0,true);
    loading.motion(gate,[-3.46,0],.62);
    return [market.finish(),fountain.finish(),loading.finish([gate,left,right])];
  },
  grassland: () => {
    const race = scene('grassland',0,'赛马起跑','选红牌或蓝牌 · 放出练习马','赛马起跑，去终点拦截','any');
    race.key([-1.4,6.55],'红色起跑牌',0xFF9078);
    race.key([1.4,6.55],'蓝色起跑牌',0x79D7EF);
    for (const [i,horse] of MAP_FEATURES.grassland.spawns.filter(spawn => spawn.route).entries()) {
      const lane = i === 0 ? -2.8 : 2.8;
      race.motion(horse,[5.75,lane],2.55,{hidden:true,choice:i,faceTravel:true});
    }
    const wind = scene('grassland',1,'测风放草','站在测风圆标 · 放下草捆','风向转变，草捆滚下坡','hold');
    wind.pad([0,3.75]);
    for (const [i,x] of [-3.2,0,3.2].entries()) {
      const flag = wind.piece('逐风测向旗','flag',[x,-3.9],MEDIUM,0x785E44,0xFFF2AF);
      wind.motion(flag,[x,-3.9],.55,{turn:Math.PI*.65});
      const hay = wind.piece('下坡干草捆','drum',[x,-2.35],MEDIUM,0xCFA75D,GOLD);
      wind.motion(hay,[x,2.2],1.55,{delay:.5+i*.17,arc:.23,faceTravel:true,pitch:Math.PI*2});
    }
    return [race.finish(),wind.finish()];
  },
  forest: () => {
    const bridge = scene('forest',0,'翻板栈桥','吞掉木楔 · 放下栈桥','桥板放下，菌菇篮滑落','any');
    bridge.key([0,5.5],'栈桥固定木楔');
    const plank = bridge.piece('林间翻板桥','mechanismSlab',[.05,-3.15],[4.3,15,2.2,.26,2.8],0x96714F,0xD6BA82);
    bridge.motion(plank,[.05,-3.15],.72,{pitch:-Math.PI/2});
    for (const [i,x] of [-.62,.62].entries()) {
      const basket = bridge.piece('滑落菌菇篮','basket',[x,-3.4],MEDIUM,0xA88556);
      bridge.motion(basket,[x,1.9],1.12,{hidden:true,delay:.7+i*.16,fromY:.52,arc:.18,faceTravel:true});
    }
    const float = scene('forest',1,'观鸟浮台靠岸','吞掉系缆扣 · 放浮台靠岸','观鸟浮台靠岸，器材可吞','any');
    float.key([0,4.3],'观鸟浮台系缆扣');
    const raft = float.piece('观鸟浮台','raft',[0,-3.6],[4.8,23,2.85,2.65,.86],0x695946,0xB8D1A3);
    float.motion(raft,[0,.75],1.35);
    for (const x of [-2.15,2.15]) float.reveal('浮台采样盒','crate',[x,1.1],SMALL,1.31,0x98A079);
    float.reveal('观鸟记录仪','antenna',[0,2.95],MEDIUM,1.53,0x77866A);
    return [bridge.finish(),float.finish()];
  },
  desert: () => {
    const salt = scene('desert',0,'盐池放水','吞掉排水塞 · 打开盐池','盐池退水，露出两色盐晶','any');
    salt.key([-.15,6.18],'盐池排水塞');
    const pools = [[-4.8,-3.4,0xA7C8C5],[4.8,3.4,0xBAA9BF]] as const;
    for (const [i,[x,z,color]] of pools.entries()) {
      const water = salt.piece('晒场池水','mechanismSlab',[x,z],[0,0,4.3,3.45,.043],color,color,0,true);
      salt.motion(water,[x,z],.67,{delay:i*.44,toY:-.1,vanish:true});
      salt.reveal('盐池小晶簇','crystal',[x,z],SMALL,.66+i*.44,color);
      salt.reveal('盐池大晶簇','crystal',[x+1.35,z+1.04],LARGE,.82+i*.44,i ? 0xDEA9A6 : 0xF0EBE0);
    }
    const dig = scene('desert',1,'筛沙找化石','站在考古圆标 · 筛出化石','筛架抖开沙土，化石显露','hold');
    dig.pad([0,3.75]);
    const sieve = dig.piece('考古筛架','saltRack',[0,-2.6],LARGE,0x9E7653,0xDEBF96);
    dig.motion(sieve,[0,-2.6],.58,{pitch:-.37});
    dig.reveal('筛出骨片','rock',[-2.9,1.7],SMALL,.49,0xE3CFAC);
    dig.reveal('筛出小化石','fossil',[0,1.05],MEDIUM,.69,0xD7B892);
    dig.reveal('砂层化石标本','fossil',[2.9,1.4],LARGE,.89,0xE5CDA8);
    return [salt.finish(),dig.finish()];
  },
  cyberpunk: () => {
    const depot = scene('cyberpunk',0,'快递改道','吞掉供电盒 · 让机器人改道','维修线路亮起，快递机器人改道','any');
    depot.key([0,6.95],'分拣线供电盒',0xEBA9FF);
    for (const [i,robot] of MAP_FEATURES.cyberpunk.spawns.filter(spawn => spawn.route).entries()) {
      const sign = depot.piece('维修线路灯条','mechanismSlab',[i ? 5 : -5,5.25],
        [0,0,3,.24,.026],0x72E8C7,0x72E8C7,0,true);
      depot.motion(sign,[i ? 5 : -5,5.25],.24,{hidden:true});
      depot.motion(robot,[i ? 6.85 : -6.85,i ? 4.9 : -4.9],2.02,
        {delay:i*.17,faceTravel:true});
    }
    const ads = scene('cyberpunk',1,'全息广告换面','站在校准环 · 翻转广告屏','广告屏换面，投影模块推出','hold');
    ads.pad([0,3.7]);
    const screen = ads.piece('全息翻面广告屏','mechanismSlab',[0,-2.55],[5.6,23,4.5,.38,2.6],0x886BCE,0xEFA0FF);
    ads.motion(screen,[0,-2.55],.84,{turn:Math.PI});
    for (const [i,x] of [-2.85,-.95,.95,2.85].entries()) {
      const module = ads.piece('广告投影模块','hologram',[x,-1.15],i%2 ? MEDIUM : SMALL,0x7461AB,0x91E8ED);
      ads.motion(module,[x,1.55],.65,{hidden:true,delay:.6+i*.13});
    }
    return [depot.finish(),ads.finish()];
  },
  pirate: () => {
    const lift = scene('pirate',0,'沉船打捞','吞掉绞盘锁销 · 吊起货箱','打捞吊机把货箱送上栈桥','any');
    lift.key([0,6.78],'打捞绞盘锁销');
    const arm = lift.piece('打捞吊臂','mechanismSlab',[1.75,4.1],[4.8,22,.24,.25,2.6],0x715944,0xE6C887);
    lift.motion(arm,[1.75,4.1],.65,{turn:1.22,pitch:.83});
    for (const [i,x] of [-1.05,1.05].entries()) {
      const crate = lift.piece('沉船打捞箱','crate',[x,-.45],i ? MEDIUM : SMALL,0xA2815E);
      lift.motion(crate,[x,4.85],1.25,{hidden:true,delay:.45+i*.64,fromY:-.22,arc:1.47});
    }
    const light = scene('pirate',1,'灯塔找暗礁','站在灯标 · 照出暗礁货物','灯光扫过暗礁，标出三处船货','hold');
    light.pad([0,4.25]);
    const beam = light.piece('礁灯光束','mechanismSlab',[0,-2.35],[0,0,.56,5.15,.028],0xF7D778,0xFFE7A7,0,true);
    light.motion(beam,[0,-1.65],1.45,{hidden:true,turn:Math.PI*.8,vanish:true});
    for (const [i,x] of [-3.2,0,3.2].entries()) {
      light.reveal('暗礁标记浮标','lantern',[x,-1.8],SMALL,.24+i*.45,0xE5AE66);
      light.reveal('暗礁货箱','cargo',[x,.25],i === 1 ? LARGE : MEDIUM,.44+i*.45,0xAA8567);
    }
    return [lift.finish(),light.finish()];
  },
  snow: () => {
    const curl = scene('snow',0,'冰壶出发','吞掉挡板 · 放出三颗冰壶','冰壶出发，沿赛道截吞','any');
    curl.key([1.45,6.58],'冰壶赛道挡板',0xFF9C89);
    for (const [i,x] of [-3.62,-2.25,-.87].entries()) {
      const stone = curl.piece('滑行冰壶','curlingStone',[x,4.15],[1.1,2,.65,.65,.34],0xB7C4CA,
        i === 1 ? 0x76B8E2 : 0xE58A77);
      curl.motion(stone,[x,-3.95+i*.3],1.35+i*.3,{hidden:true,delay:.07+i*.22,turn:.65});
    }
    const rescue = scene('snow',1,'开启救援车库','吞掉车库锁块 · 打开卷门','救援车库打开，补给可吞','any');
    rescue.key([0,4.1],'救援车库锁块',0xFF9079);
    const shutter = rescue.piece('救援车库卷门','mechanismSlab',[0,-.65],[5.5,24,4.4,.27,2.45],0x7C93A8,0xF2CDB0);
    rescue.motion(shutter,[0,-.65],.74,{toY:2.55});
    const signal = rescue.piece('车库通行灯','lantern',[2.7,-.86],MEDIUM,0x395669,0xF6876D,0,true);
    rescue.motion(signal,[2.7,-.86],.28,{toY:-1.3,vanish:true});
    const green = rescue.piece('救援通行绿灯','lantern',[2.7,-.86],SMALL,0x395669,0x89E5B3,0,true);
    rescue.motion(green,[2.7,-.86],.22,{hidden:true,delay:.23});
    rescue.reveal('冬季应急补给包','crate',[-3.28,1.35],SMALL,.51,0xE9A480);
    rescue.reveal('雪地救援补给袋','seed',[3.1,2.72],SMALL,.72,0xCD7B6C);
    rescue.reveal('履带救援车','tractor',[0,-3.25],[5.7,29,1.83,2.8,1.7],.78,0xE28871);
    return [curl.finish(),rescue.finish()];
  },
  volcano: () => {
    const cast = scene('volcano',0,'铸件冷却','吞掉挡块 · 冷却铸件','冷却完成，铸件滑向接料台','any');
    cast.key([0,7.25],'冷却阀门挡块');
    for (const [i,x] of [-2.13,2.13].entries()) {
      const hot = cast.piece('炽热铸件','mechanismSlab',[x,-5.35],[0,0,.78,.81,.41],0xD9684E,0xFFBE6A,0,true);
      cast.motion(hot,[x,-5.35],.48,{delay:i*.34,toY:-.46,vanish:true});
      const cooled = cast.piece('冷却槽铸件','rock',[x,-5.35],i ? MEDIUM : SMALL,0x625B6C,0xBAA2B3);
      cast.motion(cooled,[x,5.62],1.26,{hidden:true,delay:.48+i*.34,faceTravel:true});
    }
    const station = scene('volcano',1,'观测台展开','站在测温圆标 · 展开观测台','观测台展开，探头和岩样可吞','hold');
    station.pad([0,4.18]);
    const desk = station.piece('折叠测温观测台','mechanismSlab',[0,-2.88],[4.5,18,3.5,.24,2.23],0x8B6860,0xE3AA78);
    station.motion(desk,[0,-2.88],.69,{pitch:-Math.PI/2});
    station.reveal('熔岩测温探头','antenna',[-2.9,.8],MEDIUM,.65,0xBF8870);
    station.reveal('岩样采集箱','crate',[0,1.78],SMALL,.84,0xDDA472);
    station.reveal('观测站岩样保温箱','cargo',[2.7,.55],LARGE,1.04,0x786669);
    return [cast.finish(),station.finish()];
  },
  farm: spawns => {
    const honey = scene('farm',0,'蜂蜜装箱','站在装箱标记 · 翻出蜂蜜罐','装箱台翻转，蜂蜜准备好了','hold');
    honey.pad([0,2.6]);
    const turntable = honey.piece('蜂蜜装箱转台','mechanismSlab',[0,-3.11],
      [3.45,12,2.73,1.72,.52],0xAF814A,0xF1C674);
    honey.motion(turntable,[0,-3.11],.78,{turn:Math.PI});
    for (const [i,x] of [-2.35,-.78,.78,2.35].entries()) {
      honey.reveal('新装蜂蜜罐','pot',[x,3.12],SMALL,.49+i*.16,0xD9A454);
    }
    honey.reveal('蜂蜜装货箱','crate',[0,1.55],MEDIUM,1.15,0xC9A36A);
    const cows = scene('farm',1,'牧场开栏','吞掉门栓 · 让奶牛换路线','牧场开栏，奶牛转向喂料区','any');
    cows.key([0,2.48],'喂料围栏门栓');
    const gate = cows.piece('喂料区侧门','fence',[0,-.62],[3.65,13,2.72,.41,1.05],0xA78560,0xE2CA92);
    cows.motion(gate,[1.28,-.92],.58,{turn:Math.PI/2});
    for (const [i,cow] of spawns.filter(spawn => spawn.kind === 'scenery' && spawn.scenery.shape === 'cow' && spawn.route).entries()) {
      cows.motion(cow,[-3.2+i*3.18,-2.15],2.7+i*.36,{delay:.57+i*.32,faceTravel:true});
    }
    return [honey.finish(),cows.finish()];
  },
  space: () => {
    const port = scene('space',0,'样本车改泊','吞导航灯 · 样本车改泊（45秒前）','备用卸货位启用，样本车将改泊','any',
      { deadline: 45 });
    port.key([-2.55,5.2],'左道导航灯',0x85DCFC);
    port.key([2.55,5.2],'右道导航灯',0x85DCFC);
    for (const [i,rover] of MAP_FEATURES.space.spawns.filter(spawn => spawn.route).entries()) {
      const sign = i ? 1 : -1;
      port.route(rover,[[sign*2.55,2.1],[sign*2.55,-4.36],[sign*5.85,-6.25]],i);
      const lamp = port.piece('备用卸货位导向灯','lantern',[sign*7.13,-6.31],
        [0,0,.44,.44,.61],0x526F7C,0x9BEDDB,0,true);
      port.motion(lamp,[sign*7.13,-6.31],.3,{hidden:true,choice:i});
    }
    const repair = scene('space',1,'检修台展开','站在检修圆标 · 展开太阳翼','太阳翼展开，维修部件可吞','hold');
    repair.pad([0,4.22]);
    for (const side of [-1,1]) {
      const panel = repair.piece('检修台太阳翼','panels',[side*1.2,-2.45],[4.8,23,2.48,1.62,1.88],0x57708E,0x9AF0F4);
      repair.motion(panel,[side*3.26,-2.5],.81,{turn:side*.61,pitch:.24});
      repair.reveal('应急电池组件','crate',[side*1.38,.65],SMALL,.7,0xCEB776);
    }
    repair.reveal('太阳翼检修货箱','cargo',[0,-.83],MEDIUM,1.02,0x8394AF);
    return [port.finish(),repair.finish()];
  },
  ruins: () => {
    const vault = scene('ruins',0,'双石锁','吞掉两块石锁 · 打开藏室','双石锁移除，藏室打开','all');
    vault.key([-4.97,5.3],'西探方石锁');
    vault.key([4.97,5.3],'东探方石锁');
    for (const side of [-1,1]) {
      const door = vault.piece('藏室石门','mechanismSlab',[side*.81,-3.88],
        [4.15,17,1.53,.27,1.83],0x968166,0xDDC49D);
      vault.motion(door,[side*.98,-3.88],.19,{choice:-1});
      vault.motion(door,[side*2.88,-3.88],.77,{delay:.22});
    }
    vault.reveal('藏室铭文石片','rock',[-1.1,-4.82],SMALL,.95,0xC99574);
    vault.reveal('藏室陶器','pot',[1.15,-4.83],MEDIUM,1.04,0xAE8A69);
    vault.reveal('藏室石箱','crate',[0,-2.23],LARGE,1.18,0xC8AB83);
    const wall = scene('ruins',1,'旋转壁画','站在石印 · 旋开壁画','壁画旋开，彩绘藏品显露','hold');
    wall.pad([0,4.11]);
    const fresco = wall.piece('旋转彩绘石壁','mosaicWall',[0,-2.75],
      [5.6,22,4.9,.92,2.37],0x9F876B,0xD0AF84);
    wall.motion(fresco,[0,-2.75],.93,{turn:Math.PI*.5});
    wall.reveal('彩绘石片','rock',[-2.65,.85],SMALL,.75,0xB08369);
    wall.reveal('墙后拼花板','mosaicWall',[2.48,.62],MEDIUM,.98,0xA57864);
    wall.reveal('墙后整块浮雕','mosaicWall',[0,-.4],LARGE,1.2,0xC4AA87);
    return [vault.finish(),wall.finish()];
  },
};

export function mapInteractions(id: string, spawns: readonly Spawn[]) {
  return MAP_INTERACTIONS[id as MapId](spawns);
}
