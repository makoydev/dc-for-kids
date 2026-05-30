import * as THREE from "three";

const canvas = document.getElementById("gameCanvas");

const ui = {
  shiftTime: document.getElementById("shiftTime"),
  hint: document.getElementById("interactionHint"),
  uptime: document.getElementById("uptimeValue"),
  temp: document.getElementById("tempValue"),
  power: document.getElementById("powerValue"),
  tickets: document.getElementById("ticketValue"),
  checklist: document.getElementById("checklist"),
  checklistCount: document.getElementById("checklistCount"),
  incidents: document.getElementById("incidents"),
  incidentCount: document.getElementById("incidentCount"),
  opsLog: document.getElementById("opsLog"),
  start: document.getElementById("startShift"),
  pause: document.getElementById("pauseShift"),
  reset: document.getElementById("resetShift"),
  endModal: document.getElementById("endModal"),
  endTitle: document.getElementById("endTitle"),
  endSummary: document.getElementById("endSummary"),
  playAgain: document.getElementById("playAgain"),
};

const SCALE = 42;
const FLOOR_W = 960;
const FLOOR_H = 620;

const checklistSeed = [
  { id: "rounds", label: "Complete first walk-through of cold aisles", target: "Cold Aisle Sensors" },
  { id: "cooling", label: "Verify CRAC supply temperature and airflow", target: "CRAC Cooling Unit" },
  { id: "ups", label: "Check UPS load and battery health", target: "UPS Room" },
  { id: "network", label: "Clear switch alerts at the network core", target: "Network Core" },
  { id: "security", label: "Review badge log at security console", target: "Security Console" },
  { id: "ticket", label: "Close the highest-priority maintenance ticket", target: "NOC Desk" },
];

const equipmentSeed = [
  {
    id: "cooling",
    name: "CRAC Cooling Unit",
    type: "cooling",
    x: 740,
    y: 96,
    w: 120,
    h: 72,
    height: 1.45,
    color: "#4e9fd1",
    inspect: "Supply air steady. Filters and fan belts checked.",
  },
  {
    id: "ups",
    name: "UPS Room",
    type: "power",
    x: 74,
    y: 430,
    w: 150,
    h: 95,
    height: 1.25,
    color: "#d1a64e",
    inspect: "UPS load balanced. Battery strings are within tolerance.",
  },
  {
    id: "network",
    name: "Network Core",
    type: "network",
    x: 408,
    y: 80,
    w: 140,
    h: 86,
    height: 1.6,
    color: "#8b80ff",
    inspect: "Spine switches healthy. No packet loss on uplinks.",
  },
  {
    id: "security",
    name: "Security Console",
    type: "security",
    x: 710,
    y: 430,
    w: 150,
    h: 90,
    height: 1.15,
    color: "#58c889",
    inspect: "Badge entries checked against maintenance window.",
  },
  {
    id: "sensors",
    name: "Cold Aisle Sensors",
    type: "environment",
    x: 306,
    y: 430,
    w: 164,
    h: 64,
    height: 0.78,
    color: "#5cc8d7",
    inspect: "Cold aisle readings sampled across top, middle, and bottom sensors.",
  },
  {
    id: "noc",
    name: "NOC Desk",
    type: "operations",
    x: 56,
    y: 72,
    w: 140,
    h: 92,
    height: 0.95,
    color: "#e6e1d1",
    inspect: "Tickets triaged. Customer impact and SLA timers reviewed.",
  },
  {
    id: "staging",
    name: "Staging Bench",
    type: "maintenance",
    x: 764,
    y: 266,
    w: 114,
    h: 74,
    height: 0.9,
    color: "#c87955",
    inspect: "Spare drives, optics, labels, and crash cart are ready.",
  },
];

const incidentTemplates = [
  {
    kind: "Hot aisle temperature alarm",
    target: "cooling",
    severity: "critical",
    metric: "temp",
    delta: 1.8,
    ticket: 1,
    repair: "Adjusted CRAC setpoint, checked airflow tiles, and confirmed return air is dropping.",
  },
  {
    kind: "UPS load imbalance",
    target: "ups",
    severity: "critical",
    metric: "power",
    delta: 9,
    ticket: 1,
    repair: "Moved non-critical load to the alternate feed and verified battery runtime.",
  },
  {
    kind: "Top-of-rack switch link flapping",
    target: "network",
    severity: "warning",
    metric: "uptime",
    delta: -0.004,
    ticket: 1,
    repair: "Re-seated the fiber pair, cleaned optics, and watched the port counters stabilize.",
  },
  {
    kind: "Badge access exception",
    target: "security",
    severity: "warning",
    metric: "security",
    delta: 0,
    ticket: 1,
    repair: "Matched the badge event to the approved vendor work order and annotated the log.",
  },
  {
    kind: "Leak detection rope warning",
    target: "sensors",
    severity: "critical",
    metric: "temp",
    delta: 0.9,
    ticket: 1,
    repair: "Inspected the sensor rope, isolated condensation, and called facilities for follow-up.",
  },
  {
    kind: "Failed drive in storage rack",
    target: "staging",
    severity: "warning",
    metric: "uptime",
    delta: -0.002,
    ticket: 1,
    repair: "Pulled the correct sled, replaced the drive, and confirmed the rebuild started.",
  },
];

const floor = {
  walls: [
    { x: 18, y: 18, w: 924, h: 18 },
    { x: 18, y: 584, w: 924, h: 18 },
    { x: 18, y: 18, w: 18, h: 584 },
    { x: 924, y: 18, w: 18, h: 584 },
  ],
  racks: [],
};

for (let row = 0; row < 3; row += 1) {
  for (let col = 0; col < 7; col += 1) {
    floor.racks.push({
      x: 252 + col * 58,
      y: 220 + row * 48,
      w: 38,
      h: 36,
      hot: row % 2 === 1,
      label: `${String.fromCharCode(65 + row)}${col + 1}`,
    });
  }
}

const keys = new Set();
const touchMoves = new Set();
const sceneObjects = {
  equipment: new Map(),
  labels: [],
  alerts: new Map(),
  rackLights: [],
};

let renderer;
let scene;
let camera;
let playerGroup;
let playerRig;
let state;
let lastFrame = 0;
let rafId = 0;
let pixelStatFrame = 0;

function worldX(x) {
  return (x - FLOOR_W / 2) / SCALE;
}

function worldZ(y) {
  return (y - FLOOR_H / 2) / SCALE;
}

function rectToWorld(rect) {
  return {
    x: worldX(rect.x + rect.w / 2),
    z: worldZ(rect.y + rect.h / 2),
    w: rect.w / SCALE,
    d: rect.h / SCALE,
  };
}

function freshState() {
  return {
    running: false,
    ended: false,
    paused: false,
    shiftMinutes: 7 * 60,
    elapsed: 0,
    nextIncidentAt: 18,
    uptime: 99.99,
    temp: 22,
    power: 68,
    tickets: 0,
    player: { x: 132, y: 226, r: 13, speed: 178, facing: 0, moving: false },
    equipment: equipmentSeed.map((item) => ({ ...item, status: "normal" })),
    checklist: checklistSeed.map((item) => ({ ...item, done: false })),
    incidents: [],
    log: [],
  };
}

function setupThree() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x0f1518, 1);

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0f1518, 15, 34);

  camera = new THREE.PerspectiveCamera(47, 1, 0.1, 100);
  camera.position.set(-7, 8, 9);

  const ambient = new THREE.AmbientLight(0xbfd6d8, 0.7);
  scene.add(ambient);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.25);
  keyLight.position.set(-8, 12, 8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -14;
  keyLight.shadow.camera.right = 14;
  keyLight.shadow.camera.top = 14;
  keyLight.shadow.camera.bottom = -14;
  scene.add(keyLight);

  buildDataCenter();
  playerGroup = createEngineer();
  scene.add(playerGroup);

  window.addEventListener("resize", resizeRenderer);
  resizeRenderer();
}

function buildDataCenter() {
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x182125, roughness: 0.86, metalness: 0.08 });
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR_W / SCALE, FLOOR_H / SCALE), floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  addGridFloor();
  addZone(238, 198, 456, 186, 0x2b3f46);
  addZone(702, 52, 190, 134, 0x264760);
  addZone(60, 410, 188, 136, 0x51421d);
  addZone(694, 410, 198, 136, 0x25492f);
  addWalls();
  addRackRows();
  addEquipment();
  addCableTrays();
}

function addGridFloor() {
  const lineMat = new THREE.LineBasicMaterial({ color: 0x2b373c, transparent: true, opacity: 0.55 });
  const halfW = FLOOR_W / SCALE / 2;
  const halfH = FLOOR_H / SCALE / 2;

  for (let x = -halfW; x <= halfW; x += 1) {
    const geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x, 0.012, -halfH),
      new THREE.Vector3(x, 0.012, halfH),
    ]);
    scene.add(new THREE.Line(geometry, lineMat));
  }

  for (let z = -halfH; z <= halfH; z += 1) {
    const geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-halfW, 0.012, z),
      new THREE.Vector3(halfW, 0.012, z),
    ]);
    scene.add(new THREE.Line(geometry, lineMat));
  }
}

function addZone(x, y, w, h, color) {
  const zone = rectToWorld({ x, y, w, h });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(zone.w, zone.d),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16 })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(zone.x, 0.018, zone.z);
  scene.add(mesh);
}

function addWalls() {
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x2b353a, roughness: 0.72 });
  for (const wall of floor.walls) {
    const world = rectToWorld(wall);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(world.w, 1.45, world.d), wallMat);
    mesh.position.set(world.x, 0.725, world.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

function addRackRows() {
  for (const rack of floor.racks) {
    const world = rectToWorld(rack);
    const rackGroup = new THREE.Group();
    rackGroup.position.set(world.x, 0, world.z);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(world.w, 1.9, world.d),
      new THREE.MeshStandardMaterial({ color: rack.hot ? 0x36313a : 0x283942, roughness: 0.64, metalness: 0.28 })
    );
    body.position.y = 0.95;
    body.castShadow = true;
    body.receiveShadow = true;
    rackGroup.add(body);

    const door = new THREE.Mesh(
      new THREE.BoxGeometry(world.w * 0.78, 1.55, 0.025),
      new THREE.MeshStandardMaterial({ color: 0x0f1518, roughness: 0.55, metalness: 0.55 })
    );
    door.position.set(0, 1, -world.d / 2 - 0.015);
    rackGroup.add(door);

    for (let i = 0; i < 5; i += 1) {
      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.035, 0.035, 0.018),
        new THREE.MeshBasicMaterial({ color: rack.hot ? 0xef6461 : 0x5cc8d7 })
      );
      led.position.set(-world.w * 0.34 + i * 0.07, 1.55, -world.d / 2 - 0.035);
      rackGroup.add(led);
      sceneObjects.rackLights.push({ mesh: led, hot: rack.hot, offset: i + rack.x * 0.01 });
    }

    rackGroup.add(makeTextSprite(rack.label, "#dcebed", 80, 30, 0.22));
    rackGroup.children.at(-1).position.set(0, 2.15, 0);
    scene.add(rackGroup);
  }
}

function addEquipment() {
  for (const item of state.equipment) {
    const world = rectToWorld(item);
    const group = new THREE.Group();
    group.position.set(world.x, 0, world.z);
    group.userData.id = item.id;

    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(world.w, item.height, world.d),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(item.color), roughness: 0.58, metalness: 0.12 })
    );
    mesh.position.y = item.height / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(world.w * 0.75, 0.07, 0.035),
      new THREE.MeshBasicMaterial({ color: 0x0d1417, transparent: true, opacity: 0.5 })
    );
    panel.position.set(0, item.height * 0.68, -world.d / 2 - 0.022);
    group.add(panel);

    const label = makeTextSprite(item.name, "#f5fbfc", 240, 64, 0.42);
    label.position.set(0, item.height + 0.55, 0);
    group.add(label);

    const alert = createAlertBeacon();
    alert.position.set(0, item.height + 0.92, 0);
    alert.visible = false;
    group.add(alert);

    sceneObjects.equipment.set(item.id, { group, mesh, alert, baseColor: item.color });
    scene.add(group);
  }
}

function addCableTrays() {
  const mat = new THREE.MeshStandardMaterial({ color: 0x64737a, roughness: 0.62, metalness: 0.35 });
  const trays = [
    { x: 246, y: 188, w: 472, h: 10 },
    { x: 246, y: 392, w: 472, h: 10 },
    { x: 704, y: 188, w: 10, h: 204 },
  ];

  for (const tray of trays) {
    const world = rectToWorld(tray);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(world.w, 0.08, world.d), mat);
    mesh.position.set(world.x, 2.55, world.z);
    mesh.castShadow = true;
    scene.add(mesh);
  }
}

function createAlertBeacon() {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.035, 10, 24),
    new THREE.MeshBasicMaterial({ color: 0xf3b84b })
  );
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  const lamp = new THREE.PointLight(0xf3b84b, 1.2, 4);
  lamp.position.y = 0.15;
  group.add(lamp);
  group.userData.lamp = lamp;
  group.userData.ring = ring;
  return group;
}

function createEngineer() {
  const group = new THREE.Group();
  const uniform = new THREE.MeshStandardMaterial({ color: 0x2f8f78, roughness: 0.6 });
  const vest = new THREE.MeshStandardMaterial({ color: 0xdfeff2, roughness: 0.5 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xf0c58d, roughness: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x151b1d, roughness: 0.6 });
  const helmet = new THREE.MeshStandardMaterial({ color: 0xf4c75d, roughness: 0.45 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.28), uniform);
  torso.position.y = 0.88;
  torso.castShadow = true;
  group.add(torso);

  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.022), vest);
  badge.position.set(0, 0.96, -0.152);
  group.add(badge);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 24, 18), skin);
  head.position.y = 1.38;
  head.castShadow = true;
  group.add(head);

  const hardHat = new THREE.Mesh(new THREE.SphereGeometry(0.205, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), helmet);
  hardHat.position.y = 1.45;
  hardHat.castShadow = true;
  group.add(hardHat);

  const leftArm = makeLimb(0.1, 0.5, uniform);
  const rightArm = makeLimb(0.1, 0.5, uniform);
  leftArm.position.set(-0.32, 0.86, 0);
  rightArm.position.set(0.32, 0.86, 0);
  group.add(leftArm, rightArm);

  const leftLeg = makeLimb(0.12, 0.56, dark);
  const rightLeg = makeLimb(0.12, 0.56, dark);
  leftLeg.position.set(-0.13, 0.36, 0);
  rightLeg.position.set(0.13, 0.36, 0);
  group.add(leftLeg, rightLeg);

  playerRig = { torso, head, leftArm, rightArm, leftLeg, rightLeg };
  return group;
}

function makeLimb(width, height, material) {
  const pivot = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, width), material);
  mesh.position.y = -height / 2;
  mesh.castShadow = true;
  pivot.add(mesh);
  return pivot;
}

function makeTextSprite(text, color, width, height, scale) {
  const labelCanvas = document.createElement("canvas");
  labelCanvas.width = width;
  labelCanvas.height = height;
  const labelCtx = labelCanvas.getContext("2d");
  labelCtx.fillStyle = "rgba(10, 15, 18, 0.78)";
  labelCtx.fillRect(0, 0, width, height);
  labelCtx.strokeStyle = "rgba(255,255,255,0.35)";
  labelCtx.strokeRect(1, 1, width - 2, height - 2);
  labelCtx.fillStyle = color;
  labelCtx.font = "700 16px system-ui, sans-serif";
  labelCtx.textAlign = "center";
  labelCtx.textBaseline = "middle";
  wrapCanvasText(labelCtx, text, width / 2, height / 2, width - 18, 19);

  const texture = new THREE.CanvasTexture(labelCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
  sprite.scale.set(scale * (width / height), scale, 1);
  sceneObjects.labels.push(sprite);
  return sprite;
}

function wrapCanvasText(labelCtx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(" ");
  const lines = [];
  let line = "";

  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word;
    if (labelCtx.measureText(testLine).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = testLine;
    }
  }
  lines.push(line);

  const startY = y - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((entry, index) => labelCtx.fillText(entry, x, startY + index * lineHeight));
}

function addLog(message) {
  const time = formatShiftTime();
  state.log.unshift(`${time} ${message}`);
  state.log = state.log.slice(0, 11);
  renderPanels();
}

function formatShiftTime() {
  const total = Math.floor(state.shiftMinutes);
  const hour = Math.floor(total / 60);
  const minute = total % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function getEquipment(id) {
  return state.equipment.find((item) => item.id === id);
}

function equipmentCenter(item) {
  return { x: item.x + item.w / 2, y: item.y + item.h / 2 };
}

function nearestEquipment(maxDistance = 88) {
  let nearest = null;
  let bestDistance = Infinity;

  for (const item of state.equipment) {
    const center = equipmentCenter(item);
    const distance = Math.hypot(state.player.x - center.x, state.player.y - center.y);
    if (distance < bestDistance && distance <= maxDistance) {
      nearest = item;
      bestDistance = distance;
    }
  }

  return nearest;
}

function spawnIncident(forcedTemplate) {
  if (state.ended) return;
  const available = incidentTemplates.filter(
    (template) => !state.incidents.some((incident) => incident.target === template.target)
  );
  const template = forcedTemplate || available[Math.floor(Math.random() * available.length)];

  if (!template) return;

  const incident = {
    ...template,
    id: `${template.target}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    age: 0,
  };

  state.incidents.push(incident);
  state.tickets += incident.ticket;

  const equipment = getEquipment(incident.target);
  if (equipment) equipment.status = incident.severity;

  if (incident.metric === "temp") state.temp += incident.delta;
  if (incident.metric === "power") state.power += incident.delta;
  if (incident.metric === "uptime") state.uptime += incident.delta;

  addLog(`Incident opened: ${incident.kind} at ${equipment?.name || "unknown system"}.`);
}

function completeChecklistFor(item) {
  const checklistItem = state.checklist.find((entry) => entry.target === item.name && !entry.done);
  if (!checklistItem) return false;
  checklistItem.done = true;
  addLog(`Checklist complete: ${checklistItem.label}.`);
  return true;
}

function handleAction() {
  if (!state.running || state.paused || state.ended) return;

  const item = nearestEquipment();
  if (!item) {
    ui.hint.textContent = "Move closer to equipment before inspecting it.";
    return;
  }

  const incident = state.incidents.find((entry) => entry.target === item.id);
  if (incident) {
    state.incidents = state.incidents.filter((entry) => entry.id !== incident.id);
    state.tickets = Math.max(0, state.tickets - 1);
    item.status = "normal";

    if (incident.metric === "temp") state.temp = Math.max(21.5, state.temp - incident.delta - 0.2);
    if (incident.metric === "power") state.power = Math.max(60, state.power - incident.delta + 1);
    if (incident.metric === "uptime") state.uptime = Math.min(99.999, state.uptime + Math.abs(incident.delta) * 0.6);

    addLog(incident.repair);
    if (item.id === "network") completeChecklistFor(item);
    if (item.id === "staging") {
      const ticket = state.checklist.find((entry) => entry.id === "ticket" && !entry.done);
      if (ticket) {
        ticket.done = true;
        addLog("Checklist complete: closed the maintenance ticket after documenting the repair.");
      }
    }
  } else {
    const completed = completeChecklistFor(item);
    addLog(completed ? item.inspect : `Inspection: ${item.name} remains normal.`);
  }

  renderPanels();
  evaluateEndState();
}

function updateHint() {
  if (!state.running) {
    ui.hint.textContent = "Start the shift, then walk the 3D data center and handle realistic operations tasks.";
    return;
  }

  if (state.paused) {
    ui.hint.textContent = "Shift paused.";
    return;
  }

  const item = nearestEquipment();
  if (!item) {
    ui.hint.textContent = "Walk through the aisles. Red or amber beacons mark systems that need attention.";
    return;
  }

  const incident = state.incidents.find((entry) => entry.target === item.id);
  if (incident) {
    ui.hint.textContent = `Near ${item.name}: ${incident.kind}. Press E or Space to fix.`;
  } else {
    ui.hint.textContent = `Near ${item.name}. Press E or Space to inspect.`;
  }
}

function update(dt) {
  if (!state.running || state.paused || state.ended) {
    state.player.moving = false;
    updateHint();
    syncScene(dt);
    return;
  }

  const direction = { x: 0, y: 0 };
  if (keys.has("arrowup") || keys.has("w") || touchMoves.has("up")) direction.y -= 1;
  if (keys.has("arrowdown") || keys.has("s") || touchMoves.has("down")) direction.y += 1;
  if (keys.has("arrowleft") || keys.has("a") || touchMoves.has("left")) direction.x -= 1;
  if (keys.has("arrowright") || keys.has("d") || touchMoves.has("right")) direction.x += 1;

  state.player.moving = Boolean(direction.x || direction.y);
  if (state.player.moving) {
    const length = Math.hypot(direction.x, direction.y);
    const vx = (direction.x / length) * state.player.speed * dt;
    const vy = (direction.y / length) * state.player.speed * dt;
    movePlayer(vx, vy);
    state.player.facing = Math.atan2(direction.x, direction.y);
  }

  state.elapsed += dt;
  state.shiftMinutes += dt * 8;
  state.nextIncidentAt -= dt;

  if (state.nextIncidentAt <= 0) {
    spawnIncident();
    state.nextIncidentAt = 18 + Math.random() * 18;
  }

  for (const incident of state.incidents) {
    incident.age += dt;
    if (incident.severity === "critical") {
      state.uptime -= dt * 0.00008;
      if (incident.metric === "temp") state.temp += dt * 0.018;
      if (incident.metric === "power") state.power += dt * 0.025;
    } else {
      state.uptime -= dt * 0.000035;
    }
  }

  state.temp = Math.max(20.8, state.temp - dt * 0.004);
  state.power = Math.min(96, Math.max(58, state.power - dt * 0.006));

  updateHint();
  syncScene(dt);
  renderPanels();
  evaluateEndState();
}

function movePlayer(vx, vy) {
  const next = {
    x: clamp(state.player.x + vx, 50, FLOOR_W - 50),
    y: clamp(state.player.y + vy, 52, FLOOR_H - 48),
  };

  const blockers = [...floor.walls, ...floor.racks, ...state.equipment];
  const blocked = blockers.some((rect) => circleRectCollides(next.x, next.y, state.player.r, rect));

  if (!blocked) {
    state.player.x = next.x;
    state.player.y = next.y;
    return;
  }

  const horizontal = { x: next.x, y: state.player.y };
  if (!blockers.some((rect) => circleRectCollides(horizontal.x, horizontal.y, state.player.r, rect))) {
    state.player.x = horizontal.x;
  }

  const vertical = { x: state.player.x, y: next.y };
  if (!blockers.some((rect) => circleRectCollides(vertical.x, vertical.y, state.player.r, rect))) {
    state.player.y = vertical.y;
  }
}

function circleRectCollides(cx, cy, radius, rect) {
  const closestX = clamp(cx, rect.x, rect.x + rect.w);
  const closestY = clamp(cy, rect.y, rect.y + rect.h);
  return Math.hypot(cx - closestX, cy - closestY) < radius;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function syncScene(dt) {
  const px = worldX(state.player.x);
  const pz = worldZ(state.player.y);
  playerGroup.position.set(px, 0, pz);
  playerGroup.rotation.y = state.player.facing;

  const walk = state.player.moving ? Math.sin(performance.now() / 95) : 0;
  playerGroup.position.y = state.player.moving ? Math.abs(walk) * 0.035 : 0;
  playerRig.leftLeg.rotation.x = walk * 0.58;
  playerRig.rightLeg.rotation.x = -walk * 0.58;
  playerRig.leftArm.rotation.x = -walk * 0.42;
  playerRig.rightArm.rotation.x = walk * 0.42;
  playerRig.torso.rotation.z = state.player.moving ? Math.sin(performance.now() / 160) * 0.035 : 0;

  syncEquipmentVisuals();
  syncCamera(dt);
  faceLabelsToCamera();
}

function syncEquipmentVisuals() {
  for (const item of state.equipment) {
    const object = sceneObjects.equipment.get(item.id);
    if (!object) continue;

    const incident = state.incidents.find((entry) => entry.target === item.id);
    const alertColor = incident?.severity === "critical" ? 0xef6461 : 0xf3b84b;
    const materialColor = incident ? alertColor : new THREE.Color(object.baseColor);
    object.mesh.material.color.set(materialColor);
    object.alert.visible = Boolean(incident);

    if (incident) {
      const pulse = 0.6 + Math.sin(performance.now() / 140) * 0.35;
      object.alert.scale.setScalar(1 + pulse * 0.2);
      object.alert.userData.lamp.color.set(alertColor);
      object.alert.userData.lamp.intensity = incident.severity === "critical" ? 2 + pulse : 1.3 + pulse;
      object.alert.userData.ring.material.color.set(alertColor);
    }
  }

  for (const light of sceneObjects.rackLights) {
    const flicker = light.hot ? Math.sin(performance.now() / 170 + light.offset) : Math.sin(performance.now() / 280 + light.offset);
    light.mesh.material.opacity = 0.55 + Math.max(0, flicker) * 0.45;
  }
}

function syncCamera(dt) {
  const target = new THREE.Vector3(worldX(state.player.x), 0.82, worldZ(state.player.y));
  const desired = new THREE.Vector3(target.x - 4.8, 8.4, target.z + 7.8);
  camera.position.lerp(desired, Math.min(1, dt * 3.6));
  camera.lookAt(target);
}

function faceLabelsToCamera() {
  for (const label of sceneObjects.labels) {
    label.quaternion.copy(camera.quaternion);
  }
}

function renderPanels() {
  ui.shiftTime.textContent = formatShiftTime();
  ui.uptime.textContent = `${state.uptime.toFixed(3)}%`;
  ui.temp.textContent = `${state.temp.toFixed(1)}°C`;
  ui.power.textContent = `${Math.round(state.power)}%`;
  ui.tickets.textContent = String(state.tickets);

  setMetricState(ui.temp.parentElement, state.temp > 25.5, state.temp > 28);
  setMetricState(ui.power.parentElement, state.power > 82, state.power > 90);
  setMetricState(ui.uptime.parentElement, state.uptime < 99.98, state.uptime < 99.95);
  setMetricState(ui.tickets.parentElement, state.tickets > 2, state.tickets > 4);

  ui.checklist.innerHTML = state.checklist.map((item) => `
    <li>
      <span class="box">${item.done ? "✓" : ""}</span>
      <span class="${item.done ? "done" : ""}">${item.label}<br><small>${item.target}</small></span>
    </li>
  `).join("");

  const complete = state.checklist.filter((item) => item.done).length;
  ui.checklistCount.textContent = `${complete}/${state.checklist.length}`;

  ui.incidentCount.textContent = String(state.incidents.length);
  ui.incidents.innerHTML = state.incidents.length
    ? state.incidents.map((incident) => {
      const target = getEquipment(incident.target);
      return `
        <li class="${incident.severity === "critical" ? "critical" : ""}">
          <strong>${incident.kind}</strong>
          <small>${target?.name || "Unknown system"} · ${Math.floor(incident.age)}s open</small>
        </li>
      `;
    }).join("")
    : "<li><strong>No active incidents</strong><small>Keep walking rounds and finish the checklist.</small></li>";

  ui.opsLog.innerHTML = state.log.map((entry) => `<li>${entry}</li>`).join("");
  renderControls();
}

function setMetricState(card, warn, bad) {
  card.classList.toggle("warn", warn && !bad);
  card.classList.toggle("bad", bad);
}

function evaluateEndState() {
  const done = state.checklist.every((item) => item.done);
  const clear = state.incidents.length === 0;
  const pastEnd = state.shiftMinutes >= 15 * 60;
  const failed = state.uptime < 99.94 || state.temp > 30.5 || state.power > 94;

  if (failed) {
    endShift(false, "The shift needs escalation. A critical metric crossed the safe operating limit, so the incident commander takes over.");
  } else if (done && clear) {
    endShift(true, "All daily checks are complete and the active incident queue is clear. The data center stays stable for the next handoff.");
  } else if (pastEnd) {
    endShift(clear, clear
      ? "The shift ended with stable systems. A few checklist items remain for handoff."
      : "The shift ended with unresolved incidents. Handoff notes are required before the next engineer takes over.");
  }
}

function endShift(success, summary) {
  if (state.ended) return;
  state.ended = true;
  state.running = false;
  ui.endTitle.textContent = success ? "Shift Complete" : "Escalation Required";
  ui.endSummary.textContent = summary;
  ui.endModal.hidden = false;
  renderPanels();
}

function renderControls() {
  ui.start.disabled = state.running || state.ended;
  ui.start.textContent = state.running ? "Shift Running" : "Start Shift";
  ui.pause.disabled = !state.running || state.ended;
}

function canvasPixelStats() {
  const gl = renderer.getContext();
  const width = renderer.domElement.width;
  const height = renderer.domElement.height;
  const sampleW = Math.min(180, width);
  const sampleH = Math.min(120, height);
  const x = Math.floor((width - sampleW) / 2);
  const y = Math.floor((height - sampleH) / 2);
  const pixels = new Uint8Array(sampleW * sampleH * 4);
  gl.readPixels(x, y, sampleW, sampleH, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

  const buckets = new Set();
  let bright = 0;
  for (let i = 0; i < pixels.length; i += 16) {
    buckets.add(`${pixels[i] >> 4},${pixels[i + 1] >> 4},${pixels[i + 2] >> 4}`);
    if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 80) bright += 1;
  }

  return {
    width,
    height,
    sampledPixels: sampleW * sampleH,
    colorBuckets: buckets.size,
    brightSamples: bright,
    sceneChildren: scene.children.length,
  };
}

function gameLoop(timestamp) {
  const dt = Math.min(0.033, (timestamp - lastFrame) / 1000 || 0);
  lastFrame = timestamp;
  update(dt);
  renderer.render(scene, camera);
  pixelStatFrame += 1;
  if (pixelStatFrame % 30 === 0) {
    canvas.dataset.pixelStats = JSON.stringify(canvasPixelStats());
  }
  rafId = requestAnimationFrame(gameLoop);
}

function startShift() {
  if (state.ended) return;
  if (!state.running) {
    state.running = true;
    state.paused = false;
    addLog("Shift started. Begin the 3D walk-through and watch dashboard metrics.");
    spawnIncident(incidentTemplates[0]);
  }
}

function pauseShift() {
  if (!state.running || state.ended) return;
  state.paused = !state.paused;
  ui.pause.textContent = state.paused ? "Resume" : "Pause";
  renderControls();
}

function resetShift() {
  cancelAnimationFrame(rafId);
  state = freshState();
  ui.endModal.hidden = true;
  ui.pause.textContent = "Pause";
  addLog("New day prepared. Start the shift when ready.");
  renderPanels();
  syncScene(1);
  lastFrame = performance.now();
  rafId = requestAnimationFrame(gameLoop);
}

function resizeRenderer() {
  const width = Math.max(320, canvas.clientWidth);
  const height = Math.max(360, canvas.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.fov = camera.aspect < 0.82 ? 58 : 47;
  camera.updateProjectionMatrix();
}

document.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d"].includes(key)) {
    event.preventDefault();
    keys.add(key);
  }
  if (key === "e" || key === " ") {
    event.preventDefault();
    handleAction();
  }
});

document.addEventListener("keyup", (event) => {
  keys.delete(event.key.toLowerCase());
});

document.querySelectorAll("[data-move]").forEach((button) => {
  const move = button.dataset.move;
  const start = (event) => {
    event.preventDefault();
    touchMoves.add(move);
  };
  const stop = () => touchMoves.delete(move);

  button.addEventListener("pointerdown", start);
  button.addEventListener("pointerup", stop);
  button.addEventListener("pointercancel", stop);
  button.addEventListener("pointerleave", stop);
});

document.querySelector("[data-action='repair']").addEventListener("click", handleAction);
ui.start.addEventListener("click", startShift);
ui.pause.addEventListener("click", pauseShift);
ui.reset.addEventListener("click", resetShift);
ui.playAgain.addEventListener("click", resetShift);

state = freshState();
setupThree();
resetShift();
window.dcDutyDebug = {
  canvasPixelStats,
};
