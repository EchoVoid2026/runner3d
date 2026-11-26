import { BASE_W, BASE_H, GROUND_Y, PLAYER_X, FIXED, PIT_MAX_W, CFG, CLASSES, CLASS_KEYS, PAL, createUpgrades } from './config.js';
import { SFX, blip, unlockAudio } from './audio.js';
import { lsGet, lsSet } from './storage.js';

(() => {
'use strict';

// ============ canvas ============
const canvas=document.getElementById('c'), ctx=canvas.getContext('2d',{willReadFrequently:true});
const RENDER_SCALE = 4;
canvas.width=BASE_W*RENDER_SCALE; canvas.height=BASE_H*RENDER_SCALE;
function fit(){ const raw=Math.min(window.innerWidth/BASE_W,window.innerHeight/BASE_H);
  const s=raw>=1 ? Math.floor(raw) : Math.max(0.5,raw);
  canvas.style.width=BASE_W*s+'px'; canvas.style.height=BASE_H*s+'px'; }
addEventListener('resize',fit); fit(); ctx.imageSmoothingEnabled=false;

const IMG = {
  bg: Object.assign(new Image(), { src: './assets/stage-bg.png?v=2' }),
};
// 独立精灵：逻辑名 -> assets/sprites/ 下的文件名（不含扩展名）。
// 改图只动文件，代码不用碰；删掉了旧的手写图集坐标表（即"改一次图崩一片"的病根）。
const SPRITE_FILES = {
  heart:'heart', coin:'coin',
  ranger:'ranger', warrior:'warrior', bomber:'bomber',
  walker:'walker', brute:'brute', waver:'waver',
  boom0:'boom_0', boom1:'boom_1', boom2:'boom_2', boom3:'boom_3',
  iconSword:'icon_sword', iconMulti:'icon_multi', iconBomb:'icon_bomb',
  pit:'pit',
  iconCoin:'icon_coin', iconGem:'icon_gem',
};
const SPRITE_VER = 4;
const SImg = {};
for(const k in SPRITE_FILES){
  SImg[k] = Object.assign(new Image(), { src:`./assets/sprites/${SPRITE_FILES[k]}.png?v=${SPRITE_VER}` });
}
// 场景三层：远景背景 + 可平铺地面（坑用 SImg.pit）
IMG.bgFar  = Object.assign(new Image(), { src:`./assets/sprites/bg_far.png?v=${SPRITE_VER}` });
IMG.ground = Object.assign(new Image(), { src:`./assets/sprites/ground.png?v=${SPRITE_VER}` });
const ANIM_FILES = {
  warriorRun: ['warrior_run_0','warrior_run_1','warrior_run_2','warrior_run_3'],
  warriorAttack: ['warrior_attack_0','warrior_attack_1','warrior_attack_2','warrior_attack_3'],
  warriorJump: ['warrior_jump_0','warrior_jump_1','warrior_jump_2','warrior_jump_3'],
  warriorHurt: ['warrior_hurt_0','warrior_hurt_1','warrior_hurt_2'],
  rangerRun: ['ranger_run_0','ranger_run_1','ranger_run_2','ranger_run_3'],
  rangerAttack: ['ranger_attack_0','ranger_attack_1','ranger_attack_2','ranger_attack_3'],
  rangerJump: ['ranger_jump_0','ranger_jump_1','ranger_jump_2','ranger_jump_3'],
  rangerHurt: ['ranger_hurt_0','ranger_hurt_1','ranger_hurt_2'],
  bomberRun: ['bomber_run_0','bomber_run_1','bomber_run_2','bomber_run_3'],
  bomberAttack: ['bomber_attack_0','bomber_attack_1','bomber_attack_2','bomber_attack_3'],
  bomberJump: ['bomber_jump_0','bomber_jump_1','bomber_jump_2','bomber_jump_3'],
  bomberHurt: ['bomber_hurt_0','bomber_hurt_1','bomber_hurt_2'],
};
const ANIM_SPEED = {
  run: {fps: 10, loop: true},
  attack: {fps: 12, loop: false},
  jump: {fps: 8, loop: false},
  hurt: {fps: 8, loop: false},
};
const AImg = {};
for(const k in ANIM_FILES){
  AImg[k] = ANIM_FILES[k].map(name => Object.assign(new Image(), { src:`./assets/sprites/${name}.png?v=${SPRITE_VER}` }));
}
function spr(name,x,y,w,h){
  const im=SImg[name]; if(!im || !im.complete || !im.naturalWidth) return false;
  ctx.drawImage(im,x,y,w,h); return true;
}
function animSpr(name,frame,x,y,w,h){
  const arr=AImg[name]; if(!arr || !arr.length) return false;
  const im=arr[frame%arr.length]; if(!im || !im.complete || !im.naturalWidth) return false;
  ctx.drawImage(im,x,y,w,h); return true;
}
function animName(key,action){ return key + action[0].toUpperCase() + action.slice(1); }
// 水平翻转绘制（敌人朝左，与素材默认朝右相反）
function sprFlip(name,x,y,w,h){
  const im=SImg[name]; if(!im || !im.complete || !im.naturalWidth) return false;
  ctx.save(); ctx.translate(x+w,y); ctx.scale(-1,1); ctx.drawImage(im,0,0,w,h); ctx.restore(); return true;
}
// 命中白闪：按贴图形状描白（不再是盖在身上的白方块）
let _hitCv=null,_hitCx=null;
function sprHitFlash(name,x,y,w,h,alpha){
  const im=SImg[name]; if(!im || !im.complete || !im.naturalWidth) return;
  w=Math.max(1,Math.round(w)); h=Math.max(1,Math.round(h));
  if(!_hitCv){ _hitCv=document.createElement('canvas'); _hitCx=_hitCv.getContext('2d',{willReadFrequently:true}); }
  if(_hitCv.width!==w||_hitCv.height!==h){ _hitCv.width=w; _hitCv.height=h; }
  _hitCx.clearRect(0,0,w,h); _hitCx.imageSmoothingEnabled=false;
  _hitCx.save(); _hitCx.translate(w,0); _hitCx.scale(-1,1); _hitCx.drawImage(im,0,0,w,h); _hitCx.restore();  // 与敌人同向（翻转）
  _hitCx.globalCompositeOperation='source-atop'; _hitCx.fillStyle='#fff'; _hitCx.fillRect(0,0,w,h);
  _hitCx.globalCompositeOperation='source-over';
  ctx.globalAlpha=alpha==null?0.85:alpha; ctx.drawImage(_hitCv,x,y,w,h); ctx.globalAlpha=1;
}

// ============ 状态 ============
let state='select';           // select / play / draft / dead
let player, S, CLS, clsKey;
let obstacles=[], projectiles=[], particles=[], floaters=[], flying=[], frontX=0, lastType=null;
let camX=0, prevCamX=0, prevPlayerY=0, runSpeed=0, dist=0, shake=0, hitstopMs=0, recoverMs=0, combo=0, comboTimer=0;
let flash=null, screenFlash=0, exp=0, level=1, power=0;
let draftCards=[], healTimer=0, deadCooldown=0, pressed=false, best=+(lsGet('pixelrun_best')||0);
let auraPulse=0, playerLead=0;
let coins=[], coinScore=0, gold=0, kills=0, scorePop=0, GOD=false;
let tutT=0, tutJumped=false;
let chestMs=0;
let hoverDraft=-1;
// 渲染插值：上一逻辑帧快照 + 当前帧内进度 alpha（固定节奏更新，视觉平滑输出）
let rCamX=0, rPy=0;
// 平滑帧时长：仅用于渲染侧的时间驱动表现（暂停呼吸、徽章弹跳等），不参与逻辑
let dtSmooth=FIXED, pauseT=0;
let paused=false;
// 合成面包屑：本局获得过的关键强化（去重，按获得顺序）
let crumbKeys=[], crumbT={};
const totalScore=()=>Math.floor(dist/10)+coinScore;
const UPGRADES = createUpgrades(() => ({ S, player, CLS }));
const PX = () => PLAYER_X + playerLead;

function startRun(key){
  clsKey=key; CLS=CLASSES[key];
  S={dmgMul:1,cdMul:1,rangeMul:1,speedMul:1,maxHearts:CLS.hearts,pierceBonus:0,crit:0,
     multishot:0,lifesteal:0,lifestealKills:0,boomChance:0,greed:0,warriorCharge:0,warriorKills:0};
  player={y:GROUND_Y,prevY:GROUND_Y,vy:0,grounded:true,onRock:false,jumpHeld:false,jumpFrames:0,jumpBuffer:0,muzzle:0,swing:0,
          chargeSwing:0,atk:0,atkLen:0,animTick:0,animAction:'run',hearts:CLS.hearts,invuln:0,fireT:0,dead:false,fallen:false};
  obstacles=[];projectiles=[];particles=[];floaters=[];flying=[];
  frontX=340;lastType=null;camX=0;runSpeed=CFG.runSpeedStart;dist=0;
  shake=0;hitstopMs=0;recoverMs=0;combo=0;comboTimer=0;flash=null;screenFlash=0;
  exp=0;level=1;power=0;healTimer=0;auraPulse=0;playerLead=0;chestMs=0;
  coins=[];coinScore=0;gold=0;kills=0;scorePop=0;
  tutT=0;tutJumped=false;
  crumbKeys=[];crumbT={};paused=false;pauseT=0;
  state='play';
}
// 有效数值
const effDmg=()=>CLS.dmg*S.dmgMul;
const effCd =()=>Math.max(4,CLS.cd*S.cdMul);
const effRange=()=>CLS.range*S.rangeMul;
const expNeed=()=>level>=CFG.maxLevel ? 280 : 90+level*28;
function gainExp(v){ if(state!=='play') return false; exp+=v;
  if(exp>=expNeed()){ exp-=expNeed(); level = Math.min(level+1, CFG.maxLevel); recomputePower();
  screenFlash=Math.max(screenFlash,0.25); shake=4;
  floatText(PX()-10,player.y-30,'LEVEL UP!','#ffd54a');
  if(level>=CFG.maxLevel) floatText(PX()-14,player.y-45,'MASTER!','#fff7c2');
  return true; }
  return false;
}
function recomputePower(){
  power = level*8 + (S.dmgMul-1)*50 + (1/S.cdMul-1)*50 + (S.rangeMul-1)*40
        + (S.maxHearts-CLS.hearts)*20 + (S.speedMul-1)*30 + S.pierceBonus*8 + S.crit*40
        + S.multishot*10 + S.lifesteal*12 + S.boomChance*30 + S.greed*8;
}
const FORMS=['新手布衣','初成','精良','大师'];
const FORM_TH=[0,30,80,150];
const FORM_COLORS=['#c8d2dc','#7fe05f','#4fc3ff','#ffd54a'];
function formIdx(){ if(level>=CFG.maxLevel) return FORMS.length-1; let f=0; for(let i=0;i<FORM_TH.length;i++) if(power>=FORM_TH[i]) f=i; return f; }

// 合成面包屑图鉴：图标 + 底色 + 短名（每类最多一个，重复获得不叠加）
const CRUMB_META={
  heart:{icon:'heart',col:'#ff4d6d',name:'血瓶'},
  vamp:{icon:'heart',col:'#ff7a9c',name:'血珠'},
  multi:{icon:'iconMulti',col:'#2f82ff',name:'分裂'},
  boom:{icon:'iconBomb',col:'#ff8b17',name:'炸弹'},
  pierce:{icon:'iconSword',col:'#8b5cff',name:'贯穿'},
  greed:{icon:'iconCoin',col:'#ffd54a',name:'贪婪'},
};
// 面包屑可见时长：到时自动淡出移除（暂停期间冻结，不计时）
const CRUMB_LIFE_MS=9000;
// 当前动作判定：update（推进动画）与 draw（切换动作）共用，保证固定节奏下动画稳定
function animActionNow(){
  if(player.invuln>CFG.invulnFrames-18) return 'hurt';
  if(player.atk>0) return 'attack';
  if(!player.grounded) return 'jump';
  return 'run';
}

// ============ 障碍生成 ============
function maxPitGap(stage){
  const base = runSpeed * 28;
  switch(stage){
    case 1: return base * 0.55;
    case 2: return base * 0.78;
    case 3: return base;
    default: return base;
  }
}
function enemyHP(stage){ return stage===1?1 : stage===2? (1+Math.floor(Math.random()*2)) : (2+Math.floor(Math.random()*2)); }
function makeRock(stage,x){
  const r=Math.random();
  if(stage>=2 && r<(stage===3?0.3:0.18)) return {type:'rock',kind:'pillar',x,w:16,h:32+Math.random()*14};
  if(stage>=2 && r<(stage===3?0.7:0.48)) return {type:'rock',kind:'cracked',x,w:18,h:22+Math.random()*10};
  return {type:'rock',kind:'low',x,w:16,h:12+Math.random()*6};
}
function rockGap(o,stage){
  const base = o.kind==='pillar'?110 : o.kind==='cracked'?86 : (stage>1?70:96);
  return o.w + base + Math.random()*(o.kind==='pillar'?50:34);
}
function minJumpGap(speed){ return speed * 15; }
function spawnAhead(){
  while(frontX < camX + BASE_W + 140){
    const stage = dist<300?1 : dist<2000?2 : 3;
    const warm = dist<160;
    const r=Math.random(); let type;
    if(warm) type = r<0.12?'pit':'rock';
    else if(stage===1) type = r<0.28?'pit':'rock';
    else if(stage===2) type = r<0.30?'pit': r<0.68?'enemy':'rock';
    else type = r<0.24?'pit': r<0.86?'enemy':'rock';

    if(type==='pit'){
      const minW = warm ? 34 : (stage===1?28:30);
      const maxW = Math.min(PIT_MAX_W, Math.max(minW+4, maxPitGap(stage)+6));
      const w = minW + Math.random()*(maxW-minW);
      obstacles.push({type:'pit',x:frontX,w});
      frontX += w + (stage===1?60:stage===2?68:56) + Math.random()*42;
    } else if(type==='rock'){
      const rock=makeRock(stage,frontX);
      obstacles.push(rock);
      if(lastType==='rock') frontX += Math.max(28, minJumpGap(runSpeed) * (stage===1?1.4:1.0));
      frontX += rockGap(rock,stage);
    } else {
      const minGap = minJumpGap(runSpeed) * 0.55;
      if(lastType==='rock') frontX += Math.max(minGap, 56+runSpeed*12);
      const n = stage===3 ? 1+Math.floor(Math.random()*3) : 1+Math.floor(Math.random()*2);
      for(let i=0;i<n;i++){
        const roll=Math.random();
        if(stage>=3 && roll<0.14){
          const bruteHp = 6+Math.floor(Math.random()*4); obstacles.push({type:'enemy',kind:'brute',x:frontX,w:26,h:31,dead:false,hp:bruteHp,maxhp:bruteHp,hop:Math.random()*6,flash:0,vx:0,pace:0.78});
          frontX+=42;
        } else if(stage>=2 && roll<(stage===3?0.44:0.2)){
          obstacles.push({type:'enemy',kind:'waver',x:frontX,w:12,h:10,dead:false,hp:1,maxhp:1,hop:Math.random()*6,flash:0,vx:0.16+Math.random()*0.16,baseY:GROUND_Y-18-Math.random()*8,amp:4+Math.random()*4,wave:0.07+Math.random()*0.03});
          frontX+=30;
        } else {
          const runner = stage>=2 && Math.random() < (stage===3?0.42:0.28);
          if(runner) obstacles.push({type:'enemy',kind:'runner',x:frontX,w:11,h:13,dead:false,hp:1,maxhp:1,hop:Math.random()*6,flash:0,vx:0.75+Math.random()*0.5});
          else { const hp=enemyHP(stage); obstacles.push({type:'enemy',kind:'walker',x:frontX,w:14,h:16,dead:false,hp,maxhp:hp,hop:Math.random()*6,flash:0,vx:0.16+Math.random()*0.22}); }
          frontX+=26;
        }
      }
      frontX += 44+Math.random()*48;
    }
    lastType=type;
  }
}

// ============ 输入 ============
function toBase(e){ const r=canvas.getBoundingClientRect(); return {x:(e.clientX-r.left)/r.width*BASE_W, y:(e.clientY-r.top)/r.height*BASE_H}; }
function doJump(){ const boost=player.onRock?CFG.rockJumpMul:1; player.vy=-CFG.jumpV*boost; player.grounded=false; player.jumpHeld=pressed; player.jumpFrames=0; player.jumpBuffer=0; tutJumped=true; SFX.jump();
  if(player.onRock){ floatText(PX()-2,player.y-24,'BOOST','#ffd54a'); burst(PX()+6,player.y-3,'#ffd54a',7,3); }
  player.onRock=false;
  if(clsKey==='warrior') S.warriorCharge=Math.min(CFG.warriorChargeMax,S.warriorCharge+34);
  for(let i=0;i<5;i++) particles.push({x:PX()+6,y:player.y,vx:(Math.random()-0.5)*2,vy:Math.random()*1.5,life:0.6,color:'#3a3a55',sz:2}); }
function pressDown(){
  unlockAudio();
  if(paused){ paused=false; return; }
  if(state==='play'){ pressed=true; if(player.grounded)doJump(); else player.jumpBuffer=9; }
}
function pressUp(){ pressed=false; if(player) player.jumpHeld=false; }
addEventListener('keydown',e=>{
  if(e.code==='KeyP'||e.code==='Escape'){ if(state==='play'||state==='draft') paused=!paused; return; }
  if(e.code==='Space'){ e.preventDefault(); if(state==='dead'){ if(deadCooldown<=0) state='select'; } else pressDown(); return; }
  if(state==='select'){ const n=+e.key; if(n>=1&&n<=CLASS_KEYS.length) startRun(CLASS_KEYS[n-1]); }
  else if(state==='draft'){ if(paused) return; const n=+e.key; if(n>=1&&n<=3&&draftCards[n-1]) pickCard(n-1); else if(n===4) rerollDraft(); }
  else if(state==='dead'){ if(e.code==='Enter'||e.key==='r') state='select'; }
});
addEventListener('keyup',e=>{ if(e.code==='Space'){ e.preventDefault(); pressUp(); }});
// 失焦 / 切走标签页时自动暂停，防止后台疯狂累积逻辑帧
addEventListener('blur',()=>{ if(state==='play'||state==='draft') paused=true; });
document.addEventListener('visibilitychange',()=>{ if(document.hidden&&(state==='play'||state==='draft')) paused=true; });
canvas.addEventListener('pointerdown',e=>{ e.preventDefault();
  unlockAudio();
  if(paused){ paused=false; return; }
  const p=toBase(e);
  if(state==='select'){ const i=classCardAt(p); if(i>=0) startRun(CLASS_KEYS[i]); }
  else if(state==='draft'){ const i=draftCardAt(p); if(i>=0) pickCard(i); else if(rerollRectHit(p)) rerollDraft(); }
  else if(state==='play'){ pressed=true; if(player.grounded)doJump(); else player.jumpBuffer=9; }
  else if(state==='dead'){ if(deadCooldown<=0) state='select'; }
});
canvas.addEventListener('pointerup',e=>{ e.preventDefault(); pressUp(); });
canvas.addEventListener('pointermove',e=>{ const p=toBase(e); hoverDraft = (state==='draft') ? draftCardAt(p) : -1; });
canvas.addEventListener('pointerleave',()=>{ hoverDraft=-1; });

// ============ 开箱三选一 ============
function openChest(){
  const pool=UPGRADES.filter(u=>!(u.cap&&u.cap()) && (!u.req||u.req()));
  const picks=[]; const bag=pool.slice();
  while(picks.length<3 && bag.length){ const i=Math.floor(Math.random()*bag.length); picks.push(bag.splice(i,1)[0]); }
  while(picks.length<3) picks.push(UPGRADES[0]);
  draftCards=picks; state='draft'; SFX.level();
}
function checkChestTimer(dt){
  if(state!=='play') return;
  chestMs += dt;
  if(chestMs >= CFG.chestEveryMs){
    chestMs -= CFG.chestEveryMs;
    openChest();
    return true;
  }
  return false;
}
function rerollDraft(){
  if(state!=='draft'||gold<CFG.rerollCost) return false;
  gold-=CFG.rerollCost; scorePop=1; screenFlash=Math.max(screenFlash,0.12); shake=3; blip(720,0.08,'square',0.04,980);
  const old=draftCards.map(c=>c.key).join(',');
  for(let tries=0;tries<5;tries++){
    const pool=UPGRADES.filter(u=>!(u.cap&&u.cap()) && (!u.req||u.req()));
    const picks=[], bag=pool.slice();
    while(picks.length<3 && bag.length){ const i=Math.floor(Math.random()*bag.length); picks.push(bag.splice(i,1)[0]); }
    while(picks.length<3) picks.push(UPGRADES[0]);
    draftCards=picks;
    if(draftCards.map(c=>c.key).join(',')!==old) break;
  }
  return true;
}
function pickCard(i){
  const c=draftCards[i]; if(!c)return; c.apply();
  recomputePower(); draftCards=[]; state='play';
  screenFlash=Math.max(screenFlash,0.25); shake=4;
  floatText(PX()-10,player.y-30,'强化获得','#ffd54a');
  // 记录合成面包屑：关键强化首次获得时入列（每类一个）
  const m=CRUMB_META[c.key];
  if(m && !crumbKeys.includes(c.key)){ crumbKeys.push(c.key); crumbT[c.key]=0; }
}
function classCardAt(p){ for(let i=0;i<CLASS_KEYS.length;i++){ const r=classCardRect(i); if(p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h) return i; } return -1; }
function draftCardAt(p){ for(let i=0;i<3;i++){ const r=draftCardRect(i); if(p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h) return i; } return -1; }
function rerollRectHit(p){ const r=rerollRect(); return p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h; }
function classCardRect(i){ const cols=CLASS_KEYS.length,cw=132,ch=72,gapx=10,gapy=10;
  const row=Math.floor(i/cols), inRow=i%cols, rowCount=cols;
  const totalW=rowCount*cw+(rowCount-1)*gapx, x0=(BASE_W-totalW)/2;
  return {x:x0+inRow*(cw+gapx), y:98+row*(ch+gapy), w:cw, h:ch}; }
function draftCardRect(i){ const cw=120,ch=92,gap=12, totalW=3*cw+2*gap, x0=(BASE_W-totalW)/2; return {x:x0+i*(cw+gap), y:90, w:cw, h:ch}; }
function rerollRect(){ return {x:BASE_W/2-54,y:205,w:108,h:22}; }

// ============ 工具 ============
function overPit(wx){ for(const o of obstacles) if(o.type==='pit'&&wx>o.x+3&&wx<o.x+o.w-3) return true; return false; }
function burst(x,y,color,n,spread){ spread=spread||5; for(let i=0;i<n;i++){ const a=Math.random()*Math.PI*2,sp=1.5+Math.random()*spread;
  particles.push({x,y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp-2,life:1,color,sz:2+Math.random()*3}); } }
function floatText(x,y,txt,color){ floaters.push({x,y,txt,life:1,color}); }
function enemyTop(o){
  if(o.kind==='waver') return (o.baseY||GROUND_Y-66)+Math.sin(o.hop)*(o.amp||14)-o.h/2;
  const hop=Math.abs(Math.sin(o.hop))*(o.kind==='runner'?4.5:o.kind==='brute'?1.5:3);
  return GROUND_Y-o.h-hop;
}
function enemyCenterY(o){ return enemyTop(o)+o.h/2; }
function enemyHitY(o){ return enemyTop(o)+o.h; }
function rockTop(o){ return GROUND_Y-o.h; }
function rockSupportAt(pwx,y){
  const left=pwx+2, right=pwx+10;
  for(const o of obstacles){
    if(o.type!=='rock'||o.dead) continue;
    if(Math.abs(y-rockTop(o))<=2 && right>o.x+2 && left<o.x+o.w-2) return o;
  }
  return null;
}

// ============ 攻击系统 ============
function rollDmg(){ let d=effDmg(); if(S.crit&&Math.random()<S.crit) d*=2; return d; }
function hitEnemy(o,dmg,sx,sy){ if(o.dead)return; o.hp-=dmg; o.flash=4;
  if(o.hp<=0){ killEnemy(o); } else { floatText(sx,sy-6,''+Math.round(dmg),'#fff'); burst(sx,sy,'#fff',4,3); } }
function warriorDmg(o,charged){
  let d=rollDmg();
  if(o.kind==='brute') d*=charged?2.1:1.5;
  if(charged && o.kind!=='brute') d=Math.max(d,o.hp);
  return d;
}
function doAttack(){
  player.fireT=effCd();
  const pwx=camX+PX(), gy=player.y-24;
  if(CLS.atk==='melee'){
    const charged=clsKey==='warrior'&&S.warriorCharge>=CFG.warriorChargeMax;
    if(charged){ S.warriorCharge=0; player.chargeSwing=18; shake=Math.max(shake,5); screenFlash=Math.max(screenFlash,0.08); }
    player.swing=charged?18:12; const reach=charged?effRange()*2.7:effRange();
    for(const o of obstacles){
      if(charged && o.type==='rock' && o.x>pwx-4 && o.x<pwx+reach){ o.type='dead'; burst(o.x-camX,GROUND_Y-o.h/2,'#ff8a3d',12,6); shake=Math.max(shake,6); }
      else if(o.type==='enemy'&&!o.dead){ const ex=o.x; if(ex>pwx-6&&ex<pwx+reach&&Math.abs(enemyCenterY(o)-(player.y-8))<(charged?34:26)) hitEnemy(o,warriorDmg(o,charged),ex-camX,enemyTop(o)); }
    }
  } else if(CLS.atk==='aura'){
    auraPulse=1; const rad=effRange();
    for(const o of obstacles){ if(o.type==='enemy'&&!o.dead){ const dx=o.x-pwx, dy=enemyCenterY(o)-(player.y-8); if(dx*dx+dy*dy<rad*rad) hitEnemy(o,rollDmg(),o.x-camX,enemyTop(o)); } }
  } else if(CLS.atk==='lob'){
    const cnt=1+S.multishot;
    for(let m=0;m<cnt;m++){ const spread=(m-(cnt-1)/2)*1.3;
      projectiles.push({wx:pwx+8,y:gy,vx:4.2+spread,vy:-4.2,type:'lob',dmg:rollDmg(),aoe:(CLS.aoe||40)*S.rangeMul}); }
    player.muzzle=3;
  } else { // single / pierce / holy
    const sp = CLS.atk==='single'?CFG.bulletSpeed : CLS.atk==='holy'?7 : 9;
    const pierce = (CLS.atk==='pierce'?(CLS.pierce||1):1)+S.pierceBonus;
    const cnt=1+S.multishot;
    // 箭从弓的位置射出（弓在身前胸高），不再从脚下偏后冒出
    const muzX = CLS.weapon==='bow'?22:14, muzY = CLS.weapon==='bow'?16:24;
    // 穿透箭（游侠）需要足够射程才能打到从画面右缘生成的红色怪物
    const arrowMaxX = CLS.atk==='pierce' ? pwx + Math.max(effRange(), BASE_W + 60) : pwx + effRange();
    for(let m=0;m<cnt;m++){ const off=(m-(cnt-1)/2)*4;
      projectiles.push({wx:pwx+muzX,y:player.y-muzY+off,vx:sp,type:CLS.atk,dmg:rollDmg(),pierce,hit:new Set(),maxX:arrowMaxX}); }
    player.muzzle=3;
  }
  // 统一攻击动画计时器：近战/远程都触发（远程职业靠它，不再只认 swing）
  // 动画完整播放需 4帧/12fps ≈ 0.33s ≈ 20 游戏帧，少于 20 会让攻击动画没播完就被跑动打断
  player.atkLen = 20;
  // 战士(16)/游侠(17)的冷却帧数短于攻击动画(20)：若上次攻击动画仍在播放，绝不重置 atk，
  // 否则 atk 永远归不了零，角色会永远卡在攻击姿态——跑步动画被吞掉，受伤时还在
  // hurt/attack 之间反复重播，看起来就是攻击时角色闪烁抽搐
  if(player.atk <= 0) player.atk = player.atkLen;
}
function explode(wx,y,aoe,dmg){
  burst(wx-camX,y,'#ffb24a',26,7); burst(wx-camX,y,'#fff',12,8); shake=Math.min(12,7+combo*0.4);
  hitstopMs=CFG.hitstop; screenFlash=Math.max(screenFlash,0.22); SFX.boom();
  flash={x:wx-camX,y,life:1};
  for(const o of obstacles){ if(o.type==='enemy'&&!o.dead){ const dx=o.x-wx,dy=enemyCenterY(o)-y; if(dx*dx+dy*dy<aoe*aoe) hitEnemy(o,dmg,o.x-camX,enemyTop(o)); } }
}
let _chainDepth=0;
function chainBlast(wx,wy,dmg,aoe){ aoe=aoe||34; burst(wx-camX,wy,'#ff9a4a',9,5); shake=Math.min(11,shake+2); screenFlash=Math.max(screenFlash,0.12);
  if(_chainDepth===0) SFX.chain();
  if(_chainDepth>6) return; _chainDepth++;
  for(const o of obstacles){ if(o.type==='enemy'&&!o.dead){ const dx=o.x-wx,dy=enemyCenterY(o)-wy; if(dx*dx+dy*dy<aoe*aoe) hitEnemy(o,dmg,o.x-camX,enemyTop(o)); } }
  _chainDepth--;
}

// ============ 击杀 / 受伤 / 死亡 ============
function killEnemy(o){ o.dead=true; const sx=o.x-camX, sy=enemyTop(o);
  for(let i=0;i<3;i++) flying.push({x:sx+Math.random()*8,y:sy+Math.random()*8,vx:1.5+Math.random()*4.5,vy:-2-Math.random()*5,rot:Math.random()*6,vr:(Math.random()-0.5)*0.7,life:1,sz:4+Math.random()*5});
  burst(sx,sy-4,'#fff04a',20,7); burst(sx,sy-4,'#fff',12,8); burst(sx,sy-4,'#ff7d23',10,9);
  combo++; comboTimer=Math.round(100*(1+0.4*S.greed)); shake=Math.min(11,5+combo*0.5); hitstopMs=CFG.hitstop;
  kills++;
  gainExp(14+Math.min(combo,10));
  // 击杀掉落金币：combo 越高单枚越值钱（滚雪球）；贪婪进一步增值
  const val=Math.round((4+Math.min(combo,30))*(1+0.3*S.greed));
  const n=2+Math.floor(Math.random()*2);
  for(let i=0;i<n;i++) coins.push({x:sx+Math.random()*8,y:sy-4+Math.random()*8,val,vx:(Math.random()-0.5)*4,vy:-2-Math.random()*3,t:0});
  flash={x:sx,y:sy+8,life:1}; screenFlash=Math.max(screenFlash,0.16); SFX.kill(combo);
  // 嗜血：累计击杀回心
  if(S.lifesteal){ S.lifestealKills++; const thr=Math.max(4,14-3*S.lifesteal);
    if(S.lifestealKills>=thr){ S.lifestealKills=0; if(player.hearts<S.maxHearts){ player.hearts++; SFX.heal(); floatText(PX()-4,player.y-28,'+1','#7fffa0'); } } }
  if(clsKey==='warrior'){ S.warriorKills++;
    if(S.warriorKills>=CFG.warriorHealKills){ S.warriorKills=0; if(player.hearts<S.maxHearts){ player.hearts++; SFX.heal(); floatText(PX()-4,player.y-28,'+1','#7fffa0'); } }
  }
  // 连锁爆裂：击杀有概率在尸体处引爆，殃及周围（脆敌 → 连锁清屏）
  if(S.boomChance>0 && Math.random()<S.boomChance) chainBlast(o.x,enemyCenterY(o),effDmg());
}
function hurt(){
  if(GOD) return;
  if(player.invuln>0) return;
  player.hearts--; player.invuln=CFG.invulnFrames; shake=6; SFX.hurt(); burst(PX(),player.y-8,'#ff4f64',10);
  if(player.hearts<=0) die(false);
}
function fallInPit(){
  if(!GOD){ player.hearts--; SFX.hurt(); shake=8; burst(PX(),GROUND_Y-8,'#31c7ff',14); floatText(PX()-4,GROUND_Y-26,'-1','#ff4f64');
    if(player.hearts<=0){ die(true); return; } }
  const pwx=camX+PX(); let endX=pwx;
  for(const o of obstacles){ if(o.type==='pit'&&pwx>o.x&&pwx<o.x+o.w){ endX=o.x+o.w; break; } }
  camX+=(endX-pwx)+4; player.y=GROUND_Y; player.vy=0; player.grounded=true; player.onRock=false; player.jumpHeld=false; player.jumpBuffer=0;
  player.invuln=CFG.invulnFrames; recoverMs=300;
}
function die(fell){ if(state!=='play') return; state='dead'; player.dead=true; player.fallen=fell; deadCooldown=30; shake=9; SFX.die();
  const sc=totalScore(); if(sc>best){ best=sc; lsSet('pixelrun_best',best); } }

// ============ 更新 ============
function update(dt){
  if(state!=='play'){ decay(); if(state==='dead'&&deadCooldown>0)deadCooldown--; return; }

  // 动作动画推进：固定节奏下驱动，渲染侧只读不再推进（保证暂停/掉帧时动画稳定）
  const aN=animActionNow();
  if(aN!==player.animAction){ player.animAction=aN; player.animTick=0; }
  else if(player.animTick<1e6) player.animTick += ANIM_SPEED[aN].fps/60;

  checkChestTimer(dt);

  tutT++;
  // 合成面包屑计时：update 暂停时（开箱/死亡/PAUSE）自动冻结
  for(let i=crumbKeys.length-1;i>=0;i--){ const k=crumbKeys[i]; crumbT[k]=(crumbT[k]||0)+dt; if(crumbT[k]>CRUMB_LIFE_MS) crumbKeys.splice(i,1); }
  runSpeed=Math.min(CFG.runSpeedMax, (CFG.runSpeedStart+dist*CFG.runAccelPerDist))*S.speedMul;
  camX+=runSpeed; dist+=runSpeed;
  playerLead=Math.min(54, playerLead + runSpeed*0.055);
  gainExp(runSpeed*0.045);

  const pwx=camX+PX();
  player.prevY=player.y;
  if(player.onRock && !rockSupportAt(pwx,player.y)){ player.grounded=false; player.onRock=false; }
  // 纵向物理（可变跳 + 落地缓冲消费）
  if(!player.grounded){
    player.jumpFrames++;
    if(player.jumpHeld&&player.vy<0&&player.jumpFrames<CFG.holdFramesMax) player.vy+=CFG.gravity*CFG.holdGravMul; else player.vy+=CFG.gravity;
    player.y+=player.vy;
    if(player.y>=GROUND_Y&&!overPit(pwx)){ player.y=GROUND_Y; player.vy=0; player.grounded=true; player.onRock=false; player.jumpHeld=false; if(player.jumpBuffer>0)doJump(); }
  } else if(!player.onRock&&overPit(pwx)){ player.grounded=false; }
  if(player.jumpBuffer>0) player.jumpBuffer--;

  if(player.y>GROUND_Y+18 && overPit(pwx)){ fallInPit(); return; }
  if(player.y>BASE_H+30){ fallInPit(); return; }
  if(player.invuln>0) player.invuln--;
  if(player.muzzle>0) player.muzzle--;
  if(player.swing>0) player.swing--;
  if(player.chargeSwing>0) player.chargeSwing--;
  if(player.atk>0) player.atk--;
  if(auraPulse>0) auraPulse-=0.08;
  if(clsKey==='warrior' && !player.grounded) S.warriorCharge=Math.min(CFG.warriorChargeMax,S.warriorCharge+0.18);

  // 攻击
  player.fireT--; if(player.fireT<=0) doAttack();

  // 弹道
  for(const p of projectiles){
    if(p.type==='lob'){ p.vx*=1; p.vy+=0.3; p.wx+=p.vx; p.y+=p.vy;
      if(p.y>=GROUND_Y-2){ explode(p.wx,GROUND_Y-6,p.aoe,p.dmg); p.dead=true; continue; } }
    else p.wx+=p.vx;
  }
  spawnAhead();

  // 敌人主动逼近玩家；波浪怪飞行不受坑影响，大怪会跟随镜头向右推进但逐渐被玩家追上
  for(const o of obstacles){ if(o.type==='enemy'&&!o.dead){
    if(o.kind==='waver') o.x-=o.vx||0;
    else if(o.kind==='brute'){ const nx=o.x+runSpeed*(o.pace||0.72); if(!overPit(nx) && !overPit(nx+o.w)) o.x=nx; }
    else if(o.vx){ const nx=o.x-o.vx; if(!overPit(nx) && !overPit(nx+o.w)) o.x=nx; }
  } }

  // 弹道 vs 石头/敌人
  for(const p of projectiles){
    if(p.dead)continue;
    for(const o of obstacles){
      if(o.dead)continue;
      if(o.type==='rock'){
        if(p.type==='lob') continue; // 炸弹越过/落地再炸
        if(p.wx>o.x&&p.wx<o.x+o.w&&p.y>GROUND_Y-o.h&&p.y<GROUND_Y){
          p.dead=true;
          if(o.kind==='cracked'){ o.type='dead'; burst(o.x-camX,GROUND_Y-o.h/2,'#d6d0c4',10,4); shake=Math.max(shake,2); }
          else particles.push({x:p.wx-camX,y:p.y,vx:-1-Math.random()*2,vy:(Math.random()-0.5)*2,life:0.5,color:'#cdb',sz:2});
          break;
        }
      } else if(o.type==='enemy'&&!o.dead){
        if(Math.abs(p.wx-(o.x+o.w/2))<Math.max(10,o.w/2+4) && Math.abs(p.y-enemyCenterY(o))<Math.max(14,o.h/2+4)){
          if(p.type==='lob'){ explode(p.wx,p.y,p.aoe,p.dmg); p.dead=true; break; }
          if(p.hit&&p.hit.has(o)) continue;
          hitEnemy(o,p.dmg,o.x-camX,enemyTop(o));
          if(p.hit){ p.hit.add(o); if(p.hit.size>=p.pierce) p.dead=true; } else p.dead=true;
          if(p.dead) break;
        }
      }
    }
  }
  projectiles=projectiles.filter(p=>!p.dead && p.wx-camX<BASE_W+40 && (p.type==='lob'||p.wx<=(p.maxX||1e9)));

  // 碰撞：石头 / 敌人（含战士冲撞）
  const ramming = (clsKey==='warrior' && formIdx()>=2);
  for(const o of obstacles){
    const sx=o.x-camX;
    if(o.type==='rock'){
      const top=rockTop(o);
      if(rectHit(PX(),player.y-16,12,16,sx,top,o.w,o.h)){
        const footLeft=PX()+2, footRight=PX()+10;
        const fromAbove=player.vy>=0 && player.prevY<=top+3 && player.y>=top && footRight>sx+2 && footLeft<sx+o.w-2;
        if(fromAbove){
          player.y=top; player.vy=0; player.grounded=true; player.onRock=true; player.jumpHeld=false;
          if(player.jumpBuffer>0) doJump();
        } else if(ramming){ o.type='dead'; burst(sx,top+o.h/2,'#ff8a3d',12,6); shake=6; }
        else {
          const canHit=player.invuln<=0&&!GOD;
          if(canHit){
            hurt(); hitstopMs=Math.max(hitstopMs,70); screenFlash=Math.max(screenFlash,0.18); shake=Math.max(shake,8);
            burst(PX()+10,player.y-10,'#fff',7,4); burst(sx,top+o.h/2,'#d6d0c4',10,5);
            if(o.kind==='cracked'){ o.type='dead'; burst(sx,top+o.h/2,'#d6d0c4',12,5); }
          }
        }
      }
    } else if(o.type==='enemy'&&!o.dead){
      const etop=enemyTop(o);
      if(rectHit(PX(),player.y-16,12,16,sx,etop,o.w,o.h)){
        // 踩踏：从上方踩中地面敌人 → 弹跳杀敌不掉心（跳跃从此有攻击性）
        const stomp = o.kind!=='waver' && o.hp<=2 && player.vy>=0 && player.prevY<=etop+3 && player.y>=etop && PX()+2>sx && PX()+10<sx+o.w;
        if(stomp){
          killEnemy(o);
          player.y=etop; player.vy=-CFG.jumpV*0.95; player.grounded=false; player.jumpHeld=false;
          floatText(sx,etop-10,'BOUNCE!','#7fffa0');
          burst(PX()+6,player.y-2,'#fff04a',9,4);
          shake=Math.max(shake,4);
        }
        else if(o.kind==='waver'){ killEnemy(o); }                    // 飞怪：撞到只是被弹爆，不掉心（降伤）
        else if(ramming){ killEnemy(o); } else { killEnemy(o); hurt(); } // 撞上去：敌人被撞碎，非冲撞则同时掉心
      }
    }
    if(o.type==='enemy'){ o.hop+=(o.kind==='runner'?0.42:o.kind==='waver'?(o.wave||0.08):o.kind==='brute'?0.12:0.2); if(o.flash>0)o.flash--; }
  }
  obstacles=obstacles.filter(o=> o.x-camX>-60 && o.type!=='dead');

  if(comboTimer>0){ comboTimer--; if(comboTimer===0)combo=0; }
  decay();
}
const COIN_TX=BASE_W-46, COIN_TY=16;
function decay(){
  for(const p of particles){ p.x+=p.vx; p.y+=p.vy; p.vy+=0.18; p.life-=0.025; }
  particles=particles.filter(p=>p.life>0);
  for(const f of floaters){ f.y-=0.8; f.life-=0.022; }
  floaters=floaters.filter(f=>f.life>0);
  // 金币吸附：先弹射后加速飞向计分器，到达即入账
  for(const c of coins){ c.t++;
    if(c.t<7){ c.x+=c.vx; c.y+=c.vy; c.vy+=0.3; }
    else { const dx=COIN_TX-c.x, dy=COIN_TY-c.y, d=Math.hypot(dx,dy)||1;
      if(d<7){ c.got=true; coinScore+=c.val; gold+=c.val; scorePop=1; blip(880+Math.min(c.val,40)*8,0.05,'square',0.03,1200); }
      else { const sp=Math.min(d,5+c.t*0.5); c.x+=dx/d*sp; c.y+=dy/d*sp; } } }
  coins=coins.filter(c=>!c.got);
  if(scorePop>0) scorePop-=0.08;
  if(shake>0)shake*=0.86;
}
function rectHit(ax,ay,aw,ah,bx,by,bw,bh){ return ax<bx+bw&&ax+aw>bx&&ay<by+bh&&ay+ah>by; }

function seedImpactDemo(){
  level=5; exp=128; combo=18; comboTimer=240; kills=Math.max(kills,18); gold=Math.max(gold,612); coinScore=Math.max(coinScore,1200); tutJumped=true;
  screenFlash=0.12; shake=4; flash={x:326,y:GROUND_Y-24,life:1};
  obstacles=[
    {type:'pit',x:camX+196,w:46},
    {type:'rock',kind:'pillar',x:camX+150,w:18,h:34},
    {type:'enemy',kind:'walker',x:camX+286,w:14,h:16,dead:false,hp:1,maxhp:1,hop:0,flash:2,vx:0.2},
    {type:'enemy',kind:'runner',x:camX+330,w:11,h:13,dead:false,hp:1,maxhp:1,hop:1,flash:0,vx:0.8},
    {type:'enemy',kind:'brute',x:camX+382,w:26,h:31,dead:false,hp:5,maxhp:8,hop:0,flash:0,vx:0,pace:0.72},
  ];
  projectiles=[
    {wx:camX+164,y:GROUND_Y-42,vx:8,type:'pierce',dmg:3,pierce:4,hit:new Set(),maxX:camX+420},
    {wx:camX+214,y:GROUND_Y-48,vx:8,type:'pierce',dmg:3,pierce:4,hit:new Set(),maxX:camX+420},
  ];
  if(clsKey==='warrior'){ player.swing=12; player.chargeSwing=18; projectiles=[]; }
  for(let i=0;i<34;i++) particles.push({x:318+Math.random()*42,y:GROUND_Y-48+Math.random()*34,vx:(Math.random()-0.25)*6,vy:-4+Math.random()*7,life:0.9,color:i%3?'#ff8b17':'#fff04a',sz:2+Math.random()*4});
  for(let i=0;i<8;i++) coins.push({x:306+Math.random()*64,y:GROUND_Y-52+Math.random()*24,val:22,vx:(Math.random()-0.5)*4,vy:-3-Math.random()*2,t:0});
  floatText(326,GROUND_Y-55,'150!','#fff04a');
  floatText(282,GROUND_Y-65,'90!','#ffffff');
}
function cardLabel(c){
  return ({
    dmg:'攻击力 +25%', cd:'攻速 +15%', range:'范围 +15%', heart:'红心上限 +1',
    pierce:'穿透 +1', crit:'暴击率 +10%', multi:'多重弹道', vamp:'嗜血回心',
    boom:'连锁爆裂', greed:'贪婪金币'
  })[c.key] || c.name;
}

function drawPixelText(txt,x,y,size,fill='#fff',shadow='#102045',align='left'){
  ctx.save();
  ctx.textAlign=align; ctx.font='bold '+size+'px monospace';
  // 1px 紧描边代替 2px 投影——避免缩放后出现"重影/双重"
  ctx.fillStyle=shadow;
  ctx.fillText(txt,x-1,y); ctx.fillText(txt,x+1,y); ctx.fillText(txt,x,y-1); ctx.fillText(txt,x,y+1);
  ctx.fillStyle=fill;
  ctx.fillText(txt,x,y);
  ctx.restore();
}
function drawCloud(x,y,s){
  ctx.fillStyle='rgba(255,255,255,0.95)';
  ctx.fillRect(x,y+8,34*s,9*s); ctx.fillRect(x+7*s,y+2*s,14*s,15*s); ctx.fillRect(x+20*s,y+5*s,18*s,12*s);
  ctx.fillStyle='rgba(210,242,255,0.9)';
  ctx.fillRect(x+4*s,y+15*s,32*s,3*s); ctx.fillRect(x+25*s,y+10*s,10*s,4*s);
}
function drawBackdrops(cx){
  if(IMG.bgFar.complete && IMG.bgFar.naturalWidth){
    const iw=IMG.bgFar.width, ih=IMG.bgFar.height;
    const drift = -(((cx*0.25) % BASE_W) + BASE_W) % BASE_W;
    ctx.drawImage(IMG.bgFar,0,0,iw,ih,drift,0,BASE_W,BASE_H);
    ctx.drawImage(IMG.bgFar,0,0,iw,ih,drift+BASE_W,0,BASE_W,BASE_H);
    return;
  }
  ctx.fillStyle='rgba(255,255,255,0.5)';
  for(let i=0;i<16;i++){
    const sx=((i*83-cx*0.1)%BASE_W+BASE_W)%BASE_W;
    ctx.fillRect(sx,(i*37)%108+18,2,2);
    if(i%3===0){ ctx.fillStyle=i%2?'#ff5ec9':'#fff04a'; ctx.fillRect(sx+9,(i*31)%92+24,3,3); ctx.fillStyle='rgba(255,255,255,0.5)'; }
  }
  for(let i=0;i<4;i++) drawCloud(((i*142-cx*0.18)%620+620)%620-70, 30+(i%2)*32, i%2?0.9:1.2);
  ctx.fillStyle='#72d477';
  for(let i=0;i<6;i++){ const x=((i*96-cx*0.26)%610+610)%610-80, h=26+(i%3)*10; ctx.fillRect(x,GROUND_Y-58-h,70,h); ctx.fillStyle='#94e680'; ctx.fillRect(x+10,GROUND_Y-64-h,46,8); ctx.fillStyle='#72d477'; }
  ctx.fillStyle='#e9d7b3';
  for(let i=0;i<3;i++){ const x=((i*190-cx*0.34)%710+710)%710-110; ctx.fillRect(x,GROUND_Y-96,12,68); ctx.fillRect(x+8,GROUND_Y-104,42,8); ctx.fillRect(x+42,GROUND_Y-96,12,68); }
  ctx.fillStyle='#4dbb63';
  for(let i=0;i<8;i++){ const x=((i*88-cx*0.48)%570+570)%570-70; ctx.fillRect(x,GROUND_Y-38,48,22); ctx.fillStyle='#2fa34f'; ctx.fillRect(x+22,GROUND_Y-45,34,29); ctx.fillStyle='#4dbb63'; }
}
function drawGroundBlock(x,w){
  if(IMG.ground.complete && IMG.ground.naturalWidth){
    const iw=IMG.ground.width, ih=IMG.ground.height;
    const bandH = BASE_H-GROUND_Y;              // 地面带高度
    const tileW = 120;                          // 每块地砖屏幕宽（全速随 camX 滚动）
    const off = -(((camX) % tileW) + tileW) % tileW;
    for(let sx=off-tileW; sx<BASE_W+tileW; sx+=tileW){
      const wi = Math.round((camX+sx)/tileW);      // 世界格序号（滚动时稳定，避免闪烁）
      const rx = Math.round(sx);
      if(wi&1){ ctx.save(); ctx.translate(rx+tileW,GROUND_Y); ctx.scale(-1,1); ctx.drawImage(IMG.ground,0,0,iw,ih,0,0,tileW,bandH); ctx.restore(); }
      else ctx.drawImage(IMG.ground,0,0,iw,ih,rx,GROUND_Y,tileW,bandH);
    }
    return;
  }
  ctx.fillStyle=PAL.groundTop; ctx.fillRect(x,GROUND_Y-8,w,8);
  ctx.fillStyle='#2daa2f'; ctx.fillRect(x,GROUND_Y-2,w,3);
  ctx.fillStyle=PAL.ground; ctx.fillRect(x,GROUND_Y,w,BASE_H-GROUND_Y);
  ctx.fillStyle='#9e4f25';
  for(let i=(Math.floor(x/12)*12);i<x+w;i+=12) ctx.fillRect(i,GROUND_Y+8+((i/12)&1)*8,8,7);
  ctx.fillStyle='#f09a3d';
  for(let i=(Math.floor(x/18)*18);i<x+w;i+=18) ctx.fillRect(i+5,GROUND_Y+24+((i/18)&1)*13,5,5);
  ctx.fillStyle='#80ff3b';
  for(let i=(Math.floor(x/14)*14);i<x+w;i+=14) ctx.fillRect(i,GROUND_Y-11,8,3);
}
function drawPit(o){
  const x=o.x-camX, w=o.w;
  // 用重画的"草地缺口+瀑布"坑图覆盖地面：稍宽，使瀑布缺口≈坑宽，两侧草唇盖住相邻地面
  const dw=w*1.7, dx=x+w/2-dw/2;
  if(spr('pit',dx,GROUND_Y,dw,BASE_H-GROUND_Y)) return;  // 顶边=草地表面=GROUND_Y
  // 兜底：暗色凹陷（不再用蓝色方块）
  ctx.fillStyle='#3a2a1a'; ctx.fillRect(x,GROUND_Y-2,w,BASE_H-GROUND_Y+2);
  ctx.fillStyle='#1d1206'; ctx.fillRect(x+3,GROUND_Y+3,Math.max(0,w-6),BASE_H-GROUND_Y-3);
}
function drawRock(o){
  const x=o.x-camX, y=GROUND_Y-o.h, isP=o.kind==='pillar', isC=o.kind==='cracked';
  if(isP){
    ctx.fillStyle='#172f47'; ctx.fillRect(x-3,y-3,o.w+6,o.h+6);
    ctx.fillStyle='#d9d1c2'; ctx.fillRect(x,y,o.w,o.h);
    ctx.fillStyle='#f7f1dc'; ctx.fillRect(x-2,y-5,o.w+4,7);
    ctx.fillStyle='#9fa8ad'; ctx.fillRect(x+3,y+6,o.w-6,o.h-9);
    ctx.fillStyle='#6d7a82'; ctx.fillRect(x+5,y+14,o.w-10,3); ctx.fillRect(x+3,y+25,o.w-6,3);
    ctx.fillStyle='#ffe16a'; ctx.fillRect(x-26,GROUND_Y-4,5,2); ctx.fillRect(x-15,GROUND_Y-4,5,2);
    return;
  }
  const pts=[
    [x+2,y+o.h],[x-2,y+Math.max(4,o.h*0.42)],[x+5,y+5],[x+Math.floor(o.w*0.44),y],
    [x+o.w-3,y+4],[x+o.w+2,y+Math.floor(o.h*0.5)],[x+o.w-1,y+o.h]
  ];
  polyPath(pts,'#10243a');
  const fill=isC?'#b9aa9b':'#8f978f';
  const hi=isC?'#eee1cf':'#cfd7d0';
  const shade=isC?'#76685d':'#5e6964';
  polyPath(pts.map(([px,py])=>[px+(px<x+o.w/2?2:-2),py+2]),fill);
  ctx.fillStyle=hi; ctx.fillRect(x+4,y+5,Math.max(5,o.w-8),3);
  ctx.fillStyle=shade; ctx.fillRect(x+5,y+Math.floor(o.h*0.55),Math.max(5,o.w-9),3);
  ctx.fillStyle='#6bcf4c'; ctx.fillRect(x+o.w-6,y+3,5,4);
  if(isC){ ctx.fillStyle='#4f463f'; ctx.fillRect(x+6,y+7,2,8); ctx.fillRect(x+8,y+14,6,2); ctx.fillRect(x+12,y+16,2,7); }
}
function polyPath(points, fill){
  ctx.beginPath(); ctx.moveTo(points[0][0],points[0][1]);
  for(let i=1;i<points.length;i++) ctx.lineTo(points[i][0],points[i][1]);
  ctx.closePath(); ctx.fillStyle=fill; ctx.fill();
}
function drawArrowProjectile(p,x){
  ctx.save();
  const y=p.y;
  ctx.globalAlpha=0.42;
  ctx.fillStyle='#fff7b5'; ctx.fillRect(x-30,y+1,30,3);
  ctx.fillStyle='#ffcf4a'; ctx.fillRect(x-21,y-2,18,2);
  ctx.globalAlpha=1;
  ctx.fillStyle='#08203a'; ctx.fillRect(x-9,y-3,24,7);
  ctx.fillStyle='#fff6a0'; ctx.fillRect(x-7,y-1,15,3);
  ctx.fillStyle='#38d85b';
  ctx.beginPath(); ctx.moveTo(x+15,y); ctx.lineTo(x+27,y+3); ctx.lineTo(x+15,y+7); ctx.closePath(); ctx.fill();
  ctx.fillStyle='#ffffff'; ctx.fillRect(x+9,y-2,5,4);
  ctx.restore();
}
function drawBombProjectile(x,y){
  ctx.save();
  ctx.globalAlpha=0.35; ctx.fillStyle='#ffae21'; ctx.fillRect(x-9,y-9,18,18); ctx.globalAlpha=1;
  ctx.fillStyle='#07101f'; ctx.fillRect(x-6,y-6,12,12);
  ctx.fillStyle='#2a3035'; ctx.fillRect(x-4,y-4,8,8);
  ctx.fillStyle='#fff04a'; ctx.fillRect(x+3,y-11,3,7);
  ctx.fillStyle='#ff5a6e'; ctx.fillRect(x-2,y-2,4,4);
  ctx.restore();
}
function drawClassSprite(key,x,y,scale=1,isPlayer=false){
  const name = key==='warrior'?'warrior':key==='bomber'?'bomber':'ranger';
  const top=y-64*scale, w=88*scale, h=64*scale;
  // 仅真玩家在战斗中播放动画；HUD/选职业头像保持静态立绘
  if(isPlayer && state==='play' && player){
    const action = animActionNow(); // 与 update() 同一判定，动作切换/推进都在固定节奏里完成
    if(action !== player.animAction) { player.animAction = action; player.animTick = 0; }
    const speed = ANIM_SPEED[action];
    const frames = ANIM_FILES[animName(key,action)] || [];
    if(frames.length){
      // 帧计算由 update() 推进的 animTick 决定，渲染侧只读；非循环动画钳制末帧保持收势
      const maxFrames = speed.loop ? frames.length : Math.min(frames.length, Math.ceil(speed.fps * 0.5));
      const frame = speed.loop
        ? Math.floor(player.animTick) % maxFrames
        : Math.min(maxFrames - 1, Math.floor(player.animTick));
      if(!speed.loop && player.animTick >= maxFrames) player.animTick = maxFrames;
      if(animSpr(animName(key,action), frame, x, top, w, h)) return;
    }
  }
  if(spr(name,x,top,w,h)) return;
  const px=(n)=>Math.round(n*scale), ox=x, baseY=y;
  if(key==='warrior'){
    ctx.fillStyle='#2f7e2b'; ctx.fillRect(ox+px(2),baseY-px(22),px(18),px(17));
    ctx.fillStyle='#63d84f'; ctx.fillRect(ox+px(3),baseY-px(31),px(17),px(11));
    ctx.fillStyle='#1d5c24'; ctx.fillRect(ox-px(1),baseY-px(26),px(5),px(12)); ctx.fillRect(ox+px(18),baseY-px(26),px(6),px(12));
    ctx.fillStyle='#fff0c0'; ctx.fillRect(ox+px(5),baseY-px(25),px(3),px(3)); ctx.fillRect(ox+px(14),baseY-px(25),px(3),px(3));
    ctx.fillStyle='#7b3f18'; ctx.fillRect(ox+px(5),baseY-px(15),px(12),px(6));
    ctx.fillStyle='#e9f3ff'; ctx.fillRect(ox+px(18),baseY-px(20),px(16),px(5)); ctx.fillStyle='#9aa6b8'; ctx.fillRect(ox+px(29),baseY-px(22),px(4),px(9));
  } else if(key==='bomber'){
    ctx.fillStyle='#38b344'; ctx.fillRect(ox+px(5),baseY-px(25),px(14),px(13));
    ctx.fillStyle='#f09a29'; ctx.fillRect(ox+px(2),baseY-px(16),px(20),px(12));
    ctx.fillStyle='#24461d'; ctx.fillRect(ox+px(0),baseY-px(26),px(5),px(5)); ctx.fillRect(ox+px(18),baseY-px(26),px(5),px(5));
    ctx.fillStyle='#fff'; ctx.fillRect(ox+px(8),baseY-px(21),px(2),px(2)); ctx.fillRect(ox+px(14),baseY-px(21),px(2),px(2));
    ctx.fillStyle='#222'; ctx.fillRect(ox+px(24),baseY-px(19),px(11),px(11));
    ctx.fillStyle='#ffeb54'; ctx.fillRect(ox+px(32),baseY-px(24),px(3),px(7));
  } else {
    ctx.fillStyle='#f4b22c'; ctx.fillRect(ox+px(4),baseY-px(31),px(18),px(9));
    ctx.fillStyle='#ffd7a5'; ctx.fillRect(ox+px(6),baseY-px(27),px(13),px(10));
    ctx.fillStyle='#38c76a'; ctx.fillRect(ox+px(4),baseY-px(18),px(17),px(13));
    ctx.fillStyle='#7b4a1b'; ctx.fillRect(ox+px(0),baseY-px(13),px(7),px(7));
    ctx.fillStyle='#f7d35a'; ctx.fillRect(ox+px(20),baseY-px(21),px(4),px(19));
    ctx.fillStyle='#2f7cff'; ctx.fillRect(ox+px(24),baseY-px(17),px(3),px(12));
  }
}

// ============ 渲染 ============
function draw(){
  ctx.setTransform(RENDER_SCALE,0,0,RENDER_SCALE,0,0);
  ctx.imageSmoothingEnabled=false;
  const g=ctx.createLinearGradient(0,0,0,BASE_H); g.addColorStop(0,PAL.sky1); g.addColorStop(0.55,PAL.sky2); g.addColorStop(1,PAL.sky3);
  ctx.fillStyle=g; ctx.fillRect(0,0,BASE_W,BASE_H);
  const cx = (typeof camX==='number')?camX:0;
  drawBackdrops(cx);

  if(state==='select'){ drawSelect(); return; }

  // 连杀边缘泛光：欢乐街机感，越连越亮越烈（金→琥珀→洋红）
  if(combo>=3){ const t=Math.min(1,(combo-3)/14), a=0.05+t*0.16; ctx.save(); ctx.globalAlpha=a;
    const edge = combo>=12?'#ff8b17' : combo>=7?'#ffae00' : '#ffd24a';
    const gg=ctx.createRadialGradient(BASE_W/2,BASE_H/2,BASE_H*0.42,BASE_W/2,BASE_H/2,BASE_H*0.98);
    gg.addColorStop(0,'rgba(0,0,0,0)'); gg.addColorStop(1,edge); ctx.fillStyle=gg; ctx.fillRect(0,0,BASE_W,BASE_H); ctx.restore(); }

  const sx=(Math.random()-0.5)*shake, sy=(Math.random()-0.5)*shake; ctx.save(); ctx.translate(sx|0,sy|0);

  // 草地断面 + 坑
  drawGroundBlock(-10,BASE_W+20);
  for(const o of obstacles){ if(o.type==='pit') drawPit(o); }

  // 障碍
  for(const o of obstacles){ const x=o.x-camX;
    if(o.type==='rock'){
      drawRock(o);
    }
    else if(o.type==='enemy'&&!o.dead){ const isR=o.kind==='runner', isW=o.kind==='waver', isB=o.kind==='brute'; const ey=enemyTop(o);
      const sn=isB?'brute':isW?'waver':'walker';
      const ew=isB?60:isW?42:42, eh=isB?60:isW?42:42;
      if(sprFlip(sn,x+o.w/2-ew/2,ey+o.h-eh+4,ew,eh)){
        if(o.flash>0){ sprHitFlash(sn, x+o.w/2-ew/2, ey+o.h-eh+4, ew, eh, 0.8); }
        if(o.maxhp>1){ ctx.fillStyle='#163550'; ctx.fillRect(x,ey-5,o.w,3); ctx.fillStyle=isB?'#fff04a':'#69ff55'; ctx.fillRect(x,ey-5,o.w*o.hp/o.maxhp,3); }
        continue;
      }
      ctx.fillStyle=o.flash>0?'#fff':(isB?'#67bd31':isW?'#2fd6ff':isR?'#ff7d23':PAL.enemy);
      if(isW){
        ctx.fillRect(x,ey+2,o.w,o.h-2);
        ctx.fillStyle=o.flash>0?'#fff':'#e6ffff'; ctx.fillRect(x-4,ey+4,4,3); ctx.fillRect(x+o.w,ey+4,4,3);
        ctx.fillStyle='#fff'; ctx.fillRect(x+3,ey+4,2,2); ctx.fillRect(x+7,ey+4,2,2);
      } else {
        ctx.fillRect(x,ey,o.w,o.h);
        if(isB){ ctx.fillStyle=o.flash>0?'#fff':'#2f7e2b'; ctx.fillRect(x+3,ey+3,o.w-6,4); ctx.fillRect(x-3,ey+10,3,12); ctx.fillRect(x+o.w,ey+10,3,12); }
        if(isR){ ctx.fillStyle=o.flash>0?'#fff':'#ffb02e'; ctx.fillRect(x-3,ey+Math.floor(o.h*0.45),3,4); } // 前冲尖角
        ctx.fillStyle='#fff'; const ex=isR?x+2:isB?x+6:x+3; ctx.fillRect(ex,ey+4,3,3); ctx.fillRect(ex+5,ey+4,3,3);
        if(isR||isB){ ctx.fillStyle='#183a10'; ctx.fillRect(ex,ey+3,3,1); ctx.fillRect(ex+5,ey+3,3,1); } // 怒眉
      }
      if(o.maxhp>1){ ctx.fillStyle='#163550'; ctx.fillRect(x,ey-5,o.w,3); ctx.fillStyle=isB?'#fff04a':'#69ff55'; ctx.fillRect(x,ey-5,o.w*o.hp/o.maxhp,3); } } }

  // 击飞碎块
  for(const f of flying){ f.x+=f.vx; f.y+=f.vy; f.vy+=0.32; f.rot+=f.vr; f.life-=0.035;
    ctx.save(); ctx.translate(f.x,f.y); ctx.rotate(f.rot); ctx.globalAlpha=Math.max(0,f.life); ctx.fillStyle=f.life>0.6?'#ff7d23':PAL.enemy; ctx.fillRect(-f.sz/2,-f.sz/2,f.sz,f.sz); ctx.restore(); }
  flying=flying.filter(f=>f.life>0); ctx.globalAlpha=1;

  // 弹道
  for(const p of projectiles){ const x=p.wx-camX;
    if(p.type==='lob') drawBombProjectile(x,p.y);
    else if(p.type==='pierce'||p.type==='single') drawArrowProjectile(p,x);
    else if(p.type==='holy'){ ctx.globalAlpha=0.42; ctx.fillStyle='#fff'; ctx.fillRect(x-6,p.y-3,18,8); ctx.globalAlpha=1; ctx.fillStyle=CLS.color; ctx.fillRect(x,p.y-1,8,5); }
  }

  drawPlayer();

  // 粒子
  for(const p of particles){ ctx.globalAlpha=Math.max(0,p.life); ctx.fillStyle=p.color; const s=p.sz||3; ctx.fillRect(p.x,p.y,s,s); }
  ctx.globalAlpha=1;
  if(flash){ const l=flash.life, r=22*(1-l)+4; ctx.globalAlpha=l*0.95;
    const frame='boom'+Math.min(3,Math.floor((1-l)*4));
    if(!spr(frame,flash.x-30,flash.y-32,64,64)){
      ctx.fillStyle='#ffc24a'; ctx.fillRect(flash.x-r/2,flash.y-r/2,r,r);
      ctx.globalAlpha=l; const r2=r*0.5; ctx.fillStyle='#fff'; ctx.fillRect(flash.x-r2/2,flash.y-r2/2,r2,r2);
    }
    ctx.globalAlpha=1; flash.life-=0.2; if(flash.life<=0)flash=null; }
  for(const f of floaters){ const al=Math.max(0,f.life); ctx.globalAlpha=al; ctx.font='bold 13px monospace';
    ctx.fillStyle='rgba(8,6,18,0.85)'; ctx.fillText(f.txt,f.x+1,f.y+1);                 // 暗影描边
    ctx.fillStyle=f.color; ctx.fillText(f.txt,f.x,f.y); }
  ctx.globalAlpha=1;
  ctx.restore();

  if(screenFlash>0){ ctx.fillStyle='rgba(255,255,255,'+screenFlash.toFixed(3)+')'; ctx.fillRect(0,0,BASE_W,BASE_H); screenFlash*=0.68; if(screenFlash<0.01)screenFlash=0; }

  // 金币（屏幕空间，飞向计分器）
  for(const c of coins){ if(!spr('coin',c.x-4,c.y-4,9,9)){ ctx.fillStyle='#ffd54a'; ctx.fillRect(c.x-2,c.y-2,4,4); ctx.fillStyle='#fff7c2'; ctx.fillRect(c.x-2,c.y-2,2,2); } }

  drawHUD();
  // 首次上手引导：跳跃前显示提示 + 首坑跳跃箭头，跳一次即消失
  if(state==='play' && !tutJumped){
    const a=0.6+0.4*Math.sin(tutT*0.12);
    ctx.save(); ctx.globalAlpha=Math.max(0,a); ctx.textAlign='center';
    ctx.fillStyle='rgba(8,6,18,0.85)'; ctx.font='bold 16px monospace'; ctx.fillText('空格 / 点按  =  跳',BASE_W/2+1,95);
    ctx.fillStyle='#e6e6fa'; ctx.fillText('空格 / 点按  =  跳',BASE_W/2,94);
    ctx.fillStyle='#a490c2'; ctx.font='10px monospace'; ctx.fillText('按住跳更高 · 躲开前方的坑',BASE_W/2,110);
    ctx.restore(); ctx.textAlign='left';
    for(const o of obstacles){ if(o.type==='pit'){ const px=o.x-camX; if(px>PX()-10 && px<BASE_W-24){
      const ay=GROUND_Y-42-Math.abs(Math.sin(tutT*0.16))*6; ctx.save(); ctx.textAlign='center';
      ctx.fillStyle='rgba(8,6,18,0.8)'; ctx.font='bold 13px monospace'; ctx.fillText('↑跳',px+o.w/2+1,ay+1);
      ctx.fillStyle='#ffd54a'; ctx.fillText('↑跳',px+o.w/2,ay); ctx.restore(); ctx.textAlign='left'; break; } } }
  }
  if(state==='play' && crumbKeys.length) drawCrumbBar();
  if(state==='draft') drawDraft();
  if(paused && (state==='play'||state==='draft')) drawPauseOverlay();
  if(state==='dead') overlay(player.fallen?'力竭 · 坠入深渊':'力竭倒下','本局 '+totalScore()+' 分　·　'+Math.floor(dist/10)+'m · '+kills+'杀　·　空格/回车重选','#ff5a6e');
}

function drawPlayer(){
  const py=player.y, form=formIdx(), base=CLS.color;
  const px=PX(), runBob=state==='play'&&player.grounded?Math.sin(tutT*0.32)*1.2:0;
  const w=12+form, h=16+form*2, top=py-h;
  if(player.invuln>0 && player.invuln<=CFG.invulnFrames-18 && (player.invuln>>2)&1) return;
  ctx.globalAlpha=0.22; ctx.fillStyle='#06233d'; ctx.fillRect(px-4,py+4,40,4); ctx.globalAlpha=1;  // 脚下阴影：对准贴图脚底中心
  // 预留：环身攻击可复用这层光环表现
  if(CLS.atk==='aura'){ const rad=effRange(); ctx.globalAlpha=0.18+auraPulse*0.25; ctx.beginPath(); ctx.arc(px+w/2,py-8,rad,0,Math.PI*2); ctx.fillStyle=base; ctx.fill(); ctx.globalAlpha=1;
    ctx.strokeStyle=base; ctx.globalAlpha=0.5; ctx.beginPath(); ctx.arc(px+w/2,py-8,rad,0,Math.PI*2); ctx.stroke(); ctx.globalAlpha=1; }
  if(player.swing>0){
    const a=Math.min(1,player.swing/12), sx=px+w+2, cy=top+h*0.52;
    ctx.save(); ctx.globalAlpha=a*0.45; ctx.fillStyle='#ffcf4a'; ctx.fillRect(sx-2,cy-12,effRange()*0.72,24);
    ctx.globalAlpha=a; ctx.fillStyle='#ffffff'; ctx.fillRect(sx+7,cy-4,effRange()*0.52,8);
    ctx.fillStyle='#fff04a'; ctx.fillRect(sx+1,cy-8,effRange()*0.42,4); ctx.fillRect(sx+1,cy+5,effRange()*0.36,3);
    ctx.restore();
  }
  if(player.chargeSwing>0){
    const a=Math.min(1,player.chargeSwing/18), sx=px+w+1, cy=top+h*0.5;
    ctx.save(); ctx.globalAlpha=a*0.55; ctx.fillStyle='#ff8b17'; ctx.fillRect(sx-4,cy-18,effRange()*1.9,36);
    ctx.globalAlpha=a; ctx.fillStyle='#ffffff'; ctx.fillRect(sx+8,cy-7,effRange()*1.25,14);
    ctx.fillStyle='#fff04a'; ctx.fillRect(sx+2,cy-12,effRange()*1.45,5); ctx.fillRect(sx+2,cy+8,effRange()*1.25,4);
    ctx.restore();
  }
  drawClassSprite(clsKey,px-14,py+7+runBob,0.64,true);
}


function drawHUD(){
  ctx.fillStyle='rgba(10,58,102,0.72)'; ctx.fillRect(7,8,150,45);
  ctx.strokeStyle='#072b4a'; ctx.lineWidth=2; ctx.strokeRect(7.5,8.5,149,44);
  for(let i=0;i<S.maxHearts;i++){ const hx=10+i*13,hy=3;
    if(i<player.hearts) spr('heart',hx-1,hy-2,14,14);
    else { ctx.fillStyle='#14415d'; ctx.fillRect(hx,hy+3,12,8); }
  }
  ctx.fillStyle='#073b68'; ctx.fillRect(13,16,22,22);
  drawClassSprite(clsKey,15,40,0.26);
  ctx.textAlign='right';
  drawPixelText(''+totalScore(),BASE_W-8,17,15,scorePop>0?'#fff':'#fff04a','#072b4a','right');
  drawPixelText(Math.floor(dist/10)+'m',BASE_W-8,32,11,'#ffffff','#072b4a','right');
  drawPixelText('$'+gold,BASE_W-8,47,11,scorePop>0?'#fff':'#ffd54a','#072b4a','right');
  drawPixelText('BEST '+best,BASE_W-8,61,9,'#dff6ff','#072b4a','right');
  ctx.textAlign='left'; ctx.fillStyle='#fff'; ctx.font='bold 9px monospace';
  const lvTxt = 'LV.'+level;
  ctx.fillText(CLS.name+' '+lvTxt, 41, 24);
  const bw=84, bx=41, by=30, pct=Math.min(1, chestMs/CFG.chestEveryMs);
  ctx.fillStyle='#06233d'; ctx.fillRect(bx,by,bw,7); ctx.fillStyle=state==='draft'?'#fff04a':'#31c7ff'; ctx.fillRect(bx+1,by+1,(bw-2)*pct,5);
  ctx.fillStyle='#fff'; ctx.font='7px monospace'; ctx.fillText(state==='draft'?'开箱中':('开箱 '+(30-Math.floor(chestMs/1000)).toFixed(0)+'s'),bx+bw+4,by+6);
  if(clsKey==='warrior'){ const cp=Math.min(1,S.warriorCharge/CFG.warriorChargeMax);
    ctx.fillStyle='#06233d'; ctx.fillRect(bx,by+10,bw,6); ctx.fillStyle=cp>=1?'#fff04a':'#ff8b17'; ctx.fillRect(bx+1,by+11,(bw-2)*cp,4);
    if(cp>=1){ ctx.fillStyle='#fff04a'; ctx.font='bold 8px monospace'; ctx.fillText('冲撞斩',bx+bw+4,by+16); }
  }
  if(combo>=2){ ctx.textAlign='center';
    drawPixelText(combo+' KILL!',BASE_W/2,47,combo>=10?36:26,'#fff04a','#102045','center');
    drawPixelText('金币 x'+(4+Math.min(combo,30)),BASE_W/2,64,12,'#ff8b17','#102045','center');
    ctx.textAlign='left'; }
}

function drawSelect(){
  drawGroundBlock(-10,BASE_W+20);
  ctx.fillStyle='rgba(255,255,255,0.18)'; ctx.fillRect(0,0,BASE_W,BASE_H);
  drawPixelText('像素跑酷进化录',BASE_W/2,39,22,'#fff04a','#073b68','center');
  drawPixelText('选择职业  数字键 1-3 或 点击  ·  BEST '+best,BASE_W/2,62,10,'#ffffff','#073b68','center');
  for(let i=0;i<CLASS_KEYS.length;i++){ const r=classCardRect(i), c=CLASSES[CLASS_KEYS[i]];
    ctx.fillStyle=i===0?'#3aad4a':i===1?'#2f82ff':'#ff8b17'; ctx.fillRect(r.x-2,r.y-2,r.w+4,r.h+4);
    ctx.fillStyle='#fff7c2'; ctx.fillRect(r.x,r.y,r.w,r.h);
    ctx.fillStyle=i===0?'#d7ffd0':i===1?'#d9f2ff':'#ffe1b8'; ctx.fillRect(r.x+4,r.y+4,r.w-8,r.h-8);
    drawClassSprite(CLASS_KEYS[i],r.x+8,r.y+60,0.32);
    ctx.textAlign='left'; ctx.fillStyle='#073b68'; ctx.font='bold 12px monospace'; ctx.fillText((i+1)+' '+c.name,r.x+58,r.y+20);
    ctx.fillStyle='#195176'; ctx.font='9px monospace';
    wrap(c.desc, r.x+58, r.y+35, r.w-64, 11); }
  ctx.textAlign='left';
}
function wrap(txt,x,y,maxw,lh){ let line='',yy=y; for(const ch of txt){ if(ctx.measureText(line+ch).width>maxw){ ctx.fillText(line,x,yy); line=ch; yy+=lh; } else line+=ch; } ctx.fillText(line,x,yy); }

// 合成面包屑徽章条：已获得配方按顺序横向排列，逐个淡出；暂停时冻结（含动画）
function drawCrumbBar(){
  const bw=66, gap=5, n=crumbKeys.length, total=n*(bw+gap)-gap, x0=BASE_W/2-total/2, y=58;
  ctx.save(); ctx.textAlign='center';
  for(let i=0;i<n;i++){
    const k=crumbKeys[i], m=CRUMB_META[k], t=crumbT[k]||0;
    const fade=Math.max(0,1-t/CRUMB_LIFE_MS);
    const pop=1+Math.max(0,1-Math.min(1,t/260))*0.3;   // 刚获得时轻微弹出
    const x=x0+i*(bw+gap);
    ctx.globalAlpha=fade;
    ctx.fillStyle='rgba(8,6,18,0.82)'; ctx.fillRect(x-2,y-2,bw+4,30);
    ctx.strokeStyle=m.col; ctx.lineWidth=1.5; ctx.strokeRect(x-2.5,y-2.5,bw+5,31);
    ctx.fillStyle=m.col; ctx.fillRect(x,y+4,3,18);
    ctx.save(); ctx.translate(x+22,y+16); ctx.scale(pop,pop);
    if(!spr(m.icon,-11,-11,22,22)){ ctx.fillStyle=m.col; ctx.fillRect(-8,-8,16,16); ctx.fillStyle='#fff'; ctx.fillRect(-8,-8,6,6); }
    ctx.restore();
    ctx.fillStyle='#eef2f8'; ctx.font='bold 10px monospace'; ctx.fillText(m.name,x+38,y+13);
    ctx.fillStyle=m.col; ctx.font='8px monospace'; ctx.fillText(''+(i+1),x+8,y+16);
    ctx.fillStyle='#7f8aa0'; ctx.font='7px monospace'; ctx.fillText('配方',x+38,y+22);
  }
  ctx.restore(); ctx.textAlign='left';
}
// 暂停横幅：半透明遮罩 + 呼吸提示（渲染侧动画，暂停时仍可动）
function drawPauseOverlay(){
  const a=0.62+0.12*Math.sin(pauseT*0.004);
  ctx.save();
  ctx.fillStyle='rgba(5,34,58,0.55)'; ctx.fillRect(0,0,BASE_W,BASE_H);
  ctx.globalAlpha=a;
  drawPixelText('已暂停',BASE_W/2,BASE_H/2-10,26,'#e6e6fa','#073b68','center');
  ctx.globalAlpha=1;
  drawPixelText('面包屑已冻结 · 空格 / P 继续',BASE_W/2,BASE_H/2+18,10,'#9fb4cc','#073b68','center');
  ctx.restore();
}

function drawDraft(){
  ctx.fillStyle='rgba(5,34,58,0.85)'; ctx.fillRect(0,0,BASE_W,BASE_H);
  ctx.fillStyle='rgba(255,247,194,0.92)'; ctx.fillRect(43,54,394,178);
  ctx.strokeStyle='#fff04a'; ctx.lineWidth=2; ctx.strokeRect(43.5,54.5,393,177);
  drawPixelText('开箱！三选一',BASE_W/2,78,18,'#fff04a','#073b68','center');
  drawPixelText('选择一个强化，助你跑得更远！',BASE_W/2,94,9,'#ffffff','#073b68','center');
  for(let i=0;i<3;i++){ const r=draftCardRect(i), c=draftCards[i];
    const by=r.y+8, isBoom=c.key==='boom', isMulti=c.key==='multi'||c.key==='pierce';
    const cardCol=isBoom?'#ffb12e':isMulti?'#2f82ff':c.key==='heart'||c.key==='vamp'?'#ff4f64':'#f05268';
    if(i===hoverDraft){ ctx.fillStyle='#fff04a'; ctx.fillRect(r.x-5,by-5,r.w+10,r.h+2); }
    ctx.fillStyle='#073b68'; ctx.fillRect(r.x-3,by-3,r.w+6,r.h-2);
    ctx.fillStyle=c.col; ctx.fillRect(r.x-1,by-1,r.w+2,r.h-6);
    ctx.fillStyle=cardCol; ctx.fillRect(r.x+2,by+2,r.w-4,r.h-12);
    ctx.fillStyle='rgba(255,255,255,0.24)'; ctx.fillRect(r.x+8,by+8,r.w-16,22);
    ctx.fillStyle='rgba(255,255,255,0.10)'; ctx.fillRect(r.x+10,by+34,r.w-20,28);
    drawPixelText(''+(i+1),r.x+12,by+21,15,'#fff','#073b68','center');
    const ICONMAP={boom:'iconBomb',multi:'iconMulti',pierce:'iconMulti',heart:'heart',vamp:'heart',greed:'iconCoin',crit:'iconGem',cd:'iconGem',range:'iconGem',dmg:'iconSword'};
    const icon = ICONMAP[c.key]||'iconSword';
    if(!spr(icon,r.x+r.w/2-24,by+28,48,48)){
      if(isBoom){ ctx.fillStyle='#222'; ctx.fillRect(r.x+r.w/2-8,by+30,16,16); ctx.fillStyle='#fff04a'; ctx.fillRect(r.x+r.w/2+5,by+24,4,8); }
      else if(isMulti){ ctx.fillStyle='#fff04a'; ctx.fillRect(r.x+42,by+29,38,3); ctx.fillRect(r.x+48,by+37,34,3); ctx.fillRect(r.x+56,by+45,25,3); }
      else { ctx.fillStyle='#e9f3ff'; ctx.fillRect(r.x+50,by+29,11,24); ctx.fillStyle='#fff04a'; ctx.fillRect(r.x+45,by+49,22,5); }
    }
    ctx.fillStyle='#fff'; ctx.font='bold 11px monospace'; wrapCenter(cardLabel(c),r.x+r.w/2,by+68,r.w-14,12);
    ctx.fillStyle='#fff04a'; for(let s=0;s<4;s++){ ctx.fillRect(r.x+29+s*15,by+r.h-22,8,8); ctx.fillStyle='#073b68'; ctx.fillRect(r.x+31+s*15,by+r.h-20,3,3); ctx.fillStyle='#fff04a'; }
  }
  const rr=rerollRect(), can=gold>=CFG.rerollCost;
  ctx.fillStyle=can?'#31c7ff':'#8eb7c8'; ctx.fillRect(rr.x,rr.y,rr.w,rr.h);
  ctx.strokeStyle='#073b68'; ctx.lineWidth=2; ctx.strokeRect(rr.x+0.5,rr.y+0.5,rr.w-1,rr.h-1);
  drawPixelText('4 重抽 $'+CFG.rerollCost,BASE_W/2,rr.y+15,10,'#fff','#073b68','center');
  drawPixelText('金币 $'+gold,BASE_W/2,rr.y+36,10,'#fff04a','#073b68','center');
  ctx.textAlign='left';
}
function wrapCenter(txt,cx,y,maxw,lh){ let line='',yy=y; const lines=[]; ctx.textAlign='center';
  for(const ch of txt){ if(ctx.measureText(line+ch).width>maxw&&line){ lines.push(line); line=ch; } else line+=ch; }
  lines.push(line);
  for(const l of lines){ ctx.fillText(l.trim(),cx,yy); yy+=lh; } }

function overlay(t,s,col){ ctx.fillStyle='rgba(5,34,58,0.72)'; ctx.fillRect(0,0,BASE_W,BASE_H); ctx.textAlign='center';
  drawPixelText(t,BASE_W/2,BASE_H/2-6,22,col,'#073b68','center');
  drawPixelText(s,BASE_W/2,BASE_H/2+18,12,'#ffffff','#073b68','center'); ctx.textAlign='left'; }

// ============ 主循环 ============
let last=performance.now(), acc=0;
function loop(now){ let dt=now-last; last=now; if(dt>100)dt=100;
  if(paused){ pauseT=Math.min(pauseT+dt,2000); acc=0; }
  else { pauseT=0;
    if(hitstopMs>0){ hitstopMs-=dt; }
    else if(recoverMs>0){ recoverMs-=dt; }
    else { acc+=dt; let steps=0; while(acc>=FIXED&&steps<5){ update(FIXED); acc-=FIXED; steps++; } if(acc>FIXED*5)acc=0; }
  }
  draw(); requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ============ 调试钩子（本地视觉验收）============
const urlParams = new URLSearchParams(location.search);
const demo = urlParams.get('demo');
if(urlParams.has('debug') || demo){
  window.__g={
    get state(){return state;}, get level(){return level;}, get kills(){return kills;},
    get hearts(){return player?player.hearts:0;}, get dist(){return Math.floor(dist);},
    get score(){return totalScore();}, get gold(){return gold;}, get exp(){return Math.round(exp);}, get expNeed(){return Math.round(expNeed());}, get form(){return FORMS[formIdx()];}, get power(){return Math.round(power);},
    god(on){GOD=on!==false; return GOD;},
    start(k){startRun(k||'warrior'); return clsKey;},
    forceChest(){if(state==='play'){ chestMs=CFG.chestEveryMs; openChest(); } return state;},
    forcePit(){if(state==='play')fallInPit(); return player?player.hearts:0;},
    pick(i){if(state==='draft')pickCard(i||0); return level;},
    reroll(){return rerollDraft();},
    step(n){ for(let i=0;i<(n||1);i++){ if(state==='draft')pickCard(0); if(state==='play')update(FIXED); } return {dist:Math.floor(dist),level,kills,score:totalScore(),chestMs}; },
    draftKeys(){ return draftCards.map(c=>c.key); },
    build(){ return {multishot:S.multishot,lifesteal:S.lifesteal,boomChance:S.boomChance,greed:S.greed,warriorCharge:S.warriorCharge,warriorKills:S.warriorKills,dmgMul:+S.dmgMul.toFixed(2),crit:S.crit}; },
    enemyStats(){ let walk=0,run=0,wave=0,brute=0,onscreen=0,pitViol=0;
      for(const o of obstacles){ if(o.type!=='enemy'||o.dead)continue;
        if(o.kind==='runner')run++; else if(o.kind==='waver')wave++; else if(o.kind==='brute')brute++; else walk++;
        const sx=o.x-camX; if(sx>-20&&sx<BASE_W)onscreen++;
        if(o.kind!=='waver'&&(overPit(o.x)||overPit(o.x+o.w)))pitViol++; }
      return {walk,run,wave,brute,onscreen,pitViol}; },
  };
  console.log('[debug] window.__g ready — __g.start("ranger"); __g.god(); __g.forceChest(); __g.pick(0)');
}
if(demo){
  startRun(urlParams.get('class') || 'ranger');
  GOD=true;
  if(demo==='crumbs'){
    for(let i=0;i<200;i++){ if(state==='draft')pickCard(0); if(state==='play')update(FIXED); }
    if(state==='draft'){ pickCard(0); pickCard(0); pickCard(0); }
    paused=true;
  } else if(demo==='chest'){
    for(let i=0;i<520;i++){ if(state==='play')update(FIXED); if(state==='draft')pickCard(0); }
    if(state==='play') openChest();
  } else {
    for(let i=0;i<1250;i++){ if(state==='draft')pickCard(0); if(state==='play')update(FIXED); }
    seedImpactDemo();
  }
}
})();
