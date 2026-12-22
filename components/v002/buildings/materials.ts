import * as T from 'three';

function context(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext('2d')!;
}

function texture(ctx: CanvasRenderingContext2D, repeat = false) {
  const map = new T.CanvasTexture(ctx.canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  if (repeat) map.wrapS = map.wrapT = T.RepeatWrapping;
  return map;
}

// Twenty-two courses of running bond. Leave lighter joints in the bump map
// so the grazing afternoon light catches the lip of each individual brick.
function masonry(random: () => number) {
  const ctx = context(1024, 1024);
  ctx.fillStyle = '#ebebeb';
  ctx.fillRect(0, 0, 1024, 1024);
  const bh = 1024 / 22,
    bw = 128;
  for (let row = 0; row < 22; row++) {
    for (let col = -1; col < 8; col++) {
      const x = (col + (row % 2) * 0.5) * bw + 1.8,
        y = row * bh + 1.8;
      const v = Math.floor(174 + random() * 68);
      ctx.fillStyle = '#787878';
      ctx.fillRect(x, y, bw - 3, bh - 3);
      ctx.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
      ctx.fillRect(x + 1, y + 2, bw - 4, bh - 5);
      ctx.fillStyle = 'rgba(255,255,255,.17)';
      ctx.fillRect(x + 2, y + 2, bw - 6, 1.7);
      for (let i = 0; i < 28; i++) {
        ctx.fillStyle = random() < 0.5 ? '#0001' : '#fff2';
        ctx.fillRect(x + random() * (bw - 13), y + random() * (bh - 8), random() * 11, random() * 6);
      }
    }
  }
  const pixels = ctx.getImageData(0, 0, 1024, 1024);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const v = (random() - 0.5) * 52;
    for (let j = 0; j < 3; j++) pixels.data[i + j] += v;
  }
  ctx.putImageData(pixels, 0, 0);
  return texture(ctx, true);
}

// Far-side roofs in a small reflection probe give glass a view-dependent
// skyline without rendering the city again for each shopfront.
function reflections(random: () => number) {
  const faces = Array.from({ length: 6 }, (_, side) => {
    const ctx = context(384, 384);
    const gradient = ctx.createLinearGradient(0, 0, 0, 384);
    gradient.addColorStop(0, '#5987ac');
    gradient.addColorStop(0.48, '#c6dce2');
    gradient.addColorStop(0.55, '#7a7d73');
    gradient.addColorStop(0.7, '#66645f');
    gradient.addColorStop(1, '#313035');
    ctx.fillStyle = side === 2 ? '#5987ac' : side === 3 ? '#313035' : gradient;
    ctx.fillRect(0, 0, 384, 384);
    if (side === 2 || side === 3) return ctx.canvas;
    for (let x = -5; x < 390; x += 42) {
      const y = 117 + Math.floor(random() * 36);
      ctx.fillStyle = random() < 0.5 ? '#4d4b4c' : '#736059';
      ctx.fillRect(x, y, 42, 214 - y);
      ctx.fillStyle = '#34383d';
      ctx.fillRect(x, y - 2, 42, 4);
      ctx.fillRect(x + 12, y - 7, 7, 8);
      for (let wx = x + 4; wx < x + 37; wx += 14)
        for (let wy = y + 7; wy < 201; wy += 17) {
          ctx.fillStyle = random() < 0.2 ? '#c2a787' : '#293644';
          ctx.fillRect(wx, wy, 7, 12);
          ctx.fillStyle = '#b9b8b7';
          ctx.fillRect(wx, wy, 7, 1);
        }
    }
    for (let i = 0; i < 8; i++) {
      const x = (i + random()) * 48;
      ctx.fillStyle = '#313231';
      ctx.fillRect(x, 178, 3, 42);
      for (let j = 0; j < 55; j++) {
        ctx.beginPath();
        ctx.arc(x + random() * 37 - 18, 176 + random() * 34 - 17, random() * 7 + 1, 0, Math.PI * 2);
        ctx.fillStyle = random() > 0.3 ? '#293a35ef' : '#54694bea';
        ctx.fill();
      }
    }
    return ctx.canvas;
  });
  const env = new T.CubeTexture(faces);
  env.colorSpace = T.SRGBColorSpace;
  env.needsUpdate = true;
  return env;
}

function glazing(store: boolean, envMap: T.CubeTexture) {
  const ctx = context(256, 384);
  const shade = ctx.createLinearGradient(0, 0, 0, 384);
  shade.addColorStop(0, store ? '#181310' : '#909a9c');
  shade.addColorStop(0.5, store ? '#493832' : '#48545c');
  shade.addColorStop(1, '#191d21');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 256, 384);
  if (store) {
    for (const x of [54, 202]) {
      ctx.fillStyle = '#d2ab78';
      ctx.fillRect(x, 0, 2, 75);
      const glow = ctx.createRadialGradient(x, 80, 9, x, 80, 64);
      glow.addColorStop(0, '#ffc166ad');
      glow.addColorStop(1, '#e68f3500');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 64, 16, 128, 128);
      ctx.fillStyle = '#fff0aa';
      ctx.beginPath();
      ctx.arc(x, 80, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let row = 0; row < 3; row++) {
      const y = 159 + row * 65;
      ctx.fillStyle = '#997958';
      ctx.fillRect(0, y + 33, 256, 4);
      for (let x = 14; x < 246; x += 42) {
        ctx.fillStyle = ['#ae8364', '#644335', '#3f382f', '#b49478'][(x + row * 3) % 4];
        ctx.fillRect(x, y + row * 6, 25, 33 - row * 6);
      }
    }
    ctx.fillStyle = '#16181d';
    ctx.fillRect(0, 326, 256, 58);
  } else {
    for (let y = 0; y < 79; y += 7) {
      ctx.fillStyle = '#dfe3da24';
      ctx.fillRect(0, y, 256, 4);
    }
    ctx.fillStyle = '#222634af';
    ctx.fillRect(0, 80, 256, 5);
    ctx.fillStyle = '#d4c1a022';
    ctx.fillRect(0, 0, 26, 384);
    ctx.fillRect(228, 0, 28, 384);
  }
  return new T.MeshBasicMaterial({
    map: texture(ctx),
    envMap,
    combine: T.MixOperation,
    reflectivity: store ? 0.29 : 0.42,
  });
}

function skyline() {
  const ctx = context(128, 128);
  ctx.fillStyle = '#aaa9ae';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#70798d';
  ctx.fillRect(4, 11, 120, 99);
  ctx.fillStyle = '#cfd7df';
  ctx.fillRect(6, 13, 116, 4);
  ctx.fillStyle = '#666870';
  ctx.fillRect(61, 12, 4, 101);
  ctx.fillRect(0, 117, 128, 4);
  return texture(ctx, true);
}

export const shops = [
  'CLOVER',
  'West End Coffee',
  'ARBOUR',
  'PLUME',
  'Galerie Ellis',
  'BEACON BOOKS',
  'FIG & LEMON',
  'Le Jardin',
  'STUDIO 11',
  'HAYES',
  'Bia Osteria',
  'MERCER',
  'Cedar & Co.',
  'TAKE FIVE',
  'Emory',
  'WILLOW',
  'South Bank',
  'OAK & ASH',
];

const signNames = ['28 EXETER', '28', 'NEWBURY', ...shops];
export function signs() {
  const ctx = context(2048, 1280);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'white';
  for (let i = 0; i < signNames.length; i++) {
    const title = signNames[i];
    const x = (i % 2) * 1024 + 512,
      y = Math.floor(i / 2) * 112 + 56;
    const elegant = i < 3 || i % 3 === 1;
    ctx.font = elegant ? '500 90px Georgia,serif' : '600 80px Helvetica,Arial,sans-serif';
    const tracking = i === 0 ? 13 : i < 3 ? 9 : 7;
    let offset = x - (ctx.measureText(title).width + tracking * (title.length - 1)) / 2;
    for (const ch of title) {
      const w = ctx.measureText(ch).width;
      ctx.fillText(ch, offset + w * 0.5, y + 4);
      offset += w + tracking;
    }
  }
  return texture(ctx);
}

export function labelUV(g: T.PlaneGeometry, title: string) {
  const id = signNames.indexOf(title);
  const uv = g.getAttribute('uv');
  const crop =
    title === '28' ? 0.16 : title === '28 EXETER' ? 0.63 : Math.min(0.96, title.length * 0.068 + 0.05);
  for (let i = 0; i < uv.count; i++) {
    const u = ((id % 2) + 0.5 + (uv.getX(i) - 0.5) * crop) * 0.5;
    const v = 1 - (Math.floor(id / 2) * 112 + 110 - 108 * uv.getY(i)) / 1280;
    uv.setXY(i, u, v);
  }
}

export function materials(random: () => number) {
  const env = reflections(random);
  const brick = masonry(random);
  return {
    trim: new T.MeshStandardMaterial({ roughness: 0.77 }),
    brass: new T.MeshStandardMaterial({
      roughness: 0.37,
      metalness: 0.32,
    }),
    window: glazing(false, env),
    store: glazing(true, env),
    light: new T.MeshBasicMaterial(),
    brick: new T.MeshStandardMaterial({ map: brick, bumpMap: brick, bumpScale: -0.007, vertexColors: true }),
    skyline: new T.MeshStandardMaterial({ map: skyline(), vertexColors: true, roughness: 0.48 }),
    text: new T.MeshBasicMaterial({ map: signs(), transparent: true, vertexColors: true, depthWrite: false }),
  };
}
