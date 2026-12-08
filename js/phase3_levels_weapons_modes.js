// Phase 3: Levels, Weapons and Game Modes
(function () {
  'use strict';

  // ------------------------------------------------------------------
  // Levels
  // ------------------------------------------------------------------
  const ZS_LEVELS = {
    levels: [
      { id: 1, theme: 'graveyard', bg: 0x0d0d33, floor: 0x2f5d2f, fog: 0.00085, boss: 'brute_king', bossWave: 3, enemyTypes: ['normal'] },
      { id: 2, theme: 'city streets', bg: 0x141424, floor: 0x3a3a4a, fog: 0.0009, boss: 'brute_king', bossWave: 3, enemyTypes: ['normal', 'runner'] },
      { id: 3, theme: 'hospital', bg: 0x14201f, floor: 0x3f5d5a, fog: 0.001, boss: 'plague_mother', bossWave: 4, enemyTypes: ['normal', 'runner', 'spitter'] },
      { id: 4, theme: 'industrial', bg: 0x201409, floor: 0x5a4020, fog: 0.0011, boss: 'iron_warden', bossWave: 4, enemyTypes: ['normal', 'runner', 'tank'] },
      { id: 5, theme: 'underground lab', bg: 0x0c1420, floor: 0x27455f, fog: 0.0012, boss: 'plague_mother', bossWave: 5, enemyTypes: ['normal', 'spitter', 'crawler'] },
      { id: 6, theme: 'night graveyard', bg: 0x080812, floor: 0x243424, fog: 0.0014, boss: 'night_reaper', bossWave: 5, enemyTypes: ['normal', 'runner', 'crawler'] },
      { id: 7, theme: 'burning city', bg: 0x1a0a08, floor: 0x452a25, fog: 0.0012, boss: 'brute_king', bossWave: 6, enemyTypes: ['normal', 'tank', 'bomber'] },
      { id: 8, theme: 'quarantine zone', bg: 0x121c12, floor: 0x335033, fog: 0.0013, boss: 'plague_mother', bossWave: 6, enemyTypes: ['spitter', 'crawler', 'screamer'] },
      { id: 9, theme: 'iron works', bg: 0x201010, floor: 0x50302a, fog: 0.0011, boss: 'iron_warden', bossWave: 7, enemyTypes: ['tank', 'brute', 'bomber'] },
      { id: 10, theme: 'patient zero lab', bg: 0x0a0505, floor: 0x3a1515, fog: 0.0015, boss: 'final_patient_zero', bossWave: 8, enemyTypes: ['normal', 'runner', 'tank', 'spitter', 'crawler', 'brute', 'bomber', 'screamer'] }
    ]
  };

  // ------------------------------------------------------------------
  // Weapons (original balanced values)
  // ------------------------------------------------------------------
  const ZS_WEAPONS = {
    weapons: {
      pistol: { name: 'Pistol', description: 'Reliable semi-auto sidearm', damage: 5.0, fireRate: 3.2, spread: 2.0, projectile: 'bullet', speed: 60, range: 220, color: '#ffe066', sound: 'pistol', upgradeCost: 50 },
      shotgun: { name: 'Shotgun', description: 'Eight pellets, brutal up close', damage: 2.4, fireRate: 0.95, spread: 13, projectile: 'pellet', pellets: 8, speed: 44, range: 100, color: '#ffb066', sound: 'shotgun', upgradeCost: 100 },
      smg: { name: 'SMG', description: 'Full-auto bullet hose', damage: 1.6, fireRate: 11, spread: 4.5, projectile: 'bullet', speed: 62, range: 165, color: '#fff27a', sound: 'smg', upgradeCost: 75 },
      rifle: { name: 'Rifle', description: 'Three-round burst, armor piercing', damage: 5.5, fireRate: 3.2, spread: 1.6, projectile: 'bullet', speed: 72, range: 245, pierce: 1, burst: 3, color: '#66ddff', sound: 'rifle', upgradeCost: 100 },
      sniper: { name: 'Sniper', description: 'Hitscan rail shot, pierces four targets', damage: 45, fireRate: 0.9, spread: 0.2, projectile: 'beam', range: 450, pierce: 4, beamWidth: 1.2, beamColor: '#bb77ff', color: '#bb77ff', sound: 'sniper', upgradeCost: 150 },
      rocket: { name: 'Rocket', description: 'Guided-warhead feel, huge splash', damage: 24, fireRate: 0.7, spread: 0.6, projectile: 'rocket', speed: 24, range: 340, explosionRadius: 135, minRadiusDamage: 9, color: '#ff5522', sound: 'rocket', upgradeCost: 200 },
      flamethrower: { name: 'Flamethrower', description: 'Short-range cone of fire', damage: 1.3, fireRate: 12, spread: 10, projectile: 'flame', speed: 9, range: 85, color: '#ff7a1a', sound: 'flame', upgradeCost: 125 },
      laser: { name: 'Laser', description: 'Rapid piercing energy beam', damage: 5.5, fireRate: 10, spread: 0.5, projectile: 'beam', range: 260, pierce: 2, beamWidth: 2.6, beamColor: '#00ffcc', color: '#00ffcc', sound: 'laser', upgradeCost: 175 }
    }
  };

  // ------------------------------------------------------------------
  // Modes
  // ------------------------------------------------------------------
  const ZS_MODES = {
    modes: {
      campaign: { name: 'Campaign', desc: 'Fight through 10 themed levels, each with a boss.' },
      endless: { name: 'Endless', desc: 'Survive an infinite horde. Waves never stop.' },
      timeAttack: { name: 'Time Attack', desc: 'Score as many kills as possible in 3 minutes.' },
      lastStand: { name: 'Last Stand', desc: 'Defend the generator. It falls, you lose.' },
      bossRush: { name: 'Boss Rush', desc: 'Five bosses, back to back. No mercy.' },
      dailyChallenge: { name: 'Daily Challenge', desc: 'Faster zombies and tougher odds.' },
      autoSurvival: { name: 'Auto Survival', desc: 'AI takes over: dodges, aims and switches weapons to clear the horde.' }
    }
  };

  window.ZS_LEVELS = ZS_LEVELS;
  window.ZS_WEAPONS = ZS_WEAPONS;
  window.ZS_MODES = ZS_MODES;

  // ------------------------------------------------------------------
  // Level select
  // ------------------------------------------------------------------
  const LevelSelect = {
    render() {
      const grid = document.getElementById('level-grid');
      if (!grid) return;
      const save = window.SaveSystem.load('game') || {};
      const unlocked = Math.max(1, save.level || 1);
      grid.innerHTML = ZS_LEVELS.levels.map(function (lvl) {
        const isUnlocked = lvl.id <= unlocked;
        const boss = (window.ZS_BOSSES && window.ZS_BOSSES[lvl.boss]) ? window.ZS_BOSSES[lvl.boss].name : lvl.boss;
        return '<div class="level-card ' + (isUnlocked ? '' : 'locked') + '" ' + (isUnlocked ? 'onclick="LevelSelect.startLevel(' + lvl.id + ')"' : '') + '>' + '<div class="lvl-num">LEVEL ' + lvl.id + '</div>' + '<div class="lvl-theme">' + lvl.theme + '</div>' + '<div class="lvl-boss">Boss: ' + boss + '</div>' + (isUnlocked ? '' : '<div class="lvl-boss">🔒 Locked</div>') + '</div>';
      }).join('');
    },
    startLevel(id) { if (window.hideAllMenus) window.hideAllMenus(); if (window.Game) window.Game.start(id, 'campaign'); }
  };

  // ------------------------------------------------------------------
  // Weapons
  // ------------------------------------------------------------------
  const WeaponSystem = {
    list() { return Object.keys(ZS_WEAPONS.weapons); },
    select(name) { if (window.Game) return window.Game.setWeapon(name); return false; },
    getStats(name) { return ZS_WEAPONS.weapons[name] || null; }
  };

  window.LevelSelect = LevelSelect;
  window.WeaponSystem = WeaponSystem;

  // ------------------------------------------------------------------
  // Mode select
  // ------------------------------------------------------------------
  const ModeSystem = {
    list() { return Object.keys(ZS_MODES.modes); },
    get(name) { return ZS_MODES.modes[name] || null; },
    start(name) { if (window.Game) window.Game.start(1, name); }
  };
  window.ModeSystem = ModeSystem;

})();
