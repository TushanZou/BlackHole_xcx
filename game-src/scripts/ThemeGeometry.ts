import { Geometry } from './City';
import { THEME_CELL } from './ThemeMaps';
import type { ThemeMap } from './ThemeMaps';
import type { Scenery } from './World';

type Point = readonly [number, number];

function ribbon(g: Geometry, a: Point, b: Point, y: number, width: number, color: number) {
  const [ax, az] = a, [bx, bz] = b;
  const length = Math.hypot(bx-ax, bz-az);
  const x = (az-bz) * width / (2*length), z = (bx-ax) * width / (2*length);
  g.face([ax-x,y,az-z, ax+x,y,az+z, bx+x,y,bz+z, bx-x,y,bz-z], color);
}

function patch(g: Geometry, x: number, z: number, y: number, width: number, length: number, color: number, seed: number) {
  const points: number[] = [];
  for (let i=0; i<16; i++) {
    const angle = i * Math.PI / 8;
    const edge = 1 + Math.sin(angle*3 + seed) * .09 + Math.sin(angle*5 - seed) * .06;
    points.push(x+Math.cos(angle)*width*edge, y, z-Math.sin(angle)*length*edge);
  }
  g.face(points, color);
}

export function themeGround(theme: ThemeMap) {
  const g = new Geometry();
  g.plane(0,-.022,0,228,228,theme.ground);
  const built = theme.id === 'cyberpunk' || theme.id === 'farm' || theme.id === 'space' || theme.id === 'ruins';
  for (const [row, cells] of theme.rows.entries()) {
    for (let col=0; col<cells.length; col++) {
      const x = (col-3)*THEME_CELL, z = (row-3)*THEME_CELL, tile = cells[col];
      const seed = row*3.1 + col*1.7;
      if (tile === '~') {
        patch(g,x,z,.001,15.2,14.4,theme.terrain,seed);
        if (cells[col+1] === '~') ribbon(g,[x,z],[x+THEME_CELL,z],.0007,16,theme.terrain);
        if (theme.rows[row+1]?.[col] === '~') ribbon(g,[x,z],[x,z+THEME_CELL],.0008,16,theme.terrain);
        const trace = theme.id === 'volcano' ? 0xFFB06C : theme.id === 'space' ? 0x64697D : theme.sky;
        for (let j=-1; j<=1; j++) {
          g.plane(x+j*4.1,.004,z+j*2.7,3.9+j*.7,.21,trace);
        }
        continue;
      }
      if (theme.id === 'pirate') {
        patch(g,x,z,.002,14.7,13.5,0xEAD7A5,seed);
        patch(g,x,z,.003,12.9,11.85,theme.patch,seed);
      } else if (built) {
        g.plane(x,.001,z,25.8,25.2,theme.patch);
      } else {
        patch(g,x,z,.002,11.4+(tile === '*' ? 2 : 0),12.8,theme.patch,seed);
      }

      switch (theme.id) {
      case 'grassland':
      case 'forest':
        for (let i=0; i<6; i++) {
          patch(g,x+(i%3-1)*7.3,z+(i<3 ? -7 : 7),.004,2.6,1.3,
            i%2 ? theme.ground : theme.patch,seed+i);
        }
        break;
      case 'desert':
        for (let i=-2; i<=2; i++) {
          ribbon(g,[x-10,z+i*2.4],[x-2,z+i*2.4-2.4],.005,.20,0xEACC94);
          ribbon(g,[x-2,z+i*2.4-2.4],[x+9,z+i*2.4-1.0],.0052,.20,0xEACC94);
        }
        break;
      case 'cyberpunk':
        for (const side of [-1,1]) {
          g.plane(x+side*11.7,.005,z,.20,22.8,0xB37CB8);
          g.plane(x,.0052,z+side*11.7,22.8,.20,0x69C3C7);
        }
        g.plane(x,.0055,z,10.6,9.8,0x4A5275);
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
        for (let i=-4; i<=4; i++) g.plane(x+i*2.41,.005,z,.42,22.5,i%2 ? 0xC3A976 : 0x817254);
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
        for (let i=-3; i<=3; i++) {
          g.plane(x+i*2.9,.004,z,.055,21.8,0x8C896D);
          g.plane(x,.0045,z+i*2.9,21.8,.055,0x8C896D);
        }
        break;
      }
    }
  }
  for (const path of theme.paths) {
    const width = theme.id === 'cyberpunk' ? 6.0 : theme.id === 'pirate' ? 3.8 : 2.55;
    for (let i=1; i<path.length; i++) {
      const a = path[i-1], b = path[i];
      ribbon(g,a,b,.010,width,theme.path);
      g.disk(a[0],.0101,a[1],width/2,theme.path,12);
      if (theme.id === 'pirate' || theme.id === 'cyberpunk' || theme.id === 'space') {
        const dx = b[0]-a[0], dz = b[1]-a[1], length = Math.hypot(dx,dz);
        for (let t=1.25; t<length; t+=theme.id === 'pirate' ? 1.2 : 3.4) {
          const x = a[0]+dx*t/length, z = a[1]+dz*t/length;
          if (theme.id === 'pirate') {
            ribbon(g,[x-dz*.47*width/length,z+dx*.47*width/length],
              [x+dz*.47*width/length,z-dx*.47*width/length],.012,.08,0xD0AD7F);
          } else {
            ribbon(g,[x-dx*.48/length,z-dz*.48/length],
              [x+dx*.48/length,z+dz*.48/length],.012,.14,theme.accent);
          }
        }
      }
    }
  }
  return g.data;
}

export function sceneryGeometry(form: Scenery) {
  const g = new Geometry();
  const { width, height, length, main, accent } = form;
  const span = Math.min(width,length);
  const wood = 0x8E6E57, dark = 0x4F5662, cloth = 0xE3D1AB;
  const b = (x: number,y: number,z: number,w: number,h: number,l: number,color = main, surface = 0) =>
    g.box(x*width,y*height,z*length,w*width,h*height,l*length,color,0,surface);
  const c = (x: number,y: number,z: number,base: number,top: number,h: number,color = main,sides = 7) =>
    g.cylinder(x*width,y*height,z*length,base*span,top*span,h*height,color,sides);
  const roof = (y: number,w: number,h: number,l: number,color = accent) =>
    g.gableRoof(0,y*height,0,w*width,h*height,l*length,color);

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
  }
  return g.data;
}
