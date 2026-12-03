// Artwork here decorates the Unity meshes only. The reference layout and target form stay intact.
const WATER = 4;
const LAVA = 5;
const METAL = 6;
const EMISSIVE = 7;
const WATER_COLORS = new Set([0x46988D, 0x6CABA5, 0x345D6A]);
const TAU = Math.PI * 2;

function circle(g, x, y, z, radius, width, color, material, aroundX = false) {
  const point = (angle, distance) => {
    const u = Math.cos(angle) * distance, v = Math.sin(angle) * distance;
    return aroundX ? [x, y + v, z - Math.sign(x) * u] : [x + u, y + v, z];
  };
  for (let i = 0; i < 12; i++) {
    const angle = i * TAU / 12, next = (i + 1) * TAU / 12;
    const outer = [...point(angle,radius), ...point(next,radius), ...point(next,radius-width), ...point(angle,radius-width)];
    g.face(outer, color, 0, material);
  }
}

function townDetails(g, kind) {
  const rail = 0x82939C, dark = 0x465968, stone = 0xC69880;
  if (kind === 'clockExchange') {
    for (const x of [-4.85,-2.55,2.55,4.85]) {
      g.box(x,.68,4.397,.22,3.23,.15,stone);
      g.box(x,3.72,4.39,.32,.19,.22,0xF4D5AC);
    }
    g.box(0,4.20,4.44,10.86,.12,.17,0xE2B997);
    g.box(0,18.12,-.48,.18,.12,6.46,0xD17B57);
    circle(g,0,13.73,2.757,1.255,.13,0x8D6654,METAL);
    for (let i = 0; i < 12; i++) {
      const angle = i * TAU / 12;
      g.box(Math.cos(angle)*.99,13.71+Math.sin(angle)*.99,2.754,.055,.065,.025,0x634A42);
    }
  } else if (kind === 'apartment') {
    g.box(0,5.07,0,.16,.11,4.19,0xAD8272);
    g.box(-.92,4.88,-1.03,.36,.47,.38,0xBE9F8D);
    g.box(-.92,5.32,-1.03,.43,.08,.45,0x7F6865);
    g.box(.21,.69,2.087,.065,.050,.047,rail,0,METAL);
    for (const side of [-1,1]) g.box(side*2.14,.25,2.019,.09,3.99,.14,0xA38977);
  } else if (kind === 'shop' || kind === 'block' || kind === 'tower') {
    const width = kind === 'shop' ? 4.3 : kind === 'tower' ? 7.9 : 6.4;
    const length = kind === 'shop' ? 3.9 : kind === 'tower' ? 7.3 : 6.1;
    const roof = (kind === 'shop' ? 3.35 : kind === 'tower' ? 9.85 : 6.55) + .20;
    for (const x of [-1,1]) g.box(x*(width*.5-.05),roof,0,.14,.14,length-.30,0xE8D6C4);
    for (const z of [-1,1]) g.box(0,roof,z*(length*.5-.05),width-.25,.14,.14,0xE8D6C4);
    g.box(width*.25,roof,-length*.22,width*.20,.30,length*.19,0xADB6AF,0,METAL);
    for (const x of [-.1,0,.1]) g.box(width*.25+x,roof+.30,-length*.22,.038,.019,length*.11,dark,0,METAL);
  } else if (kind === 'car' || kind === 'bus') {
    const bus = kind === 'bus';
    const width = bus ? 1.68 : 1.39, length = bus ? 4.64 : 2.68;
    for (const side of [-1,1]) {
      for (const z of [-1,1]) {
        const center = z*length*.31;
        const x = side*(width*.535+.017);
        circle(g,x,.216,center,.139,.044,rail,METAL,true);
      }
      g.box(side*width*.397,.487,length*.5+.032,.167,.084,.025,0xF5E7BB,0,EMISSIVE);
      g.box(side*width*.397,.484,-length*.5-.032,.163,.084,.025,0xE87C66,0,EMISSIVE);
      g.box(side*(width*.5+.012),.65,bus ? .75 : -.13,.025,.036,.141,rail,0,METAL);
    }
    g.box(0,.40,length*.5+.024,width*.43,.085,.026,dark,0,METAL);
    g.box(0,.32,-length*.5-.026,width*.24,.081,.028,0xE5D8B9);
  } else if (kind === 'parcel' || kind === 'box' || kind === 'crate') {
    const size = kind === 'parcel' ? [.47,.265,.39] : kind === 'box' ? [.5,.43,.49] : [.74,.53,.66];
    const [w,h,l] = size;
    if (kind === 'crate') {
      for (const y of [.14,.28,.40]) {
        for (const side of [-1,1]) g.box(side*(w*.5+.002),y,0,.006,.014,l*.92,0x856045);
      }
    } else {
      g.box(w*.16,h*.48,l*.5+.002,w*.24,h*.19,.008,0xEAD7B3);
      for (const x of [-.045,-.027,-.013,.006,.028])
        g.box(w*.16+x,h*.508,l*.5+.007,.006,h*.09,.003,0x806F5D);
    }
  }
}

function themedDetails(g, form, railDeck) {
  const {width:w,height:h,length:l,shape} = form;
  const box = (x,y,z,dx,dy,dz,color,surface = 0) =>
    g.box(x*w,y*h,z*l,dx*w,dy*h,dz*l,color,0,surface);
  if (shape === 'hut' || shape === 'barn') {
    box(0,.982,0,.058,.025,.98,0xA37B5E);
    for (const x of [-.422,.422]) box(x,.13,.445,.045,.52,.025,0xE1BA8F);
    for (const y of [.18,.32,.49])
      for (const side of [-1,1]) box(side*.457,y,0,.018,.018,.80,0x9E7358);
  } else if (shape === 'headquarters') {
    for (const side of [-1,1]) {
      box(side*.383,.636,.345,.49,.025,.031,0x8CDAD9,EMISSIVE);
      box(.442,.68,.05+side*.16,.015,.083,.027,0x6CBACB,EMISSIVE);
    }
    for (const z of [-.07,.08]) box(.15,.837,z,.29,.032,.076,0x5B7792,METAL);
    box(-.19,.997,-.085,.035,.011,.035,0xD3F9EF,EMISSIVE);
  } else if (shape === 'railTrain') {
    const floor = (railDeck+.045)/h;
    for (const z of [-.27,.27]) {
      box(0,floor+.26,z,.42,.026,.13,0x8097A4,METAL);
      for (const rib of [-.035,0,.035]) box(0,floor+.282,z+rib,.38,.015,.009,0x46586A);
    }
    for (const z of [-.502,.502])
      for (const x of [-.28,.28]) box(x,floor+.073,z,.11,.019,.014,0xAFF4EA,EMISSIVE);
  } else if (shape === 'millComplex') {
    for (const x of [.206,.301]) box(x,.22,-.010,.015,.48,.025,0xA8A397,METAL);
    for (let i=0;i<7;i++) box(.254,.245+i*.063,.004,.103,.013,.019,0xD6C9AF,METAL);
    box(-.22,.799,.022,.04,.021,.87,0xCD916B);
  }
}

function exportMesh(geometry, theme = null, paintGround = false) {
  const {positions,normals,colors,indices,uvs} = geometry;
  if (paintGround && theme && theme.id !== 'space') {
    for (let vertex = 0; vertex < positions.length / 3; vertex++) {
      const p=vertex*3,c=vertex*4;
      const tint = (Math.round(colors[c]*255)<<16) | (Math.round(colors[c+1]*255)<<8) | Math.round(colors[c+2]*255);
      const height=positions[p+1];
      if (normals[p+1] > .98 && height >= .00875 && height <= .00908 &&
          (tint === theme.terrain || WATER_COLORS.has(tint)))
        uvs[vertex*2] = theme.id === 'volcano' ? LAVA : WATER;
    }
  }
  const finish = new Array(positions.length).fill(0);
  for (let i = 0; i < finish.length / 3; i++) {
    finish[i*3] = uvs[i*2];
    finish[i*3+1] = uvs[i*2+1];
    finish[i*3+2] = .5;
  }
  // Faces are stored as triangle fans with no shared vertices between faces.
  // Measure across each pane so its thin glazing bead follows the model as it falls.
  for (let begin = 0; begin < indices.length;) {
    const first = indices[begin];
    let next = begin + 3;
    while (next < indices.length && indices[next] === first) next += 3;
    if (uvs[first*2] === 3 && Math.abs(normals[first*3+1]) < .75) {
      const end = indices[next-1];
      const axis = Math.abs(normals[first*3]) > Math.abs(normals[first*3+2]) ? 2 : 0;
      let low = Infinity, high = -Infinity;
      for (let vertex = first; vertex <= end; vertex++) {
        const value = positions[vertex*3+axis];
        low = Math.min(low,value);
        high = Math.max(high,value);
      }
      if (high-low > .18)
        for (let vertex = first; vertex <= end; vertex++)
          finish[vertex*3+2] = (positions[vertex*3+axis]-low)/(high-low);
    }
    begin = next;
  }
  return {positions,normals,colors,indices,finish};
}

function decorate(Geometry, base, spawn, scale, railDeck) {
  const g = new Geometry(scale);
  if (spawn.scenery) themedDetails(g,spawn.scenery,railDeck);
  else townDetails(g,spawn.kind);
  const trim = g.data;
  const first = base.positions.length/3;
  if (trim.positions.length === 0) return exportMesh(base);
  return exportMesh({
    positions:base.positions.concat(trim.positions), normals:base.normals.concat(trim.normals),
    colors:base.colors.concat(trim.colors), uvs:base.uvs.concat(trim.uvs),
    indices:base.indices.concat(trim.indices.map(index => first+index)),
  });
}

module.exports = { decorate, exportMesh };
