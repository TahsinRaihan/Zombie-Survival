// Phase 2: Enemies and Bosses configuration
(function () {
  'use strict';

  // Each entry is read by the engine when spawning.
  // health = base HP, speed = world units per frame at 60fps,
  // damage = contact damage, radius = collision/hit radius,
  // armor = damage multiplier below 1 (0.8 means 20% resistance).
  const enemies = {
    normal: {
      id: 'normal', name: 'Zombie', health: 2, speed: 0.35,
      damage: 2, color: 0x3aa63a, scale: 1, radius: 15, points: 1
    },
    runner: {
      id: 'runner', name: 'Runner', health: 1, speed: 0.86,
      damage: 2, color: 0x2a55dd, scale: 0.85, radius: 12, points: 2
    },
    tank: {
      id: 'tank', name: 'Tank', health: 7, speed: 0.19,
      damage: 3, armor: 0.8, color: 0xcc2222, scale: 1.35, radius: 20, points: 4
    },
    spitter: {
      id: 'spitter', name: 'Spitter', health: 3, speed: 0.3,
      damage: 2, color: 0x9acd32, scale: 1, radius: 15, points: 3,
      ability: 'acid', abilityRange: 430
    },
    crawler: {
      id: 'crawler', name: 'Crawler', health: 2, speed: 0.72,
      damage: 2, color: 0x8e44ad, scale: 0.7, radius: 11, points: 2
    },
    brute: {
      id: 'brute', name: 'Brute', health: 10, speed: 0.17,
      damage: 4, armor: 0.85, color: 0xd2691e, scale: 1.55, radius: 23, points: 6
    },
    bomber: {
      id: 'bomber', name: 'Bomber', health: 3, speed: 0.46,
      damage: 3, color: 0xd4b400, scale: 1.1, radius: 16, points: 4,
      ability: 'explode'
    },
    screamer: {
      id: 'screamer', name: 'Screamer', health: 4, speed: 0.27,
      damage: 2, color: 0x00bcd4, scale: 1.1, radius: 16, points: 5,
      ability: 'buff', abilityRange: 300
    }
  };

  const bosses = {
    brute_king: {
      id: 'brute_king', name: 'Brute King', health: 40, speed: 0.17,
      damage: 4, armor: 0.85, color: 0xff5500, scale: 2.0, radius: 42,
      points: 150, ability: 'charge'
    },
    plague_mother: {
      id: 'plague_mother', name: 'Plague Mother', health: 55, speed: 0.2,
      damage: 3, armor: 0.9, color: 0x66ff66, scale: 1.9, radius: 38,
      points: 200, ability: 'summon'
    },
    iron_warden: {
      id: 'iron_warden', name: 'Iron Warden', health: 75, speed: 0.14,
      damage: 4, armor: 0.58, color: 0x8899aa, scale: 2.2, radius: 44,
      points: 250, ability: 'none'
    },
    night_reaper: {
      id: 'night_reaper', name: 'Night Reaper', health: 90, speed: 0.3,
      damage: 5, armor: 0.95, color: 0x6a1b9a, scale: 2.0, radius: 40,
      points: 300, ability: 'charge'
    },
    final_patient_zero: {
      id: 'final_patient_zero', name: 'Patient Zero', health: 130, speed: 0.24,
      damage: 6, armor: 0.9, rage: true, color: 0x990000, scale: 2.4, radius: 46,
      points: 500, ability: 'summon'
    }
  };

  window.ZS_ENEMIES = {
    enemies: enemies,
    order: ['normal', 'runner', 'tank', 'spitter', 'crawler', 'brute', 'bomber', 'screamer']
  };

  window.ZS_BOSSES = bosses;
  window.ZS_BOSSES_ORDER = ['brute_king', 'plague_mother', 'iron_warden', 'night_reaper', 'final_patient_zero'];

  window.BossSystem = {
    bosses: bosses,
    order: window.ZS_BOSSES_ORDER,
    get: function (id) { return bosses[id] || null; }
  };
})();
