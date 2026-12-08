// Phase 1: Menus, Settings, Shop and Missions
(function () {
  'use strict';

  const $ = id => document.getElementById(id);

  const PANEL_IDS = [
    'main-menu', 'level-select', 'settings-menu', 'shop-menu',
    'mission-board', 'mode-select'
  ];

  function hideAllMenus() {
    PANEL_IDS.forEach(function (id) {
      const el = $(id);
      if (el) el.style.display = 'none';
    });
  }

  function showMainMenu() {
    hideAllMenus();
    const menu = $('main-menu');
    if (menu) menu.style.display = 'block';
    if (window.Game) window.Game.toMenu();
  }

  function backToMainMenu() {
    showMainMenu();
    updateCoinsDisplay();
  }

  function startGame() {
    hideAllMenus();
    const save = window.SaveSystem ? (window.SaveSystem.load('game') || {}) : {};
    const continueLevel = Math.max(1, Math.min(10, save.level || 1));
    if (window.Game) window.Game.start(continueLevel, 'campaign');
  }

  function showModes() {
    hideAllMenus();
    const panel = $('mode-select');
    if (panel) panel.style.display = 'block';
    const container = document.getElementById('mode-options');
    if (!container) return;
    const modes = (window.ZS_MODES && window.ZS_MODES.modes) || {};
    const order = ['campaign', 'endless', 'timeAttack', 'lastStand', 'bossRush', 'dailyChallenge', 'autoSurvival'];
    container.innerHTML = order.filter(function (key) { return modes[key]; }).map(function (key) {
      const mode = modes[key];
      return '<div class="mode-card" data-mode="' + key + '">' +
        '<div class="mode-name">' + mode.name + '</div>' +
        '<div class="mode-desc">' + mode.desc + '</div>' +
        '</div>';
    }).join('');
    Array.prototype.forEach.call(container.querySelectorAll('.mode-card'), function (card) {
      card.addEventListener('click', function () {
        const key = card.getAttribute('data-mode');
        hideAllMenus();
        if (window.Game) window.Game.start(1, key);
      });
    });
  }

  function showLevelSelect() {
    hideAllMenus();
    const panel = $('level-select');
    if (panel) panel.style.display = 'block';
    const container = document.getElementById('level-grid');
    if (!container) return;
    const save = window.SaveSystem ? (window.SaveSystem.load('game') || {}) : {};
    const unlocked = Math.max(1, Math.min(10, save.level || 1));
    const levels = (window.ZS_LEVELS && window.ZS_LEVELS.levels) || [];
    container.innerHTML = levels.map(function (lvl) {
      const isUnlocked = lvl.id <= unlocked;
      const bossCfg = window.ZS_BOSSES && window.ZS_BOSSES[lvl.boss];
      const bossName = bossCfg ? bossCfg.name : lvl.boss;
      return '<div class="level-card ' + (isUnlocked ? '' : 'locked') + '" data-level="' + lvl.id + '">' +
        '<div class="lvl-num">LEVEL ' + lvl.id + '</div>' +
        '<div class="lvl-theme">' + lvl.theme + '</div>' +
        '<div class="lvl-boss">Boss: ' + bossName + '</div>' +
        (isUnlocked ? '' : '<div class="lvl-boss">🔒 Locked</div>') +
        '</div>';
    }).join('');
    Array.prototype.forEach.call(container.querySelectorAll('.level-card'), function (card) {
      card.addEventListener('click', function () {
        if (card.classList.contains('locked')) return;
        const levelId = parseInt(card.getAttribute('data-level'), 10) || 1;
        hideAllMenus();
        if (window.Game) window.Game.start(levelId, 'campaign');
      });
    });
  }

  function hideLevelSelect() {
    backToMainMenu();
  }

  function showShop() {
    hideAllMenus();
    const panel = $('shop-menu');
    if (panel) panel.style.display = 'block';
    ShopSystem.render();
  }

  function showSettings() {
    hideAllMenus();
    const panel = $('settings-menu');
    if (panel) panel.style.display = 'block';
    SettingsMenu.load();
  }

  function showMissions() {
    hideAllMenus();
    const panel = $('mission-board');
    if (panel) panel.style.display = 'block';
    MissionSystem.render();
  }

  function updateCoinsDisplay() {
    const amount = window.Game ? window.Game.getCoins() : 0;
    ['coins-value', 'shop-coins'].forEach(function (id) {
      const el = $(id);
      if (el) el.textContent = amount;
    });
  }

  function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 2500);
  }

  // ------------------------------------------------------------------
  // Settings
  // ------------------------------------------------------------------
  const SettingsMenu = {
    load() {
      const save = window.SaveSystem.load('game') || {};
      const settings = Object.assign({
        volume: 80, sensitivity: 5, graphicsQuality: 'medium',
        touchControls: true, language: 'en'
      }, save.settings || {});

      const volume = $('volume-slider');
      const sens = $('sensitivity-slider');
      const quality = $('graphics-quality');
      const touch = $('touch-controls');
      const language = $('language-select');

      if (volume) volume.value = settings.volume;
      if (sens) sens.value = settings.sensitivity;
      if (quality) quality.value = settings.graphicsQuality;
      if (touch) touch.checked = !!settings.touchControls;
      if (language) language.value = settings.language || 'en';

      this.updateLabels();
      this.apply(settings);
    },

    updateLabels() {
      const volume = $('volume-slider');
      const sens = $('sensitivity-slider');
      const volumeValue = $('volume-value');
      const sensValue = $('sensitivity-value');
      if (volume && volumeValue) volumeValue.textContent = volume.value;
      if (sens && sensValue) sensValue.textContent = sens.value;
    },

    apply(settings) {
      if (window.Game) {
        window.Game.setSensitivity(settings.sensitivity);
        window.Game.setQuality(settings.graphicsQuality);
        window.Game.setTouchControls(settings.touchControls);
      }
      if (window.AudioSystem && typeof window.AudioSystem.setVolume === 'function') {
        window.AudioSystem.setVolume(settings.volume);
      }
    },

    saveAndClose() {
      const settings = {
        volume: parseInt(($('volume-slider') || {}).value || 80, 10),
        sensitivity: parseInt(($('sensitivity-slider') || {}).value || 5, 10),
        graphicsQuality: ($('graphics-quality') || {}).value || 'medium',
        touchControls: !!($('touch-controls') || {}).checked,
        language: ($('language-select') || {}).value || 'en'
      };
      window.SaveSystem.patch('game', { settings: settings });
      this.apply(settings);
      if (window.AudioSystem) window.AudioSystem.init();
      backToMainMenu();
      showToast('Settings saved');
    }
  };

  // ------------------------------------------------------------------
  // Shop
  // ------------------------------------------------------------------
  const SKINS = {
    player: ['default', 'soldier', 'hazmat', 'cyber', 'ghost', 'gold'],
    weapon: ['default', 'camo', 'neon', 'gold', 'bone', 'lava'],
    crosshair: ['dot', 'cross', 'circle', 'chevron']
  };
  const SKIN_PRICES = { player: 100, weapon: 150, crosshair: 50 };

  const ShopSystem = {
    render() {
      const content = $('shop-content');
      if (!content) return;
      const save = window.SaveSystem.load('game') || {};
      const owned = new Set(save.unlockedSkins || ['default']);
      updateCoinsDisplay();

      let html = '<h2>SKIN SHOP</h2>';

      function section(title, category) {
        let out = '<div class="skin-section"><h3>' + title + '</h3><div class="skin-options">';
        SKINS[category].forEach(function (skin) {
          const key = category + '_' + skin;
          const isOwned = owned.has(key) || owned.has(skin) || skin === 'default';
          const isEquipped = (save.equippedSkins && save.equippedSkins[category] === skin) ||
            (!save.equippedSkins && skin === 'default') ||
            (category === 'crosshair' && !save.equippedSkins && skin === 'dot');
          const price = SKIN_PRICES[category];
          out += '<div class="skin-option ' + (isOwned ? (isEquipped ? 'owned equipped' : 'owned') : 'locked') + '" ' +
            'onclick="ShopSystem.buy(\'' + category + '\',\'' + skin + '\')">' +
            '<div class="skin-preview"></div>' +
            '<div class="skin-name">' + skin + '</div>' +
            (isOwned ? '<div class="price">' + (isEquipped ? 'Equipped' : 'Owned') + '</div>' : '<div class="price">' + price + ' coins</div>') +
            '</div>';
        });
        return out + '</div></div>';
      }

      html += section('Player Skins', 'player');
      html += section('Weapon Skins', 'weapon');
      html += section('Crosshairs', 'crosshair');
      content.innerHTML = html;
    },

    buy(category, skin) {
      if (!SKINS[category] || SKINS[category].indexOf(skin) < 0) return;
      const save = window.SaveSystem.load('game') || {};
      const owned = save.unlockedSkins || ['default'];
      const key = category + '_' + skin;
      const isOwned = owned.indexOf(key) >= 0 || owned.indexOf(skin) >= 0 || skin === 'default';
      if (isOwned) {
        this.applySkin(category, skin);
        showToast('Equipped: ' + skin);
        return;
      }
      const price = SKIN_PRICES[category];
      if (!window.Game.spendCoins(price)) {
        showToast('Not enough coins');
        return;
      }
      owned.push(key);
      window.SaveSystem.patch('game', { unlockedSkins: owned });
      this.applySkin(category, skin);
      updateCoinsDisplay();
      this.render();
      showToast('Purchased: ' + skin);
    },

    applySkin(category, skin) {
      if (category === 'player' && window.Game) window.Game.applyPlayerSkin(skin);
      if (category === 'weapon' && window.Game) window.Game.applyWeaponSkin(skin);
      if (category === 'crosshair' && window.Game) window.Game.applyCrosshair(skin);
      const save = window.SaveSystem.load('game') || {};
      const equipped = Object.assign({ player: 'default', weapon: 'default', crosshair: 'dot' }, save.equippedSkins || {});
      equipped[category] = skin;
      window.SaveSystem.patch('game', { equippedSkins: equipped });
    }
  };

  // ------------------------------------------------------------------
  // Missions
  // ------------------------------------------------------------------
  // Missions read lifetime progress so they are claimable between runs.
  function getMissionStats() {
    const save = window.SaveSystem.load('game') || {};
    return {
      kills: save.lifetimeKills || 0,
      bossKills: save.lifetimeBossKills || 0,
      wave: save.highestWave || 1,
      score: save.bestScore || 0,
      level: save.level || 1
    };
  }

  const MISSIONS = [
    { id: 'first_blood', title: 'First Blood', desc: 'Kill 5 zombies', reward: 50, check: function (s) { return s.kills >= 5; } },
    { id: 'survivor', title: 'Survivor', desc: 'Reach wave 5', reward: 100, check: function (s) { return s.wave >= 5; } },
    { id: 'exterminator', title: 'Exterminator', desc: 'Kill 50 zombies', reward: 200, check: function (s) { return s.kills >= 50; } },
    { id: 'boss_slayer', title: 'Boss Slayer', desc: 'Defeat a boss', reward: 250, check: function (s) { return s.bossKills >= 1; } },
    { id: 'high_scorer', title: 'High Scorer', desc: 'Score 500 points', reward: 150, check: function (s) { return s.score >= 500; } },
    { id: 'campaign_hero', title: 'Campaign Hero', desc: 'Reach level 10', reward: 500, check: function (s) { return s.level >= 10; } }
  ];

  const MissionSystem = {
    render() {
      const grid = $('missions-grid');
      if (!grid) return;
      const stats = getMissionStats();
      const save = window.SaveSystem.load('game') || {};
      const completed = save.missionsCompleted || {};

      grid.innerHTML = MISSIONS.map(function (m) {
        const done = !!completed[m.id];
        const ready = !done && m.check(stats);
        return '<div class="mission-card ' + (done ? 'completed' : '') + '">' +
          '<div class="m-title">' + m.title + '</div>' +
          '<div class="m-desc">' + m.desc + '</div>' +
          '<div class="m-reward">Reward: ' + m.reward + ' coins</div>' +
          '<button ' + (done || !ready ? 'disabled' : '') + ' onclick="MissionSystem.claim(\'' + m.id + '\')">' +
          (done ? 'Completed' : ready ? 'Claim' : 'In Progress') +
          '</button></div>';
      }).join('');
    },

    claim(id) {
      const mission = MISSIONS.find(function (m) { return m.id === id; });
      if (!mission) return;
      const stats = getMissionStats();
      const save = window.SaveSystem.load('game') || {};
      const completed = save.missionsCompleted || {};
      if (completed[id]) return;
      if (!mission.check(stats)) {
        showToast('Objective not complete');
        return;
      }
      window.Game.addCoins(mission.reward);
      completed[id] = true;
      window.SaveSystem.patch('game', { missionsCompleted: completed });
      updateCoinsDisplay();
      this.render();
      showToast('Reward: ' + mission.reward + ' coins');
    }
  };

  // ------------------------------------------------------------------
  // Wire up
  // ------------------------------------------------------------------
  window.hideAllMenus = hideAllMenus;
  window.showMainMenu = showMainMenu;
  window.backToMainMenu = backToMainMenu;
  window.startGame = startGame;
  window.showModes = showModes;
  window.showLevelSelect = showLevelSelect;
  window.hideLevelSelect = hideLevelSelect;
  window.showShop = showShop;
  window.showSettings = showSettings;
  window.showMissions = showMissions;
  window.updateCoinsDisplay = updateCoinsDisplay;
  window.SettingsMenu = SettingsMenu;
  window.ShopSystem = ShopSystem;
  window.MissionSystem = MissionSystem;

  document.addEventListener('DOMContentLoaded', function () {
    const save = window.SaveSystem.load('game') || {};
    const settings = Object.assign({
      volume: 80, sensitivity: 5, graphicsQuality: 'medium', touchControls: true, language: 'en'
    }, save.settings || {});
    SettingsMenu.apply(settings);

    const owned = save.unlockedSkins || ['default'];
    const equipped = Object.assign({}, save.equippedSkins || {});

    function resolveOwnedSkin(category, fallback) {
      if (equipped[category]) return equipped[category];
      const prefix = category + '_';
      const match = owned.filter(function (s) {
        return s === fallback || s.indexOf(prefix) === 0;
      }).pop();
      return match ? match.replace(prefix, '') : fallback;
    }

    ShopSystem.applySkin('player', resolveOwnedSkin('player', 'default'));
    ShopSystem.applySkin('weapon', resolveOwnedSkin('weapon', 'default'));
    ShopSystem.applySkin('crosshair', resolveOwnedSkin('crosshair', 'dot'));

    updateCoinsDisplay();
    showMainMenu();

    const volume = $('volume-slider');
    const sens = $('sensitivity-slider');
    if (volume) volume.addEventListener('input', function () { SettingsMenu.updateLabels(); });
    if (sens) sens.addEventListener('input', function () { SettingsMenu.updateLabels(); });
  });
})();
