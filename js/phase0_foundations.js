// Phase 0: Foundation - Three.js engine, models, weapons, game loop
(function () {
  'use strict';

  const MAX_HEALTH = 5;
  const BOUNDARY_SIZE = 1000;
  const OBSTACLE_COUNT = 10;
  const OBSTACLE_SIZE = 40;
  const MAX_ENEMIES_BASE = 5;
  const MAX_ENEMIES_CAP = 40;
  const MAX_POWERUP_LIFETIME = 300;

  const GameState = {
    MENU: 'menu', PLAYING: 'playing', PAUSED: 'paused',
    GAME_OVER: 'game_over', VICTORY: 'victory'
  };

  // ---------------- Save ----------------
  const SaveSystem = {
    loadAll() {
      try { return JSON.parse(localStorage.getItem('zs_saves') || '{}'); }
      catch (e) { return {}; }
    },
    load(key) { return this.loadAll()[key] || null; },
    save(key, data) {
      const all = this.loadAll();
      all[key] = data;
      try { localStorage.setItem('zs_saves', JSON.stringify(all)); } catch (e) { /* ignore */ }
    },
    patch(key, partial) {
      const all = this.loadAll();
      all[key] = Object.assign({}, all[key] || {}, partial);
      try { localStorage.setItem('zs_saves', JSON.stringify(all)); } catch (e) { /* ignore */ }
      return all[key];
    },
    clear() { localStorage.removeItem('zs_saves'); }
  };

  const DEFAULT_SAVE = {
    level: 1, coins: 0, xp: 0,
    unlockedWeapons: ['pistol'],
    unlockedSkins: ['default'],
    missionsCompleted: {},
    lifetimeKills: 0, lifetimeBossKills: 0, highestWave: 1, bestScore: 0,
    settings: {
      volume: 80, sensitivity: 5, graphicsQuality: 'medium',
      touchControls: true, language: 'en'
    }
  };

  function ensureSave() {
    const all = SaveSystem.loadAll();
    const current = all.game || {};
    const merged = Object.assign({}, DEFAULT_SAVE, current);
    merged.settings = Object.assign({}, DEFAULT_SAVE.settings, current.settings || {});
    if (!Array.isArray(merged.unlockedWeapons)) merged.unlockedWeapons = ['pistol'];
    if (!Array.isArray(merged.unlockedSkins)) merged.unlockedSkins = ['default'];
    if (!merged.missionsCompleted || typeof merged.missionsCompleted !== 'object') merged.missionsCompleted = {};
    all.game = merged;
    try { localStorage.setItem('zs_saves', JSON.stringify(all)); } catch (e) { /* ignore */ }
    return merged;
  }

  const $ = id => document.getElementById(id);
  const deg2rad = d => d * Math.PI / 180;

  // ---------------- State ----------------
  let state = GameState.MENU;
  let gameMode = 'campaign';
  let level = 1;
  let currentWave = 1;
  let maxWave = 10;
  let playerHealth = MAX_HEALTH;
  let score = 0;
  let kills = 0;
  let coins = 0;
  let waveProgressTracker = 0;
  let cheatMode = false;
  let followCamera = false;
  let mouseDown = false;
  let touchFiring = false;
  let shieldActive = false;
  let shieldTimer = 0;
  let weaponPowerLevel = 0;
  let notificationTimer = 0;
  let sensitivity = 5;
  let qualityParticles = 25;
  let lastShot = 0;
  let currentWeapon = 'pistol';
  let equippedWeaponSkin = 'default';
  let timeRemaining = 0;
  let generatorHealth = 100;
  let bossAlive = null;
  let bossDefeated = false;
  let bossRushIndex = 0;
  let bossDefeatedCount = 0;
  let burstRemaining = 0;
  let burstNextTime = 0;
  let autoMode = false;
  let autoMoving = false;
  let autoWeaponTimer = 0;
  let autoStrafeDir = 1;
  let autoStrafeTimer = 0;

  let playerPos = new THREE.Vector3(0, 0, 0);
  let playerAngle = 0;
  const playerHeight = 12;
  let cameraAngle = 0;
  let cameraHeight = 200;

  let joyForward = 0, joyTurn = 0, joyTouchId = null;
  let camTouchId = null, lastCamTouchX = 0, lastCamTouchY = 0;
  const keys = {};
  const bullets = [];
  const enemies = [];
  const healthPickups = [];
  const powerUps = [];
  const obstacles = [];
  const particles = [];
  const effects = [];
  const enemyProjectiles = [];

  // ---------------- Scene ----------------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0d33);
  scene.fog = new THREE.FogExp2(0x0d0d33, 0.00085);

  const canvas = $('gameCanvas');
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 1, 2200);
  const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  scene.add(new THREE.AmbientLight(0x50506a, 1.15));
  const dirLight = new THREE.DirectionalLight(0xddeeff, 0.95);
  dirLight.position.set(200, 300, 200);
  scene.add(dirLight);
  const rimLight = new THREE.DirectionalLight(0x7777ff, 0.35);
  rimLight.position.set(-250, 180, -200);
  scene.add(rimLight);

  // ---------------- Helpers ----------------
  function lambert(color, opts) {
    return new THREE.MeshLambertMaterial(Object.assign({ color: color }, opts || {}));
  }
  function boxMesh(w, h, d, material) {
    return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  }
  function shadeColor(hex, factor) {
    const r = Math.min(255, Math.max(0, Math.round(((hex >> 16) & 255) * factor)));
    const g = Math.min(255, Math.max(0, Math.round(((hex >> 8) & 255) * factor)));
    const b = Math.min(255, Math.max(0, Math.round((hex & 255) * factor)));
    return (r << 16) | (g << 8) | b;
  }
  function cylBetween(a, b, rTop, rBottom, material) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length() || 0.001;
    const geo = new THREE.CylinderGeometry(rTop, rBottom, len, 10);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return mesh;
  }
  function disposeMesh(root) {
    root.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(function (m) { m.dispose(); });
        else o.material.dispose();
      }
    });
  }

  function isInsideObstacle(x, z, pad) {
    pad = pad === undefined ? 8 : pad;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (Math.abs(x - o.x) < o.size + pad && Math.abs(z - o.z) < o.size + pad) return true;
    }
    return false;
  }
  function insideBoundary(x, z) {
    const half = BOUNDARY_SIZE / 2 - 15;
    return x >= -half && x <= half && z >= -half && z <= half;
  }
  function canStand(x, z, pad) {
    return insideBoundary(x, z) && !isInsideObstacle(x, z, pad === undefined ? 6 : pad);
  }
  function segmentPointDist(ax, az, bx, bz, px, pz) {
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz;
    let t = len2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + dx * t, cz = az + dz * t;
    return Math.hypot(px - cx, pz - cz);
  }

  // ---------------- Arena ----------------
  let floorMats = [];
  function buildArena() {
    const tileSize = BOUNDARY_SIZE / 20;
    const half = BOUNDARY_SIZE / 2;
    const tileGeo = new THREE.PlaneGeometry(tileSize, tileSize);
    const darkMat = new THREE.MeshBasicMaterial({ color: 0x333333 });
    const greenMat = new THREE.MeshBasicMaterial({ color: 0x2f5d2f });
    floorMats = [darkMat, greenMat];
    for (let i = 0; i < 20; i++) {
      for (let j = 0; j < 20; j++) {
        const tile = new THREE.Mesh(tileGeo, (i + j) % 4 === 0 ? darkMat : greenMat);
        tile.rotation.x = -Math.PI / 2;
        tile.position.set(i * tileSize - half + tileSize / 2, -1, j * tileSize - half + tileSize / 2);
        scene.add(tile);
      }
    }
    const wallMat = lambert(0x804d1a);
    const wallH = 40, wallT = 10;
    [-half, half].forEach(function (z) {
      const w = boxMesh(BOUNDARY_SIZE, wallH, wallT, wallMat);
      w.position.set(0, wallH / 2 - 1, z);
      scene.add(w);
    });
    [-half, half].forEach(function (x) {
      const w = boxMesh(wallT, wallH, BOUNDARY_SIZE, wallMat);
      w.position.set(x, wallH / 2 - 1, 0);
      scene.add(w);
    });
  }

  function spawnObstacles() {
    const colors = [0x8b1a1a, 0x1a2a8b, 0x8b5a1a];
    for (let i = 0; i < OBSTACLE_COUNT; i++) {
      let guard = 0;
      while (guard++ < 200) {
        const x = (Math.random() - 0.5) * (BOUNDARY_SIZE - 100);
        const z = (Math.random() - 0.5) * (BOUNDARY_SIZE - 100);
        if (Math.hypot(x, z) > 100 && !isInsideObstacle(x, z, 15)) {
          const group = new THREE.Group();
          const mat = lambert(colors[i % colors.length]);
          const base = boxMesh(OBSTACLE_SIZE * 2, OBSTACLE_SIZE, OBSTACLE_SIZE / 2, mat);
          base.position.y = OBSTACLE_SIZE / 2 - 1;
          const top = boxMesh(OBSTACLE_SIZE * 1.6, OBSTACLE_SIZE * 0.6, OBSTACLE_SIZE * 0.3, mat);
          top.position.y = OBSTACLE_SIZE * 1.2 - 1;
          group.add(base, top);
          group.position.set(x, 0, z);
          scene.add(group);
          obstacles.push({ x: x, z: z, size: OBSTACLE_SIZE, mesh: group });
          break;
        }
      }
    }
  }

  // ---------------- Player model ----------------
  const playerGroup = new THREE.Group();
  const playerParts = {
    legPivots: [], legMat: null, torsoMat: null, skinMat: null,
    gunGroup: null, gunMats: [], gunAccent: null
  };

  const GUN_ACCENT = {
    pistol: 0xffcc55, shotgun: 0xff8844, smg: 0xffd166, rifle: 0x66ddff,
    sniper: 0xbb77ff, rocket: 0xff5522, flamethrower: 0xff7700, laser: 0x00ffcc
  };

  function buildGunVisual(id) {
    const g = new THREE.Group();
    const metal = lambert(0x8d9aa5);
    const dark = lambert(0x2f3a42);
    const accent = new THREE.MeshBasicMaterial({ color: GUN_ACCENT[id] || 0xffcc55 });
    const mats = [metal, dark];
    function part(w, h, d, x, y, z, m) {
      const b = boxMesh(w, h, d, m || dark);
      b.position.set(x, y, z);
      g.add(b);
      return b;
    }
    function tube(r, len, x, y, z, m) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), m || metal);
      c.rotation.x = Math.PI / 2;
      c.position.set(x, y, z);
      g.add(c);
      return c;
    }
    if (id === 'pistol') {
      part(4, 4.5, 11, 0, 0, 3);
      part(2.4, 5.5, 3.4, 0, -5, -1);
      tube(1.3, 8, 0, 1, 10);
      part(1.2, 1.2, 2, 0, 3.4, 1.5, accent);
    } else if (id === 'shotgun') {
      part(6, 5, 13, 0, 0, 2);
      tube(1.7, 17, -1.7, 1.6, 12);
      tube(1.7, 17, 1.7, 1.6, 12);
      part(6, 3, 6, 0, -1.5, 7);
      part(5, 6, 4, 0, -3.4, -4);
      part(1.3, 1.3, 3, 0, 2.2, -5.5, accent);
    } else if (id === 'smg') {
      part(4.5, 5.5, 12, 0, 0, 3);
      part(3, 9, 3, 0, -6, 2);
      tube(1.5, 9, 0, 1.2, 11);
      part(4, 4, 6, 0, -1, -5.5);
      part(1.2, 1.2, 3, 0, 2.4, 0, accent);
    } else if (id === 'rifle') {
      part(4.5, 5, 15, 0, 0, 1);
      tube(1.5, 18, 0, 1.3, 15);
      part(4, 4, 7, 0, -1, -10);
      part(3, 3, 8, 0, 4.6, 2, metal);
      part(1.4, 1.2, 2.2, 0, 2.6, 4, accent);
    } else if (id === 'sniper') {
      part(5, 5, 16, 0, 0, 0);
      tube(1.3, 26, 0, 1.2, 19);
      part(4.5, 4.5, 12, 0, 5.4, 2, metal);
      tube(2, 10, 0, 5.4, 2, dark);
      part(5, 5, 7, 0, -2, -11);
      part(1.4, 1.4, 3, 0, 2.6, 4, accent);
    } else if (id === 'rocket') {
      tube(3.4, 26, 0, 1, 4, dark);
      tube(4.4, 4, 0, 1, 18, metal);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(3.4, 7, 12), lambert(0xcc3322));
      tip.rotation.x = Math.PI / 2;
      tip.position.set(0, 1, 21);
      g.add(tip);
      part(4.5, 6, 4, 0, -5, -4);
      part(2, 7, 2, 0, 5.5, -2);
      part(1.4, 1.4, 3, 0, 6.4, 2, accent);
    } else if (id === 'flamethrower') {
      part(5, 6, 13, 0, 0, 1);
      tube(2.2, 9, 0, 1.5, 11, metal);
      const nozzle = new THREE.Mesh(new THREE.ConeGeometry(2.4, 4, 10), lambert(0x884422));
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(0, 1.5, 16);
      g.add(nozzle);
      part(3, 3, 9, 2.2, -5, -6, dark);
      part(3, 3, 9, 2.2, -1, -6, lambert(0xaa5533));
      part(1.3, 1.3, 3, 0, 3, 0, accent);
    } else {
      part(4, 4, 15, 0, 0, 2);
      tube(1.8, 13, 0, 0.5, 14, metal);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.6, 8, 16), accent);
      ring.position.set(0, 0.5, 19);
      g.add(ring);
      part(2, 4, 9, 0, -4.5, -1);
      part(3, 3, 7, 0, -1, -8);
      part(1.3, 1.3, 3, 0, 2.4, 4, accent);
    }
    return { group: g, mats: mats, accent: accent, muzzleZ: id === 'sniper' ? 32 : 22 };
  }

  function buildPlayerWeapon(id) {
    const mount = playerParts.gunGroup;
    if (!mount) return;
    while (mount.children.length) {
      const child = mount.children[0];
      mount.remove(child);
      disposeMesh(child);
    }
    const built = buildGunVisual(id);
    mount.add(built.group);
    playerParts.gunMats = built.mats;
    playerParts.gunAccent = built.accent;
    playerParts.muzzleZ = built.muzzleZ;
    applyWeaponSkin(equippedWeaponSkin);
  }

  function buildPlayer() {
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(15, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28 })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -0.8;
    playerGroup.add(shadow);

    const legMat = lambert(0x6a1b9a);
    const bootMat = lambert(0x222222);
    const torsoMat = lambert(0x2e7d32);
    const skinMat = lambert(0xe0ac69);
    playerParts.legMat = legMat;
    playerParts.torsoMat = torsoMat;
    playerParts.skinMat = skinMat;

    [-5.5, 5.5].forEach(function (lx) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, 24, 0);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 3.4, 22, 10), legMat);
      leg.position.y = -11;
      pivot.add(leg);
      const boot = boxMesh(7.5, 4.5, 10.5, bootMat);
      boot.position.set(0, -21, 2.2);
      pivot.add(boot);
      playerGroup.add(pivot);
      playerParts.legPivots.push(pivot);
    });

    const torso = boxMesh(20, 28, 11, torsoMat);
    torso.position.y = 35;
    playerGroup.add(torso);

    const belt = boxMesh(20.6, 3, 11.6, lambert(0x1b1b1b));
    belt.position.y = 22;
    playerGroup.add(belt);

    const vest = boxMesh(15, 13, 2.2, lambert(0x1b5e20));
    vest.position.set(0, 37, 6.2);
    playerGroup.add(vest);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4, 5, 12), skinMat);
    neck.position.y = 50.5;
    playerGroup.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(9, 18, 18), skinMat);
    head.position.y = 60;
    playerGroup.add(head);

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(9.3, 18, 18, 0, Math.PI * 2, 0, Math.PI * 0.52),
      lambert(0x1a1a1a)
    );
    hair.position.set(0, 60.5, -0.5);
    hair.rotation.x = -0.15;
    playerGroup.add(hair);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
    [-3, 3].forEach(function (ex) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 8), eyeMat);
      eye.position.set(ex, 60.5, 8.3);
      playerGroup.add(eye);
    });

    // Arms reaching to the weapon, with actual hands.
    const handR = new THREE.Vector3(-2.4, 35.5, 20);
    const handL = new THREE.Vector3(2.2, 38.5, 30);
    playerGroup.add(cylBetween(new THREE.Vector3(-10, 46, 1), handR, 3.4, 3.0, skinMat));
    playerGroup.add(cylBetween(new THREE.Vector3(10, 46, 1), handL, 3.4, 3.0, skinMat));
    const handGeo = new THREE.BoxGeometry(5.6, 4.8, 6.2);
    const hr = new THREE.Mesh(handGeo, skinMat); hr.position.copy(handR); playerGroup.add(hr);
    const hl = new THREE.Mesh(handGeo, skinMat); hl.position.copy(handL); playerGroup.add(hl);

    const gunGroup = new THREE.Group();
    gunGroup.position.set(0, 37.5, 18);
    playerGroup.add(gunGroup);
    playerParts.gunGroup = gunGroup;
    buildPlayerWeapon('pistol');

    scene.add(playerGroup);
  }

  // First-person weapon
  const fpGroup = new THREE.Group();
  fpGroup.position.set(12, -11, -36);
  fpGroup.rotation.y = Math.PI + 0.08;
  camera.add(fpGroup);
  scene.add(camera);
  let fpMats = [];
  let fpAccent = null;

  function buildFpWeapon(id) {
    while (fpGroup.children.length) {
      const child = fpGroup.children[0];
      fpGroup.remove(child);
      disposeMesh(child);
    }
    const built = buildGunVisual(id);
    built.group.scale.set(0.85, 0.85, 0.85);
    fpGroup.add(built.group);
    const handMat = lambert(0xe0ac69);
    const longGuns = ['shotgun', 'smg', 'rifle', 'sniper', 'rocket', 'flamethrower', 'laser'];
    const foreZ = longGuns.indexOf(id) >= 0 ? 9 : 2;
    const grip = boxMesh(3.2, 2.8, 3.6, handMat);
    grip.position.set(1.4, -3.2, -1);
    built.group.add(grip);
    const support = boxMesh(3.0, 2.6, 3.4, handMat);
    support.position.set(-1.5, -2.4, foreZ);
    built.group.add(support);
    fpMats = built.mats;
    fpAccent = built.accent;
    fpGroup.visible = followCamera && state === GameState.PLAYING;
    applyWeaponSkin(equippedWeaponSkin);
  }

  const PLAYER_COLORS = {
    default: 0x2e7d32, soldier: 0x4b5320, hazmat: 0xf2c200,
    cyber: 0x00bcd4, ghost: 0xe0e0e0, gold: 0xffc107
  };
  const WEAPON_COLORS = {
    default: 0x5f7383, camo: 0x556b2f, neon: 0xff00ff,
    gold: 0xffc107, bone: 0xe8e0c0, lava: 0xff4500
  };
  const CROSSHAIRS = { dot: '•', cross: '✚', circle: '◯', chevron: '^' };

  function applyPlayerSkin(skin) {
    const color = PLAYER_COLORS[skin];
    if (color === undefined) return;
    if (playerParts.torsoMat) playerParts.torsoMat.color.setHex(color);
    if (playerParts.legMat) playerParts.legMat.color.setHex(shadeColor(color, 0.62));
  }

  function applyWeaponSkin(skin) {
    equippedWeaponSkin = skin;
    const color = WEAPON_COLORS[skin];
    if (color === undefined) return;
    function tint(mats) {
      mats.forEach(function (m, i) {
        m.color.setHex(i === 0 ? color : shadeColor(color, 0.55));
      });
    }
    tint(playerParts.gunMats);
    tint(fpMats);
  }

  function applyCrosshair(style) {
    const el = $('crosshair');
    if (el) el.textContent = CROSSHAIRS[style] || '✦';
  }

  // ---------------- Config lookups ----------------
  const FALLBACK_ENEMIES = {
    normal: { id: 'normal', name: 'Zombie', health: 2, speed: 0.35, damage: 1, color: 0x3aa63a, scale: 1, radius: 15, points: 1 },
    runner: { id: 'runner', name: 'Runner', health: 1, speed: 0.9, damage: 1, color: 0x2a55dd, scale: 0.85, radius: 12, points: 2 },
    tank: { id: 'tank', name: 'Tank', health: 7, speed: 0.18, damage: 2, color: 0xcc2222, scale: 1.35, radius: 20, points: 4 }
  };

  function getEnemyConfig(type) {
    const table = (window.ZS_ENEMIES && window.ZS_ENEMIES.enemies) || FALLBACK_ENEMIES;
    return table[type] || FALLBACK_ENEMIES[type] || FALLBACK_ENEMIES.normal;
  }
  function getLevelConfig(id) {
    const levels = (window.ZS_LEVELS && window.ZS_LEVELS.levels) || [];
    return levels.find(function (l) { return l.id === id; }) || levels[0] || {
      id: 1, theme: 'graveyard', bg: 0x0d0d33, fog: 0.00085,
      boss: 'brute_king', bossWave: 3, enemyTypes: ['normal']
    };
  }
  function getWeapon() {
    const table = (window.ZS_WEAPONS && window.ZS_WEAPONS.weapons) || {};
    return table[currentWeapon] || {
      name: 'Pistol', damage: 1, fireRate: 2.4, spread: 0.04,
      projectile: 'bullet', color: '#ffdd66', range: 160, speed: 18
    };
  }
  function pickEnemyType() {
    const cfg = getLevelConfig(level);
    const types = (cfg.enemyTypes && cfg.enemyTypes.length) ? cfg.enemyTypes : ['normal', 'runner', 'tank'];
    return types[Math.floor(Math.random() * types.length)];
  }

  // ---------------- Enemy ----------------
  class Enemy {
    constructor(type, forcedCfg, isBoss) {
      this.type = type || 'normal';
      this.cfg = forcedCfg || getEnemyConfig(this.type);
      this.isBoss = !!isBoss;
      this.isDead = false;
      this.group = new THREE.Group();
      scene.add(this.group);
      this.maxHealth = Math.max(1, Math.round(this.cfg.health + Math.floor((level - 1) / 3)));
      this.health = this.maxHealth;
      this.baseSpeed = this.cfg.speed;
      if (gameMode === 'dailyChallenge') this.baseSpeed *= 1.3;
      this.phase = Math.random() * 10;
      this.hitFlash = 0;
      this.buffTimer = 0;
      this.chargeTimer = 0;
      this.chargeCooldown = 90 + Math.random() * 90;
      this.abilityTimer = 100 + Math.random() * 120;
      this.buildMesh();
      this.placeFar();
    }

    buildMesh() {
      const cfg = this.cfg;
      const s = cfg.scale || 1;
      const type = this.type;
      const bossId = cfg.id || type;
      const low = type === 'crawler';
      const color = cfg.color !== undefined ? cfg.color : 0x3aa63a;
      const torsoMat = lambert(color);
      this.bodyMat = torsoMat;

      const legH = (low ? 12 : 18) * s;
      const bodyW = ((type === 'tank' || type === 'brute' || this.isBoss) ? 20 : 15) * s;
      const bodyD = ((type === 'tank' || type === 'brute' || this.isBoss) ? 13 : 9) * s;
      const bodyH = (low ? 16 : 22) * s;
      const bodyY = legH + bodyH / 2;

      const shadow = new THREE.Mesh(
        new THREE.CircleGeometry(bodyW * 0.95, 16),
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3 })
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = -0.6;
      this.group.add(shadow);

      this.legPivots = [];
      const legMat = lambert(0x333333);
      const footMat = lambert(0x1e1e1e);
      [-bodyW * 0.3, bodyW * 0.3].forEach(function (lx) {
        const pivot = new THREE.Group();
        pivot.position.set(lx, legH, 0);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(3.2 * s, 2.8 * s, legH, 8), legMat);
        leg.position.y = -legH / 2;
        pivot.add(leg);
        const foot = boxMesh(5.5 * s, 3 * s, 7 * s, footMat);
        foot.position.set(0, -legH + 1.6 * s, 2 * s);
        pivot.add(foot);
        this.group.add(pivot);
        this.legPivots.push(pivot);
      }, this);

      const torso = boxMesh(bodyW, bodyH, bodyD, torsoMat);
      torso.position.y = bodyY;
      this.group.add(torso);

      if (type === 'tank' || type === 'brute' || this.isBoss) {
        const padMat = lambert(0x555555);
        [-bodyW * 0.62, bodyW * 0.62].forEach(function (sx) {
          const pad = boxMesh(7 * s, 7 * s, bodyD * 0.9, padMat);
          pad.position.set(sx, bodyY + bodyH * 0.3, 0);
          this.group.add(pad);
        }, this);
      }

      const headSize = (this.isBoss ? 9 : 7) * s;
      const headY = legH + bodyH + headSize * 0.8;
      const headMat = lambert(color);
      this.headMat = headMat;
      const head = new THREE.Mesh(new THREE.SphereGeometry(headSize, 12, 12), headMat);
      head.position.set(0, headY, 1.5 * s);
      this.group.add(head);

      const jaw = boxMesh(headSize * 0.95, headSize * 0.4, headSize * 0.8, lambert(0x3a0d0d));
      jaw.position.set(0, headY - headSize * 0.62, headSize * 0.72);
      this.group.add(jaw);

      const eyeMat = new THREE.MeshBasicMaterial({ color: this.isBoss ? 0xffd166 : 0xff2222 });
      [-0.36, 0.36].forEach(function (ex) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(headSize * 0.14, 6, 6), eyeMat);
        eye.position.set(ex * headSize, headY + headSize * 0.12, headSize * 0.9);
        this.group.add(eye);
      }, this);

      this.armPivots = [];
      const shoulderY = legH + bodyH * 0.78;
      [-1, 1].forEach(function (side) {
        const pivot = new THREE.Group();
        pivot.position.set(side * bodyW * 0.55, shoulderY, 0);
        const armMat = lambert(color);
        pivot.add(cylBetween(
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(side * 2 * s, -6 * s, 12 * s),
          2.6 * s, 2.2 * s, armMat
        ));
        const hand = boxMesh(4.2 * s, 4.2 * s, 4.8 * s, armMat);
        hand.position.set(side * 2 * s, -6 * s, 12.5 * s);
        pivot.add(hand);
        this.group.add(pivot);
        this.armPivots.push(pivot);
      }, this);

      if (type === 'spitter') {
        const hump = new THREE.Mesh(new THREE.SphereGeometry(bodyW * 0.5, 10, 10), lambert(0x7cbf3a));
        hump.position.set(0, bodyY + bodyH * 0.25, -bodyD * 0.65);
        this.group.add(hump);
      } else if (type === 'bomber') {
        const belly = new THREE.Mesh(new THREE.SphereGeometry(bodyW * 0.58, 12, 12), lambert(0xd4b400));
        belly.position.set(0, bodyY - bodyH * 0.12, bodyD * 0.55);
        this.group.add(belly);
        const light = new THREE.Mesh(new THREE.SphereGeometry(1.8 * s, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2200 }));
        light.position.set(0, bodyY + bodyH * 0.3, bodyD * 0.55);
        this.group.add(light);
        this.blink = light;
      } else if (type === 'screamer') {
        const mouth = boxMesh(headSize * 0.8, headSize * 0.7, headSize * 0.35, lambert(0x220000));
        mouth.position.set(0, headY - headSize * 0.35, headSize * 0.85);
        this.group.add(mouth);
      } else if (type === 'brute') {
        const hornMat = lambert(0x3a2a1a);
        [-1, 1].forEach(function (side) {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(2.2 * s, 7 * s, 6), hornMat);
          horn.position.set(side * headSize * 0.8, headY + headSize * 0.75, 0);
          horn.rotation.z = side * -0.4;
          this.group.add(horn);
        }, this);
      }

      if (this.isBoss) {
        const id = bossId;
        if (id === 'brute_king' || id === 'final_patient_zero') {
          const crownMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
          for (let i = 0; i < 5; i++) {
            const spike = new THREE.Mesh(new THREE.ConeGeometry(2.2 * s, 8 * s, 5), crownMat);
            const ang = (i / 5) * Math.PI * 2;
            spike.position.set(Math.sin(ang) * headSize * 0.7, headY + headSize, Math.cos(ang) * headSize * 0.7);
            this.group.add(spike);
          }
        } else if (id === 'plague_mother') {
          const hornMat = lambert(0x2c4a1e);
          [-1, 1].forEach(function (side) {
            const horn = new THREE.Mesh(new THREE.ConeGeometry(2.5 * s, 12 * s, 6), hornMat);
            horn.position.set(side * headSize * 0.8, headY + headSize * 0.7, 0);
            horn.rotation.z = side * -0.6;
            this.group.add(horn);
          }, this);
        } else if (id === 'iron_warden') {
          const plate = boxMesh(bodyW * 1.08, bodyH * 0.85, bodyD * 1.15, lambert(0x8899aa));
          plate.position.set(0, bodyY, 0);
          this.group.add(plate);
          const helm = boxMesh(headSize * 1.7, headSize * 1.2, headSize * 1.7, lambert(0x667788));
          helm.position.set(0, headY + headSize * 0.25, 0);
          this.group.add(helm);
        } else if (id === 'night_reaper') {
          const cloak = new THREE.Mesh(new THREE.ConeGeometry(bodyW * 0.95, bodyH * 1.7, 8), lambert(0x2b0a3d));
          cloak.position.set(0, bodyY - bodyH * 0.1, 0);
          this.group.add(cloak);
        }
        const aura = new THREE.Mesh(
          new THREE.RingGeometry(bodyW * 0.9, bodyW * 1.25, 24),
          new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.3, side: THREE.DoubleSide })
        );
        aura.rotation.x = -Math.PI / 2;
        aura.position.y = 0.4;
        this.group.add(aura);
        this.aura = aura;
      }
    }

    placeFar() {
      for (let attempt = 0; attempt < 30; attempt++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 280 + Math.random() * 180;
        const x = dist * Math.sin(angle);
        const z = dist * Math.cos(angle);
        if (canStand(x, z, 14) && Math.hypot(x - playerPos.x, z - playerPos.z) > 180) {
          this.x = x; this.z = z;
          break;
        }
        this.x = dist * Math.sin(angle);
        this.z = dist * Math.cos(angle);
      }
      this.y = 15;
      this.group.position.set(this.x, 0, this.z);
      this.group.visible = true;
    }

    respawn() {
      this.placeFar();
      if (!this.isBoss) this.health = this.maxHealth;
    }

    update(dtScale) {
      if (this.isDead) return;
      const dx = playerPos.x - this.x;
      const dz = playerPos.z - this.z;
      const dist = Math.hypot(dx, dz) || 1;

      let speedMul = 1;
      if (this.buffTimer > 0) { this.buffTimer -= dtScale; speedMul *= 1.4; }
      if (this.chargeTimer > 0) { this.chargeTimer -= dtScale; speedMul *= 2.15; }
      if (this.isBoss && (this.cfg.ability === 'rage' || this.cfg.rage)) {
        speedMul *= 1 + (1 - this.health / this.maxHealth) * 0.85;
      }

      this.abilityTimer -= dtScale;
      if (this.isBoss) {
        if (this.cfg.ability === 'summon' && this.abilityTimer <= 0) {
          this.abilityTimer = 360;
          summonMinions(this, 2);
        } else if (this.cfg.ability === 'charge' && this.abilityTimer <= 0 && dist < 420) {
          this.abilityTimer = 300;
          this.chargeTimer = 90;
          showNotification('NIGHT REAPER CHARGES!', '#c77dff');
        }
      } else if (this.type === 'spitter') {
        if (this.abilityTimer <= 0 && dist < 430 && dist > 90) {
          this.abilityTimer = 170 + Math.random() * 60;
          fireAcid(this);
        }
      } else if (this.type === 'screamer') {
        if (this.abilityTimer <= 0 && dist < 300) {
          this.abilityTimer = 360;
          buffNearbyEnemies(this);
        }
      }

      const step = this.baseSpeed * speedMul * dtScale;
      const nx = this.x + (dx / dist) * step;
      const nz = this.z + (dz / dist) * step;
      if (canStand(nx, nz, 2)) {
        this.x = nx; this.z = nz;
      } else if (canStand(nx, this.z, 2)) {
        this.x = nx;
      } else if (canStand(this.x, nz, 2)) {
        this.z = nz;
      } else {
        const perpX = -dz / dist, perpZ = dx / dist;
        const side = this.phase % 2 < 1 ? 1 : -1;
        const sx = this.x + perpX * side * step;
        const sz = this.z + perpZ * side * step;
        if (canStand(sx, sz, 2)) { this.x = sx; this.z = sz; }
      }

      this.group.rotation.y = Math.atan2(dx, dz);
      this.group.position.set(this.x, 0, this.z);

      this.phase += dtScale * (0.14 + this.baseSpeed * 0.3);
      const swing = Math.sin(this.phase) * 0.5;
      this.legPivots.forEach(function (p, i) { p.rotation.x = swing * (i === 0 ? 1 : -1); });
      this.armPivots.forEach(function (p, i) {
        p.rotation.x = -0.15 + Math.sin(this.phase * 0.75 + i * 2) * 0.14;
      }, this);

      if (this.hitFlash > 0) {
        this.hitFlash -= dtScale;
        this.bodyMat.emissive.setHex(0xaa1111);
        if (this.headMat) this.headMat.emissive.setHex(0xaa1111);
      } else if (this.buffTimer > 0) {
        this.bodyMat.emissive.setHex(0x113366);
        if (this.headMat) this.headMat.emissive.setHex(0x113366);
      } else {
        this.bodyMat.emissive.setHex(0x000000);
        if (this.headMat) this.headMat.emissive.setHex(0x000000);
      }

      if (this.aura) this.aura.rotation.z += 0.012 * dtScale;
      if (this.blink) {
        this.blink.material.color.setHex(Math.floor(this.phase * 2) % 2 === 0 ? 0xff2200 : 0x330000);
      }
    }

    destroy() {
      scene.remove(this.group);
      disposeMesh(this.group);
    }
  }

  // ---------------- Projectile ----------------
  class Projectile {
    constructor(opts) {
      this.kind = opts.kind || 'bullet';
      this.x = opts.x; this.y = opts.y; this.z = opts.z;
      this.prevX = this.x; this.prevZ = this.z;
      this.angle = opts.angle;
      this.damage = opts.damage;
      this.speed = opts.speed || 16;
      this.range = opts.range || 150;
      this.pierce = opts.pierce || 0;
      this.radius = opts.radius || 3;
      this.color = opts.color || '#ffdd66';
      this.explosionRadius = opts.explosionRadius || 80;
      this.screenDistort = opts.screenDistort !== undefined ? !!opts.screenDistort : false;
      this.fragmentation = opts.fragmentation !== undefined ? !!opts.fragmentation : false;
      this.minRadiusDamage = opts.minRadiusDamage !== undefined ? opts.minRadiusDamage : 4;
      this.pelletIndex = opts.pelletIndex || 0;
      this.totalPellets = opts.totalPellets || 1;
      this.weaponName = opts.weaponName || '';
      this.dead = false;
      this.traveled = 0;
      this.smokeTimer = 0;
      this.life = opts.life || 30;
      this.maxLife = this.life;
      this.buildMesh();
    }

    buildMesh() {
      const rad = deg2rad(this.angle);
      if (this.kind === 'rocket') {
        const g = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 12, 8), lambert(0x9aa0a5));
        body.rotation.x = Math.PI / 2;
        g.add(body);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(2.5, 5, 8), new THREE.MeshBasicMaterial({ color: 0xff5522 }));
        tip.rotation.x = Math.PI / 2;
        tip.position.z = 8;
        g.add(tip);
        const finMat = lambert(0x333333);
        for (let i = 0; i < 4; i++) {
          const fin = boxMesh(0.9, 5, 4, finMat);
          fin.position.set(Math.sin(i * Math.PI / 2) * 3, Math.cos(i * Math.PI / 2) * 3, -4);
          fin.rotation.z = i * Math.PI / 2;
          g.add(fin);
        }
        this.mesh = g;
        this.y += 0;
      } else if (this.kind === 'flame') {
        const g = new THREE.Group();
        const flame = new THREE.Mesh(
          new THREE.ConeGeometry(4.5, 13, 7),
          new THREE.MeshBasicMaterial({ color: this.color, transparent: true, opacity: 0.92 })
        );
        flame.rotation.x = Math.PI / 2;
        g.add(flame);
        this.mesh = g;
        this.flameMat = flame.material;
        this.flameMesh = flame;
      } else if (this.kind === 'acid') {
        this.mesh = new THREE.Mesh(
          new THREE.SphereGeometry(4, 8, 8),
          new THREE.MeshBasicMaterial({ color: 0x9acd32 })
        );
      } else {
        const isPellet = this.kind === 'pellet';
        const w = isPellet ? 1.5 : 2.2;
        const len = isPellet ? 3 : 7;
        this.mesh = new THREE.Mesh(
          new THREE.BoxGeometry(w, w, len),
          new THREE.MeshBasicMaterial({ color: this.color })
        );
        this.mesh.rotation.y = rad;
      }
      this.mesh.position.set(this.x, this.y, this.z);
      if (this.mesh.rotation && this.kind !== 'bullet' && this.kind !== 'pellet') this.mesh.rotation.y = rad;
      scene.add(this.mesh);
    }

    update(dtScale) {
      if (this.dead) return;
      const rad = deg2rad(this.angle);
      this.prevX = this.x;
      this.prevZ = this.z;
      const move = this.speed * dtScale;
      this.x += Math.sin(rad) * move;
      this.z += Math.cos(rad) * move;
      this.traveled += move;
      this.mesh.position.set(this.x, this.y, this.z);

      if (this.kind === 'flame') {
        this.life -= dtScale;
        const ratio = Math.max(0, this.life / this.maxLife);
        this.flameMat.opacity = ratio * 0.92;
        this.flameMesh.scale.setScalar(1 + (1 - ratio) * 0.85);
        this.y += 0.35 * dtScale;
        if (this.life <= 0) { this.dead = true; return; }
      }
      if (this.kind === 'rocket') {
        this.smokeTimer -= dtScale;
        if (this.smokeTimer <= 0) {
          this.smokeTimer = 2;
          spawnSmoke(this.x, this.y - 2, this.z);
        }
      }

      if (!insideBoundary(this.x, this.z) || isInsideObstacle(this.x, this.z, 0)) {
        this.impact();
        return;
      }
      if (this.traveled > this.range) {
        this.impact();
        return;
      }

      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.isDead) continue;
        const hitDist = (e.cfg.radius || 15) + this.radius;
        const dist = segmentPointDist(this.prevX, this.prevZ, this.x, this.z, e.x, e.z);
        if (dist < hitDist) {
          if (this.kind === 'rocket') {
            this.dead = true;
            rocketExplosion(this);
            return;
          }
          const zone = this.kind === 'flame' ? 'limb' : (dist < (e.cfg.radius || 15) * 0.35 ? 'head' : 'torso');
          damageEnemy(e, this.damage, zone);
          spawnSpark(this.x, this.y, this.z, this.color);
          if (this.kind === 'flame' || this.pierce <= 0) {
            this.dead = true;
            return;
          }
          this.pierce--;
        }
      }
    }

    impact() {
      if (this.dead) return;
      this.dead = true;
      if (this.kind === 'rocket') {
        rocketExplosion(this);
      } else {
        spawnSpark(this.x, this.y, this.z, this.color);
      }
    }

    destroy() {
      scene.remove(this.mesh);
      disposeMesh(this.mesh);
    }
  }

  class AcidProjectile {
    constructor(enemy) {
      this.x = enemy.x;
      this.y = 30;
      this.z = enemy.z;
      const dx = playerPos.x - enemy.x;
      const dz = playerPos.z - enemy.z;
      this.angle = Math.atan2(dx, dz) * 180 / Math.PI;
      this.speed = 6.5;
      this.life = 420;
      this.dead = false;
      this.mesh = new THREE.Mesh(
        new THREE.SphereGeometry(4.5, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0x9acd32 })
      );
      this.mesh.position.set(this.x, this.y, this.z);
      scene.add(this.mesh);
    }
    update(dtScale) {
      if (this.dead) return;
      const rad = deg2rad(this.angle);
      this.x += Math.sin(rad) * this.speed * dtScale;
      this.z += Math.cos(rad) * this.speed * dtScale;
      this.life -= dtScale;
      this.mesh.position.set(this.x, this.y, this.z);
      if (this.life <= 0 || !insideBoundary(this.x, this.z) || isInsideObstacle(this.x, this.z, 0)) {
        this.dead = true;
        return;
      }
      if (Math.hypot(this.x - playerPos.x, this.z - playerPos.z) < 26) {
        hurtPlayer(1, 'ACID HIT!');
        spawnSpark(this.x, this.y, this.z, '#9acd32');
        this.dead = true;
      }
    }
    destroy() { scene.remove(this.mesh); disposeMesh(this.mesh); }
  }

  // ---------------- Effects ----------------
  function spawnSpark(x, y, z, color) {
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 1.6, 1.6),
        new THREE.MeshBasicMaterial({ color: color || '#ffd166', transparent: true })
      );
      mesh.position.set(x + (Math.random() - 0.5) * 6, y + (Math.random() - 0.5) * 6, z + (Math.random() - 0.5) * 6);
      scene.add(mesh);
      effects.push({
        mesh: mesh, life: 8 + Math.random() * 6, maxLife: 14,
        dx: (Math.random() - 0.5) * 4, dy: Math.random() * 3, dz: (Math.random() - 0.5) * 4,
        fade: true, grow: 0
      });
    }
  }

  function spawnSmoke(x, y, z) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.5, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0x888888, transparent: true, opacity: 0.55 })
    );
    mesh.position.set(x + (Math.random() - 0.5) * 3, y + (Math.random() - 0.5) * 3, z + (Math.random() - 0.5) * 3);
    scene.add(mesh);
    effects.push({
      mesh: mesh, life: 18 + Math.random() * 10, maxLife: 28,
      dx: (Math.random() - 0.5) * 0.6, dy: 0.8 + Math.random() * 0.6, dz: (Math.random() - 0.5) * 0.6,
      fade: true, grow: 0.22
    });
  }

  function spawnMuzzleFlash(x, y, z, color) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(5, 7, 7),
      new THREE.MeshBasicMaterial({ color: color || '#ffd166', transparent: true, opacity: 0.95 })
    );
    mesh.position.set(x, y, z);
    scene.add(mesh);
    effects.push({ mesh: mesh, life: 6, maxLife: 6, dx: 0, dy: 0, dz: 0, fade: true, grow: 0.9 });
  }

  function spawnRing(x, z, color, size) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(size * 0.3, size * 0.42, 24),
      new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 1, z);
    scene.add(ring);
    effects.push({ mesh: ring, life: 20, maxLife: 20, dx: 0, dy: 0, dz: 0, fade: true, grow: 0.5 });
  }

  function addBloodSplatter(x, y, z) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xbb1111 });
    for (let i = 0; i < qualityParticles; i++) {
      const size = 2 + Math.random() * 2;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), mat);
      mesh.position.set(x + (Math.random() - 0.5) * 4, y + (Math.random() - 0.5) * 4, z + (Math.random() - 0.5) * 4);
      scene.add(mesh);
      particles.push({
        mesh: mesh, dx: (Math.random() - 0.5) * 2, dy: 0.5 + Math.random(),
        dz: (Math.random() - 0.5) * 2, life: 30
      });
    }
  }

  function explodeAt(x, z, radius, damage) {
    playSound('explosion');
    shakeScreen(9, 0.35);
    spawnRing(x, z, 0xff8844, radius);
    const base = damage || 8;
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.isDead) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < radius + (e.cfg.radius || 15) * 0.6) {
        const falloff = Math.max(0.35, 1 - d / (radius * 1.15));
        damageEnemy(e, base * falloff);
      }
    }
    const pd = Math.hypot(playerPos.x - x, playerPos.z - z);
    if (pd < radius * 0.55) hurtPlayer(1, 'CAUGHT IN BLAST!');
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(3 + Math.random() * 4, 6, 6),
        new THREE.MeshBasicMaterial({ color: i % 2 ? 0xff6622 : 0xffbb33, transparent: true })
      );
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.random() * radius * 0.7;
      mesh.position.set(x + Math.sin(ang) * dist, 6 + Math.random() * 30, z + Math.cos(ang) * dist);
      scene.add(mesh);
      effects.push({ mesh: mesh, life: 12 + Math.random() * 10, maxLife: 22, dx: 0, dy: 1, dz: 0, fade: true, grow: 1.1 });
    }
  }

  function summonMinions(boss, count) {
    const types = boss.cfg.id === 'final_patient_zero'
      ? ['runner', 'tank']
      : ['spitter', 'crawler'];
    for (let i = 0; i < count; i++) {
      if (enemies.length >= MAX_ENEMIES_CAP + 8) return;
      const type = types[Math.floor(Math.random() * types.length)];
      const minion = new Enemy(type);
      const ang = Math.random() * Math.PI * 2;
      minion.x = boss.x + Math.sin(ang) * (60 + Math.random() * 50);
      minion.z = boss.z + Math.cos(ang) * (60 + Math.random() * 50);
      if (!canStand(minion.x, minion.z, 10)) { minion.x = boss.x; minion.z = boss.z; }
      minion.group.position.set(minion.x, 0, minion.z);
      enemies.push(minion);
    }
    spawnRing(boss.x, boss.z, boss.cfg.color || 0x66ff66, 90);
    showNotification('BOSS SUMMONS MINIONS!', '#ff8f8f');
  }

  function buffNearbyEnemies(source) {
    let count = 0;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e !== source && !e.isDead && Math.hypot(e.x - source.x, e.z - source.z) < 260) {
        e.buffTimer = 240;
        count++;
      }
    }
    spawnRing(source.x, source.z, 0x00bcd4, 140);
    playSound('scream');
    if (count > 0) showNotification('SCREAMER WHIPS THE HORDE INTO A FRENZY!', '#7ddfff');
  }

  function fireAcid(enemy) {
    enemyProjectiles.push(new AcidProjectile(enemy));
    playSound('spit');
  }

  function spawnPickup(colorHex, ptype) {
    const x = (Math.random() - 0.5) * (BOUNDARY_SIZE - 100);
    const z = (Math.random() - 0.5) * (BOUNDARY_SIZE - 100);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(9, 16, 16),
      new THREE.MeshLambertMaterial({ color: colorHex })
    );
    mesh.position.set(x, 10, z);
    scene.add(mesh);
    return { x: x, z: z, ptype: ptype, mesh: mesh, offset: Math.random() * 5, timer: ptype === 'health' ? 600 : 900 };
  }

  // ---------------- HUD ----------------
  function showNotification(text, cssColor) {
    const el = $('notification');
    if (!el) return;
    el.textContent = text;
    el.style.color = cssColor || '#ff3333';
    notificationTimer = 180;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  let overlayState = null;
  function updateOverlay() {
    const overlay = $('center-overlay');
    if (!overlay) return;
    if (state === overlayState) return;
    overlayState = state;
    if (state !== GameState.GAME_OVER && state !== GameState.VICTORY && state !== GameState.PAUSED) {
      overlay.style.display = 'none';
      overlay.innerHTML = '';
      return;
    }
    overlay.style.display = 'flex';
    if (state === GameState.GAME_OVER) {
      overlay.style.color = '#ff4444';
      overlay.innerHTML = 'GAME OVER<br><span style="font-size:.45em">Click or press R to retry</span>' +
        '<div class="overlay-actions"><button class="overlay-btn" data-action="restart">Retry</button>' +
        '<button class="overlay-btn secondary" data-action="menu">Main Menu</button></div>';
    } else if (state === GameState.VICTORY) {
      overlay.style.color = '#00e680';
      overlay.innerHTML = 'VICTORY!<br><span style="font-size:.45em">All levels complete</span>' +
        '<div class="overlay-actions"><button class="overlay-btn" data-action="restart">Play Again</button>' +
        '<button class="overlay-btn secondary" data-action="menu">Main Menu</button></div>';
    } else {
      overlay.style.color = '#fff';
      overlay.innerHTML = 'PAUSED<br><span style="font-size:.45em">P or click to resume</span>' +
        '<div class="overlay-actions"><button class="overlay-btn" data-action="resume">Resume</button>' +
        '<button class="overlay-btn secondary" data-action="menu">Main Menu</button></div>';
    }
  }

  function updateHUD() {
    const hudEl = $('hud');
    if (hudEl) hudEl.style.display = state === GameState.MENU ? 'none' : 'block';
    if (state === GameState.MENU) {
      const noteEl = $('notification');
      if (noteEl) noteEl.textContent = '';
    }
    const fracH = Math.max(0, playerHealth / MAX_HEALTH);
    const hColor = fracH > 0.66 ? '#00e680' : fracH > 0.33 ? '#ffd166' : '#ff4444';
    const healthFill = $('health-fill');
    const healthLabel = $('health-label');
    if (healthFill) { healthFill.style.width = (fracH * 100) + '%'; healthFill.style.background = hColor; }
    if (healthLabel) healthLabel.textContent = 'HEALTH ' + Math.max(0, playerHealth) + '/' + MAX_HEALTH;

    const waveFill = $('wave-fill');
    const waveLabel = $('wave-label');
    if (waveFill) {
      const denom = maxWave === Infinity ? 10 : maxWave;
      waveFill.style.width = Math.min(100, (currentWave / denom) * 100) + '%';
    }
    if (waveLabel) waveLabel.textContent = 'WAVE ' + currentWave + (maxWave === Infinity ? '' : ' / ' + maxWave);

    const setText = function (id, value) {
      const el = $(id);
      if (el) el.textContent = value;
    };
    setText('level-value', level);
    setText('kills-value', kills);
    setText('coins-value', coins);
    setText('score-value', score);
    setText('weapon-value', getWeapon().name + ' Lv' + weaponPowerLevel);
    const autoBtn = $('auto-btn');
    if (autoBtn) {
      autoBtn.textContent = 'AUTO: ' + (autoMode ? 'ON' : 'OFF');
      autoBtn.classList.toggle('active', autoMode);
    }

    const shieldEl = $('shield-status');
    if (shieldEl) shieldEl.textContent = (shieldActive && shieldTimer > 0) ? 'SHIELD ON (' + Math.ceil(shieldTimer / 60) + 's)' : '';

    const modeEl = $('mode-status');
    if (modeEl) {
      if (gameMode === 'timeAttack') modeEl.textContent = '⏱ TIME LEFT ' + formatTime(timeRemaining);
      else if (gameMode === 'lastStand') modeEl.textContent = 'GENERATOR ' + Math.max(0, Math.round(generatorHealth)) + '/100';
      else if (gameMode === 'bossRush') modeEl.textContent = 'BOSS ' + Math.min(bossRushIndex + 1, 5) + '/5';
      else if (gameMode === 'endless') modeEl.textContent = 'ENDLESS MODE';
      else if (gameMode === 'dailyChallenge') modeEl.textContent = 'DAILY CHALLENGE';
      else if (gameMode === 'autoSurvival') modeEl.textContent = '🤖 AUTO PILOT ACTIVE';
      else modeEl.textContent = '';
    }

    const cheatEl = $('cheat-indicator');
    if (cheatEl) cheatEl.style.display = (cheatMode && state !== GameState.MENU) ? 'block' : 'none';

    const crosshair = $('crosshair');
    if (crosshair) crosshair.style.display = (state === GameState.PLAYING) ? 'block' : 'none';

    const bossBar = $('boss-health-bar');
    if (bossBar) {
      if (bossAlive && !bossAlive.isDead && state !== GameState.MENU) {
        bossBar.style.display = 'block';
        const title = $('boss-health-title');
        if (title) title.textContent = 'BOSS — ' + (bossAlive.cfg.name || 'UNKNOWN');
        const fill = $('boss-health-bar-fill');
        if (fill) fill.style.width = Math.max(0, (bossAlive.health / bossAlive.maxHealth) * 100) + '%';
      } else {
        bossBar.style.display = 'none';
      }
    }
    updateOverlay();
  }

  // ---------------- Combat helpers ----------------
  function playSound(name) {
    if (window.AudioSystem && typeof window.AudioSystem.play === 'function') window.AudioSystem.play(name);
  }
  function shakeScreen(intensity, duration) {
    if (window.ScreenShake && typeof window.ScreenShake.shake === 'function') window.ScreenShake.shake(intensity, duration);
  }
  function showDamageNumber(enemy, amount) {
    if (!window.DamageNumberSystem) return;
    const v = new THREE.Vector3(enemy.x, enemy.y + 35, enemy.z).project(camera);
    if (v.z > 1) return;
    const sx = (v.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
    window.DamageNumberSystem.show(sx, sy, amount, enemy.isBoss);
  }

  function syncCoins() { SaveSystem.patch('game', { coins: coins }); }
  function addCoins(amount) { coins += amount; syncCoins(); }
  function spendCoins(amount) {
    if (coins < amount) return false;
    coins -= amount;
    syncCoins();
    return true;
  }

  function saveKill(boss) {
    const save = SaveSystem.load('game') || {};
    SaveSystem.patch('game', {
      lifetimeKills: (save.lifetimeKills || 0) + 1,
      lifetimeBossKills: (save.lifetimeBossKills || 0) + (boss ? 1 : 0),
      highestWave: Math.max(save.highestWave || 1, currentWave),
      bestScore: Math.max(save.bestScore || 0, score)
    });
  }

  function removeEnemy(enemy) {
    const idx = enemies.indexOf(enemy);
    if (idx >= 0) enemies.splice(idx, 1);
    enemy.destroy();
    if (enemy === bossAlive) bossAlive = null;
  }

  function hurtPlayer(amount, reason) {
    if (state !== GameState.PLAYING) return;
    if (shieldActive && shieldTimer > 0) {
      shieldActive = false;
      shieldTimer = 0;
      showNotification('SHIELD USED!', '#cc66ff');
      playSound('shield');
      return;
    }
    playerHealth -= amount;
    showNotification(reason || 'HIT!', '#ff3333');
    shakeScreen(5 + amount * 2, 0.22);
    playSound('hurt');
    if (playerHealth <= 0) {
      playerHealth = 0;
      endGame('YOU DIED!');
    }
  }

  function damageEnemy(enemy, amount, zone) {
    if (!enemy || enemy.isDead) return;
    let mult = 1;
    if (zone === 'head') mult = enemy.isBoss ? 1.5 : 2;
    else if (zone === 'limb') mult = 0.7;
    let dmg = amount * mult;
    if (enemy.cfg.armor) dmg *= enemy.cfg.armor;
    enemy.health -= dmg;
    enemy.hitFlash = 8;
    showDamageNumber(enemy, Math.round(dmg * 10) / 10);
    shakeScreen(enemy.isBoss ? 3 : 1.4, 0.08);
    playSound('hit');
    if (enemy.health <= 0) killEnemy(enemy);
  }

  function killEnemy(enemy) {
    if (!enemy || enemy.isDead) return;
    enemy.isDead = true;
    kills++;
    if (enemy.isBoss) {
      score += 500;
      addCoins(enemy.cfg.points || 100);
      bossDefeatedCount++;
      saveKill(true);
      showNotification('BOSS DEFEATED: ' + (enemy.cfg.name || ''), '#ffd166');
      playSound('bossdown');
      spawnRing(enemy.x, enemy.z, 0xffd166, 100);
      removeEnemy(enemy);
      bossDefeated = true;
      bossAlive = null;
      if (gameMode === 'bossRush') {
        bossRushIndex++;
        if (bossRushIndex >= 5) {
          winGame();
        } else {
          const idx = bossRushIndex;
          setTimeout(function () {
            if (state === GameState.PLAYING && gameMode === 'bossRush' && bossRushIndex === idx) {
              spawnBoss((window.ZS_BOSSES_ORDER || [])[idx]);
            }
          }, 1400);
        }
      }
      return;
    }

    score += (enemy.cfg.points || 1) * 10;
    addCoins(enemy.cfg.points || 1);
    saveKill(false);
    addBloodSplatter(enemy.x, enemy.y + 15, enemy.z);
    playSound('kill');
    if (enemy.type === 'bomber') {
      explodeAt(enemy.x, enemy.z, 70, 1.4);
    }
    removeEnemy(enemy);
  }

  // --------------------------------------------------------------
  // Sniper line-of-sight check: returns true if there's a clear
  // visual line from shooter to target with no solid obstacles in between.
  // Uses a simple ray-cast against enemy collision radius.
  // --------------------------------------------------------------
  function canSeeTargetSniper(sx, sz, tx, tz) {
    const dx = tx - sx, dz = tz - sz;
    const dist = Math.hypot(dx, dz);
    if (dist < 1) return false;
    const steps = Math.max(1, Math.floor(dist / 8));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = sx + dx * t;
      const z = sz + dz * t;
      if (!canStand(x, z, 8)) return false; // obstacle blocking LOS
    }
    return true;
  }

  // --------------------------------------------------------------
  // Spawn an impact spark effect at world coords (for hitscan/sniper)
  // --------------------------------------------------------------
  function spawnImpactEffect(x, z, color) {
    const mat = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.8 });
    const geom = new THREE.SphereGeometry(3, 6, 6);
    const spark = new THREE.Mesh(geom, mat);
    spark.position.set(x, 2, z);
    scene.add(spark);
    effects.push({ mesh: spark, life: 12, grow: 0.5, fade: true });
  }

  // --------------------------------------------------------------
  // Rocket explosion handler — called when projectile dies/runs out of range.
  // Creates massive blast, screen distortion, fragmentation sparks, and
  // damage falloff by radius.
  // --------------------------------------------------------------
  function rocketExplosion(rocket) {
    const centerX = rocket.x, centerZ = rocket.z;
    const radius = Math.max(1, (rocket.explosionRadius || 220));
    const directHitRadius = 40; // units where damage is max

    // Damage all enemies in radius
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.isDead) continue;
      const d = Math.hypot(e.x - centerX, e.z - centerZ);
      let dmg;
      if (d <= directHitRadius) {
        // Direct hit: instant kill on normal, heavy on boss
        dmg = (e.isBoss ? e.maxHealth * 0.6 : e.maxHealth);
      } else {
        // Falloff: min damage at edge, scale by radius
        const frac = (d - directHitRadius) / (radius - directHitRadius);
        const falloff = Math.max(0, 1 - frac);
        dmg = (rocket.minRadiusDamage || 4.0) * falloff;
        if (e.isBoss) dmg *= 0.4; // bosses take reduced splash
      }
      e.health -= dmg;
      e.hitFlash = 8;
      showDamageNumber(e, Math.round(dmg));      shakeScreen(e.isBoss ? 4 : 2, 0.15);
      playSound('hit');
      if (e.health <= 0) killEnemy(e);
    }

    // Screen distortion: radial shake + fullscreen flash
    if (rocket.screenDistort) {
      if (window.ScreenShake) window.ScreenShake.shake(6, 0.4);
      const flash = document.createElement('div');
      flash.style.cssText = 'position:fixed;inset:0;background:radial-gradient(circle,rgba(255,230,160,.55),rgba(255,90,20,.35));pointer-events:none;z-index:9999;transition:opacity .18s;';
      document.body.appendChild(flash);
      setTimeout(function () { flash.style.opacity = '0'; }, 40);
      setTimeout(function () { if (flash.parentNode) flash.parentNode.removeChild(flash); }, 260);
    }
    playSound('explosion');
    spawnRing(centerX, centerZ, 0xff8844, radius * 0.55);

    // Fragmentation sparks scattered around the blast
    if (rocket.fragmentation) {
      const fragCount = 24;
      for (let i = 0; i < fragCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        const fd = 8 + Math.random() * 12;
        const fx = centerX + Math.sin(ang) * fd;
        const fz = centerZ + Math.cos(ang) * fd;
        const mat = new THREE.MeshBasicMaterial({ color: 0xffdd00, transparent: true, opacity: 0.9 });
        const geom = new THREE.SphereGeometry(1.5, 4, 4);
        const spark = new THREE.Mesh(geom, mat);
        spark.position.set(fx, 1, fz);
        scene.add(spark);
        effects.push({ mesh: spark, life: 10, grow: 0.3, fade: true });
      }
    }

    // Remove the rocket projectile
    rocket.destroy();
  }

  function spawnBoss(bossId) {
    const bosses = window.ZS_BOSSES || {};
    const cfg = bosses[bossId];
    if (!cfg) return;
    if (bossAlive && !bossAlive.isDead) return;
    const bossCfg = Object.assign({}, cfg);
    bossCfg.health = cfg.health + (level - 1) * 8;
    bossCfg.scale = cfg.scale || 1.8;
    bossCfg.color = cfg.color !== undefined ? cfg.color : 0x8b0000;
    const boss = new Enemy('tank', bossCfg, true);
    boss.maxHealth = bossCfg.health;
    boss.health = bossCfg.health;
    boss.baseSpeed = bossCfg.speed || 0.16;
    bossAlive = boss;
    enemies.push(boss);
    bossDefeated = false;
    showNotification('BOSS: ' + (cfg.name || bossId.toUpperCase()), '#ff8f8f');
    playSound('boss');
  }

  function onWaveChanged() {
    const cfg = getLevelConfig(level);
    showNotification('WAVE ' + currentWave + ' — ' + cfg.theme.toUpperCase(), '#7ddfff');
    playSound('wave');
    const save = SaveSystem.load('game') || {};
    if (currentWave > (save.highestWave || 1)) SaveSystem.patch('game', { highestWave: currentWave });
    if (cfg.boss && currentWave >= cfg.bossWave && !bossDefeated && !bossAlive && gameMode !== 'bossRush') {
      spawnBoss(cfg.boss);
    }
  }

  // ---------------- Firing ----------------
  function gunMuzzle() {
    const rad = deg2rad(playerAngle);
    const dist = followCamera ? 46 : 38;
    return {
      x: playerPos.x + Math.sin(rad) * dist,
      y: playerPos.y + (followCamera ? 30 : 39),
      z: playerPos.z + Math.cos(rad) * dist
    };
  }

  function fireBeam(w) {
    const spreadRad = ((Math.random() - 0.5) * (w.spread || 0)) * Math.PI / 180;
    const rad = deg2rad(playerAngle) + spreadRad;
    const dx = Math.sin(rad), dz = Math.cos(rad);
    const sx = playerPos.x + dx * 20;
    const sz = playerPos.z + dz * 20;
    const sy = playerPos.y + 38;
    const maxRange = w.range || 220;
    let beamLen = maxRange;

    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      const proj = (o.x - sx) * dx + (o.z - sz) * dz;
      if (proj > 0 && proj < beamLen) {
        const perp = Math.abs((o.x - sx) * dz - (o.z - sz) * dx);
        if (perp < o.size) beamLen = Math.max(12, proj - o.size);
      }
    }

    const hits = [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.isDead) continue;
      const proj = (e.x - sx) * dx + (e.z - sz) * dz;
      if (proj > 10 && proj < beamLen) {
        const perp = Math.abs((e.x - sx) * dz - (e.z - sz) * dx);
        if (perp < (e.cfg.radius || 15) + (w.beamWidth || 1.5)) {
          hits.push({ enemy: e, proj: proj, perp: perp });
        }
      }
    }
    hits.sort(function (a, b) { return a.proj - b.proj; });
    const pierce = w.pierce === undefined ? 1 : w.pierce;
    const maxHits = Math.min(hits.length, pierce);
    const dmg = (w.damage || 1) * (1 + weaponPowerLevel * 0.25) * (autoMode ? 1.25 : 1);
    for (let i = 0; i < maxHits; i++) {
      const zone = hits[i].perp < (hits[i].enemy.cfg.radius || 15) * 0.35 ? 'head' : 'torso';
      damageEnemy(hits[i].enemy, dmg, zone);
      spawnSpark(sx + dx * hits[i].proj, sy, sz + dz * hits[i].proj, w.beamColor || '#00ffcc');
    }
    const endLen = maxHits > 0 ? Math.min(beamLen, hits[maxHits - 1].proj) : beamLen;
    const color = w.beamColor || '#00ffcc';
    const beam = cylBetween(
      new THREE.Vector3(sx, sy, sz),
      new THREE.Vector3(sx + dx * endLen, sy, sz + dz * endLen),
      w.beamWidth || 1.5, w.beamWidth || 1.5,
      new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.95 })
    );
    addEffectMesh(beam, 8, 1.6, true);
    spawnMuzzleFlash(sx, sy, sz, color);
    playSound(w.sound || 'beam');
    shakeScreen(w.name === 'Sniper' ? 4 : 1.4, 0.1);
  }

  function addEffectMesh(mesh, life, grow, fade) {
    scene.add(mesh);
    effects.push({ mesh: mesh, life: life, maxLife: life, dx: 0, dy: 0, dz: 0, fade: fade !== false, grow: grow || 0 });
  }

  function shootOne(w) {
    const baseDamage = (w.damage || 1) * (1 + weaponPowerLevel * 0.25) * (autoMode ? 1.25 : 1);
    const muzzle = gunMuzzle();
    const spread = w.spread || 0;

    // Sniper and laser both use the hitscan beam path below.
    if (w.projectile === 'beam') {
      fireBeam(w);
      burstRemaining = 0;
      return;
    }
    if (w.projectile === 'rocket') {
      const rad = deg2rad(playerAngle);
      bullets.push(new Projectile({
        kind: 'rocket', x: muzzle.x, y: 36, z: muzzle.z,
        angle: playerAngle + (Math.random() - 0.5) * (w.spread || 0), damage: baseDamage, speed: w.speed || 10,
        range: w.range || 320, explosionRadius: w.explosionRadius || 220,
        color: '#ff5522', weaponName: w.name,
        screenDistort: w.screenDistort !== undefined ? w.screenDistort : true,
        fragmentation: w.fragmentation !== undefined ? w.fragmentation : true,
        minRadiusDamage: w.minRadiusDamage !== undefined ? w.minRadiusDamage : 4.0
      }));
      spawnMuzzleFlash(muzzle.x, 36, muzzle.z, '#ff8844');
      playSound('rocket');
      shakeScreen(4, 0.18);
      return;
    }
    if (w.projectile === 'flame') {
      for (let i = 0; i < 3; i++) {
        bullets.push(new Projectile({
          kind: 'flame', x: muzzle.x, y: 34, z: muzzle.z,
          angle: playerAngle + (Math.random() - 0.5) * spread,
          damage: baseDamage, speed: 7 + Math.random() * 4,
          range: w.range || 75, color: '#ff7a1a', life: 16 + Math.random() * 10,
          radius: 5
        }));
      }
      spawnMuzzleFlash(muzzle.x, 36, muzzle.z, '#ff7a1a');
      playSound('flame');
      burstRemaining = 0;
      return;
    }

    const pellets = w.pellets || 1;
    let hitCount = 0;
    let totalBaseDamage = 0;

    for (let i = 0; i < pellets; i++) {
      const angle = playerAngle + (Math.random() - 0.5) * spread;
      const pelletDamage = baseDamage;
      totalBaseDamage += pelletDamage;

      bullets.push(new Projectile({
        kind: w.projectile === 'pellet' ? 'pellet' : 'bullet',
        x: muzzle.x, y: 36, z: muzzle.z, angle: angle,
        damage: pelletDamage, speed: w.speed || 18, range: w.range || 95,
        pierce: w.pierce || 0, color: w.color || '#ffdd66',
        radius: w.projectile === 'pellet' ? 2.5 : 3,
        pelletIndex: i, totalPellets: pellets,
        spreadDeg: w.pelletSpreadDeg || 14, rangeFalloff: w.rangeFalloff || 0.08,
        hitZone: w.hitZone || { pointBlankMult: 1.5, midRangeMult: 1.0, longRangeMult: 0.4 }
      }));
      hitCount++;
    }
    spawnMuzzleFlash(muzzle.x, 36, muzzle.z, w.color || '#ffd166');
    playSound(w.sound || 'shoot');
    if (hitCount > 1) { shakeScreen(4, 0.16); }
    if (w.name === 'Sniper') shakeScreen(4, 0.16);
  }

  function tryFire(now) {
    if (state !== GameState.PLAYING) return;
    const w = getWeapon();
    const cooldown = 1000 / Math.max(0.4, w.fireRate || 2);
    if (w.burst) {
      if (now < burstNextTime) return;
      if (burstRemaining <= 0) {
        if (now - lastShot < cooldown) return;
        lastShot = now;
        burstRemaining = w.burst;
      }
      burstRemaining--;
      burstNextTime = now + 70;
      shootOne(w);
      return;
    }
    if (now - lastShot < cooldown) return;
    lastShot = now;
    shootOne(w);
  }

  function setWeapon(name, silent) {
    const table = (window.ZS_WEAPONS && window.ZS_WEAPONS.weapons) || {};
    if (!table[name]) return false;
    if (name === currentWeapon) return true;
    currentWeapon = name;
    burstRemaining = 0;
    buildPlayerWeapon(name);
    buildFpWeapon(name);
    applyWeaponSkin(equippedWeaponSkin);
    if (!silent) {
      showNotification(table[name].name.toUpperCase(), '#ffd166');
      playSound('switch');
    }
    return true;
  }

  // ---------------- Auto survival ----------------
  function setAutoMode(on) {
    autoMode = !!on;
    if (!autoMode) { mouseDown = false; autoMoving = false; }
    const btn = $('auto-btn');
    if (btn) {
      btn.textContent = 'AUTO: ' + (autoMode ? 'ON' : 'OFF');
      btn.classList.toggle('active', autoMode);
    }
    const mob = $('btn-auto');
    if (mob) mob.textContent = 'Auto: ' + (autoMode ? 'ON' : 'OFF');
    if (state === GameState.PLAYING) {
      showNotification(autoMode ? 'AUTO PILOT ON — DODGING & AUTO-AIM' : 'AUTO PILOT OFF', autoMode ? '#00ffaa' : '#ffb366');
    }
  }

  function toggleAutoMode() {
    if (state !== GameState.PLAYING && state !== GameState.PAUSED) return;
    setAutoMode(!autoMode);
  }

  function autoAngleDelta(a, b) {
    let d = (a - b) % 360;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    return d;
  }

  function autoMoveToward(dirX, dirZ, step) {
    const base = Math.atan2(dirX, dirZ);
    const offsets = [0, 0.45, -0.45, 0.9, -0.9, 1.5, -1.5, 2.4, -2.4, Math.PI];
    for (let i = 0; i < offsets.length; i++) {
      const a = base + offsets[i];
      const sx = Math.sin(a), sz = Math.cos(a);
      const nx = playerPos.x + sx * step;
      const nz = playerPos.z + sz * step;
      if (canStand(nx, nz, 7)) {
        playerPos.x = nx;
        playerPos.z = nz;
        return true;
      }
    }
    return false;
  }

  function autoChooseWeapon(threats, boss) {
    const table = (window.ZS_WEAPONS && window.ZS_WEAPONS.weapons) || {};
    let nearest = null, nearestD = Infinity;
    let closeCount = 0, crowdCount = 0;
    for (let i = 0; i < threats.length; i++) {
      const t = threats[i];
      if (t.d < nearestD) { nearestD = t.d; nearest = t.e; }
      if (t.d < 105) closeCount++;
      if (t.d < 230) crowdCount++;
    }

    let pick = 'rifle';
    if (boss && !boss.isDead) {
      const bd = Math.hypot(boss.x - playerPos.x, boss.z - playerPos.z);
      const clear = canSeeTargetSniper(playerPos.x, playerPos.z, boss.x, boss.z);
      if (bd <= 95) pick = 'shotgun';
      else if (clear && bd < 380) pick = 'rocket';
      else if (clear) pick = 'sniper';
      else pick = 'laser';
    } else if (nearest) {
      const clear = canSeeTargetSniper(playerPos.x, playerPos.z, nearest.x, nearest.z);
      if (closeCount >= 3 && nearestD > 90) pick = 'rocket';
      else if (closeCount >= 2 && nearestD < 95) pick = 'flamethrower';
      else if (nearestD < 70) pick = 'shotgun';
      else if (nearestD < 145) pick = clear ? 'rifle' : 'smg';
      else pick = clear ? 'sniper' : 'rifle';
    } else if (crowdCount === 0) {
      pick = 'pistol';
    }

    if (pick === 'rocket' && nearestD < 85) pick = 'shotgun';
    if (table[pick] && pick !== currentWeapon) setWeapon(pick, true);
  }

  function updateAutoPilot(now, dtScale) {
    autoMoving = false;
    if (!autoMode || state !== GameState.PLAYING) return;

    let nearest = null, nearestD = Infinity, boss = null;
    const threats = [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.isDead) continue;
      const d = Math.hypot(e.x - playerPos.x, e.z - playerPos.z);
      threats.push({ e: e, d: d });
      if (d < nearestD) { nearestD = d; nearest = e; }
      if (e.isBoss) boss = e;
    }

    autoWeaponTimer -= dtScale;
    if (autoWeaponTimer <= 0) {
      autoWeaponTimer = 40;
      autoChooseWeapon(threats, boss);
    }

    autoStrafeTimer -= dtScale;
    if (autoStrafeTimer <= 0) {
      autoStrafeTimer = 50 + Math.random() * 70;
      autoStrafeDir *= -1;
    }

    // Dodge incoming acid projectiles by strafing out of their line.
    let dodgeX = 0, dodgeZ = 0, dodging = false;
    for (let i = 0; i < enemyProjectiles.length; i++) {
      const p = enemyProjectiles[i];
      const pd = Math.hypot(p.x - playerPos.x, p.z - playerPos.z);
      if (pd > 150) continue;
      const toPlayer = Math.atan2(playerPos.x - p.x, playerPos.z - p.z) * 180 / Math.PI;
      if (Math.abs(autoAngleDelta(p.angle, toPlayer)) < 50) {
        const side = deg2rad(p.angle + autoStrafeDir * 90);
        dodgeX = Math.sin(side); dodgeZ = Math.cos(side);
        dodging = true;
        break;
      }
    }

    let wantX = 0, wantZ = 0, hasWant = false;

    // Low health: grab a health orb when one is close enough.
    if (playerHealth <= 3 && healthPickups.length) {
      let orb = null, orbD = Infinity;
      for (let i = 0; i < healthPickups.length; i++) {
        const hp = healthPickups[i];
        const d = Math.hypot(hp.x - playerPos.x, hp.z - playerPos.z);
        if (d < orbD) { orbD = d; orb = hp; }
      }
      if (orb && orbD < 320) {
        wantX = orb.x - playerPos.x; wantZ = orb.z - playerPos.z;
        hasWant = true;
      }
    }

    if (!hasWant && dodging) {
      wantX = dodgeX; wantZ = dodgeZ; hasWant = true;
    }

    if (!hasWant && nearest) {
      const nx = (nearest.x - playerPos.x) / Math.max(1, nearestD);
      const nz = (nearest.z - playerPos.z) / Math.max(1, nearestD);
      if (nearestD < 70) {
        // Back off from melee range.
        wantX = -nx; wantZ = -nz; hasWant = true;
      } else if (nearestD > 175) {
        // Close the gap so the fight stays in weapon range.
        wantX = nx; wantZ = nz; hasWant = true;
      } else {
        // Orbit the target and keep the camera angle useful.
        wantX = -nz * autoStrafeDir; wantZ = nx * autoStrafeDir; hasWant = true;
      }
    }

    if (!hasWant) {
      const back = Math.hypot(playerPos.x, playerPos.z);
      if (back > 60) { wantX = -playerPos.x; wantZ = -playerPos.z; }
    }

    if (hasWant) {
      const moved = autoMoveToward(wantX, wantZ, 4.8 * dtScale);
      autoMoving = moved;
      if (moved) walkPhase += dtScale * 0.24;
    }

    // Pick the most urgent target, aim, and fire when aligned.
    const target = (boss && !boss.isDead && (!nearest || nearestD > 110)) ? boss : nearest;
    if (target) {
      const targetAngle = Math.atan2(target.x - playerPos.x, target.z - playerPos.z) * 180 / Math.PI;
      const diff = autoAngleDelta(targetAngle, playerAngle);
      const turn = Math.max(-10 * dtScale, Math.min(10 * dtScale, diff));
      playerAngle += turn;
      cameraAngle = playerAngle + 180;

      const w = getWeapon();
      const dist = Math.hypot(target.x - playerPos.x, target.z - playerPos.z);
      const aimError = Math.abs(autoAngleDelta(targetAngle, playerAngle));
      const aligned = aimError < 9;
      const inRange = dist <= (w.range || 250) * 0.92;
      const clear = w.projectile !== 'beam' || canSeeTargetSniper(playerPos.x, playerPos.z, target.x, target.z);
      const rocketSafe = !(w.projectile === 'rocket' && dist < 90);
      if (aligned && inRange && clear && rocketSafe) tryFire(now);
    }
  }

  // ---------------- World lifecycle ----------------
  function applyLevelTheme() {
    const cfg = getLevelConfig(level);
    const bg = cfg.bg !== undefined ? cfg.bg : 0x0d0d33;
    scene.background = new THREE.Color(bg);
    if (scene.fog) {
      scene.fog.color = new THREE.Color(bg);
      if (cfg.fog !== undefined) scene.fog.density = cfg.fog;
    }
    if (floorMats && floorMats[1] && cfg.floor !== undefined) {
      floorMats[1].color = new THREE.Color(cfg.floor);
    }
  }

  function clearHostiles() {
    bullets.forEach(function (b) { b.destroy(); });
    bullets.length = 0;
    enemyProjectiles.forEach(function (p) { p.destroy(); });
    enemyProjectiles.length = 0;
    enemies.forEach(function (e) { e.destroy(); });
    enemies.length = 0;
    bossAlive = null;
  }

  function clearWorld() {
    clearHostiles();
    healthPickups.forEach(function (p) { scene.remove(p.mesh); disposeMesh(p.mesh); });
    healthPickups.length = 0;
    powerUps.forEach(function (p) { scene.remove(p.mesh); disposeMesh(p.mesh); });
    powerUps.length = 0;
    particles.forEach(function (p) { scene.remove(p.mesh); });
    particles.length = 0;
    effects.forEach(function (e) { scene.remove(e.mesh); disposeMesh(e.mesh); });
    effects.length = 0;
  }

  function resetState(nextLevel, nextMode) {
    gameMode = nextMode || 'campaign';
    level = nextLevel || 1;
    currentWave = 1;
    maxWave = (gameMode === 'campaign' || gameMode === 'autoSurvival') ? 10 : Infinity;
    playerHealth = MAX_HEALTH;
    score = 0;
    kills = 0;
    waveProgressTracker = 0;
    shieldActive = false;
    shieldTimer = 0;
    weaponPowerLevel = 0;
    timeRemaining = (gameMode === 'timeAttack') ? 180 : 0;
    generatorHealth = 100;
    bossAlive = null;
    bossDefeated = false;
    bossRushIndex = 0;
    followCamera = false;
    cheatMode = false;
    mouseDown = false;
    touchFiring = false;
    burstRemaining = 0;
    lastShot = 0;
    playerPos.set(0, 0, 0);
    playerAngle = 0;
    cameraAngle = 180;
    cameraHeight = 200;
    overlayState = null;

    const save = ensureSave();
    coins = save.coins || 0;
    currentWeapon = 'pistol';
    buildPlayerWeapon(currentWeapon);
    buildFpWeapon(currentWeapon);

    clearWorld();
    applyLevelTheme();

    for (let i = 0; i < MAX_ENEMIES_BASE; i++) {
      enemies.push(new Enemy(pickEnemyType()));
    }

    if (gameMode === 'bossRush') {
      clearHostiles();
      const order = window.ZS_BOSSES_ORDER || [];
      if (order.length) spawnBoss(order[0]);
    } else {
      const cfg = getLevelConfig(level);
      if (cfg.boss && cfg.bossWave <= 1) spawnBoss(cfg.boss);
    }

    syncMobileLabels();
    if (gameMode === 'autoSurvival') setAutoMode(true);
  }

  function start(levelArg, modeArg) {
    if (window.hideAllMenus) window.hideAllMenus();
    resetState(levelArg || 1, modeArg || gameMode || 'campaign');
    state = GameState.PLAYING;
    lastShot = 0;
    updateHUD();
    showNotification((window.ZS_MODES && window.ZS_MODES.modes[gameMode] ? window.ZS_MODES.modes[gameMode].name.toUpperCase() : gameMode.toUpperCase()) + ' — SURVIVE!', '#00e680');
  }

  function restart() {
    if (state === GameState.VICTORY) start(1, gameMode);
    else start(level, gameMode);
  }

  function endGame(reason) {
    if (state === GameState.GAME_OVER) return;
    state = GameState.GAME_OVER;
    mouseDown = false;
    touchFiring = false;
    const save = SaveSystem.load('game') || {};
    SaveSystem.patch('game', {
      level: Math.max(save.level || 1, level),
      highestWave: Math.max(save.highestWave || 1, currentWave),
      bestScore: Math.max(save.bestScore || 0, score)
    });
    showNotification(reason || 'YOU DIED', '#ff4444');
    playSound('gameover');
  }

  function winGame() {
    if (state === GameState.VICTORY) return;
    state = GameState.VICTORY;
    mouseDown = false;
    touchFiring = false;
    clearHostiles();
    SaveSystem.patch('game', { level: 10 });
    showNotification('ALL LEVELS COMPLETE!', '#00e680');
    playSound('victory');
  }

  function levelComplete() {
    if (gameMode !== 'campaign') {
      currentWave++;
      waveProgressTracker = kills;
      onWaveChanged();
      return;
    }
    if (level >= 10) {
      winGame();
      return;
    }
    level++;
    const save = ensureSave();
    if ((save.level || 1) < level) SaveSystem.patch('game', { level: level });
    currentWave = 1;
    waveProgressTracker = kills;
    bossDefeated = false;
    playerHealth = Math.min(MAX_HEALTH, playerHealth + 2);
    clearHostiles();
    applyLevelTheme();
    for (let i = 0; i < MAX_ENEMIES_BASE; i++) enemies.push(new Enemy(pickEnemyType()));
    showNotification('LEVEL ' + level + ' — ' + getLevelConfig(level).theme.toUpperCase(), '#00e680');
    playSound('levelup');
  }

  function exitToMenu() {
    state = GameState.MENU;
    mouseDown = false;
    touchFiring = false;
    keys[' '] = false;
    overlayState = null;
    if (window.showMainMenu) window.showMainMenu();
    else updateHUD();
  }

  // ---------------- Settings / skins ----------------
  function setSensitivity(value) { sensitivity = Number(value) || 5; }
  function setQuality(quality) {
    const dpr = window.devicePixelRatio || 1;
    if (quality === 'low') { renderer.setPixelRatio(1); qualityParticles = 10; }
    else if (quality === 'high') { renderer.setPixelRatio(Math.min(dpr, 2)); qualityParticles = 40; }
    else { renderer.setPixelRatio(Math.min(dpr, 1.5)); qualityParticles = 25; }
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  function setTouchControls(show) {
    const mc = $('mobile-controls');
    if (!mc) return;
    if (!show) mc.style.display = 'none';
    else mc.style.display = '';
  }

  function toggleView() {
    if (state !== GameState.PLAYING) return;
    followCamera = !followCamera;
    fpGroup.visible = followCamera;
    applyCrosshairStyle();
    syncMobileLabels();
  }
  function toggleCheat() {
    if (state !== GameState.PLAYING) return;
    cheatMode = !cheatMode;
    syncMobileLabels();
  }
  function togglePause() {
    if (state === GameState.PLAYING) state = GameState.PAUSED;
    else if (state === GameState.PAUSED) state = GameState.PLAYING;
    // Show/hide pause overlay
    const overlay = $('center-overlay');
    if (overlay) overlay.style.display = state === GameState.PAUSED ? 'block' : 'none';
    syncMobileLabels();
  }
  function applyCrosshairStyle() {
    const el = $('crosshair');
    if (el) el.style.display = (state === GameState.PLAYING) ? 'block' : 'none';
  }
  function syncMobileLabels() {
    const viewBtn = $('btn-view');
    const cheatBtn = $('btn-cheat');
    const pauseBtn = $('btn-pause');
    const autoBtn = $('btn-auto');
    if (viewBtn) viewBtn.textContent = followCamera ? 'View: 1st' : 'View: 3rd';
    if (cheatBtn) cheatBtn.textContent = cheatMode ? 'Cheat: ON' : 'Cheat: OFF';
    if (autoBtn) autoBtn.textContent = 'Auto: ' + (autoMode ? 'ON' : 'OFF');
    if (pauseBtn) pauseBtn.textContent = state === GameState.PAUSED ? 'Resume' : 'Pause';
  }

  function cycleWeapon(dir) {
    const names = Object.keys((window.ZS_WEAPONS && window.ZS_WEAPONS.weapons) || { pistol: 1 });
    const idx = names.indexOf(currentWeapon);
    const next = names[(idx + dir + names.length) % names.length];
    if (next) setWeapon(next);
  }

  // ---------------- Input ----------------
  function bindInput() {
    window.addEventListener('keydown', function (e) {
      const k = e.key.toLowerCase();
      if (k === ' ' || k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright') {
        e.preventDefault();
      }
      keys[k] = true;

      if (k === 'escape') {
        if (state === GameState.MENU) {
          if (window.backToMainMenu) window.backToMainMenu();
        } else {
          exitToMenu();
        }
        return;
      }
      if (k === 'r' && (state === GameState.GAME_OVER || state === GameState.VICTORY)) {
        restart();
        return;
      }
      if (k === 'p') { togglePause(); return; }
      if (state !== GameState.PLAYING) return;
      if (k === 'c') toggleCheat();
      if (k === 'v') toggleView();
      if (k === 'o') { toggleAutoMode(); return; }
      if (k === 'q') cycleWeapon(-1);
      if (k === 'e') cycleWeapon(1);
      if (k >= '1' && k <= '8') {
        const names = Object.keys((window.ZS_WEAPONS && window.ZS_WEAPONS.weapons) || {});
        const idx = parseInt(k, 10) - 1;
        if (names[idx]) setWeapon(names[idx]);
      }
    });

    window.addEventListener('keyup', function (e) {
      keys[e.key.toLowerCase()] = false;
    });

    canvas.addEventListener('mousedown', function (e) {
      if (e.button === 0) {
        mouseDown = true;
        tryFire(performance.now());
      }
      if (e.button === 2) toggleView();
    });
    window.addEventListener('mouseup', function () { mouseDown = false; });
    window.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    const overlay = $('center-overlay');
    if (overlay) {
      overlay.addEventListener('click', function (e) {
        const btn = e.target.closest ? e.target.closest('[data-action]') : null;
        const action = btn ? btn.getAttribute('data-action') : null;
        if (action === 'menu') { exitToMenu(); return; }
        if (action === 'restart') { restart(); return; }
        if (state === GameState.PAUSED) togglePause();
        else if (state === GameState.GAME_OVER || state === GameState.VICTORY) restart();
      });
    }

    const joystickZone = $('joystick-zone');
    const joystickKnob = $('joystick-knob');
    function updateJoystick(clientX, clientY) {
      if (!joystickZone) return;
      const rect = joystickZone.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const maxRadius = rect.width * 0.38;
      let dx = clientX - centerX;
      let dy = clientY - centerY;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) { dx = (dx / dist) * maxRadius; dy = (dy / dist) * maxRadius; }
      if (joystickKnob) {
        joystickKnob.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
      }
      joyTurn = dx / maxRadius;
      joyForward = -dy / maxRadius;
    }
    function resetJoystick() {
      joyTouchId = null;
      joyForward = 0;
      joyTurn = 0;
      if (joystickKnob) joystickKnob.style.transform = 'translate(-50%, -50%)';
    }
    if (joystickZone) {
      joystickZone.addEventListener('touchstart', function (e) {
        e.preventDefault();
        if (joyTouchId !== null) return;
        const t = e.changedTouches[0];
        joyTouchId = t.identifier;
        updateJoystick(t.clientX, t.clientY);
      }, { passive: false });
      joystickZone.addEventListener('touchmove', function (e) {
        e.preventDefault();
        for (const t of e.changedTouches) if (t.identifier === joyTouchId) updateJoystick(t.clientX, t.clientY);
      }, { passive: false });
      joystickZone.addEventListener('touchend', function (e) {
        for (const t of e.changedTouches) if (t.identifier === joyTouchId) resetJoystick();
      });
      joystickZone.addEventListener('touchcancel', resetJoystick);
    }

    const fireBtn = $('fire-btn');
    if (fireBtn) {
      fireBtn.addEventListener('touchstart', function (e) {
        e.preventDefault();
        touchFiring = true;
        tryFire(performance.now());
      }, { passive: false });
      fireBtn.addEventListener('touchend', function () { touchFiring = false; });
      fireBtn.addEventListener('touchcancel', function () { touchFiring = false; });
      fireBtn.addEventListener('mousedown', function (e) { e.preventDefault(); touchFiring = true; tryFire(performance.now()); });
      fireBtn.addEventListener('mouseup', function () { touchFiring = false; });
    }

    const viewBtn = $('btn-view');
    if (viewBtn) viewBtn.addEventListener('touchstart', function (e) { e.preventDefault(); toggleView(); }, { passive: false });
    const autoBtn = $('auto-btn');
    if (autoBtn) autoBtn.addEventListener('click', function (e) { e.preventDefault(); toggleAutoMode(); });
    const mobAutoBtn = $('btn-auto');
    if (mobAutoBtn) mobAutoBtn.addEventListener('touchstart', function (e) { e.preventDefault(); toggleAutoMode(); }, { passive: false });
    const cheatBtn = $('btn-cheat');
    if (cheatBtn) cheatBtn.addEventListener('touchstart', function (e) { e.preventDefault(); toggleCheat(); }, { passive: false });
    const pauseBtn = $('btn-pause');
    if (pauseBtn) pauseBtn.addEventListener('touchstart', function (e) { e.preventDefault(); togglePause(); }, { passive: false });
    const menuBtn = $('btn-menu');
    if (menuBtn) menuBtn.addEventListener('touchstart', function (e) { e.preventDefault(); exitToMenu(); }, { passive: false });

    canvas.addEventListener('touchstart', function (e) {
      if (camTouchId === null && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        camTouchId = t.identifier;
        lastCamTouchX = t.clientX;
        lastCamTouchY = t.clientY;
      }
    }, { passive: true });
    canvas.addEventListener('touchmove', function (e) {
      for (const t of e.changedTouches) {
        if (t.identifier === camTouchId) {
          const dx = t.clientX - lastCamTouchX;
          const dy = t.clientY - lastCamTouchY;
          cameraAngle -= dx * 0.4;
          cameraHeight = Math.min(Math.max(cameraHeight + dy * 0.8, 50), 800);
          lastCamTouchX = t.clientX;
          lastCamTouchY = t.clientY;
        }
      }
    }, { passive: true });
    canvas.addEventListener('touchend', function (e) {
      for (const t of e.changedTouches) if (t.identifier === camTouchId) camTouchId = null;
    });
    canvas.addEventListener('touchcancel', function () { camTouchId = null; });

    window.addEventListener('resize', function () {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  // ---------------- Movement ----------------
  function movePlayer(dx, dz) {
    const nx = playerPos.x + dx;
    const nz = playerPos.z + dz;
    if (canStand(nx, nz, 7)) {
      playerPos.x = nx; playerPos.z = nz;
    } else if (canStand(nx, playerPos.z, 7)) {
      playerPos.x = nx;
    } else if (canStand(playerPos.x, nz, 7)) {
      playerPos.z = nz;
    }
  }

  // ---------------- Main loop ----------------
  let lastTime = performance.now();
  let walkPhase = 0;

  function animate(now) {
    requestAnimationFrame(animate);
    const dtScale = Math.min((now - lastTime) / 16.667, 3);
    lastTime = now;

    if (state === GameState.PLAYING) {
      const step = 3.2 * dtScale;
      const rad = deg2rad(playerAngle);

      let moveAxis = 0;
      if (autoMode) {
        updateAutoPilot(now, dtScale);
      } else {
        if (keys['w']) moveAxis += 1;
        if (keys['s']) moveAxis -= 1;
        if (Math.abs(joyForward) > 0.1) moveAxis += joyForward;
        moveAxis = Math.max(-1, Math.min(1, moveAxis));
        if (moveAxis !== 0) {
          movePlayer(step * moveAxis * Math.sin(rad), step * moveAxis * Math.cos(rad));
        }

        let turnAxis = 0;
        if (keys['a']) turnAxis += 1;
        if (keys['d']) turnAxis -= 1;
        if (Math.abs(joyTurn) > 0.1) turnAxis -= joyTurn;
        turnAxis = Math.max(-1, Math.min(1, turnAxis));
        if (turnAxis !== 0) {
          const turnDelta = (1.8 + sensitivity * 0.14) * turnAxis * dtScale;
          playerAngle += turnDelta;
          cameraAngle += turnDelta;
        }

        if (keys['arrowleft']) cameraAngle -= 2.5 * dtScale;
        if (keys['arrowright']) cameraAngle += 2.5 * dtScale;
        if (keys['arrowup']) cameraHeight = Math.min(cameraHeight + 5 * dtScale, 800);
        if (keys['arrowdown']) cameraHeight = Math.max(cameraHeight - 5 * dtScale, 50);
      }

      const moving = autoMoving || (!autoMode && moveAxis !== 0);
      if (moving && !autoMode) walkPhase += dtScale * 0.22;
      const legSwing = moving ? Math.sin(walkPhase) * 0.55 : 0;
      playerParts.legPivots.forEach(function (p, i) {
        p.rotation.x = legSwing * (i === 0 ? 1 : -1);
      });

      if (!autoMode && (mouseDown || touchFiring || keys[' '] || burstRemaining > 0)) tryFire(now);

      if (!autoMode && cheatMode) {
        let closest = null;
        let minD = Infinity;
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (!e.isDead) {
            const d = Math.hypot(e.x - playerPos.x, e.z - playerPos.z);
            if (d < minD) { minD = d; closest = e; }
          }
        }
        if (closest) {
          const targetAngle = THREE.MathUtils.radToDeg(Math.atan2(closest.x - playerPos.x, closest.z - playerPos.z));
          let diff = (targetAngle - playerAngle + 360) % 360;
          if (diff > 180) diff -= 360;
          playerAngle += diff * 0.18;
          cameraAngle += diff * 0.18;
          if (Math.abs(diff) < 8) tryFire(now);
        }
      }

      // Projectiles
      for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.update(dtScale);
        if (b.dead) { b.destroy(); bullets.splice(i, 1); }
      }
      for (let i = enemyProjectiles.length - 1; i >= 0; i--) {
        const p = enemyProjectiles[i];
        p.update(dtScale);
        if (p.dead) { p.destroy(); enemyProjectiles.splice(i, 1); }
      }

      // Pickups
      if (Math.random() < 0.005 * dtScale && healthPickups.length < 3) {
        healthPickups.push(spawnPickup(0xff66b2, 'health'));
      }
      if (Math.random() < 0.01 * dtScale && powerUps.length < 2) {
        const isShield = Math.random() < 0.5;
        powerUps.push(spawnPickup(isShield ? 0x9933cc : 0x00e6e6, isShield ? 'shield' : 'upgrade'));
      }

      const tSec = now / 500;
      for (let i = healthPickups.length - 1; i >= 0; i--) {
        const hp = healthPickups[i];
        hp.mesh.position.y = 10 + Math.sin(tSec + hp.offset) * 3;
        if (Math.abs(playerPos.x - hp.x) < 15 && Math.abs(playerPos.z - hp.z) < 15) {
          playerHealth = Math.min(MAX_HEALTH, playerHealth + 1);
          showNotification('HEALTH ORB TAKEN!', '#ff66b2');
          playSound('pickup');
          scene.remove(hp.mesh);
          disposeMesh(hp.mesh);
          healthPickups.splice(i, 1);
        }
      }
      for (let i = powerUps.length - 1; i >= 0; i--) {
        const pu = powerUps[i];
        pu.timer -= dtScale;
        pu.mesh.position.y = 10 + Math.sin(tSec + pu.offset) * 3;
        if (pu.timer <= 0) {
          scene.remove(pu.mesh);
          disposeMesh(pu.mesh);
          powerUps.splice(i, 1);
        } else if (Math.abs(playerPos.x - pu.x) < 15 && Math.abs(playerPos.z - pu.z) < 15) {
          if (pu.ptype === 'shield') {
            shieldActive = true;
            shieldTimer = MAX_POWERUP_LIFETIME;
            showNotification('SHIELD TAKEN!', '#cc66ff');
          } else {
            weaponPowerLevel = Math.min(6, weaponPowerLevel + 1);
            showNotification('WEAPON UPGRADED!', '#00e6e6');
          }
          playSound('pickup');
          scene.remove(pu.mesh);
          disposeMesh(pu.mesh);
          powerUps.splice(i, 1);
        }
      }

      // Reinforcements
      let maxEn = MAX_ENEMIES_BASE + (currentWave - 1) * 3;
      if (gameMode === 'bossRush') maxEn = 0;
      if (bossAlive) maxEn = Math.min(maxEn, 5);
      maxEn = Math.min(maxEn, MAX_ENEMIES_CAP);
      let guard = 0;
      while (enemies.length < maxEn && guard++ < 6) {
        const e = new Enemy(pickEnemyType());
        enemies.push(e);
      }

      // Enemies
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        e.update(dtScale);

        if (gameMode === 'lastStand' && !e.isBoss) {
          const genDist = Math.hypot(e.x, e.z);
          if (genDist < 35) {
            generatorHealth = Math.max(0, generatorHealth - 0.7 * dtScale);
            e.placeFar();
            if (generatorHealth <= 0) { endGame('GENERATOR DESTROYED!'); break; }
          }
        }

        const hitDist = e.isBoss ? 42 : Math.max(18, (e.cfg.radius || 15) * 1.35);
        if (Math.hypot(playerPos.x - e.x, playerPos.z - e.z) < hitDist) {
          hurtPlayer(e.cfg.damage || 1, e.isBoss ? 'BOSS HIT YOU!' : 'HIT BY ZOMBIE!');
          if (state !== GameState.PLAYING) break;
          e.respawn();
        }
      }

      // Separation so the horde does not stack into one model
      for (let i = 0; i < enemies.length; i++) {
        for (let j = i + 1; j < enemies.length; j++) {
          const a = enemies[i], b = enemies[j];
          const dx = b.x - a.x, dz = b.z - a.z;
          const d = Math.hypot(dx, dz);
          const minD = ((a.cfg.radius || 15) + (b.cfg.radius || 15)) * 0.8;
          if (d > 0.001 && d < minD) {
            const push = (minD - d) * 0.5;
            const px = dx / d * push, pz = dz / d * push;
            if (canStand(a.x - px, a.z - pz, 2)) { a.x -= px; a.z -= pz; }
            if (canStand(b.x + px, b.z + pz, 2)) { b.x += px; b.z += pz; }
            a.group.position.set(a.x, 0, a.z);
            b.group.position.set(b.x, 0, b.z);
          }
        }
      }

      // Waves
      if (kills >= waveProgressTracker + 5) {
        waveProgressTracker += 5;
        if (currentWave < maxWave) {
          currentWave++;
          onWaveChanged();
        } else {
          levelComplete();
        }
      }

      if (gameMode === 'timeAttack') {
        timeRemaining -= dtScale / 60;
        if (timeRemaining <= 0) { timeRemaining = 0; endGame("TIME'S UP!"); }
      }
      if (shieldTimer > 0) {
        shieldTimer -= dtScale;
        if (shieldTimer <= 0) shieldActive = false;
      }

      // Blood particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.mesh.position.x += p.dx * dtScale;
        p.mesh.position.y += p.dy * dtScale;
        p.mesh.position.z += p.dz * dtScale;
        p.dy -= 0.06 * dtScale;
        p.life -= dtScale;
        if (p.life <= 0) {
          scene.remove(p.mesh);
          particles.splice(i, 1);
        }
      }
    }

    // Effects (run even when paused so explosions finish)
    for (let i = effects.length - 1; i >= 0; i--) {
      const ef = effects[i];
      ef.life -= dtScale;
      if (ef.baseOpacity === undefined) ef.baseOpacity = ef.mesh.material ? (ef.mesh.material.opacity === undefined ? 1 : ef.mesh.material.opacity) : 1;
      if (ef.mesh.material && ef.fade) {
        ef.mesh.material.opacity = Math.max(0, ef.life / ef.maxLife) * ef.baseOpacity;
      }
      if (ef.dx || ef.dy || ef.dz) {
        ef.mesh.position.x += ef.dx * dtScale;
        ef.mesh.position.y += ef.dy * dtScale;
        ef.mesh.position.z += ef.dz * dtScale;
      }
      if (ef.grow) {
        const s = 1 + ef.grow * dtScale * 0.04;
        ef.mesh.scale.multiplyScalar(s);
      }
      if (ef.life <= 0) {
        scene.remove(ef.mesh);
        disposeMesh(ef.mesh);
        effects.splice(i, 1);
      }
    }

    if (notificationTimer > 0) {
      notificationTimer -= dtScale;
      if (notificationTimer <= 0) {
        const el = $('notification');
        if (el) el.textContent = '';
      }
    }

    // Player transform & camera
    playerGroup.position.copy(playerPos);
    const movingNow = state === GameState.PLAYING && (keys['w'] || keys['s'] || Math.abs(joyForward) > 0.1);
    if (movingNow) playerGroup.position.y += Math.abs(Math.sin(walkPhase)) * 1.6;
    playerGroup.rotation.set(state === GameState.GAME_OVER ? Math.PI / 2 : 0, deg2rad(playerAngle), 0);
    playerGroup.visible = true;

    fpGroup.visible = followCamera && state === GameState.PLAYING;

    if (state === GameState.MENU) {
      cameraAngle += 0.15 * dtScale;
      const camRad = deg2rad(cameraAngle);
      camera.position.set(
        playerPos.x + 250 * Math.sin(camRad),
        playerPos.y + 170,
        playerPos.z + 250 * Math.cos(camRad)
      );
      camera.lookAt(playerPos.x, playerPos.y + playerHeight, playerPos.z);
    } else if (followCamera && state !== GameState.GAME_OVER) {
      const yaw = deg2rad(playerAngle);
      camera.position.set(playerPos.x, playerPos.y + 35, playerPos.z);
      camera.lookAt(
        playerPos.x + 100 * Math.sin(yaw),
        playerPos.y + 15,
        playerPos.z + 100 * Math.cos(yaw)
      );
      playerGroup.visible = false;
    } else {
      const camRad = deg2rad(cameraAngle);
      camera.position.set(
        playerPos.x + 250 * Math.sin(camRad),
        playerPos.y + cameraHeight,
        playerPos.z + 250 * Math.cos(camRad)
      );
      camera.lookAt(playerPos.x, playerPos.y + playerHeight, playerPos.z);
    }

    if (window.ScreenShake && window.ScreenShake.timer > 0) {
      const off = window.ScreenShake.getOffset();
      camera.position.x += off.x;
      camera.position.y += off.y;
      window.ScreenShake.update(dtScale / 60);
    }

    updateHUD();
    renderer.render(scene, camera);
  }

  // ---------------- Public API ----------------
  const Game = {
    start: start,
    restart: restart,
    toMenu: function () {
      state = GameState.MENU;
      mouseDown = false;
      touchFiring = false;
      overlayState = null;
      updateHUD();
    },
    exitToMenu: exitToMenu,
    pause: function () { if (state === GameState.PLAYING) { state = GameState.PAUSED; overlayState = null; updateHUD(); } },
    resume: function () { if (state === GameState.PAUSED) { state = GameState.PLAYING; overlayState = null; updateHUD(); } },
    addCoins: addCoins,
    spendCoins: spendCoins,
    getCoins: function () { return coins; },
    getStats: function () {
      return {
        state: state, mode: gameMode, level: level, wave: currentWave,
        kills: kills, coins: coins, score: score, health: playerHealth,
        bossKills: bossDefeatedCount, weapon: currentWeapon,
        enemyCount: enemies.length,
        boss: bossAlive ? bossAlive.cfg.name : null,
        position: { x: playerPos.x, z: playerPos.z }
      };
    },
    getState: function () { return state; },
    setSensitivity: setSensitivity,
    setQuality: setQuality,
    setTouchControls: setTouchControls,
    setWeapon: setWeapon,
    setAutoMode: setAutoMode,
    toggleAutoMode: toggleAutoMode,
    isAutoMode: function () { return autoMode; },
    applyPlayerSkin: applyPlayerSkin,
    applyWeaponSkin: applyWeaponSkin,
    applyCrosshair: applyCrosshair,
    showNotification: showNotification,
    projectToScreen: function (x, y, z) {
      const v = new THREE.Vector3(x, y, z).project(camera);
      return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight, visible: v.z < 1 };
    },
    constants: { MAX_HEALTH: MAX_HEALTH, BOUNDARY_SIZE: BOUNDARY_SIZE },
    debug: {
      fire: function () { tryFire(performance.now()); },
      hold: function (on) { mouseDown = !!on; },
      setAuto: function (on) { setAutoMode(!!on); },
      setAngle: function (deg) { playerAngle = Number(deg) || 0; cameraAngle = playerAngle + 180; },
      enemyStatus: function () {
        return enemies.map(function (e) {
          return {
            type: e.type, boss: !!e.isBoss, health: Math.round(e.health * 10) / 10,
            maxHealth: e.maxHealth, x: Math.round(e.x), z: Math.round(e.z)
          };
        });
      },
      spawnEnemy: function (type, distance) {
        const e = new Enemy(type || 'normal');
        const rad = deg2rad(playerAngle);
        const d = distance || 120;
        e.x = playerPos.x + Math.sin(rad) * d;
        e.z = playerPos.z + Math.cos(rad) * d;
        if (!canStand(e.x, e.z, 6)) { e.x = playerPos.x + 20; e.z = playerPos.z; }
        e.group.position.set(e.x, 0, e.z);
        enemies.push(e);
        return true;
      },
      spawnBoss: spawnBoss,
      moveBossHere: function (distance) {
        if (!bossAlive || bossAlive.isDead) return false;
        const rad = deg2rad(playerAngle);
        const d = distance || 100;
        bossAlive.x = playerPos.x + Math.sin(rad) * d;
        bossAlive.z = playerPos.z + Math.cos(rad) * d;
        bossAlive.group.position.set(bossAlive.x, 0, bossAlive.z);
        return true;
      },
      setLevel: function (n) { level = n; applyLevelTheme(); },
      giveCoins: addCoins,
      clearEnemies: clearHostiles,
      counts: function () {
        const kinds = {};
        bullets.forEach(function (b) { kinds[b.kind] = (kinds[b.kind] || 0) + 1; });
        const types = {};
        enemies.forEach(function (e) { types[e.type] = (types[e.type] || 0) + 1; });
        return {
          state: state, weapon: currentWeapon, enemyCount: enemies.length,
          enemyTypes: types, bulletKinds: kinds, bulletCount: bullets.length,
          enemyProjectiles: enemyProjectiles.length, effects: effects.length,
          level: level, wave: currentWave, kills: kills, health: playerHealth,
          boss: bossAlive ? bossAlive.cfg.name : null,
          auto: autoMode, autoMoving: autoMoving,
          position: { x: Math.round(playerPos.x), z: Math.round(playerPos.z) }
        };
      }
    }
  };

  window.Game = Game;
  window.SaveSystem = SaveSystem;
  window.GameState = GameState;
  window.showNotification = showNotification;

  // ---------------- Boot ----------------
  ensureSave();
  buildArena();
  spawnObstacles();
  buildPlayer();
  buildFpWeapon('pistol');
  applyLevelTheme();
  bindInput();
  updateHUD();
  requestAnimationFrame(animate);
})();
