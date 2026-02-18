
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

/* ================== SCENE SETUP ================== */
const canvas = document.getElementById("three-canvas");
const scene = new THREE.Scene();



// Gradient background
const gradientCanvas = document.createElement("canvas");
gradientCanvas.width = 1;
gradientCanvas.height = 256;
const ctx = gradientCanvas.getContext("2d");
const gradient = ctx.createLinearGradient(0, 0, 0, 256);
gradient.addColorStop(0, "#87CEEB");
gradient.addColorStop(1, "#ffffff");
ctx.fillStyle = gradient;
ctx.fillRect(0, 0, 1, 256);
scene.background = new THREE.CanvasTexture(gradientCanvas);

// Renderer
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// Camera
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 50);
camera.position.set(2.4, 1.6, 2.8);

// Controls
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 1.2;
controls.maxDistance = 10;
controls.target.set(0, 0.7, 0);
controls.update();

// Lighting
scene.add(new THREE.AmbientLight(0xffffff, 0.8));
const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
dirLight.position.set(8, 10, 8);
dirLight.castShadow = true;
scene.add(dirLight);

// Ground
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(20, 20),
  new THREE.MeshStandardMaterial({ color: 0xececec, roughness: 0.95 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

/* ================== MATERIALS ================== */
const steelMat = new THREE.MeshStandardMaterial({
  color: 0xb7c0cc,
  metalness: 0.25,
  roughness: 0.55,
});
const darkMat = new THREE.MeshStandardMaterial({
  color: 0x2a2f37,
  metalness: 0.1,
  roughness: 0.9,
});

/* ================== BEAM SETTINGS ================== */
const LENGTH_MULTIPLIER = 1.5;

// Smoothness
const ARM_SEGMENTS_BASE = 220;
const ARM_SEGMENTS_MIN = 180;
const ARM_SEGMENTS_MAX = 650;

// Yield/break limit (simple bending stress limit)
const BREAK_STRESS_MPA = 250;

// Ground contact stop (visual units)
const GROUND_Y = 0;                // plane at y=0
const GROUND_CLEARANCE = 0.015;    // keep a tiny gap above ground

/* ================== BRACKET BUILD ================== */
const bracket = new THREE.Group();
scene.add(bracket);

const D = {
  baseW: 0.70,
  baseD: 0.50,
  baseT: 0.05,

  webW: 0.24,
  webH: 1.5,
  webT: 0.05,

  armTopW: 0.28,
  armSideH: 0.18,
  armT: 0.035,

  gussetL: 0.50,
  gussetH: 0.42,
  gussetT: 0.03,
};

// Base plate
const base = new THREE.Mesh(
  new THREE.BoxGeometry(D.baseW, D.baseT, D.baseD),
  steelMat
);
base.position.set(0, D.baseT / 2, 0);
base.castShadow = true;
base.receiveShadow = true;
bracket.add(base);

// Web plate
const web = new THREE.Mesh(
  new THREE.BoxGeometry(D.webW, D.webH, D.webT),
  steelMat
);
web.position.set(0.22, D.baseT + D.webH / 2, 0.16);
web.castShadow = true;
web.receiveShadow = true;
bracket.add(web);

// Stiffener
const stiffener = new THREE.Mesh(
  new THREE.BoxGeometry(0.02, 0.28, 0.18),
  steelMat
);
stiffener.position.set(web.position.x, D.baseT + 0.22, web.position.z - 0.03);
stiffener.castShadow = true;
stiffener.receiveShadow = true;
bracket.add(stiffener);

// Gusset
const gussetShape = new THREE.Shape();
gussetShape.moveTo(0, 0);
gussetShape.lineTo(D.gussetL, 0);
gussetShape.lineTo(0, D.gussetH);
gussetShape.closePath();

const gussetGeo = new THREE.ExtrudeGeometry(gussetShape, {
  depth: D.gussetT,
  bevelEnabled: false
});
gussetGeo.computeVertexNormals();

const gusset = new THREE.Mesh(gussetGeo, steelMat);
gusset.rotation.y = Math.PI / 2;
gusset.position.set(
  web.position.x - D.webW / 2 + 0.001,
  D.baseT + 0.18,
  web.position.z - D.gussetT / 2
);
gusset.castShadow = true;
gusset.receiveShadow = true;
bracket.add(gusset);

/* ================== TOP ARM (SEGMENTED I-BEAM) ================== */
const armGroup = new THREE.Group();
bracket.add(armGroup);

const armRoot = new THREE.Vector3(
  web.position.x - D.webW / 2,
  D.baseT + D.webH - 0.10,
  web.position.z
);

const ISEC = {
  flangeW: D.armTopW * 1.05,
  flangeT: D.armT * 1.2,
  webT: D.armT * 0.8,
  depth: 0.35,
};

let armSegments = ARM_SEGMENTS_BASE;
let armSegLen = 0.01;
let currentArmL = -1;
let currentArmSegments = -1;

const armSegmentGroups = [];

function clearArm() {
  while (armGroup.children.length) armGroup.remove(armGroup.children[0]);
  armSegmentGroups.length = 0;
}

function computeSegmentsForLength(L) {
  // More length => more segments
  const scaled = Math.round(ARM_SEGMENTS_BASE * (L / 1.5));
  return Math.max(ARM_SEGMENTS_MIN, Math.min(ARM_SEGMENTS_MAX, scaled));
}

function rebuildArm(newArmLength, newSegments) {
  clearArm();
  currentArmL = newArmLength;
  currentArmSegments = newSegments;
  armSegments = newSegments;
  armSegLen = currentArmL / armSegments;

  const topFlangeGeo = new THREE.BoxGeometry(armSegLen, ISEC.flangeT, ISEC.flangeW);
  const botFlangeGeo = new THREE.BoxGeometry(armSegLen, ISEC.flangeT, ISEC.flangeW);
  const webHeight = Math.max(0.001, ISEC.depth - 2 * ISEC.flangeT);
  const webGeo = new THREE.BoxGeometry(armSegLen, webHeight, ISEC.webT);

  for (let i = 0; i < armSegments; i++) {
    const segGroup = new THREE.Group();

    const top = new THREE.Mesh(topFlangeGeo, steelMat);
    top.position.set(0, +ISEC.depth / 2 - ISEC.flangeT / 2, 0);
    top.castShadow = true;
    top.receiveShadow = true;

    const bot = new THREE.Mesh(botFlangeGeo, steelMat);
    bot.position.set(0, -ISEC.depth / 2 + ISEC.flangeT / 2, 0);
    bot.castShadow = true;
    bot.receiveShadow = true;

    const webPart = new THREE.Mesh(webGeo, steelMat);
    webPart.position.set(0, 0, 0);
    webPart.castShadow = true;
    webPart.receiveShadow = true;

    segGroup.add(top, webPart, bot);

    const x = armRoot.x - (i + 0.5) * armSegLen;
    segGroup.position.set(x, armRoot.y, armRoot.z);

    armSegmentGroups.push(segGroup);
    armGroup.add(segGroup);
  }
}

// Holes
function addHole(x, z) {
  const h = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 20), darkMat);
  h.rotation.x = Math.PI / 2;
  h.position.set(x, 0.012, z);
  bracket.add(h);
}
addHole(-0.22, -0.14);
addHole(0.22, -0.14);
addHole(-0.22, 0.14);
addHole(0.22, 0.14);

// Support block
const supportGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
const support = new THREE.Mesh(supportGeo, darkMat);
support.position.set(armRoot.x + 0.02, armRoot.y - 0.02, armRoot.z);
support.castShadow = true;
support.receiveShadow = true;
bracket.add(support);

/* ================== Force Arrow ================== */
const arrowHelper = new THREE.ArrowHelper(
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 0),
  0.25,
  0xff0000,
  0.10,
  0.08
);
scene.add(arrowHelper);

/* ================== PHYSICS ================== */
function calculateBeamDeflection(forcePercentage, P, youngModulus, L, b, h, samples) {
  const E = youngModulus * 1e9; // GPa -> Pa
  const I = (b * h ** 3) / 12;
  const a = forcePercentage * L;
  const deflections = [];

  for (let i = 0; i < samples; i++) {
    const x = ((i + 0.5) / samples) * L;
    let y;
    if (x <= a) y = (P * x ** 2 * (3 * a - x)) / (6 * E * I);
    else y = (P * a ** 2 * (3 * x - a)) / (6 * E * I);
    deflections.push(-y);
  }
  return deflections;
}

function calculateMaxStress(P, forcePercentage, L, b, h) {
  const a = forcePercentage * L;
  const I = (b * h ** 3) / 12;
  const c = h / 2;
  const M = P * a;
  return (M * c / I) / 1e6; // MPa
}

/* ================== UI ELEMENTS ================== */
const beamLengthInput = document.getElementById("beamLength");
const beamBaseInput = document.getElementById("beamBase");
const beamHeightInput = document.getElementById("beamHeight");
const youngModulusInput = document.getElementById("youngModulus");
const forceInput = document.getElementById("force");
const forcePositionInput = document.getElementById("forcePosition");
const positionDisplay = document.getElementById("positionDisplay");
const maxDeflectionDisplay = document.getElementById("maxDeflection");
const maxStressDisplay = document.getElementById("maxStress");

/* ================== ACCORDION LOGIC ================== */
const sections = Array.from(document.querySelectorAll(".section"));
const collapseAllBtn = document.getElementById("collapseAllBtn");

function openSection(targetSection) {
  sections.forEach((sec) => {
    const isPinned = sec.classList.contains("pinned");
    if (sec === targetSection) sec.classList.add("active");
    else if (!isPinned) sec.classList.remove("active");
  });
}
function toggleSection(targetSection) {
  const isPinned = targetSection.classList.contains("pinned");
  if (isPinned) { targetSection.classList.toggle("active"); return; }
  if (targetSection.classList.contains("active")) { targetSection.classList.remove("active"); return; }
  openSection(targetSection);
}
sections.forEach((sec) => {
  const header = sec.querySelector(".section-header");
  header?.addEventListener("click", () => toggleSection(sec));
});
collapseAllBtn?.addEventListener("click", () => {
  sections.forEach((sec) => { if (!sec.classList.contains("pinned")) sec.classList.remove("active"); });
});
function autoOpenByInput(inputEl) {
  const sec = inputEl.closest(".section");
  if (sec) openSection(sec);
}

/* ================== INPUT LOCKING ================== */
/*
  You said:
  - youngModulus is readonly and fine
  - for the rest: NO manual typing, only arrows/steppers
*/
function lockNumberInputToArrowsOnly(inputEl) {
  if (!inputEl) return;

  // Block typed chars/paste/drop; spinner arrows still work
  inputEl.addEventListener("beforeinput", (e) => {
    const t = e.inputType || "";
    if (t.startsWith("insert")) e.preventDefault(); // blocks typing + paste
  });
  inputEl.addEventListener("paste", (e) => e.preventDefault());
  inputEl.addEventListener("drop", (e) => e.preventDefault());

  // Allow only ArrowUp/ArrowDown + navigation keys
  inputEl.addEventListener("keydown", (e) => {
    const ok = [
      "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
      "Tab", "Shift", "Control", "Alt", "Meta", "Home", "End"
    ];
    if (ok.includes(e.key)) return;

    // Allow copy/select all
    if ((e.ctrlKey || e.metaKey) && ["a", "c"].includes(e.key.toLowerCase())) return;

    // Block everything else (digits, backspace, delete, etc.)
    e.preventDefault();
  });

  // Always clamp to min/max on change
  inputEl.addEventListener("input", () => {
    const min = inputEl.min !== "" ? Number(inputEl.min) : -Infinity;
    const max = inputEl.max !== "" ? Number(inputEl.max) : Infinity;
    const v = Number(inputEl.value);
    if (Number.isFinite(v)) inputEl.value = String(Math.max(min, Math.min(max, v)));
  });
}

// Apply lock to all number inputs EXCEPT youngModulus
const allNumberInputs = Array.from(document.querySelectorAll('input[type="number"]'));
allNumberInputs.forEach((inp) => {
  if (inp.id === "youngModulus") return; // keep your readonly behavior here
  lockNumberInputToArrowsOnly(inp);
});

/* ================== UPDATE LOGIC ================== */
function updateBracket() {
  const beamLengthInputVal = parseFloat(beamLengthInput.value);
  const beamBase = parseFloat(beamBaseInput.value);
  const beamHeight = parseFloat(beamHeightInput.value);
  const youngModulus = parseFloat(youngModulusInput.value);
  const force = parseFloat(forceInput.value);
  const positionPercent = parseFloat(forcePositionInput.value) / 100;

  const beamLength = beamLengthInputVal * LENGTH_MULTIPLIER;

  positionDisplay.textContent = Math.round(positionPercent * 100) + "%";

  const desiredSegments = computeSegmentsForLength(beamLength);

  if (
    currentArmL < 0 ||
    Math.abs(currentArmL - beamLength) > 1e-9 ||
    currentArmSegments !== desiredSegments
  ) {
    rebuildArm(beamLength, desiredSegments);
  }

  // --- THEORETICAL YIELD/BREAK FORCE LIMIT ---
  const a = Math.max(1e-6, positionPercent * beamLength);
  const I = (beamBase * beamHeight ** 3) / 12;
  const c = beamHeight / 2;
  const sigmaAllowPa = BREAK_STRESS_MPA * 1e6;
  const P_break = (sigmaAllowPa * I) / (c * a);

  // Base clamp: yield limit
  let effectiveForce = Math.min(force, P_break);

  // Deflections using current effectiveForce
  let deflections = calculateBeamDeflection(
    positionPercent,
    effectiveForce,
    youngModulus,
    beamLength,
    beamBase,
    beamHeight,
    armSegments
  );

  const visualScale = 35;

  // --- GROUND CONTACT LIMIT ---
  // Find the minimum bottom Y of the beam after applying deflection.
  // Bottom of I-beam is segmentY - (ISEC.depth/2). We don't want it below ground+clearance.
  let minBottomY = Infinity;
  for (let i = 0; i < deflections.length; i++) {
    const segY = armRoot.y + deflections[i] * visualScale;
    const bottomY = segY - (ISEC.depth / 2);
    minBottomY = Math.min(minBottomY, bottomY);
  }

  const floorLimit = GROUND_Y + GROUND_CLEARANCE;
  if (minBottomY < floorLimit) {
    // Too low => reduce force so minBottomY hits exactly the floorLimit.
    // Deflection scales linearly with force in linear beam theory:
    // y(P) = (P / effectiveForce) * y(effectiveForce)
    // So we can compute a scale factor.
    const currentMinBottomY = minBottomY;
    const currentMinSegY = currentMinBottomY + (ISEC.depth / 2);
    const requiredMinSegY = floorLimit + (ISEC.depth / 2);

    // currentMinSegY = armRoot.y + yMin * visualScale
    const currentYMin = (currentMinSegY - armRoot.y) / visualScale; // this is negative
    const requiredYMin = (requiredMinSegY - armRoot.y) / visualScale;

    // Scale factor (0..1): requiredYMin / currentYMin
    // Both are negative numbers; ratio stays positive
    const s = currentYMin !== 0 ? (requiredYMin / currentYMin) : 0;

    // Apply the most restrictive clamp
    const groundLimitedForce = effectiveForce * Math.max(0, Math.min(1, s));
    effectiveForce = Math.min(effectiveForce, groundLimitedForce);

    // Recompute deflections with new effectiveForce
    deflections = calculateBeamDeflection(
      positionPercent,
      effectiveForce,
      youngModulus,
      beamLength,
      beamBase,
      beamHeight,
      armSegments
    );
  }

  // Apply bending visuals
  let maxDeflectionReal = 0;
  for (let i = 0; i < armSegments; i++) {
    maxDeflectionReal = Math.max(maxDeflectionReal, Math.abs(deflections[i]));

    const y = deflections[i] * visualScale;
    armSegmentGroups[i].position.y = armRoot.y + y;

    const yPrev = deflections[Math.max(i - 1, 0)] * visualScale;
    const yNext = deflections[Math.min(i + 1, armSegments - 1)] * visualScale;
    const dy = (yNext - yPrev) / (2 * armSegLen);

    armSegmentGroups[i].rotation.z = Math.atan(dy);
  }

  // Arrow at load location
  const loadIndex = Math.min(Math.floor(positionPercent * (armSegments - 1)), armSegments - 1);
  const loadSeg = armSegmentGroups[loadIndex];

  arrowHelper.position.set(loadSeg.position.x, loadSeg.position.y + 0.42, loadSeg.position.z);
  arrowHelper.setLength(0.22);

  // Stress display is based on effectiveForce (caps at yield, and caps at ground stop too)
  const maxStress = calculateMaxStress(effectiveForce, positionPercent, beamLength, beamBase, beamHeight);

  maxDeflectionDisplay.textContent = (maxDeflectionReal * 1000).toFixed(3);
  maxStressDisplay.textContent = maxStress.toFixed(2);
}

/* ================== EVENTS ================== */
[
  beamLengthInput,
  beamBaseInput,
  beamHeightInput,
  youngModulusInput,
  forceInput,
  forcePositionInput,
].forEach((el) => {
  el?.addEventListener("input", () => {
    autoOpenByInput(el);
    updateBracket();
  });
});

updateBracket();

/* ================== ANIMATION LOOP ================== */
function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}
animate();

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
