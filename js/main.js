import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { createContourLily } from './lilyGeometry.js';
import { createFlameScene } from './flameScene.js';
import { loadPetalTexture } from './placeholders.js';
import { SoundEngine } from './audio.js';
import { TiltController } from './tilt.js';

const IS_EDIT_MODE = new URLSearchParams(window.location.search).has('edit');

// --- DOM Elements ---
const canvas = document.getElementById('scene');
const introHintEl = document.getElementById('intro-hint');
const introTitleEl = document.getElementById('intro-title');
const introSubEl = document.getElementById('intro-sub');
const blowMeterFillEl = document.getElementById('blow-meter-fill');

const petalProgressEl = document.getElementById('petal-progress');
const progressDotsEl = document.getElementById('progress-dots');
const progressWhisperEl = document.getElementById('progress-whisper');

const petalCaptionEl = document.getElementById('petal-caption');
const captionDateEl = document.getElementById('caption-date');
const captionTextEl = document.getElementById('caption-text');

const coreHintEl = document.getElementById('core-hint');
const viewSwitchBtn = document.getElementById('view-switch-btn');

const coreModalEl = document.getElementById('core-modal');
const coreTitleEl = document.getElementById('core-title');
const coreTextEl = document.getElementById('core-text');
const coreAudioNoteEl = document.getElementById('core-audio-note');
const voicePlayBtn = document.getElementById('voice-play-btn');
const voiceTimeEl = document.getElementById('voice-time');
const voiceWaveCanvas = document.getElementById('voice-wave');
const coreCloseBtn = document.getElementById('core-close-btn');

// Edit panel elements
const editPanelEl = document.getElementById('edit-panel');
const editPetalControlsEl = document.getElementById('edit-petal-controls');
const editHintEl = document.getElementById('edit-hint');
const editPetalNameEl = document.getElementById('edit-petal-name');
const ctrlScale = document.getElementById('ctrl-scale');
const ctrlOx = document.getElementById('ctrl-ox');
const ctrlOy = document.getElementById('ctrl-oy');
const ctrlRot = document.getElementById('ctrl-rot');
const ctrlRefract = document.getElementById('ctrl-refract');
const ctrlCaptionPos = document.getElementById('ctrl-caption-pos');
const ctrlCopyConfig = document.getElementById('ctrl-copy-config');
const editMicDebugEl = document.getElementById('edit-mic-debug');

// Populate static texts from config
introTitleEl.textContent = CONFIG.intro.title;
introSubEl.textContent = CONFIG.intro.subDefault;
coreTitleEl.textContent = CONFIG.core.title;
coreTextEl.textContent = CONFIG.core.text;
if (!CONFIG.core.audioSrc) {
  coreAudioNoteEl.hidden = false;
  coreAudioNoteEl.textContent = 'тестовая мелодия · позже здесь зазвучит твоё голосовое';
}

// Create 6 progress dots
const progressDots = CONFIG.petals.map(() => {
  const dot = document.createElement('span');
  dot.className = 'progress-dot';
  progressDotsEl.appendChild(dot);
  return dot;
});

// --- Three.js Setup ---
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setClearColor(0x04030a, 1);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  42,
  window.innerWidth / window.innerHeight,
  0.1,
  60
);

const resolution = new THREE.Vector2(
  window.innerWidth * renderer.getPixelRatio(),
  window.innerHeight * renderer.getPixelRatio()
);

// --- Ambient Deep-Space Floating Pollen (subtle post-bloom atmosphere) ---
function createAmbientPollen() {
  const count = 48;
  const pos = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const size = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = 1.6 + Math.random() * 4.5;
    const a = Math.random() * Math.PI * 2;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = -2.0 + Math.random() * 5.2;
    pos[i * 3 + 2] = Math.sin(a) * r - 0.6;
    phase[i] = Math.random() * Math.PI * 2;
    size[i] = 2.0 + Math.random() * 3.4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aSize;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vTwinkle;
      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.42 + aPhase) * 0.16;
        p.x += cos(uTime * 0.31 + aPhase * 1.4) * 0.12;
        vTwinkle = 0.45 + 0.55 * sin(uTime * 1.3 + aPhase * 2.1);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * uPixelRatio * (4.4 / max(-mv.z, 1.0));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vTwinkle;
      void main() {
        if (uOpacity <= 0.005) discard;
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float g = exp(-d * d * 4.2);
        vec3 col = mix(vec3(0.64, 0.55, 1.0), vec3(0.56, 0.85, 1.0), vTwinkle);
        gl_FragColor = vec4(col, g * vTwinkle * uOpacity * 0.55);
      }
    `,
  });
  return { points: new THREE.Points(geo, mat), mat };
}

const ambientPollen = createAmbientPollen();
scene.add(ambientPollen.points);

// --- Build Lily & Flame ---
const lily = createContourLily(CONFIG.petals);
scene.add(lily.root);

const flameScene = createFlameScene();
scene.add(flameScene.group);

// Load petal textures (real photos if set, otherwise stylish procedural placeholders)
CONFIG.petals.forEach((cfg, idx) => {
  const u = lily.petals[idx].material.uniforms;
  const initial = loadPetalTexture(cfg, idx, (tex, aspect) => {
    u.uPhotoTex.value = tex;
    u.uPhotoAspect.value = aspect;
  });
  u.uPhotoTex.value = initial.texture;
  u.uPhotoAspect.value = initial.aspect;
});

// --- Audio & Tilt ---
const sound = new SoundEngine();
sound.initVoiceAudio(CONFIG.core.audioSrc, () => updateVoicePlayIcons(false));

const tilt = new TiltController();

// --- State Machine ---
// 'intro' | 'blooming' | 'flower' | 'petal' | 'core'
let appState = 'intro';
let focusedPetal = -1;
let coreUnlocked = false;
let coreAutoShown = false;
let coreModalOpen = false;

// Intro blow variables
let blowProgress = 0; // 0..1
let flameLife = 1.0;
let windSmooth = 0;
let isHoldingPointer = false;
let holdStartTs = 0;
let micRequested = false;

/**
 * Request microphone permission IMMEDIATELY on page open so she gets the prompt
 * right at entry instead of interrupting her gesture later!
 */
async function initMicrophoneOnLoad() {
  if (micRequested) return;
  micRequested = true;
  const ok = await sound.startMicrophone();
  if (appState !== 'intro') return;
  if (ok) {
    introSubEl.textContent = CONFIG.intro.subCalibrating;
  } else {
    introSubEl.textContent = CONFIG.intro.subFallback;
  }
}

initMicrophoneOnLoad();

// Bloom & contour animation
let bloomValue = 0;
let targetBloom = 0;
let contourVis = 0.04;
let targetContourVis = 0.04;
let coreReveal = 0;
let targetCoreReveal = 0;
let bloomElapsed = 0;

// Camera smooth rig (Base Pose + separate Tilt Offset so settling unwinds cleanly AFTER zoom!)
const getAspect = () => window.innerWidth / Math.max(1, window.innerHeight);

function getIntroCameraPose() {
  const aspect = getAspect();
  const narrowBoost = aspect < 0.85 ? Math.min(1.85, 0.85 / Math.max(0.4, aspect)) : 1.0;
  return {
    pos: new THREE.Vector3(1.12 * narrowBoost, 1.55, 5.25 * narrowBoost),
    target: new THREE.Vector3(0.0, 1.25, 0.25),
  };
}

function getFlowerCameraPose() {
  const aspect = getAspect();
  // Pull back proportionally on tall narrow phones (like Poco 20:9) so ALL 6 petals + stem breathe cleanly!
  const narrowBoost = aspect < 0.92 ? Math.min(2.05, 0.92 / Math.max(0.4, aspect)) : 1.0;
  return {
    pos: new THREE.Vector3(1.65 * narrowBoost, 1.55 * narrowBoost, 5.15 * narrowBoost),
    target: new THREE.Vector3(0.0, 0.22, 0.16),
  };
}

const initialPose = getIntroCameraPose();
const camBasePos = initialPose.pos.clone();
const camBaseTarget = initialPose.target.clone();
const camDesiredPos = initialPose.pos.clone();
const camDesiredTarget = initialPose.target.clone();
let camLerpSpeed = 3.4;

// --- Stage Transitions ---
function startBloom() {
  if (appState !== 'intro') return;
  appState = 'blooming';
  bloomElapsed = 0;
  blowProgress = 1;
  isHoldingPointer = false;

  introHintEl.classList.remove('visible');
  sound.stopMicrophone();
  sound.playBloomChord();
  flameScene.triggerBurst();

  targetContourVis = 1.0;
  targetBloom = 1.0;

  const flowerPose = getFlowerCameraPose();
  camDesiredPos.copy(flowerPose.pos);
  camDesiredTarget.copy(flowerPose.target);
  camLerpSpeed = 2.0;
}

function finishBloomToFlower() {
  appState = 'flower';
  petalProgressEl.classList.add('visible');
  camLerpSpeed = 3.6;
}

function focusPetal(index) {
  if (appState !== 'flower' && appState !== 'petal') return;
  appState = 'petal';
  focusedPetal = index;

  sound.playPetalNote(index);

  const p = lily.petals[index];
  if (!p.visited) {
    p.visited = true;
    progressDots[index].classList.add('visited');
  }

  // Trigger exact requested tilt settling choreography!
  tilt.beginFocusSettle();

  // Compute ideal face-on camera frame for this petal
  const frame = lily.getPetalCameraFrame(index, getAspect());
  camDesiredPos.copy(frame.camPos);
  camDesiredTarget.copy(frame.lookTarget);
  camLerpSpeed = 4.2; // Smooth ~1.0s zoom while tilt calmly finishes unwinding slightly after!

  // Update UI caption
  petalProgressEl.classList.remove('visible');
  viewSwitchBtn.hidden = true;

  const cfg = CONFIG.petals[index];
  captionDateEl.textContent = cfg.date || '';
  captionTextEl.textContent = cfg.caption || '';
  petalCaptionEl.classList.remove('pos-top', 'pos-bottom');
  petalCaptionEl.classList.add(cfg.captionPosition === 'top' ? 'pos-top' : 'pos-bottom');
  petalCaptionEl.classList.add('visible');

  syncEditPanelForPetal(index);
}

function unfocusPetal() {
  if (appState !== 'petal') return;
  focusedPetal = -1;
  petalCaptionEl.classList.remove('visible');
  syncEditPanelForPetal(-1);

  const allVisited = lily.petals.every((p) => p.visited);
  if (allVisited && !coreAutoShown) {
    coreUnlocked = true;
    coreAutoShown = true;
    // Brief graceful beat, then dynamically morph camera & contours into the dewdrop heart!
    enterCoreView(true);
    return;
  }

  appState = 'flower';
  tilt.resumeFull();
  const pose = getFlowerCameraPose();
  camDesiredPos.copy(pose.pos);
  camDesiredTarget.copy(pose.target);
  camLerpSpeed = 3.4;

  petalProgressEl.classList.add('visible');
  if (coreUnlocked) {
    viewSwitchBtn.hidden = false;
    viewSwitchBtn.textContent = 'к сердцевине';
  }
  updateProgressWhisper();
}

function enterCoreView(withChime = false) {
  appState = 'core';
  focusedPetal = -1;
  coreUnlocked = true;
  petalCaptionEl.classList.remove('visible');
  petalProgressEl.classList.remove('visible');
  syncEditPanelForPetal(-1);

  if (withChime) sound.playCoreReveal();

  tilt.resumeFull();
  // Gently open petals slightly wider so contours form an ethereal luminous star framing the dewdrop!
  targetBloom = 1.24;
  targetCoreReveal = 1.0;

  const coreFrame = lily.getCoreCameraFrame(getAspect());
  camDesiredPos.copy(coreFrame.camPos);
  camDesiredTarget.copy(coreFrame.lookTarget);
  camLerpSpeed = 2.05; // Unhurried, majestic 3D contour metamorphosis!

  coreHintEl.classList.add('visible');
  viewSwitchBtn.hidden = false;
  viewSwitchBtn.textContent = 'к лепесткам';
}

function returnFromCoreToFlower() {
  appState = 'flower';
  targetBloom = 1.0;
  targetCoreReveal = 0.0;
  coreHintEl.classList.remove('visible');

  const pose = getFlowerCameraPose();
  camDesiredPos.copy(pose.pos);
  camDesiredTarget.copy(pose.target);
  camLerpSpeed = 2.4;

  petalProgressEl.classList.add('visible');
  viewSwitchBtn.hidden = false;
  viewSwitchBtn.textContent = 'к сердцевине';
  updateProgressWhisper();
}

function updateProgressWhisper() {
  const count = lily.petals.filter((p) => p.visited).length;
  if (count === 0) {
    progressWhisperEl.textContent = 'коснись любого лепестка';
  } else if (count < 6) {
    progressWhisperEl.textContent = `открыто ${count} из 6`;
  } else {
    progressWhisperEl.textContent = 'все воспоминания открыты';
  }
}

// --- Core Dewdrop Voice Modal ---
function openCoreModal() {
  coreModalOpen = true;
  coreHintEl.classList.remove('visible');
  coreModalEl.classList.add('visible');
  coreModalEl.setAttribute('aria-hidden', 'false');
  sound.playPetalNote(5, 0.2);
}

function closeCoreModal() {
  coreModalOpen = false;
  sound.stopVoice();
  updateVoicePlayIcons(false);
  coreModalEl.classList.remove('visible');
  coreModalEl.setAttribute('aria-hidden', 'true');
  if (appState === 'core') {
    coreHintEl.classList.add('visible');
  }
}

function updateVoicePlayIcons(playing) {
  const playIcon = voicePlayBtn.querySelector('.icon-play');
  const pauseIcon = voicePlayBtn.querySelector('.icon-pause');
  playIcon.style.display = playing ? 'none' : 'block';
  pauseIcon.style.display = playing ? 'block' : 'none';
}

voicePlayBtn.addEventListener('click', () => {
  const playing = sound.toggleVoice();
  updateVoicePlayIcons(playing);
});

coreCloseBtn.addEventListener('click', closeCoreModal);

viewSwitchBtn.addEventListener('click', () => {
  if (appState === 'core') {
    returnFromCoreToFlower();
  } else if (appState === 'flower' && coreUnlocked) {
    enterCoreView(false);
  }
});

// --- Pointer / Touch Interaction & Raycasting ---
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
let downPos = { x: 0, y: 0 };
let downTime = 0;
let isEditDraggingPhoto = false;
let lastDragPos = { x: 0, y: 0 };

function getRaycastHit(clientX, clientY, targets) {
  const rect = canvas.getBoundingClientRect();
  pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(targets, false);
  return hits.length > 0 ? hits[0] : null;
}

async function activateSensorsOnFirstGesture() {
  sound.ensureContext();
  tilt.enableGyro();

  // Only retry mic on gesture if initial auto-request didn't run yet
  if (appState === 'intro' && !micRequested) {
    initMicrophoneOnLoad();
  }
}

canvas.addEventListener('pointerdown', (e) => {
  if (coreModalOpen) return;
  downPos = { x: e.clientX, y: e.clientY };
  lastDragPos = { x: e.clientX, y: e.clientY };
  downTime = performance.now();

  activateSensorsOnFirstGesture();

  if (appState === 'intro') {
    isHoldingPointer = true;
    holdStartTs = performance.now();
    return;
  }

  if (IS_EDIT_MODE && appState === 'petal' && focusedPetal >= 0) {
    isEditDraggingPhoto = true;
  }
});

window.addEventListener('pointermove', (e) => {
  if (coreModalOpen) return;

  // Edit mode: drag directly on screen to pan the photo inside the focused petal!
  if (isEditDraggingPhoto && focusedPetal >= 0) {
    const dx = (e.clientX - lastDragPos.x) / Math.max(1, window.innerHeight);
    const dy = -(e.clientY - lastDragPos.y) / Math.max(1, window.innerHeight);
    lastDragPos = { x: e.clientX, y: e.clientY };
    const cfg = CONFIG.petals[focusedPetal].photo;
    cfg.offsetX = Math.max(-0.6, Math.min(0.6, cfg.offsetX + dx));
    cfg.offsetY = Math.max(-0.6, Math.min(0.6, cfg.offsetY + dy));
    applyPetalPhotoConfig(focusedPetal);
    syncEditPanelForPetal(focusedPetal);
    return;
  }

  // Subtle hover highlight on desktop when browsing petals
  if (appState === 'flower' && e.pointerType !== 'touch') {
    const hit = getRaycastHit(
      e.clientX,
      e.clientY,
      lily.petals.map((p) => p.mesh)
    );
    const hoverIdx = hit ? hit.object.userData.petalIndex : -1;
    lily.petals.forEach((p) => {
      p.targetHover = p.index === hoverIdx ? 1.0 : 0.0;
    });
    canvas.style.cursor = hoverIdx >= 0 ? 'pointer' : 'default';
  } else if (appState === 'core' && e.pointerType !== 'touch') {
    const hit = getRaycastHit(e.clientX, e.clientY, [lily.dewdrop.hitMesh, lily.dewdrop.dropMesh]);
    canvas.style.cursor = hit ? 'pointer' : 'default';
  } else {
    canvas.style.cursor = 'default';
  }
});

window.addEventListener('pointerup', (e) => {
  isHoldingPointer = false;
  const wasDragging = isEditDraggingPhoto;
  isEditDraggingPhoto = false;

  if (coreModalOpen) return;

  const moveDist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  const elapsed = performance.now() - downTime;

  // Ignore drags or long presses
  if (moveDist > 16 || elapsed > 550) return;
  if (wasDragging && moveDist > 6) return;

  if (appState === 'flower') {
    const hit = getRaycastHit(
      e.clientX,
      e.clientY,
      lily.petals.map((p) => p.mesh)
    );
    if (hit) {
      focusPetal(hit.object.userData.petalIndex);
    }
    return;
  }

  if (appState === 'petal') {
    // Tapping outside the focused petal returns cleanly (or tapping anywhere if not in edit mode)
    const hit = getRaycastHit(e.clientX, e.clientY, [lily.petals[focusedPetal].mesh]);
    if (!hit || !IS_EDIT_MODE) {
      // Wait: if user taps right on the focused petal while viewing, let them also close cleanly
      // or in edit mode only close when clicking outside!
      if (!hit) {
        unfocusPetal();
      } else if (!IS_EDIT_MODE) {
        unfocusPetal();
      }
    }
    return;
  }

  if (appState === 'core') {
    const hit = getRaycastHit(e.clientX, e.clientY, [lily.dewdrop.hitMesh, lily.dewdrop.dropMesh]);
    if (hit) {
      openCoreModal();
    }
  }
});

// Keyboard helpers for desktop testing (Space to blow, Esc to close)
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && appState === 'intro') {
    activateSensorsOnFirstGesture();
    if (!isHoldingPointer) holdStartTs = performance.now();
    isHoldingPointer = true;
  }
  if (e.code === 'Escape') {
    if (coreModalOpen) closeCoreModal();
    else if (appState === 'petal') unfocusPetal();
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') isHoldingPointer = false;
});

// --- Hidden ?edit=1 Calibration Mode ---
function applyPetalPhotoConfig(idx) {
  if (idx < 0) return;
  const cfg = CONFIG.petals[idx].photo;
  const u = lily.petals[idx].material.uniforms;
  u.uPhotoScale.value = cfg.scale;
  u.uPhotoOffset.value.set(cfg.offsetX, cfg.offsetY);
  u.uPhotoRotation.value = (cfg.rotation * Math.PI) / 180;
  u.uEdgeRefract.value = cfg.edgeRefract;
}

function syncEditPanelForPetal(idx) {
  if (!IS_EDIT_MODE) return;
  if (idx < 0) {
    editPetalControlsEl.hidden = true;
    editHintEl.hidden = false;
    return;
  }
  editPetalControlsEl.hidden = false;
  editHintEl.hidden = true;
  const cfg = CONFIG.petals[idx];
  editPetalNameEl.textContent = cfg.date ? `Лепесток #${idx + 1} (${cfg.date})` : `Лепесток #${idx + 1}`;
  ctrlScale.value = cfg.photo.scale;
  ctrlOx.value = cfg.photo.offsetX;
  ctrlOy.value = cfg.photo.offsetY;
  ctrlRot.value = cfg.photo.rotation;
  ctrlRefract.value = cfg.photo.edgeRefract;
  document.getElementById('val-scale').textContent = cfg.photo.scale.toFixed(2);
  document.getElementById('val-ox').textContent = cfg.photo.offsetX.toFixed(3);
  document.getElementById('val-oy').textContent = cfg.photo.offsetY.toFixed(3);
  document.getElementById('val-rot').textContent = `${Math.round(cfg.photo.rotation)}°`;
  document.getElementById('val-refract').textContent = cfg.photo.edgeRefract.toFixed(2);
  ctrlCaptionPos.textContent = `Текст: ${cfg.captionPosition === 'top' ? 'сверху' : 'снизу'}`;
}

if (IS_EDIT_MODE) {
  editPanelEl.hidden = false;

  editPanelEl.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.jump;
      closeCoreModal();
      if (target === 'intro') {
        appState = 'intro';
        focusedPetal = -1;
        blowProgress = 0;
        flameLife = 1;
        windSmooth = 0;
        bloomValue = 0;
        targetBloom = 0;
        contourVis = 0.04;
        targetContourVis = 0.04;
        coreReveal = 0;
        targetCoreReveal = 0;
        lily.setBloom(0);
        flameScene.reset();
        sound.resetMicCalibration();
        if (!sound.micActive && !sound.micFailed) {
          micRequested = false;
          initMicrophoneOnLoad();
        }
        introHintEl.classList.add('visible');
        petalProgressEl.classList.remove('visible');
        petalCaptionEl.classList.remove('visible');
        coreHintEl.classList.remove('visible');
        viewSwitchBtn.hidden = true;
        const p = getIntroCameraPose();
        camDesiredPos.copy(p.pos);
        camDesiredTarget.copy(p.target);
        syncEditPanelForPetal(-1);
      } else if (target === 'bloomed') {
        appState = 'flower';
        focusedPetal = -1;
        flameLife = 0;
        bloomValue = 1;
        targetBloom = 1;
        contourVis = 1;
        targetContourVis = 1;
        coreReveal = 0;
        targetCoreReveal = 0;
        lily.setBloom(1);
        introHintEl.classList.remove('visible');
        petalCaptionEl.classList.remove('visible');
        coreHintEl.classList.remove('visible');
        petalProgressEl.classList.add('visible');
        tilt.resumeFull();
        const p = getFlowerCameraPose();
        camDesiredPos.copy(p.pos);
        camDesiredTarget.copy(p.target);
        syncEditPanelForPetal(-1);
      } else if (target === 'core') {
        flameLife = 0;
        contourVis = 1;
        targetContourVis = 1;
        if (bloomValue < 1) {
          bloomValue = 1;
          lily.setBloom(1);
        }
        introHintEl.classList.remove('visible');
        enterCoreView(false);
      }
    });
  });

  const bindSlider = (el, key, parseFn) => {
    el.addEventListener('input', () => {
      if (focusedPetal < 0) return;
      CONFIG.petals[focusedPetal].photo[key] = parseFn(el.value);
      applyPetalPhotoConfig(focusedPetal);
      syncEditPanelForPetal(focusedPetal);
    });
  };
  bindSlider(ctrlScale, 'scale', parseFloat);
  bindSlider(ctrlOx, 'offsetX', parseFloat);
  bindSlider(ctrlOy, 'offsetY', parseFloat);
  bindSlider(ctrlRot, 'rotation', parseFloat);
  bindSlider(ctrlRefract, 'edgeRefract', parseFloat);

  ctrlCaptionPos.addEventListener('click', () => {
    if (focusedPetal < 0) return;
    const cfg = CONFIG.petals[focusedPetal];
    cfg.captionPosition = cfg.captionPosition === 'top' ? 'bottom' : 'top';
    petalCaptionEl.classList.remove('pos-top', 'pos-bottom');
    petalCaptionEl.classList.add(cfg.captionPosition === 'top' ? 'pos-top' : 'pos-bottom');
    const frame = lily.getPetalCameraFrame(focusedPetal, getAspect());
    camDesiredPos.copy(frame.camPos);
    camDesiredTarget.copy(frame.lookTarget);
    syncEditPanelForPetal(focusedPetal);
  });

  ctrlCopyConfig.addEventListener('click', async () => {
    const out = CONFIG.petals.map((p) => ({
      id: p.id,
      date: p.date,
      caption: p.caption,
      captionPosition: p.captionPosition,
      image: p.image,
      photo: {
        scale: Number(p.photo.scale.toFixed(3)),
        offsetX: Number(p.photo.offsetX.toFixed(3)),
        offsetY: Number(p.photo.offsetY.toFixed(3)),
        rotation: Math.round(p.photo.rotation),
        edgeRefract: Number(p.photo.edgeRefract.toFixed(2)),
      },
    }));
    try {
      await navigator.clipboard.writeText(JSON.stringify(out, null, 2));
      ctrlCopyConfig.textContent = 'Скопировано!';
      setTimeout(() => (ctrlCopyConfig.textContent = 'Копировать конфиг'), 1600);
    } catch {
      console.log('PETALS CONFIG:\n', JSON.stringify(out, null, 2));
      ctrlCopyConfig.textContent = 'В консоли (F12)';
    }
  });
}

// --- Voice Visualizer Canvas ---
const voiceWaveCtx = voiceWaveCanvas.getContext('2d');
function drawVoiceWave(elapsed, playback) {
  const w = voiceWaveCanvas.width;
  const h = voiceWaveCanvas.height;
  const cx = w * 0.5;
  const cy = h * 0.5;
  voiceWaveCtx.clearRect(0, 0, w, h);

  const rings = 3;
  for (let r = 0; r < rings; r++) {
    const baseRadius = 56 + r * 14;
    voiceWaveCtx.beginPath();
    const pts = 72;
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      let amp = playback.playing
        ? (6 + playback.level * 22) * (1 - r * 0.22)
        : 2.2;
      let binFactor = 1;
      if (playback.playing && playback.bins) {
        const bIdx = Math.floor(((i % pts) / pts) * (playback.bins.length * 0.6));
        binFactor = 0.4 + (playback.bins[bIdx] / 255) * 1.4;
      }
      const wave =
        Math.sin(a * (3 + r) + elapsed * (2.2 + r * 0.6)) * amp * 0.55 * binFactor +
        Math.cos(a * (5 - r) - elapsed * 1.7) * amp * 0.45;
      const rad = baseRadius + wave;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad;
      if (i === 0) voiceWaveCtx.moveTo(x, y);
      else voiceWaveCtx.lineTo(x, y);
    }
    voiceWaveCtx.closePath();
    const grad = voiceWaveCtx.createLinearGradient(cx - baseRadius, cy - baseRadius, cx + baseRadius, cy + baseRadius);
    grad.addColorStop(0, `rgba(167, 139, 250, ${0.52 - r * 0.14})`);
    grad.addColorStop(1, `rgba(125, 211, 252, ${0.56 - r * 0.14})`);
    voiceWaveCtx.strokeStyle = grad;
    voiceWaveCtx.lineWidth = r === 0 ? 1.8 : 1.1;
    voiceWaveCtx.stroke();
  }
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

// --- Resize Handler ---
window.addEventListener('resize', () => {
  const pr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  resolution.set(window.innerWidth * pr, window.innerHeight * pr);

  if (appState === 'intro') {
    const p = getIntroCameraPose();
    camDesiredPos.copy(p.pos);
    camDesiredTarget.copy(p.target);
  } else if (appState === 'flower') {
    const p = getFlowerCameraPose();
    camDesiredPos.copy(p.pos);
    camDesiredTarget.copy(p.target);
  } else if (appState === 'petal' && focusedPetal >= 0) {
    const f = lily.getPetalCameraFrame(focusedPetal, getAspect());
    camDesiredPos.copy(f.camPos);
    camDesiredTarget.copy(f.lookTarget);
  } else if (appState === 'core') {
    const f = lily.getCoreCameraFrame(getAspect());
    camDesiredPos.copy(f.camPos);
    camDesiredTarget.copy(f.lookTarget);
  }
});

// --- Main Animation Loop ---
let prevTime = performance.now();
const startTime = prevTime;

function animate(now) {
  requestAnimationFrame(animate);

  const dt = Math.min(0.05, (now - prevTime) / 1000);
  prevTime = now;
  const elapsed = (now - startTime) / 1000;

  // 1. Intro blow logic (calibrated broadband screen-blow mic OR intentional hold-to-blow fallback)
  if (appState === 'intro') {
    const mic = sound.sampleBlow();

    // Update subtitle seamlessly once 0.85s room calibration finishes (or prompt 1 tap if browser paused AudioContext)
    if (sound.micActive) {
      if (sound.ctx && sound.ctx.state === 'suspended') {
        introSubEl.textContent = 'коснись экрана один раз и подуй на огонёк';
      } else if (mic.calibrating) {
        introSubEl.textContent = CONFIG.intro.subCalibrating;
      } else {
        introSubEl.textContent = CONFIG.intro.subMicReady;
      }
    }

    // Require 0.35s hold grace so an accidental short tap never starts extinguishing the flame
    const holdElapsed = isHoldingPointer ? (performance.now() - holdStartTs) / 1000 : 0;
    const holdActive = isHoldingPointer && holdElapsed > 0.35;
    const holdIntensity = holdActive ? 0.92 : 0;

    const visualTarget = Math.max(mic.visualWind, holdIntensity);
    windSmooth += (visualTarget - windSmooth) * (1 - Math.exp(-10 * dt));

    if (mic.blow > 0.08 || holdActive) {
      // Clear intentional breath fills in ~0.65-0.85s; hold fills in ~1.0s
      const rate = mic.blow > holdIntensity ? 1.38 * mic.blow : 0.98;
      blowProgress = Math.min(1, blowProgress + rate * dt);
    } else {
      // Fast decay so brief room bumps/sighs/knocks never accumulate!
      blowProgress = Math.max(0, blowProgress - 1.15 * dt);
    }

    blowMeterFillEl.style.width = `${Math.round(blowProgress * 100)}%`;

    if (IS_EDIT_MODE && editMicDebugEl) {
      editMicDebugEl.hidden = false;
      const d = sound.lastMicDebug;
      editMicDebugEl.textContent =
        d.state === 'ready'
          ? `mic: ok · дуновение ${(d.surge * 100).toFixed(1)} · чистота ${Math.round(d.purity * 100)}% · шкала ${Math.round(blowProgress * 100)}%`
          : `mic: ${d.state}`;
    }

    if (blowProgress >= 1.0) {
      startBloom();
    }
  } else {
    if (IS_EDIT_MODE && editMicDebugEl) editMicDebugEl.hidden = true;
    // Rapid graceful flame snuff-out after blow
    flameLife = Math.max(0, flameLife - dt * 2.8);
    windSmooth = Math.max(0, windSmooth - dt * 2.2);
  }

  // 2. Bloom & Contour Reveal Progression
  if (appState === 'blooming') {
    bloomElapsed += dt;
    const bloomDur = 2.65;
    const t = Math.min(1, bloomElapsed / bloomDur);
    // Silky ease-out cubic for organic unfurling
    const eased = 1 - Math.pow(1 - t, 3);
    bloomValue = eased;
    contourVis = 0.04 + 0.96 * Math.min(1, bloomElapsed / 1.35);
    lily.setBloom(bloomValue);

    if (t >= 1) {
      finishBloomToFlower();
    }
  } else {
    // Smooth transitions between flower (1.0) and wide-open core (1.24)
    if (Math.abs(bloomValue - targetBloom) > 0.001) {
      bloomValue += (targetBloom - bloomValue) * (1 - Math.exp(-2.6 * dt));
      lily.setBloom(bloomValue);
    }
    contourVis += (targetContourVis - contourVis) * (1 - Math.exp(-3.5 * dt));
  }

  coreReveal += (targetCoreReveal - coreReveal) * (1 - Math.exp(-2.5 * dt));
  lily.setContourVisibility(contourVis);

  // Subtle alive breathing motion of the lily (calmed slightly while reading a focused photo)
  const breathScale = appState === 'petal' ? 0.25 : 1.0;
  lily.root.rotation.z = Math.sin(elapsed * 0.65) * 0.018 * breathScale;
  lily.root.rotation.x = Math.cos(elapsed * 0.48) * 0.014 * breathScale;

  // 3. Flame position & candlelight rim on closed bud
  const flameAnchor = lily.getBudTipWorldPos();
  flameAnchor.y += 0.22;
  const flickerLight = flameLife * (0.88 + 0.12 * Math.sin(elapsed * 6.5));
  flameScene.update(dt, elapsed, flameAnchor, flameLife, windSmooth);
  lily.setFlameLight(flameAnchor, flickerLight);

  // Ambient distant pollen fades in softly after bloom
  ambientPollen.mat.uniforms.uTime.value = elapsed;
  const targetPollen = appState === 'intro' ? 0 : appState === 'petal' ? 0.25 : 0.85;
  ambientPollen.mat.uniforms.uOpacity.value +=
    (targetPollen - ambientPollen.mat.uniforms.uOpacity.value) * (1 - Math.exp(-2.0 * dt));

  // 4. Tilt Physics & Camera Rig
  tilt.update(dt);

  // Smooth base camera interpolation
  const camK = 1 - Math.exp(-camLerpSpeed * dt);
  camBasePos.lerp(camDesiredPos, camK);
  camBaseTarget.lerp(camDesiredTarget, camK);

  // Apply calibrated tilt offset around target with CONSTANT gain so entering 'settling'
  // has ZERO jump — TiltController itself handles smooth unwind & minimal post-zoom amplitude!
  const offsetVec = camBasePos.clone().sub(camBaseTarget);
  const tiltYaw = -tilt.value.x * 0.34;
  const tiltPitch = -tilt.value.y * 0.24;

  const worldUp = new THREE.Vector3(0, 1, 0);
  offsetVec.applyAxisAngle(worldUp, tiltYaw);
  const rightAxis = new THREE.Vector3().crossVectors(worldUp, offsetVec).normalize();
  if (rightAxis.lengthSq() > 0.0001) {
    offsetVec.applyAxisAngle(rightAxis, tiltPitch * 0.65);
  }

  camera.position.copy(camBaseTarget).add(offsetVec);
  camera.lookAt(camBaseTarget);

  // 5. Update Lily Shaders & Voice Visualizer
  const playback = sound.getVoicePlaybackState();
  if (coreModalOpen) {
    drawVoiceWave(elapsed, playback);
    voiceTimeEl.textContent = playback.duration
      ? `${formatTime(playback.currentTime)} / ${formatTime(playback.duration)}`
      : formatTime(playback.currentTime);
  }

  lily.updateUniforms(
    dt,
    elapsed,
    tilt.value,
    tilt.portalParallax,
    focusedPetal,
    resolution,
    camera,
    coreReveal,
    playback.level
  );

  renderer.render(scene, camera);
}

// Ensure initial closed bud geometry is built
lily.setBloom(0);
lily.setContourVisibility(0.04);
requestAnimationFrame(animate);
