import * as THREE from 'three';

const SEG_U = 28;
const SEG_V = 48;

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Silky-smooth C1 minimum (strictly <= Math.min(a, b)) so width limiting
 * NEVER creates an angular elbow or kink on the petal silhouette.
 */
function smoothMin(a, b, k = 0.22) {
  const h = Math.max(k - Math.abs(a - b), 0.0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/**
 * Computes exact botanical width profile of an Oriental/Madonna lily petal.
 * Slender graceful claw near the throat, lush ovate belly around v=0.45, sharp pointed tip.
 */
function petalHalfWidth(v, maxHalfWidth) {
  const s = Math.pow(Math.max(0, Math.min(1, v)), 0.76);
  const bell = Math.pow(Math.max(0, Math.sin(Math.PI * s)), 0.96);
  // Slender lily claw near v=0..0.28 keeps the chalice clean and prevents any crowding at the root
  const baseClaw = 0.08 + 0.92 * smoothstep(0.0, 0.30, v);
  return maxHalfWidth * bell * baseClaw;
}

/**
 * Updates a petal BufferGeometry in-place for any bloom value in [0..1.3].
 *
 * Architectural Zero-Intersection Design (v2):
 * 1. Inner whorl (3 petals, 120° apart) and Outer whorl (3 petals, 120° apart, staggered 60°)
 *    travel along two strictly separated concentric trumpet shells at ALL bloom stages
 *    (closed bud, blooming, open 3/4 lily, and wide-open top-down core).
 * 2. Cylindrical cross-section wrapping curves each petal smoothly around the blossom axis
 *    instead of projecting flat tangents outward, preventing inner petal margins from ever
 *    bulging out through outer petals.
 * 3. Angular half-span is safely bounded below 52° (< 60° symmetry plane), guaranteeing
 *    same-whorl siblings can never touch or pierce each other.
 */
export function updatePetalGeometry(geometry, params, bloom) {
  const { isInner, length, maxHalfWidth, rufflePhase, radialOffset, yOffset } = params;
  const posAttr = geometry.attributes.position;
  const halfWAttr = geometry.attributes.aHalfWidth;

  // Outer whorl leads slightly ahead of inner whorl during blooming — both natural AND increases clearance!
  const localBloom = isInner
    ? Math.max(0, Math.min(1.3, (bloom - 0.09) / 0.91))
    : Math.max(0, Math.min(1.3, bloom * 1.05));

  const openT = Math.min(1, localBloom);
  const extraWide = Math.max(0, localBloom - 1); // 0..0.3 during core reveal

  // 1. Integrate lengthwise spine curve (r, y) with constant arc length
  const spineR = new Float32Array(SEG_V + 1);
  const spineY = new Float32Array(SEG_V + 1);
  const spineTx = new Float32Array(SEG_V + 1);
  const spineTy = new Float32Array(SEG_V + 1);

  const ds = length / SEG_V;
  // Tight, unified base ring so all 6 petals emerge cohesively from one chalice
  const rStart = radialOffset + (isInner ? 0.042 : 0.046) * openT + extraWide * 0.05;
  let r = rStart;
  let y = yOffset;

  for (let iv = 0; iv <= SEG_V; iv++) {
    const v = iv / SEG_V;

    // Closed bud profile: sleek unified bud where outer petals hug snugly just outside inner petals
    const thetaClosedInner = 0.20 * (1.0 - 2.15 * Math.pow(v, 0.86));
    const thetaClosedOuter = 0.245 * (1.0 - 2.11 * Math.pow(v, 0.87)) + 0.008;
    const thetaClosed = isInner ? thetaClosedInner : thetaClosedOuter;

    // Open lily profile:
    // Tight, harmonious trumpet — outer whorl hugs just ~2.5-4° outside inner whorl (NO drooping/detaching!)
    const baseAngle = isInner ? 0.22 : 0.265;
    const midArch = (isInner ? 0.94 : 0.985) * smoothstep(0.05, 0.72, v);
    const tipRecurve = (isInner ? 0.54 : 0.575) * Math.pow(smoothstep(0.56, 1.0, v), 1.32);
    const thetaOpen = baseAngle + midArch + tipRecurve + extraWide * (0.36 + 0.26 * v);

    const theta = lerp(thetaClosed, thetaOpen, smoothstep(0, 1, openT));
    const tx = Math.sin(theta);
    const ty = Math.cos(theta);

    spineR[iv] = r;
    spineY[iv] = y;
    spineTx[iv] = tx;
    spineTy[iv] = ty;

    if (iv < SEG_V) {
      r = Math.max(isInner ? 0.025 : 0.075, r + tx * ds);
      y += ty * ds;
    }
  }

  // 2. Populate 3D vertices using cylindrical cross-section wrapping (zero outward plank-bulging!)
  let ptr = 0;
  for (let iv = 0; iv <= SEG_V; iv++) {
    const v = iv / SEG_V;
    const rSpine = spineR[iv];
    const ySpine = spineY[iv];

    // Inner-facing normal in the radial (R, Y) plane: (-ty, tx) points inward & upward
    const nr = -spineTy[iv];
    const ny = spineTx[iv];

    const rawHw = petalHalfWidth(v, maxHalfWidth);

    // Effective wrap radius: tight cylindrical wrapping keeps all vertices strictly on their tier shell!
    // Smooth-min below 51° (0.88 rad) keeps 120°-spaced siblings safely separated WITH silky organic curves!
    const maxSafeArc = Math.max(0.014, rSpine * 0.88);
    const hw = Math.max(0.004, smoothMin(rawHw, maxSafeArc, 0.22));

    // Subtle harmonious botanical cupping (keeps inner & outer surfaces hugging cleanly in parallel!)
    const cupSmoothV = smoothstep(0.04, 0.26, v) * Math.sin(Math.PI * Math.pow(v, 0.85));
    const cupAmp = isInner
      ? lerp(0.014, 0.056, openT) * cupSmoothV
      : lerp(-0.016, 0.036, openT) * cupSmoothV;

    // Delicate organic wave along upper petal margins (kept subtle so tiers stay effortlessly separated)
    const ruffleAmp = 0.016 * openT * smoothstep(0.30, 0.68, v) * (1.0 - 0.45 * smoothstep(0.86, 1.0, v));

    for (let iu = 0; iu <= SEG_U; iu++) {
      const uNorm = iu / SEG_U; // 0..1
      const u = uNorm * 2 - 1;  // -1..1
      const u2 = u * u;

      const alpha = (u * hw) / Math.max(rSpine, 0.08);

      // Gentle parallel cupping: inner margins curl softly inward; outer center gently cradles beneath
      const edgeLift = isInner
        ? cupAmp * u2
        : -cupAmp * u2 * 0.55 - 0.016 * openT * u2 * smoothstep(0.42, 0.88, v);

      const marginRuffle =
        ruffleAmp * u2 * Math.sin(v * Math.PI * 3.6 + rufflePhase + (u > 0 ? 0.4 : -0.4));

      const nShift = edgeLift + marginRuffle;

      const vertR = Math.max(0.015, rSpine + nr * nShift);
      const vertY = ySpine + ny * nShift;

      const px = vertR * Math.sin(alpha);
      const pz = vertR * Math.cos(alpha);

      posAttr.setXYZ(ptr, px, vertY, pz);
      halfWAttr.setX(ptr, Math.max(hw, 0.002));
      ptr++;
    }
  }

  posAttr.needsUpdate = true;
  halfWAttr.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  // Focus anchor at the visual heart of the petal (v ≈ 0.49)
  const focusIv = Math.round(SEG_V * 0.49);
  const focusCenter = new THREE.Vector3(0, spineY[focusIv], spineR[focusIv]);
  const innerNormal = new THREE.Vector3(0, spineTx[focusIv], -spineTy[focusIv]).normalize();
  const lengthDir = new THREE.Vector3(0, spineTy[focusIv], spineTx[focusIv]).normalize();

  return { focusCenter, innerNormal, lengthDir };
}

function createPetalBaseGeometry() {
  const vertCount = (SEG_U + 1) * (SEG_V + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const halfWidths = new Float32Array(vertCount);

  let p = 0;
  for (let iv = 0; iv <= SEG_V; iv++) {
    const v = iv / SEG_V;
    for (let iu = 0; iu <= SEG_U; iu++) {
      const u = iu / SEG_U;
      uvs[p * 2] = u;
      uvs[p * 2 + 1] = v;
      p++;
    }
  }

  const indices = [];
  for (let iv = 0; iv < SEG_V; iv++) {
    for (let iu = 0; iu < SEG_U; iu++) {
      const a = iv * (SEG_U + 1) + iu;
      const b = a + 1;
      const c = a + (SEG_U + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aHalfWidth', new THREE.BufferAttribute(halfWidths, 1));
  geo.setIndex(indices);
  return geo;
}

const PETAL_VERT = /* glsl */ `
  attribute float aHalfWidth;

  varying vec2 vUv;
  varying float vHalfWidth;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vHalfWidth = aHalfWidth;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const PETAL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uContourVis;
  uniform float uDim;
  uniform float uVisited;
  uniform float uHover;
  uniform float uPetalPhase;
  uniform vec2 uTilt;

  // Flame candlelight illumination during intro
  uniform vec3 uFlamePos;
  uniform float uFlameLight;

  // Photo portal uniforms ("разрез в пространство фото")
  uniform sampler2D uPhotoTex;
  uniform float uPhotoReveal;
  uniform float uPhotoAspect;
  uniform vec2 uResolution;
  uniform vec2 uPortalCenter;
  uniform vec2 uPortalParallax;
  uniform float uPhotoScale;
  uniform vec2 uPhotoOffset;
  uniform float uPhotoRotation;
  uniform float uEdgeRefract;

  varying vec2 vUv;
  varying float vHalfWidth;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  // Cold violet -> periwinkle -> icy cyan contour gradient with subtle tilt iridescence
  vec3 contourPalette(float t) {
    vec3 cViolet = vec3(0.45, 0.30, 0.98);
    vec3 cLilac  = vec3(0.69, 0.56, 1.00);
    vec3 cCyan   = vec3(0.42, 0.80, 1.00);
    vec3 cIce    = vec3(0.80, 0.93, 1.00);
    t = fract(t);
    vec3 col = mix(cViolet, cLilac, smoothstep(0.0, 0.38, t));
    col = mix(col, cCyan, smoothstep(0.32, 0.74, t));
    col = mix(col, cIce, smoothstep(0.70, 0.95, t));
    col = mix(col, cViolet, smoothstep(0.92, 1.0, t));
    return col;
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
    float fresnel = pow(1.0 - ndv, 2.75);

    // True geometric distance from outer petal margin (converges cleanly to a sharp botanical tip!)
    float uSide = min(vUv.x, 1.0 - vUv.x);
    float distEdgeSide = uSide * vHalfWidth * 2.0;
    float distEdge = distEdgeSide;

    float fw = max(fwidth(distEdge), 0.0012);

    // Softly feather the very bottom root contour into the chalice glow so the root junction is ethereal
    float rootFeather = mix(smoothstep(0.0, 0.13, vUv.y), 1.0, uPhotoReveal);

    // Primary razor-delicate luminous contour ink line
    float lineW = mix(0.0115, 0.0155, uPhotoReveal);
    float outerCore = (1.0 - smoothstep(lineW * 0.32, lineW + fw * 1.4, distEdge)) * rootFeather;
    float outerHalo = (exp(-distEdge * 17.5) * 0.44 + exp(-distEdge * 5.8) * 0.08) * rootFeather;

    // Delicate inner filigree echo contour
    float innerOffset = abs(distEdge - 0.056);
    float innerEcho = (1.0 - smoothstep(0.0025, 0.0068 + fw * 1.35, innerOffset))
      * smoothstep(0.14, 0.30, vUv.y) * smoothstep(0.96, 0.72, vUv.y) * 0.24;

    // Central graceful midrib vein emerging softly out of the glowing chalice
    float distMid = abs(vUv.x - 0.5) * vHalfWidth * 2.0;
    float fwMid = max(fwidth(distMid), 0.0012);
    float midLine = (1.0 - smoothstep(0.0022, 0.0065 + fwMid * 1.3, distMid))
      * smoothstep(0.06, 0.18, vUv.y) * (1.0 - smoothstep(0.52, 0.90, vUv.y)) * 0.50;
    float midGlow = exp(-distMid * 22.0) * smoothstep(0.05, 0.18, vUv.y)
      * (1.0 - smoothstep(0.45, 0.88, vUv.y)) * 0.12;

    // Two whisper-faint curved silk veins
    float distSilk = abs(abs(vUv.x - 0.5) - 0.24) * vHalfWidth * 2.0;
    float silkLine = (1.0 - smoothstep(0.0018, 0.0055 + fwMid * 1.35, distSilk))
      * smoothstep(0.18, 0.36, vUv.y) * (1.0 - smoothstep(0.55, 0.84, vUv.y)) * 0.16;

    // Gradient color shifted subtly by tilt & view angle (iridescent shimmer)
    float iridShift = (1.0 - ndv) * 0.26 + uTilt.x * 0.18 + uTilt.y * 0.12;
    float gradT = vUv.y * 0.62 + uPetalPhase * 0.14 + iridShift + sin(uTime * 0.35 + uPetalPhase) * 0.04;
    vec3 gradCol = contourPalette(gradT);

    // Visited petals carry a subtle silvery-cyan pearl shimmer near the upper half
    vec3 visitedTint = mix(gradCol, vec3(0.78, 0.94, 1.0), uVisited * 0.28 * smoothstep(0.25, 0.95, vUv.y));

    // Soft inner chalice luminescence radiating smoothly up from the flower throat (Variant 2!)
    float veinSuppress = 1.0 - uPhotoReveal * 0.94;
    float throatGlow = exp(-vUv.y * 6.8) * 0.34 * veinSuppress;
    vec3 throatCol = mix(vec3(0.46, 0.34, 0.98), vec3(0.54, 0.82, 1.0), 0.35 + 0.15 * sin(uTime * 1.4));

    float interiorLines = (innerEcho + midLine + midGlow + silkLine) * veinSuppress;

    // Deep velvet midnight body so front petals cleanly occlude back lines (pure contour-art silhouette!)
    vec3 bodyBase = vec3(0.015, 0.012, 0.032) + visitedTint * (fresnel * 0.085 * veinSuppress);

    // Flame candlelight illumination while sleeping in bud
    float flameDist = length(vWorldPos - uFlamePos);
    float flameRim = smoothstep(2.55, 0.28, flameDist) * uFlameLight;
    float flameEdgeCatch = flameRim * (outerCore * 1.15 + outerHalo * 0.55 + fresnel * 0.28);
    vec3 flameColor = vec3(0.76, 0.68, 1.0);

    // Combine contour light
    float activeVis = max(uContourVis, 0.03);
    float hoverBoost = 1.0 + uHover * 0.35;
    float contourIntensity = (outerCore * 1.48 + outerHalo + interiorLines + fresnel * 0.14 * veinSuppress)
      * activeVis * hoverBoost;

    vec3 contourLight = visitedTint * contourIntensity;
    contourLight += throatCol * throatGlow * smoothstep(0.15, 1.0, uContourVis);
    // Crisp luminous icy-white filament along the very center of the edge contour
    contourLight += vec3(0.92, 0.96, 1.0) * outerCore * (0.48 + 0.32 * uPhotoReveal) * activeVis;
    contourLight += flameColor * flameEdgeCatch * 0.95;

    vec3 finalCol = bodyBase + contourLight;

    // --- PHOTO PORTAL ("разрез в пространство фото") with Optical Edge Refraction ---
    if (uPhotoReveal > 0.001) {
      vec2 screenNorm = gl_FragCoord.xy / max(uResolution, vec2(1.0));
      vec2 p = screenNorm - uPortalCenter;
      float viewAspect = uResolution.x / max(uResolution.y, 1.0);
      p.x *= viewAspect;

      // Match portrait camera pullback so photo scale & offset tuned on desktop
      // frame 1-to-1 identically inside the petal on narrow portrait phones (Poco X7/X8 Pro)!
      float narrowBoost = viewAspect < 0.8 ? min(1.85, 0.8 / max(0.38, viewAspect)) : 1.0;
      p *= narrowBoost;

      // Subtle parallax depth from post-zoom minimal tilt
      p += uPortalParallax * 0.042;

      // Optical edge light bending near the petal contour!
      vec2 rimDir = normalize(vec2(vUv.x - 0.5, (vUv.y - 0.48) * 0.72) + vec2(0.0001));
      float rimZone = exp(-distEdge * 8.2);
      float bendStrength = 0.055 * uEdgeRefract * rimZone;
      vec2 pBent = p - rimDir * bendStrength;

      // User framing controls (offset, rotation, scale)
      vec2 q = pBent - uPhotoOffset;
      float ca = cos(uPhotoRotation);
      float sa = sin(uPhotoRotation);
      q = mat2(ca, -sa, sa, ca) * q;

      q /= max(0.25, uPhotoScale * 0.45);
      q.x /= max(0.2, uPhotoAspect);

      vec2 photoUv = q + 0.5;

      // Chromatic dispersion at the glowing beveled rim ("изгиб света у края")
      vec2 chromaShift = rimDir * (0.0068 * uEdgeRefract * rimZone);
      float rCh = texture2D(uPhotoTex, clamp(photoUv + chromaShift, 0.002, 0.998)).r;
      float gCh = texture2D(uPhotoTex, clamp(photoUv, 0.002, 0.998)).g;
      float bCh = texture2D(uPhotoTex, clamp(photoUv - chromaShift, 0.002, 0.998)).b;
      vec3 photoCol = vec3(rCh, gCh, bCh);

      float inBounds = smoothstep(0.0, 0.025, photoUv.x) * smoothstep(1.0, 0.975, photoUv.x)
        * smoothstep(0.0, 0.025, photoUv.y) * smoothstep(1.0, 0.975, photoUv.y);
      photoCol = mix(vec3(0.03, 0.025, 0.07), photoCol, inBounds);

      // Subtle prismatic caustic shimmer right along the light-bent edge
      photoCol += visitedTint * rimZone * 0.24 * (0.4 + 0.6 * uEdgeRefract);

      // Organic silky iris-veil reveal flowing from petal center outward
      float radialFromCenter = length(vec2((vUv.x - 0.5) * 1.45, (vUv.y - 0.48) * 1.05));
      float n = noise2(vUv * 5.5 + vec2(0.0, uTime * 0.25)) * 0.16;
      float revealWave = smoothstep(
        uPhotoReveal * 1.32 - 0.28,
        uPhotoReveal * 1.32 - 0.02,
        radialFromCenter + n
      );
      float portalAlpha = (1.0 - revealWave) * smoothstep(0.0, 0.14, uPhotoReveal);
      float insideCut = smoothstep(lineW * 0.55, lineW * 1.7, distEdge);
      portalAlpha *= insideCut;

      float veilRing = smoothstep(0.18, 0.0, abs((radialFromCenter + n) - (uPhotoReveal * 1.32 - 0.14)))
        * sin(uPhotoReveal * 3.14159) * insideCut;

      finalCol = mix(finalCol, photoCol, portalAlpha);
      finalCol += visitedTint * (outerCore * 1.1 + outerHalo * 0.45 + veilRing * 0.65) * uPhotoReveal;
      finalCol += vec3(0.92, 0.97, 1.0) * outerCore * 0.45 * uPhotoReveal;
    }

    // Dimming when another petal is focused
    finalCol *= uDim;
    float bodyAlpha = mix(0.96, 0.12, smoothstep(0.95, 0.12, uDim));
    float alpha = max(bodyAlpha, min(1.0, outerCore * uDim * 1.2));

    gl_FragColor = vec4(finalCol, alpha);
  }
`;

function createContourLineMaterial(baseTint = [0.56, 0.45, 0.98], tipTint = [0.46, 0.82, 1.0]) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uContourVis: { value: 0.04 },
      uDim: { value: 1.0 },
      uFlamePos: { value: new THREE.Vector3(0, 2.3, 0) },
      uFlameLight: { value: 1.0 },
      uBaseTint: { value: new THREE.Vector3(...baseTint) },
      uTipTint: { value: new THREE.Vector3(...tipTint) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uContourVis;
      uniform float uDim;
      uniform vec3 uFlamePos;
      uniform float uFlameLight;
      uniform vec3 uBaseTint;
      uniform vec3 uTipTint;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float rim = pow(1.0 - abs(dot(N, V)), 1.55);

        vec3 col = mix(uBaseTint, uTipTint, smoothstep(0.0, 1.0, vUv.x));
        float fDist = length(vWorldPos - uFlamePos);
        float flameCatch = smoothstep(2.6, 0.35, fDist) * uFlameLight * 0.55;

        float vis = max(uContourVis, 0.025);
        vec3 light = col * (0.28 + rim * 1.15) * vis + vec3(0.75, 0.72, 1.0) * rim * flameCatch;
        vec3 base = vec3(0.016, 0.013, 0.040) + light;
        base *= uDim;

        float alpha = mix(0.92, 0.10, smoothstep(0.95, 0.12, uDim));
        gl_FragColor = vec4(base, alpha);
      }
    `,
  });
}

function createLilyLeaf(length, width, archAngle) {
  const su = 10;
  const sv = 24;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iv = 0; iv <= sv; iv++) {
    const v = iv / sv;
    const hw = width * Math.sin(Math.PI * Math.pow(v, 0.78)) * (0.25 + 0.75 * smoothstep(0, 0.18, v));
    const y = v * length * Math.cos(archAngle * v * 0.75);
    const z = Math.pow(v, 1.35) * length * Math.sin(archAngle);
    for (let iu = 0; iu <= su; iu++) {
      const u = iu / su;
      const x = (u * 2 - 1) * hw;
      const cup = 0.045 * (1 - Math.pow(u * 2 - 1, 2)) * Math.sin(Math.PI * v);
      positions.push(x, y + cup, z - cup * 0.4);
      uvs.push(u, v);
    }
  }

  for (let iv = 0; iv < sv; iv++) {
    for (let iu = 0; iu < su; iu++) {
      const a = iv * (su + 1) + iu;
      const b = a + 1;
      const c = a + (su + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    uniforms: {
      uContourVis: { value: 0.04 },
      uDim: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uContourVis;
      uniform float uDim;
      varying vec2 vUv;
      void main() {
        float edge = min(vUv.x, 1.0 - vUv.x);
        float fw = max(fwidth(edge), 0.01);
        float rim = 1.0 - smoothstep(0.03, 0.075 + fw * 1.5, edge);
        float mid = (1.0 - smoothstep(0.01, 0.03 + fw, abs(vUv.x - 0.5))) * 0.35;
        vec3 col = mix(vec3(0.36, 0.28, 0.86), vec3(0.38, 0.72, 0.98), vUv.y);
        float vis = max(uContourVis, 0.02);
        vec3 finalCol = vec3(0.016, 0.013, 0.040) + col * (rim * 0.95 + exp(-edge * 7.0) * 0.24 + mid) * vis;
        finalCol *= uDim;
        float alpha = mix(0.88, 0.08, smoothstep(0.95, 0.12, uDim));
        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  });

  return new THREE.Mesh(geo, mat);
}

/**
 * Soft luminous chalice mist nestled in the heart of the lily throat (Variant 2).
 * Gently dissolves the root junction of the 6 petals into an ethereal violet-cyan cradle.
 */
function createChaliceGlow() {
  const geo = new THREE.PlaneGeometry(1.45, 1.45);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uStrength: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mvCenter.xy += (uv - 0.5) * 1.45;
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uStrength;
      varying vec2 vUv;
      void main() {
        if (uStrength <= 0.004) discard;
        float d = length(vUv - 0.5) * 2.0;
        float breath = 0.90 + 0.10 * sin(uTime * 1.8);
        float glow = exp(-d * d * 4.4) * 0.42 * breath;
        vec3 col = mix(vec3(0.56, 0.44, 1.0), vec3(0.48, 0.84, 1.0), smoothstep(0.0, 0.85, d));
        gl_FragColor = vec4(col, glow * uStrength);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 8;
  return { mesh, mat };
}

/**
 * Builds the crystalline luminous Dewdrop floating cleanly in the heart of the lily,
 * surrounded (never pierced!) by the 6-stamen crown.
 */
function createDewdropCore() {
  const group = new THREE.Group();

  const dropGeo = new THREE.SphereGeometry(0.20, 36, 36);
  const pos = dropGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.max(0, y / 0.20);
    const squeeze = 1.0 - 0.22 * t * t;
    pos.setXYZ(i, x * squeeze, y * (1.0 + 0.18 * t), z * squeeze);
  }
  dropGeo.computeVertexNormals();

  const dropMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 0.0 },
      uPulse: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uReveal;
      uniform float uPulse;
      varying vec3 vNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 2.1);

        vec3 L = normalize(vec3(0.45, 0.85, 0.55));
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 38.0);

        // Secondary delicate internal caustic reflection on the lower side of the drop
        vec3 L2 = normalize(vec3(-0.35, -0.65, 0.5));
        float innerCaustic = pow(max(dot(N, normalize(L2 + V)), 0.0), 12.0) * 0.45;

        float heartbeat = 0.5 + 0.5 * sin(uTime * 2.4);
        vec3 innerGlow = mix(vec3(0.55, 0.42, 1.0), vec3(0.58, 0.90, 1.0), 0.48 + 0.42 * ndv);
        vec3 col = innerGlow * (0.44 + 0.34 * heartbeat + uPulse * 0.55 + innerCaustic)
          + vec3(0.84, 0.95, 1.0) * fresnel * 1.48
          + vec3(1.0) * spec * 1.4;

        float alpha = (0.38 + fresnel * 0.62 + spec * 0.5) * uReveal;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
      }
    `,
  });

  const dropMesh = new THREE.Mesh(dropGeo, dropMat);
  dropMesh.userData.isDewdrop = true;
  dropMesh.renderOrder = 18;
  group.add(dropMesh);

  // Outer luminous aura & ripple rings around the dewdrop
  const haloGeo = new THREE.PlaneGeometry(1.36, 1.36);
  const haloMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mvCenter.xy += (uv - 0.5) * 1.36;
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uReveal;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float glow = exp(-d * 3.8) * 0.72;
        float r1 = fract(uTime * 0.38);
        float ring = smoothstep(0.052, 0.0, abs(d - r1 * 0.92)) * (1.0 - r1) * 0.62;
        vec3 col = mix(vec3(0.62, 0.52, 1.0), vec3(0.58, 0.90, 1.0), smoothstep(0.0, 0.7, d));
        gl_FragColor = vec4(col, (glow + ring) * uReveal);
      }
    `,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.renderOrder = 16;
  group.add(haloMesh);

  const hitMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.46, 16, 16),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.userData.isDewdrop = true;
  group.add(hitMesh);

  return { group, dropMesh, hitMesh, dropMat, haloMat };
}

/**
 * Builds the complete sculpted v2 Non-Intersecting 3D Contour Lily!
 */
export function createContourLily(petalConfigs) {
  const root = new THREE.Group();

  // Graceful S-curved slender stem rising into the blossom base
  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.22, -3.15, -0.35),
    new THREE.Vector3(-0.14, -2.05, -0.22),
    new THREE.Vector3(-0.04, -1.02, -0.08),
    new THREE.Vector3(0.0, -0.20, 0.0),
  ]);
  const stemGeo = new THREE.TubeGeometry(stemCurve, 34, 0.042, 10, false);
  const stemMat = createContourLineMaterial([0.36, 0.28, 0.82], [0.54, 0.66, 0.98]);
  const stemMesh = new THREE.Mesh(stemGeo, stemMat);
  root.add(stemMesh);

  // 3 slender arching lily leaves emerging cleanly from the stem
  const leaves = [];
  const leafSpecs = [
    { pos: new THREE.Vector3(-0.07, -1.25, -0.10), rotY: 0.9, rotZ: -0.18, len: 1.45, w: 0.22, arch: 1.08 },
    { pos: new THREE.Vector3(-0.11, -1.68, -0.17), rotY: -1.15, rotZ: 0.14, len: 1.55, w: 0.23, arch: 1.15 },
    { pos: new THREE.Vector3(-0.05, -0.82, -0.06), rotY: 2.65, rotZ: -0.08, len: 1.18, w: 0.19, arch: 0.95 },
  ];
  for (const s of leafSpecs) {
    const leaf = createLilyLeaf(s.len, s.w, s.arch);
    leaf.position.copy(s.pos);
    leaf.rotation.set(0.22, s.rotY, s.rotZ);
    root.add(leaf);
    leaves.push(leaf);
  }

  // Blossom head: gently nods toward the viewer (+Z) in 3/4 isometric poise
  const flowerHead = new THREE.Group();
  flowerHead.position.set(0, -0.14, 0);
  flowerHead.rotation.set(0.52, 0.12, -0.06);
  root.add(flowerHead);

  // Sculpted chalice calyx cleanly cradling the outer petal ring
  const calyxGeo = new THREE.ConeGeometry(0.23, 0.34, 24, 1, true);
  calyxGeo.rotateX(Math.PI);
  const calyxMat = createContourLineMaterial([0.40, 0.30, 0.90], [0.56, 0.72, 1.0]);
  const calyx = new THREE.Mesh(calyxGeo, calyxMat);
  calyx.position.y = -0.14;
  flowerHead.add(calyx);

  // Soft luminous chalice floor mist (Variant 2: ethereal violet-cyan glow cradling the heart!)
  const chaliceGlow = createChaliceGlow();
  chaliceGlow.mesh.position.set(0, 0.20, 0);
  flowerHead.add(chaliceGlow.mesh);

  // 6 alternating petals (3 inner + 3 outer)
  const petalAngles = [
    Math.PI / 6,        // 0: front-right (inner)
    Math.PI / 2,        // 1: right wing (outer)
    (5 * Math.PI) / 6,  // 2: back-right crown (inner)
    (7 * Math.PI) / 6,  // 3: back-left crown (outer)
    (3 * Math.PI) / 2,  // 4: left wing (inner)
    (11 * Math.PI) / 6, // 5: front-left (outer)
  ];

  const petals = [];
  for (let i = 0; i < 6; i++) {
    const cfg = petalConfigs[i];
    const isInner = i % 2 === 0;
    const pivot = new THREE.Group();
    pivot.rotation.y = petalAngles[i];
    flowerHead.add(pivot);

    const geometry = createPetalBaseGeometry();
    const params = {
      isInner,
      length: isInner ? 2.26 : 2.24,
      maxHalfWidth: isInner ? 0.56 : 0.55,
      rufflePhase: i * 1.25,
      // Snug, unified lily chalice: outer tier hugs closely (~0.045) behind inner tier without detaching!
      radialOffset: isInner ? 0.120 : 0.158,
      yOffset: isInner ? 0.040 : 0.008,
    };

    const material = new THREE.ShaderMaterial({
      vertexShader: PETAL_VERT,
      fragmentShader: PETAL_FRAG,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uContourVis: { value: 0.04 },
        uDim: { value: 1.0 },
        uVisited: { value: 0.0 },
        uHover: { value: 0.0 },
        uPetalPhase: { value: i / 6 },
        uTilt: { value: new THREE.Vector2(0, 0) },
        uFlamePos: { value: new THREE.Vector3(0, 2.3, 0) },
        uFlameLight: { value: 1.0 },
        uPhotoTex: { value: null },
        uPhotoReveal: { value: 0.0 },
        uPhotoAspect: { value: 0.75 },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uPortalCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uPortalParallax: { value: new THREE.Vector2(0, 0) },
        uPhotoScale: { value: cfg.photo.scale },
        uPhotoOffset: { value: new THREE.Vector2(cfg.photo.offsetX, cfg.photo.offsetY) },
        uPhotoRotation: { value: (cfg.photo.rotation * Math.PI) / 180 },
        uEdgeRefract: { value: cfg.photo.edgeRefract },
      },
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.petalIndex = i;
    pivot.add(mesh);

    const frame = updatePetalGeometry(geometry, params, 0);

    petals.push({
      index: i,
      pivot,
      mesh,
      geometry,
      material,
      params,
      frame,
      visited: false,
      targetDim: 1.0,
      curDim: 1.0,
      targetReveal: 0.0,
      curReveal: 0.0,
      targetHover: 0.0,
      curHover: 0.0,
    });
  }

  // 6 hair-thin arching stamens rooted DEAD-CENTER in the 6 open gap pockets between petals around the dewdrop!
  // Outer petals sit at 90°, 210°, 330°; flanking ±19° places each stamen root directly inside the
  // 6 clear triangular pockets between the inner petal bases and the dewdrop (ZERO crossing or piercing!).
  const stamenGroup = new THREE.Group();
  flowerHead.add(stamenGroup);
  const stamenMaterials = [];

  const outerWhorlAngles = [Math.PI / 2, (7 * Math.PI) / 6, (11 * Math.PI) / 6];
  const gapSpread = (19 * Math.PI) / 180;
  const stamenAngles = [];
  for (const oa of outerWhorlAngles) {
    stamenAngles.push(oa - gapSpread, oa + gapSpread);
  }

  const upAxis = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < 6; i++) {
    const phi = stamenAngles[i];
    const baseR = 0.235; // Cleanly inside the 6 gap pockets, safely outside dewdrop (r = 0.20)!
    const midR = 0.41 + (i % 2) * 0.03;
    const tipR = 0.68 + (i % 2) * 0.05;
    const h = 1.46 + (i % 2) * 0.10;

    const sx = Math.sin(phi);
    const sz = Math.cos(phi);
    // Rise steeply UPWARD out of the gap pocket first so filaments float cleanly ABOVE every petal
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * baseR, 0.22, sz * baseR),
      new THREE.Vector3(sx * (baseR + 0.05), h * 0.46, sz * (baseR + 0.05)),
      new THREE.Vector3(sx * midR, h * 0.80, sz * midR),
      new THREE.Vector3(sx * tipR, h, sz * tipR),
    ]);

    const filGeo = new THREE.TubeGeometry(curve, 26, 0.0056, 6, false);
    const filMat = createContourLineMaterial([0.52, 0.42, 0.98], [0.64, 0.90, 1.0]);
    const filMesh = new THREE.Mesh(filGeo, filMat);
    filMesh.renderOrder = 10;
    stamenGroup.add(filMesh);
    stamenMaterials.push(filMat);

    // Align anther DEAD-CENTER along the filament's exact tip tangent so it NEVER slips off its stalk!
    const tip = curve.getPoint(1);
    const tangent = curve.getTangent(1).normalize();
    const antherGeo = new THREE.CapsuleGeometry(0.014, 0.052, 6, 12);
    const antherMat = createContourLineMaterial([0.76, 0.68, 1.0], [0.86, 0.97, 1.0]);
    const anther = new THREE.Mesh(antherGeo, antherMat);
    // Seat the base of the anther cleanly onto the filament tip (continuing seamlessly along tangent)
    anther.position.copy(tip).addScaledVector(tangent, 0.018);
    anther.quaternion.setFromUnitVectors(upAxis, tangent);
    anther.renderOrder = 11;
    stamenGroup.add(anther);
    stamenMaterials.push(antherMat);
  }

  // Luminous dewdrop hovering cleanly inside the stamen ring & luminous chalice cradle!
  const dewdrop = createDewdropCore();
  dewdrop.group.position.set(0, 0.48, 0);
  flowerHead.add(dewdrop.group);

  let currentBloom = 0;

  function setBloom(bloomValue) {
    currentBloom = bloomValue;
    for (const p of petals) {
      p.frame = updatePetalGeometry(p.geometry, p.params, bloomValue);
    }
    const stamenScale = smoothstep(0.24, 0.96, bloomValue);
    // Keep stamen roots anchored cleanly inside the 6 gap pockets (tiny 1.06x gentle flare in core view)
    const coreSpread = 1.0 + Math.max(0, bloomValue - 1.0) * 0.22;
    stamenGroup.scale.set(
      Math.max(0.001, stamenScale * coreSpread),
      Math.max(0.001, stamenScale),
      Math.max(0.001, stamenScale * coreSpread)
    );
    stamenGroup.visible = stamenScale > 0.02;
  }

  function getPetalCameraFrame(petalIndex, aspect) {
    root.updateMatrixWorld(true);
    const p = petals[petalIndex];
    const centerW = p.frame.focusCenter.clone().applyMatrix4(p.mesh.matrixWorld);
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(p.mesh.matrixWorld);
    const normalW = p.frame.innerNormal.clone().applyMatrix3(normalMatrix).normalize();

    const camDir = normalW.clone();
    if (camDir.z < 0.42) {
      camDir.z = 0.42;
      camDir.normalize();
    }

    const narrowBoost = aspect < 0.8 ? 0.8 / Math.max(0.38, aspect) : 1.0;
    const dist = 2.75 * Math.min(1.85, narrowBoost);
    const camPos = centerW.clone().addScaledVector(camDir, dist);

    const cfg = petalConfigs[petalIndex];
    const shiftY = cfg.captionPosition === 'top' ? 0.16 : -0.18;
    const lookTarget = centerW.clone().add(new THREE.Vector3(0, shiftY, 0));

    return { camPos, lookTarget, petalCenterWorld: centerW };
  }

  function getCoreCameraFrame(aspect) {
    root.updateMatrixWorld(true);
    const heartWorld = new THREE.Vector3(0, 0.44, 0).applyMatrix4(flowerHead.matrixWorld);
    const axisWorld = new THREE.Vector3(0, 1, 0)
      .applyQuaternion(flowerHead.getWorldQuaternion(new THREE.Quaternion()))
      .normalize();
    const narrowBoost = aspect < 0.9 ? 0.98 / Math.max(0.38, aspect) : 1.0;
    const dist = 4.95 * Math.min(2.38, narrowBoost);
    const camPos = heartWorld.clone().addScaledVector(axisWorld, dist);
    return { camPos, lookTarget: heartWorld };
  }

  function getBudTipWorldPos() {
    root.updateMatrixWorld(true);
    return new THREE.Vector3(0, 2.38, 0).applyMatrix4(flowerHead.matrixWorld);
  }

  function setContourVisibility(vis) {
    stemMat.uniforms.uContourVis.value = vis;
    calyxMat.uniforms.uContourVis.value = vis;
    for (const l of leaves) l.material.uniforms.uContourVis.value = vis;
    for (const sm of stamenMaterials) sm.uniforms.uContourVis.value = vis;
    for (const p of petals) p.material.uniforms.uContourVis.value = vis;
  }

  function setFlameLight(pos, strength) {
    stemMat.uniforms.uFlamePos.value.copy(pos);
    stemMat.uniforms.uFlameLight.value = strength;
    calyxMat.uniforms.uFlamePos.value.copy(pos);
    calyxMat.uniforms.uFlameLight.value = strength;
    for (const sm of stamenMaterials) {
      sm.uniforms.uFlamePos.value.copy(pos);
      sm.uniforms.uFlameLight.value = strength;
    }
    for (const p of petals) {
      p.material.uniforms.uFlamePos.value.copy(pos);
      p.material.uniforms.uFlameLight.value = strength;
    }
  }

  function updateUniforms(dt, elapsed, tiltVec, portalParallax, focusedIndex, resolution, camera, coreReveal, audioPulse) {
    const otherTargetDim = focusedIndex >= 0 ? 0.09 : 1.0;

    stemMat.uniforms.uDim.value = lerp(stemMat.uniforms.uDim.value, otherTargetDim, 1 - Math.exp(-5.5 * dt));
    calyxMat.uniforms.uDim.value = stemMat.uniforms.uDim.value;
    stemMat.depthWrite = stemMat.uniforms.uDim.value > 0.55;
    calyxMat.depthWrite = calyxMat.uniforms.uDim.value > 0.55;

    for (const l of leaves) {
      l.material.uniforms.uDim.value = stemMat.uniforms.uDim.value;
      l.material.depthWrite = l.material.uniforms.uDim.value > 0.55;
    }
    for (const sm of stamenMaterials) {
      const stTarget = focusedIndex >= 0 ? 0.06 : 1.0 - coreReveal * 0.25;
      sm.uniforms.uDim.value = lerp(sm.uniforms.uDim.value, stTarget, 1 - Math.exp(-5.5 * dt));
      sm.depthWrite = sm.uniforms.uDim.value > 0.55;
    }

    // Soft inner chalice glow (active once bloomed, dimmed when focusing a single petal)
    const chaliceTarget = smoothstep(0.25, 0.95, currentBloom) * (focusedIndex >= 0 ? 0.10 : 0.85 + coreReveal * 0.25);
    chaliceGlow.mat.uniforms.uTime.value = elapsed;
    chaliceGlow.mat.uniforms.uStrength.value = lerp(
      chaliceGlow.mat.uniforms.uStrength.value,
      chaliceTarget,
      1 - Math.exp(-4.0 * dt)
    );

    const projected = new THREE.Vector3();

    for (const p of petals) {
      const isFocused = p.index === focusedIndex;
      p.targetDim = isFocused ? 1.0 : otherTargetDim;
      p.targetReveal = isFocused ? 1.0 : 0.0;

      const dimSpeed = isFocused ? 7.5 : 5.2;
      p.curDim = lerp(p.curDim, p.targetDim, 1 - Math.exp(-dimSpeed * dt));

      const revSpeed = isFocused ? 2.4 : 4.8;
      p.curReveal = lerp(p.curReveal, p.targetReveal, 1 - Math.exp(-revSpeed * dt));
      if (!isFocused && p.curReveal < 0.004) p.curReveal = 0;

      p.curHover = lerp(p.curHover, p.targetHover, 1 - Math.exp(-8.0 * dt));

      const u = p.material.uniforms;
      u.uTime.value = elapsed;
      u.uDim.value = p.curDim;
      u.uPhotoReveal.value = p.curReveal;
      u.uHover.value = p.curHover;
      u.uVisited.value = lerp(u.uVisited.value, p.visited ? 1.0 : 0.0, 1 - Math.exp(-3.5 * dt));
      u.uTilt.value.copy(tiltVec);
      u.uPortalParallax.value.copy(portalParallax);
      u.uResolution.value.copy(resolution);

      p.material.depthWrite = isFocused || focusedIndex < 0;
      p.mesh.renderOrder = isFocused ? 12 : (p.params.isInner ? 3 : 1);

      if (p.curReveal > 0.001) {
        projected.copy(p.frame.focusCenter).applyMatrix4(p.mesh.matrixWorld).project(camera);
        u.uPortalCenter.value.set(projected.x * 0.5 + 0.5, projected.y * 0.5 + 0.5);
      }
    }

    // Dewdrop animation (floating cleanly inside the stamen ring!)
    dewdrop.dropMat.uniforms.uTime.value = elapsed;
    dewdrop.dropMat.uniforms.uReveal.value = coreReveal;
    dewdrop.dropMat.uniforms.uPulse.value = audioPulse;
    dewdrop.haloMat.uniforms.uTime.value = elapsed;
    dewdrop.haloMat.uniforms.uReveal.value = coreReveal;
    dewdrop.group.visible = coreReveal > 0.01;
    dewdrop.group.position.y = 0.48 + Math.sin(elapsed * 1.9) * 0.025;
  }

  return {
    root,
    flowerHead,
    petals,
    dewdrop,
    setBloom,
    getBloom: () => currentBloom,
    setContourVisibility,
    setFlameLight,
    getPetalCameraFrame,
    getCoreCameraFrame,
    getBudTipWorldPos,
    updateUniforms,
  };
}
