import * as THREE from 'three';

/**
 * Creates the minimalist living intro flame (non-contour, softly swaying shader),
 * falling pale lilac-blue particles visible ONLY within the flame's illumination radius
 * (like lighting up drifting dust in darkness), plus the post-blow sparkle burst.
 */
export function createFlameScene() {
  const group = new THREE.Group();

  // --- 1. Minimalist Organic Swaying Flame (billboarded, pure soft light, no outlines) ---
  const flameGeo = new THREE.PlaneGeometry(0.95, 1.35);
  const flameMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 0 },       // 0..1 live breath bending
      uLife: { value: 1.0 },     // 1 = burning, 0 = extinguished
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec2 size = vec2(0.95, 1.35);
        mvCenter.xy += (uv - vec2(0.5, 0.25)) * size;
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uWind;
      uniform float uLife;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        if (uLife <= 0.002) discard;

        vec2 p = vUv - vec2(0.5, 0.20);
        float scale = mix(0.26, 1.0, pow(uLife, 0.65));
        p /= scale;

        // Smooth graceful organic sway (stronger toward the slender curling tip)
        float h = clamp(p.y + 0.16, 0.0, 0.92);
        float swayIdle = sin(uTime * 2.6 - h * 5.8) * 0.042 + sin(uTime * 4.4 - h * 8.0) * 0.015;
        float swayWind = uWind * (0.30 + 0.09 * sin(uTime * 24.0)) * h * h;
        p.x -= swayIdle * h * 1.9 + swayWind;

        // Subtle vertical stretch & breathing
        float breath = 1.0 + 0.06 * sin(uTime * 3.1) - uWind * 0.20;
        p.y /= breath;

        // Gentle fluid organic ripple
        float n = noise(vec2(p.x * 5.0, p.y * 4.8 - uTime * 3.6)) - 0.5;
        p.x += n * 0.036 * h;

        // Crisp minimalist living teardrop flame (no contour lines, pure glowing form)
        float yNorm = clamp((p.y + 0.13) / 0.62, 0.0, 1.0);
        float profile = sin(pow(yNorm, 0.58) * 3.14159265) * (1.0 - 0.42 * yNorm);
        float halfW = max(profile * 0.145, 0.002);

        float xDist = abs(p.x) / halfW;
        float inY = smoothstep(-0.14, -0.04, p.y) * smoothstep(0.54, 0.12, p.y);
        float body = smoothstep(1.18, 0.25, xDist) * inY;

        // Bright luminous inner tongue
        float innerHalfW = max(profile * 0.072, 0.0015);
        float innerTongue = smoothstep(1.05, 0.15, abs(p.x) / innerHalfW)
          * smoothstep(-0.11, 0.0, p.y) * smoothstep(0.36, 0.02, p.y);

        // Soft ambient glow directly around the flame
        float aura = exp(-length(vec2(p.x * 3.2, (p.y - 0.08) * 2.4)) * 2.6) * 0.48;

        // Minimalist ethereal palette: luminous warm-pearl core -> pale lilac body -> icy blue outer breath
        vec3 colCore  = vec3(1.00, 0.99, 1.00);
        vec3 colMid   = vec3(0.84, 0.78, 1.00);
        vec3 colOuter = vec3(0.52, 0.76, 1.00);

        vec3 col = colOuter * aura
          + mix(colOuter, colMid, smoothstep(0.15, 0.85, body)) * body * 1.15
          + colCore * innerTongue * 1.35;

        float flicker = 0.93 + 0.07 * sin(uTime * 7.5 + n * 4.0);
        float alpha = clamp((body * 0.98 + innerTongue * 0.95 + aura) * uLife * flicker, 0.0, 1.0);
        gl_FragColor = vec4(col * uLife, alpha);
      }
    `,
  });

  const flameMesh = new THREE.Mesh(flameGeo, flameMat);
  flameMesh.renderOrder = 20;
  group.add(flameMesh);

  // Soft wide ambient light glow right behind the flame (illuminating the void gently)
  const haloGeo = new THREE.PlaneGeometry(3.8, 3.8);
  const haloMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uLife: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mvCenter.xy += (uv - 0.5) * 3.8;
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLife;
      varying vec2 vUv;
      void main() {
        if (uLife <= 0.002) discard;
        float d = length(vUv - 0.5) * 2.0;
        float flicker = 0.94 + 0.06 * sin(uTime * 5.2);
        float g = exp(-d * d * 4.2) * 0.22 * flicker * uLife;
        vec3 col = mix(vec3(0.72, 0.65, 1.0), vec3(0.42, 0.62, 0.95), smoothstep(0.0, 0.85, d));
        gl_FragColor = vec4(col, g);
      }
    `,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.renderOrder = 18;
  group.add(haloMesh);

  // --- 2. Falling Muted Lilac-Blue Dust Motes Illuminated ONLY Near the Flame ---
  const DUST_COUNT = 260;
  const dustPositions = new Float32Array(DUST_COUNT * 3);
  const dustSpeeds = new Float32Array(DUST_COUNT);
  const dustPhases = new Float32Array(DUST_COUNT);
  const dustSizes = new Float32Array(DUST_COUNT);
  const dustHues = new Float32Array(DUST_COUNT); // subtle tint mix between lilac-violet and pale blue

  for (let i = 0; i < DUST_COUNT; i++) {
    // Column around & below the flame so particles continuously fall through its pool of light
    const r = Math.pow(Math.random(), 0.72) * 2.15;
    const ang = Math.random() * Math.PI * 2;
    dustPositions[i * 3] = Math.cos(ang) * r;
    dustPositions[i * 3 + 1] = (Math.random() - 0.5) * 4.2;
    dustPositions[i * 3 + 2] = Math.sin(ang) * r;

    dustSpeeds[i] = 0.19 + Math.random() * 0.28;
    dustPhases[i] = Math.random() * Math.PI * 2;
    dustSizes[i] = 4.2 + Math.random() * 6.4;
    dustHues[i] = Math.random();
  }

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSizes, 1));
  dustGeo.setAttribute('aHue', new THREE.BufferAttribute(dustHues, 1));
  dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dustPhases, 1));

  const dustMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uFlameWorldPos: { value: new THREE.Vector3(0, 2.2, 0) },
      uLightRadius: { value: 1.92 }, // strictly bounds the illuminated sphere around the flame!
      uFlameLife: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aHue;
      attribute float aPhase;

      uniform float uTime;
      uniform float uPixelRatio;
      uniform vec3 uFlameWorldPos;
      uniform float uLightRadius;
      uniform float uFlameLife;

      varying float vLit;
      varying float vHue;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        // Distance to the flame controls visibility: invisible in outer darkness!
        float d = length(wp.xyz - uFlameWorldPos);
        float flicker = 0.94 + 0.06 * sin(uTime * 6.4 + aPhase);
        float radius = uLightRadius * flicker * mix(0.35, 1.0, uFlameLife);
        // Soft radial falloff around flame + subtle twinkle
        float lit = smoothstep(radius, radius * 0.14, d);
        lit *= (0.72 + 0.28 * sin(uTime * 2.6 + aPhase * 3.0));
        vLit = lit * uFlameLife;
        vHue = aHue;

        vec4 mvPos = viewMatrix * wp;
        gl_PointSize = aSize * uPixelRatio * (6.2 / max(-mvPos.z, 1.0));
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vLit;
      varying float vHue;

      void main() {
        if (vLit <= 0.004) discard;
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float soft = exp(-d * d * 3.2) * smoothstep(1.0, 0.28, d);
        // Slightly muted pale lilac with subtle variation across violet <-> cool blue
        vec3 paleViolet = vec3(0.72, 0.65, 0.92);
        vec3 paleLilac  = vec3(0.80, 0.74, 0.94);
        vec3 paleBlue   = vec3(0.66, 0.79, 0.96);
        vec3 col = mix(paleViolet, paleLilac, smoothstep(0.0, 0.55, vHue));
        col = mix(col, paleBlue, smoothstep(0.45, 1.0, vHue));
        gl_FragColor = vec4(col, soft * vLit * 0.92);
      }
    `,
  });

  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.renderOrder = 19;
  group.add(dustPoints);

  // --- 3. Burst Sparks & Post-Bloom Floating Pollen ---
  const SPARK_COUNT = 120;
  const sparkPos = new Float32Array(SPARK_COUNT * 3);
  const sparkVel = new Float32Array(SPARK_COUNT * 3);
  const sparkHue = new Float32Array(SPARK_COUNT);
  const sparkSize = new Float32Array(SPARK_COUNT);

  function resetSparks() {
    for (let i = 0; i < SPARK_COUNT; i++) {
      sparkPos[i * 3] = (Math.random() - 0.5) * 0.14;
      sparkPos[i * 3 + 1] = (Math.random() - 0.5) * 0.14;
      sparkPos[i * 3 + 2] = (Math.random() - 0.5) * 0.14;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 0.55 + Math.random() * 1.95;
      sparkVel[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      sparkVel[i * 3 + 1] = Math.cos(phi) * speed * 0.75 + 0.35;
      sparkVel[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;

      sparkHue[i] = Math.random();
      sparkSize[i] = 2.8 + Math.random() * 5.2;
    }
  }
  resetSparks();

  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute('aHue', new THREE.BufferAttribute(sparkHue, 1));
  sparkGeo.setAttribute('aSize', new THREE.BufferAttribute(sparkSize, 1));

  const sparkMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uOpacity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aHue;
      attribute float aSize;
      uniform float uPixelRatio;
      varying float vHue;
      void main() {
        vHue = aHue;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPixelRatio * (4.8 / max(-mv.z, 1.0));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vHue;
      void main() {
        if (uOpacity <= 0.003) discard;
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float soft = exp(-d * d * 3.8);
        vec3 col = mix(vec3(0.72, 0.56, 1.0), vec3(0.56, 0.88, 1.0), vHue);
        gl_FragColor = vec4(col, soft * uOpacity);
      }
    `,
  });
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.renderOrder = 21;
  group.add(sparkPoints);

  let burstActive = false;
  let burstAge = 0;

  function triggerBurst() {
    resetSparks();
    sparkGeo.attributes.position.needsUpdate = true;
    burstActive = true;
    burstAge = 0;
  }

  function reset() {
    flameMat.uniforms.uLife.value = 1.0;
    flameMat.uniforms.uWind.value = 0.0;
    haloMat.uniforms.uLife.value = 1.0;
    dustMat.uniforms.uFlameLife.value = 1.0;
    sparkMat.uniforms.uOpacity.value = 0.0;
    burstActive = false;
    burstAge = 0;
  }

  function update(dt, elapsed, flameWorldPos, flameLife, windLevel) {
    group.position.copy(flameWorldPos);

    flameMat.uniforms.uTime.value = elapsed;
    flameMat.uniforms.uWind.value = windLevel;
    flameMat.uniforms.uLife.value = flameLife;
    haloMat.uniforms.uTime.value = elapsed;
    haloMat.uniforms.uLife.value = flameLife;

    dustMat.uniforms.uTime.value = elapsed;
    dustMat.uniforms.uFlameWorldPos.value.copy(flameWorldPos);
    dustMat.uniforms.uFlameLife.value = flameLife;

    // Continuously drift falling particles downward around the flame
    if (flameLife > 0.005) {
      const posArr = dustGeo.attributes.position.array;
      for (let i = 0; i < DUST_COUNT; i++) {
        const idx = i * 3;
        posArr[idx + 1] -= dustSpeeds[i] * dt;
        // Gentle air drift + wind reaction while blowing
        posArr[idx] += (Math.sin(elapsed * 0.7 + dustPhases[i]) * 0.06 + windLevel * 0.75) * dt;
        posArr[idx + 2] += Math.cos(elapsed * 0.6 + dustPhases[i]) * 0.05 * dt;

        // Wrap smoothly back above the flame once well below the light pool
        if (posArr[idx + 1] < -2.35) {
          const r = Math.pow(Math.random(), 0.65) * 2.25;
          const ang = Math.random() * Math.PI * 2;
          posArr[idx] = Math.cos(ang) * r;
          posArr[idx + 1] = 2.15 + Math.random() * 0.35;
          posArr[idx + 2] = Math.sin(ang) * r;
        }
      }
      dustGeo.attributes.position.needsUpdate = true;
    }

    // Update burst sparks
    if (burstActive) {
      burstAge += dt;
      const arr = sparkGeo.attributes.position.array;
      const drag = Math.exp(-1.55 * dt);
      for (let i = 0; i < SPARK_COUNT; i++) {
        const idx = i * 3;
        sparkVel[idx] *= drag;
        sparkVel[idx + 1] = sparkVel[idx + 1] * drag - 0.12 * dt;
        sparkVel[idx + 2] *= drag;
        arr[idx] += sparkVel[idx] * dt;
        arr[idx + 1] += sparkVel[idx + 1] * dt;
        arr[idx + 2] += sparkVel[idx + 2] * dt;
      }
      sparkGeo.attributes.position.needsUpdate = true;

      // Soft sparkle arc fading into gentle lingering twilight dust
      if (burstAge < 3.6) {
        const fadeIn = Math.min(1, burstAge / 0.14);
        const fadeOut = Math.max(0, 1 - Math.max(0, burstAge - 0.45) / 3.15);
        sparkMat.uniforms.uOpacity.value = fadeIn * fadeOut * fadeOut * 0.92;
      } else {
        sparkMat.uniforms.uOpacity.value = 0;
        burstActive = false;
      }
    }
  }

  return {
    group,
    triggerBurst,
    reset,
    update,
  };
}
