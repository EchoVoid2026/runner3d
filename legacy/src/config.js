export const BASE_W = 480;
export const BASE_H = 270;
export const GROUND_Y = 212;
export const PLAYER_X = 96;
export const FIXED = 1000 / 60;
export const PIT_MAX_W = 64;

export const CFG = {
  gravity: 0.52,
  runSpeedStart: 2.4,
  runSpeedMax: 4.8,
  runAccelPerDist: 0.0003,
  jumpV: 7.2,
  holdGravMul: 0.34,
  holdFramesMax: 18,
  rockJumpMul: 1.18,
  warriorChargeMax: 115,
  warriorHealKills: 5,
  invulnFrames: 48,
  hitstop: 45,
  chestEveryMs: 30000,
  maxLevel: 10,
  rerollCost: 80,
  bulletSpeed: 8,
};

export const CLASSES = {
  warrior: { name: '兽人战士', en: 'Orc Warrior', color: '#55c947', hearts: 7, atk: 'melee', range: 42, cd: 16, dmg: 4, weapon: 'sword', desc: '绿色兽人·近战横扫·大师冲撞' },
  ranger: { name: '游侠', en: 'Ranger', color: '#39c96c', hearts: 5, atk: 'pierce', range: 320, cd: 17, dmg: 3, pierce: 4, weapon: 'bow', desc: '金发射手·稳定清线·多重箭雨' },
  bomber: { name: '地精炸弹客', en: 'Goblin Bomber', color: '#f06a2f', hearts: 5, atk: 'lob', range: 175, cd: 27, dmg: 5, aoe: 52, weapon: 'bomb', desc: '地精爆破·范围清屏·连锁爆炸' },
};

export const CLASS_KEYS = ['warrior', 'ranger', 'bomber'];

export const PAL = {
  sky1: '#12a8ff',
  sky2: '#44d8ff',
  sky3: '#ffe07a',
  ground: '#c76b2b',
  groundTop: '#5ee22f',
  groundGlow: '#fff04a',
  enemy: '#f34f4f',
  rock: '#a89f91',
  pit: '#073b68',
  starFar: '#fff16a',
  starMid: '#ff5ec9',
  starNear: '#ffffff',
  text: '#ffffff',
};

export function createUpgrades(getGame) {
  return [
    { key: 'dmg', name: '攻击力 +25%', col: '#ff4f64', apply: () => getGame().S.dmgMul *= 1.25 },
    { key: 'cd', name: '攻速 +15%', col: '#2ab7ff', apply: () => getGame().S.cdMul *= 0.87 },
    { key: 'range', name: '射程/范围 +15%', col: '#8b5cff', apply: () => getGame().S.rangeMul *= 1.15 },
    { key: 'heart', name: '红心上限 +1', col: '#ff4d6d', apply: () => { const g = getGame(); g.S.maxHearts++; g.player.hearts++; } },
    { key: 'pierce', name: '穿透 +1', col: '#2f82ff', req: () => getGame().CLS.atk === 'pierce', apply: () => getGame().S.pierceBonus++ },
    { key: 'crit', name: '暴击率 +10%', col: '#ffa64d', cap: () => getGame().S.crit >= 0.6, apply: () => getGame().S.crit = Math.min(0.6, getGame().S.crit + 0.1) },
    { key: 'multi', name: '多重弹道 +1', col: '#2f82ff', req: () => ['pierce', 'lob'].includes(getGame().CLS.atk), cap: () => getGame().S.multishot >= 3, apply: () => getGame().S.multishot++ },
    { key: 'vamp', name: '嗜血 · 击杀回心', col: '#ff7a9c', cap: () => getGame().S.lifesteal >= 4, apply: () => getGame().S.lifesteal++ },
    { key: 'boom', name: '连锁爆裂 · 击杀引爆', col: '#ff8b17', cap: () => getGame().S.boomChance >= 0.6, apply: () => getGame().S.boomChance = Math.min(0.6, getGame().S.boomChance + 0.2) },
    { key: 'greed', name: '贪婪 · 连击/金币↑', col: '#ffd54a', cap: () => getGame().S.greed >= 4, apply: () => getGame().S.greed++ },
  ];
}
