import * as THREE from 'three';

/**
 * Generates an atmospheric, editorial placeholder photo texture on a canvas
 * so the prototype looks refined before real photos are dropped into ./assets/.
 * Also loads real images cleanly and returns their natural aspect ratio.
 */
export function createPlaceholderTexture(petalConfig, index) {
  const w = 768;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const [c0, c1, c2] = petalConfig.placeholderPalette || [
    '#19143c',
    '#6d4aff',
    '#7dd3fc',
  ];

  // Rich nocturnal gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, w * 0.85, h);
  bg.addColorStop(0, c0);
  bg.addColorStop(0.52, c1);
  bg.addColorStop(1, '#09091a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Soft dreamy bokeh light orbs (different composition per petal)
  const seed = (index + 1) * 37.3;
  const rand = (n) => {
    const x = Math.sin(seed + n * 127.1) * 43758.5453;
    return x - Math.floor(x);
  };

  for (let i = 0; i < 9; i++) {
    const cx = w * (0.14 + rand(i * 3) * 0.72);
    const cy = h * (0.14 + rand(i * 3 + 1) * 0.72);
    const r = 90 + rand(i * 3 + 2) * 210;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, i % 2 === 0 ? `${c2}66` : '#e9d5ff55');
    g.addColorStop(0.5, `${c1}22`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distinct poetic silhouette motif per petal (moon, window light, horizon waves, constellation)
  ctx.save();
  ctx.strokeStyle = 'rgba(232, 240, 255, 0.42)';
  ctx.fillStyle = 'rgba(232, 240, 255, 0.12)';
  ctx.lineWidth = 2;

  const cx = w * 0.5;
  const cy = h * 0.46;

  if (index % 3 === 0) {
    // Luminous crescent + horizon rings
    ctx.beginPath();
    ctx.arc(cx, cy - 40, 128, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx + 38, cy - 64, 108, 0, Math.PI * 2);
    ctx.fillStyle = `${c0}cc`;
    ctx.fill();

    for (let k = 0; k < 5; k++) {
      ctx.beginPath();
      ctx.ellipse(cx, cy + 165 + k * 28, 220 - k * 24, 18, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(186, 230, 253, ${0.32 - k * 0.05})`;
      ctx.stroke();
    }
  } else if (index % 3 === 1) {
    // Constellation geometry
    const pts = [
      [cx - 130, cy - 110],
      [cx - 30, cy - 165],
      [cx + 105, cy - 85],
      [cx + 62, cy + 40],
      [cx - 75, cy + 95],
      [cx + 12, cy + 185],
    ];
    ctx.beginPath();
    pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.strokeStyle = 'rgba(216, 204, 255, 0.38)';
    ctx.stroke();

    pts.forEach(([x, y], idx) => {
      const sg = ctx.createRadialGradient(x, y, 0, x, y, 22);
      sg.addColorStop(0, 'rgba(240, 248, 255, 0.95)');
      sg.addColorStop(0.35, `${c2}66`);
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(x, y, 22, 0, Math.PI * 2);
      ctx.fill();
      if (idx % 2 === 0) {
        ctx.beginPath();
        ctx.arc(x, y, 36, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.2)';
        ctx.stroke();
      }
    });
  } else {
    // Dreamy glowing window arch & soft falling light rays
    ctx.beginPath();
    ctx.arc(cx, cy - 40, 145, Math.PI, 0);
    ctx.lineTo(cx + 145, cy + 170);
    ctx.lineTo(cx - 145, cy + 170);
    ctx.closePath();
    ctx.fillStyle = 'rgba(186, 230, 253, 0.1)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(224, 231, 255, 0.42)';
    ctx.stroke();

    // Diagonal light beam
    const beam = ctx.createLinearGradient(cx - 120, cy - 160, cx + 180, cy + 230);
    beam.addColorStop(0, 'rgba(224, 242, 254, 0.26)');
    beam.addColorStop(1, 'rgba(224, 242, 254, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(cx - 110, cy - 120);
    ctx.lineTo(cx + 95, cy - 120);
    ctx.lineTo(cx + 210, cy + 250);
    ctx.lineTo(cx - 40, cy + 250);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Tiny delicate stars
  for (let i = 0; i < 65; i++) {
    const sx = rand(i * 5 + 40) * w;
    const sy = rand(i * 5 + 41) * h;
    const sr = 0.7 + rand(i * 5 + 42) * 2.1;
    ctx.fillStyle = `rgba(240, 246, 255, ${0.25 + rand(i * 5 + 43) * 0.65})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle editorial typography mark in the center-lower area so framing & tilt are easy to judge
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(244, 246, 255, 0.85)';
  ctx.font = '300 58px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(`0${index + 1}`, cx, h * 0.73);
  ctx.fillStyle = 'rgba(205, 224, 255, 0.56)';
  ctx.font = '300 22px Inter, sans-serif';
  ctx.fillText('ТЕСТОВЫЙ КАДР · ФОТО', cx, h * 0.78);
  ctx.restore();

  // Fine film grain vignette
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.25, w * 0.5, h * 0.5, h * 0.65);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(4,3,12,0.52)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;

  return { texture, aspect: w / h };
}

/**
 * Loads a real photo if provided in config, gracefully falling back to the placeholder texture.
 */
export function loadPetalTexture(petalConfig, index, onLoaded) {
  const fallback = createPlaceholderTexture(petalConfig, index);
  if (!petalConfig.image) {
    onLoaded(fallback.texture, fallback.aspect);
    return fallback;
  }

  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  loader.load(
    petalConfig.image,
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      const img = tex.image;
      const aspect = img && img.height ? img.width / img.height : 1;
      onLoaded(tex, aspect);
    },
    undefined,
    () => {
      // Fallback silently if path not yet created
      onLoaded(fallback.texture, fallback.aspect);
    }
  );
  return fallback;
}
