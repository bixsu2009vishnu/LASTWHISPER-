import * as THREE from 'three';

function makeCanvasTexture(
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
  isColor = true
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  return tex;
}

export interface ProceduralTextureSet {
  forestGround: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  hospitalTile: THREE.CanvasTexture;
  peelingPlaster: THREE.CanvasTexture;
  schoolFloor: THREE.CanvasTexture;
  brickWall: THREE.CanvasTexture;
  factoryGrate: THREE.CanvasTexture;
  rustedMetal: THREE.CanvasTexture;
  mansionParquet: THREE.CanvasTexture;
  victorianWall: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextureSet(maxAnisotropy: number): ProceduralTextureSet {
  const forestGround = makeCanvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#182118';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1600; i++) {
        const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
        const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
        const px = Math.abs(x) * w;
        const py = Math.abs(y) * h;
        ctx.fillStyle = i % 3 === 0 ? '#111811' : i % 2 === 0 ? '#232e21' : '#2a241b';
        ctx.fillRect(px, py, 3, 3);
      }
    },
    18,
    18,
    maxAnisotropy
  );

  const bark = makeCanvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#241c17';
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 8) {
        ctx.fillStyle = x % 16 === 0 ? '#1a1410' : '#2e241d';
        ctx.fillRect(x, 0, 5, h);
      }
    },
    2,
    4,
    maxAnisotropy
  );

  const hospitalTile = makeCanvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#252b2d';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#141819';
      ctx.lineWidth = 3;
      for (let i = 0; i <= 256; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(w, i);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(20, 28, 24, 0.35)';
      ctx.fillRect(28, 36, 42, 24);
      ctx.fillRect(140, 148, 60, 32);
    },
    14,
    14,
    maxAnisotropy
  );

  const peelingPlaster = makeCanvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#333b39';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#242a28';
      ctx.fillRect(0, 140, w, 116);
      ctx.fillStyle = '#1b1f1e';
      for (let i = 0; i < 40; i++) {
        const px = (i * 53) % w;
        const py = (i * 37) % h;
        ctx.fillRect(px, py, 16, 8);
      }
    },
    6,
    2,
    maxAnisotropy
  );

  const schoolFloor = makeCanvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#2b2d2a';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#191b18';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 256; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(w, i);
        ctx.stroke();
      }
    },
    16,
    16,
    maxAnisotropy
  );

  const brickWall = makeCanvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#2f3235';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#222528';
      for (let y = 0; y < h; y += 24) {
        ctx.fillRect(0, y, w, 3);
        const off = (y / 24) % 2 === 0 ? 0 : 24;
        for (let x = off; x < w; x += 48) {
          ctx.fillRect(x, y, 3, 24);
        }
      }
    },
    6,
    2,
    maxAnisotropy
  );

  const factoryGrate = makeCanvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#1b1d1f';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#33383d';
      ctx.lineWidth = 4;
      for (let i = -256; i < 512; i += 24) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 256, 256);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(i + 256, 0);
        ctx.lineTo(i, 256);
        ctx.stroke();
      }
    },
    16,
    16,
    maxAnisotropy
  );

  const rustedMetal = makeCanvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#2d2926';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#473023';
      for (let i = 0; i < 65; i++) {
        ctx.fillRect((i * 41) % w, (i * 73) % h, 22, 10);
      }
    },
    4,
    2,
    maxAnisotropy
  );

  const mansionParquet = makeCanvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#261d17';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#15100c';
      ctx.lineWidth = 2;
      for (let y = 0; y < h; y += 32) {
        ctx.fillStyle = (y / 32) % 2 === 0 ? '#2c221b' : '#211914';
        ctx.fillRect(0, y, w, 30);
        ctx.strokeRect(0, y, w, 32);
      }
    },
    14,
    14,
    maxAnisotropy
  );

  const victorianWall = makeCanvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#25262a';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1b1d21';
      for (let x = 0; x < w; x += 24) {
        ctx.fillRect(x, 0, 10, h);
      }
      ctx.fillStyle = '#171411';
      ctx.fillRect(0, 180, w, 76);
    },
    8,
    1,
    maxAnisotropy
  );

  return {
    forestGround,
    bark,
    hospitalTile,
    peelingPlaster,
    schoolFloor,
    brickWall,
    factoryGrate,
    rustedMetal,
    mansionParquet,
    victorianWall,
    dispose: () => {
      forestGround.dispose();
      bark.dispose();
      hospitalTile.dispose();
      peelingPlaster.dispose();
      schoolFloor.dispose();
      brickWall.dispose();
      factoryGrate.dispose();
      rustedMetal.dispose();
      mansionParquet.dispose();
      victorianWall.dispose();
    },
  };
}
