/* Candy Crush Revival — Full Game Engine with FX + Audio Polish */

/* ─── EVENT BUS ─── */
class EventBus {
  constructor() { this._handlers = {}; }
  on(event, handler) {
    if (!this._handlers[event]) this._handlers[event] = [];
    this._handlers[event].push(handler);
    return () => this.off(event, handler);
  }
  off(event, handler) {
    if (!this._handlers[event]) return;
    this._handlers[event] = this._handlers[event].filter(h => h !== handler);
  }
  emit(event, payload) {
    if (!this._handlers[event]) return;
    this._handlers[event].forEach(h => { try { h(payload); } catch(e) { console.error('EventBus handler error:', event, e); } });
  }
}

/* ─── CONSTANTS ─── */
const COLS = 8, ROWS = 8;
const CANDY_COLORS = ['red','orange','yellow','green','blue','purple'];
const CANDY_EMOJI = { red:'🔴', orange:'🟠', yellow:'🟡', green:'🟢', blue:'🔵', purple:'🟣' };
const CANDY_DETAIL = {
  red:    { bg1:'#ff3366', bg2:'#cc0033', shape:'bean', detail:'swirl' },
  orange: { bg1:'#ff9500', bg2:'#e65000', shape:'oval', detail:'dots' },
  yellow: { bg1:'#ffeb3b', bg2:'#e6c300', shape:'teardrop', detail:'star' },
  green:  { bg1:'#33cc66', bg2:'#009933', shape:'square', detail:'leaf' },
  blue:  { bg1:'#3399ff', bg2:'#0066cc', shape:'circle', detail:'wave' },
  purple: { bg1:'#cc33ff', bg2:'#9900cc', shape:'hex', detail:'sparkle' }
};
const OBSTACLE_COLORS = { chocolate:'#5d4037', checkered:'#8d6e63', jelly:'#7c4dff', ice:'#4fc3f7' };

/* ─── AUDIO ─── */
let audioCtx;
function initAudio() { if (!audioCtx) audioCtx = new (window.AudioContext||window.webkitAudioContext)(); }
function playTone(freq, dur=0.12, type='sine', vol=0.15) {
  if (!audioCtx) return;
  const o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
  o.connect(g); g.connect(audioCtx.destination);
  o.start(); o.stop(audioCtx.currentTime + dur);
}
function sndSwap()  { playTone(440, 0.08); }
function sndMatch() { playTone(660, 0.15, 'sine', 0.12); setTimeout(()=>playTone(880, 0.12, 'sine', 0.1), 60); }
function sndSpecial(){ playTone(880, 0.2, 'square', 0.08); setTimeout(()=>playTone(1100, 0.15, 'square', 0.07), 80); }
function sndCombo()  { playTone(1200, 0.15, 'sine', 0.1); setTimeout(()=>playTone(1500, 0.1, 'sine', 0.08), 50); }
function sndFail()   { playTone(220, 0.2, 'sawtooth', 0.06); }

/* ─── CANVAS SETUP ─── */
let canvas, ctx, cellSize, boardOffset;

function setupCanvas() {
  canvas = document.getElementById('gameBoard');
  ctx = canvas.getContext('2d');
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
}

function resizeCanvas() {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const maxW = Math.min(window.innerWidth * 0.92, 560);
  const maxH = window.innerHeight * 0.5;
  cellSize = Math.floor(Math.min(maxW / COLS, maxH / ROWS));
  const total = cellSize * COLS;
  canvas.width = total * dpr;
  canvas.height = total * dpr;
  canvas.style.width = total + 'px';
  canvas.style.height = total + 'px';
  if (!ctx) ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  boardOffset = 0;
  if (!game || !game.board) return;
  render();
}

/* ─── LEVEL DATA ─── */
function generateLevel(n) {
  const baseMoves = Math.max(15, 30 - Math.floor(n / 3));
  const baseTarget = 500 + (n - 1) * 300;
  const numColors = Math.max(4, 6 - Math.floor(n / 8));
  const usedColors = CANDY_COLORS.slice(0, numColors);
  const hasObstacles = n >= 3;
  const numObstacles = hasObstacles ? Math.min(Math.floor(n / 2), 15) : 0;
  const obstacles = [];
  const types = ['chocolate', 'chocolate', 'checkered', 'jelly', 'ice'];
  const placed = new Set();
  for (let i = 0; i < numObstacles; i++) {
    let r, c, tried = 0;
    do { r = Math.floor(Math.random() * ROWS); c = Math.floor(Math.random() * COLS); tried++; }
    while (tried < 100 && placed.has(`${r},${c}`));
    placed.add(`${r},${c}`);
    obstacles.push({ r, c, type: types[i % types.length], hp: types[i % types.length] === 'checkered' ? 1 : (types[i % types.length] === 'jelly' ? 2 : 1) });
  }
  return { num: n, moves: baseMoves, target: baseTarget, colors: usedColors, obstacles: obstacles, maxObstacles: numObstacles };
}

/* ─── FX HELPERS ─── */

function hexAlpha(a) {
  const v = Math.max(0, Math.min(255, Math.floor(a * 255)));
  return v.toString(16).padStart(2, '0');
}

function spawnManyParticles(px, py, color, type) {
  const specs = [
    { min:16, max:22, minS:3, maxS:8, minV:100, maxV:250, minL:0.5, maxL:0.8, shapes:['circle'] },
    { min:24, max:32, minS:4, maxS:10, minV:150, maxV:350, minL:0.7, maxL:1.0, shapes:['circle','star'] },
    { min:32, max:64, minS:5, maxS:14, minV:200, maxV:450, minL:0.8, maxL:1.2, shapes:['circle','star','diamond'] }
  ];
  const sp = specs[type] || specs[0];
  const cd = CANDY_DETAIL[color] || CANDY_DETAIL['purple'];
  const bg1 = cd?.bg1 || '#ff1493';
  const bg2 = cd?.bg2 || '#cc33ff';
  const count = sp.min + Math.floor(Math.random() * (sp.max - sp.min + 1));
  const result = [];
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = sp.minV + Math.random() * (sp.maxV - sp.minV);
    const size = sp.minS + Math.random() * (sp.maxS - sp.minS);
    const life = sp.minL + Math.random() * (sp.maxL - sp.minL);
    const shape = sp.shapes[Math.floor(Math.random() * sp.shapes.length)];
    result.push({
      x: px, y: py,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      size, color: Math.random() > 0.5 ? bg1 : bg2,
      life, gravity: 200 + Math.random() * 200,
      shape, glow: true, rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 8, trail: life > 0.5
    });
  }
  return result;
}

function spawnLightRaysAt(gx, gy) {
  if (!game) return;
  const count = 8 + Math.floor(Math.random() * 7);
  for (let i = 0; i < count; i++) {
    game.lightRays.push({
      cx: gx, cy: gy,
      angle: Math.random() * Math.PI * 2,
      length: cellSize * 2.5 + Math.random() * cellSize,
      width: 2 + Math.random() * 4, life: 1.0,
      color: CANDY_DETAIL[CANDY_COLORS[Math.floor(Math.random() * CANDY_COLORS.length)]]?.bg1 || '#fff'
    });
  }
}

function getMatchCellsSize(matches) {
  const cells = new Set();
  for (const m of matches) for (const {r,c} of m.cells) cells.add(`${r},${c}`);
  return cells.size;
}

function checkSpecialMatch(matches) {
  for (const m of matches) for (const {r,c} of m.cells) {
    const candy = game?.board?.[r]?.[c];
    if (candy && (candy.colorBomb || candy.stripedH || candy.stripedV || candy.wrapped)) return true;
  }
  for (const m of matches) { if (m.cells.length >= 5) return true; }
  return false;
}

function getMatchCenter(matches) {
  let cx = 0, cy = 0, n = 0;
  for (const m of matches) for (const {r,c} of m.cells) { cx += c; cy += r; n++; }
  return n ? { x: (cx/n) * cellSize + cellSize/2, y: (cy/n) * cellSize + cellSize/2 } : { x: 0, y: 0 };
}

/* ─── BGM ─── */
const bgmBassNotes = [65.41, 98.00, 43.65, 98.00];
const bgmMelodyPattern = [261.63, 329.63, 392.00, 523.25, 392.00, 329.63, 261.63, 196.00];

/* Generate BGM AudioBuffer: procedural 4-beat loop */
let bgmAudioBuffer = null;
function generateBgmBuffer() {
  if (!audioCtx) return null;
  const sr = audioCtx.sampleRate;
  const beatDur = 0.375; // 160bpm
  const loopDur = beatDur * 4; // 4-beat loop
  const buf = audioCtx.createBuffer(2, Math.ceil(sr * loopDur), sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const beat = Math.floor(t / beatDur);
      const bt = t - beat * beatDur;
      // Bass
      const freq = bgmBassNotes[(beat / 2) | 0] % bgmBassNotes.length || bgmBassNotes[0];
      const bassGain = 0.06 * Math.max(0, 1 - bt / 0.15);
      d[i] += Math.sin(2 * Math.PI * freq * bt) * bassGain;
      // Melody (every other beat)
      if (beat % 2 === 0) {
        const mFreq = bgmMelodyPattern[beat % bgmMelodyPattern.length];
        const melGain = 0.03 * Math.max(0, 1 - bt / 0.18);
        d[i] += (Math.sin(2 * Math.PI * mFreq * bt) + (ch === 0 ? Math.sin(2 * Math.PI * mFreq * 1.5 * 0.3) : 0)) * melGain;
      }
      // Noise (drum tap per beat)
      const noise = (Math.random() * 2 - 1) * 0.15 * Math.max(0, 1 - bt / 0.04);
      d[i] += noise;
    }
  }
  bgmAudioBuffer = buf;
  return buf;
}

function scheduleBGM() {
  if (!game || !game._bgmRunning) return;
  if (!audioCtx || audioCtx.state !== 'running') { game._bgmRunning = false; return; }
  const ct = audioCtx.currentTime;
  if (game._bgmNextBeatTime <= ct) {
    const beat = game._bgmBeat;
    const t = game._bgmNextBeatTime;
    const bassIdx = Math.floor(beat / 2) % bgmBassNotes.length;
    playBgmNote(bgmBassNotes[bassIdx], t, 0.15, 'sine', 0.08);
    playBgmNote(bgmMelodyPattern[beat % bgmMelodyPattern.length], t, 0.18, 'square', 0.04);
    playBgmNoise(t, 0.04);
    game._bgmNextBeatTime += game._bgmBeatInterval;
    game._bgmBeat++;
  }
  if (game._bgmRunning) setTimeout(scheduleBGM, 25);
}

function playBgmNote(freq, time, dur, type, vol) {
  if (!audioCtx) return;
  const o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, time);
  g.gain.exponentialRampToValueAtTime(0.001, time + dur);
  o.connect(g); g.connect(audioCtx.destination);
  o.start(time); o.stop(time + dur);
}

function playBgmNoise(time, dur) {
  if (!audioCtx) return;
  const bufferSize = audioCtx.sampleRate * dur;
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * 0.3;
  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.03, time);
  g.gain.exponentialRampToValueAtTime(0.001, time + dur);
  source.connect(g); g.connect(audioCtx.destination);
  source.start(time); source.stop(time + dur);
}

/* Candy drop animation with cubic ease-out, 20% overshoot */
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/* Animate candies falling in: records drop animation for each candy */
function startDropAnimation(game, col, rows) {
  for (const row of rows) {
    if (row.fromRow == null) continue;
    const key = `${row.r},${col.c}`;
    game.candyDropAnims[key] = {
      startY: row.fromRow * cellSize,
      targetY: row.r * cellSize,
      startTime: performance.now(),
      dur: 350
    };
  }
}

function applyDropAnimation(ctx, r, c) {
  const key = `${r},${c}`;
  const anim = game.candyDropAnims[key];
  if (!anim) return anim;
  const elapsed = performance.now() - anim.startTime;
  const t = Math.min(1, elapsed / anim.dur);
  const overshootAmt = t < 0.15 ? easeOutBack(t / 0.15) * 0.2 : 0;
  const normT = (t - (t < 0.15 ? 0.15 : 0)) / (t < 0.15 ? 0.85 : 1);
  const yPos = anim.startY + (anim.targetY - anim.startY) * (overshootAmt > 0 ? overshootAmt : easeOutCubic(Math.max(0, normT))) * 0.01;
  if (t >= 1) { delete game.candyDropAnims[key]; return null; }
  return yPos;
}

/* ─── GAME CLASS ─── */
class CandyCrushGame {
  constructor() {
    this.board = [];
    this.obstacles = {};
    this.selected = null;
    this.comboLevel = 0;
    this.totalScore = 0;
    this.levelScore = 0;
    this.moves = 0;
    this.maxMoves = 0;
    this.level = 1;
    this.target = 0;
    this.colors = [...CANDY_COLORS];
    this.powerups = { hammer: 3, shuffle: 2, bomb: 2, colorbomb: 2 };
    this.state = 'idle';
    this.particles = [];
    this.activeSpecials = [];
    this.pendingExplosions = [];
    this.chains = [];
    this.comboCount = 0;
    this.candyDropAnims = {}; // {r,c: {startY, targetY, startTime, dur}}
    this._bgmSource = null;
    this._bgmGain = null;

    /* FX state */
    this.shake = { active: false, intensity: 0, decay: 0.85 };
    this.lightRays = [];
    this.flashAlpha = 0;
    this._bgmRunning = false;
    this._bgmBeat = 0;
    this._bgmNextBeatTime = 0;
    this._bgmBeatInterval = 60 / 160;
    this._particleLastTime = performance.now();

    this.overlay = document.getElementById('overlay');
    this.startBtn = document.getElementById('startBtn');
    this.scoreDisplay = document.getElementById('scoreDisplay');
    this.movesDisplay = document.getElementById('movesDisplay');
    this.progressFill = document.getElementById('progressFill');
    this.targetDisplay = document.getElementById('targetDisplay');
    this.levelLabel = document.getElementById('levelLabel');
    this.overlayTitle = document.getElementById('overlayTitle');
    this.overlaySubtitle = document.getElementById('overlaySubtitle');
    this.overlayStats = document.getElementById('overlayStats');
    this.finalScore = document.getElementById('finalScore');
    this.finalTarget = document.getElementById('finalTarget');
    this.finalCombos = document.getElementById('finalCombos');
    this.animFrame = null;
    this.lastTime = 0;
    this.events = new EventBus();

    // Register subscribers
    this._registerSubscribers();

    this._initUI();
  }

  _registerSubscribers() {
    // ─── Phase 2: Audio subscriber (sampled + procedural SFX) ───
    const audioSubscriber = (event, payload) => {
      if (!audioCtx || audioCtx.state !== 'running') return;
      switch (event) {
        case 'swap': {
          // Swap: soft click
          const o = audioCtx.createOscillator(), g = audioCtx.createGain();
          o.type = 'sine'; o.frequency.value = 880;
          g.gain.setValueAtTime(0.08, audioCtx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.04);
          o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + 0.04);
          break;
        }
        case 'move-fail': sndFail(); break;
        case 'match': {
          // Match-3 = small pop, match-4 = medium ding, 5+ = tasty chime
          const t = audioCtx.currentTime;
          const freq = payload.matchSize >= 5 ? 1200 : (payload.matchSize >= 4 ? 900 : 660);
          const dur = payload.matchSize >= 5 ? 0.12 : (payload.matchSize >= 4 ? 0.1 : 0.06);
          const o1 = audioCtx.createOscillator(), g1 = audioCtx.createGain();
          o1.type = 'sine'; o1.frequency.value = freq;
          g1.gain.setValueAtTime(0.1, t);
          g1.gain.exponentialRampToValueAtTime(0.001, t + dur);
          o1.connect(g1); g1.connect(audioCtx.destination); o1.start(); o1.stop(t + dur);
          if (payload.matchSize >= 4) {
            const t2 = t + 0.06;
            const o2 = audioCtx.createOscillator(), g2 = audioCtx.createGain();
            o2.type = 'sine'; o2.frequency.value = freq * 1.5;
            g2.gain.setValueAtTime(0.08, t2);
            g2.gain.exponentialRampToValueAtTime(0.001, t2 + 0.08);
            o2.connect(g2); g2.connect(audioCtx.destination); o2.start(); o2.stop(t2 + 0.08);
          }
          break;
        }
        case 'combo': {
          // Ascending pitch by chain depth
          const baseFreq = 600 + payload.chainDepth * 150;
          const t = audioCtx.currentTime;
          for (let i = 0; i < Math.min(payload.chainDepth, 4); i++) {
            const t2 = t + i * 0.05;
            const o = audioCtx.createOscillator(), g = audioCtx.createGain();
            o.type = 'sine'; o.frequency.value = baseFreq + i * 200;
            g.gain.setValueAtTime(0.08 - i * 0.015, t2);
            g.gain.exponentialRampToValueAtTime(0.001, t2 + 0.1);
            o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(t2 + 0.1);
          }
          break;
        }
        case 'special-spawn':
        case 'special-activate': {
          const t = audioCtx.currentTime;
          const o = audioCtx.createOscillator(), g = audioCtx.createGain();
          o.type = 'square'; o.frequency.value = 880;
          g.gain.setValueAtTime(0.08, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
          o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(t + 0.2);
          setTimeout(() => {
            if (!audioCtx) return;
            const o2 = audioCtx.createOscillator(), g2 = audioCtx.createGain();
            o2.type = 'square'; o2.frequency.value = 1100;
            g2.gain.setValueAtTime(0.07, audioCtx.currentTime);
            g2.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
            o2.connect(g2); g2.connect(audioCtx.destination); o2.start(); o2.stop(audioCtx.currentTime + 0.15);
          }, 80);
          break;
        }
      }
    };

    // VFX subscriber (Phase 2: tiered particles, physics, screen shake scaling)
    const vfxSubscriber = (event, payload) => {
      switch (event) {
        case 'match': {
          // Tiered particle count: 3=12, 4=24, 5+=45
          const particleCounts = {
            3: 12, 4: 24, 5: 45
          };
          const count = particleCounts[payload.matchSize] || 12;
          for (let i = 0; i < count; i++) {
            const cell = payload.cells[i % payload.cells.length];
            const candy = this.board[cell.r]?.[cell.c];
            if (candy) {
              const px = cell.c * cellSize + cellSize / 2;
              const py = cell.r * cellSize + cellSize / 2;
              // Particle physics: gravity, friction, fade
              const angle = Math.random() * Math.PI * 2;
              const speed = 100 + Math.random() * 300;
              this.particles.push({
                x: px, y: py,
                vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
                size: 3 + Math.random() * (payload.matchSize >= 5 ? 10 : 5),
                color: CANDY_DETAIL[candy.color]?.bg1 || '#ff1493',
                life: 0.6 + Math.random() * 0.4,
                gravity: -0.3, // gravity up (float)
                friction: 0.96,
                shape: 'diamond',
                glow: payload.matchSize >= 4,
                rot: Math.random() * Math.PI * 2,
                rotSpeed: (Math.random() - 0.5) * 6,
                trail: payload.matchSize >= 4,
                trailLife: 0.5,
                trailFade: 0.02
              });
            }
          }
          // Score text popup with tiered labels
          const labels = ['Nice!', 'Sweet!', 'Tasty!', 'Delicious!', 'Sugar Crush!'];
          const labelIdx = Math.min(4, Math.max(0, payload.matchSize - 3 + (payload.chainDepth - 1)));
          this._showScorePop(payload.score, payload.center, labels[labelIdx] || '+'.concat(payload.score));

          // Screen shake: scaled by match size
          const shakeBase = payload.matchSize >= 5 ? 4 : (payload.matchSize >= 4 ? 2 : 0);
          const shakeExtra = payload.chainDepth >= 3 ? Math.min(6, (payload.chainDepth - 2) * 2) : 0;
          if (shakeBase + shakeExtra > 0) {
            this.shake.intensity = (this.shake.intensity || 0) + shakeBase + shakeExtra;
            this.shake.decay = 0.78;
            this.shake.active = true;
          }

          // Light rays
          if (payload.matchSize >= 4 || payload.isCascade) {
            spawnLightRaysAt(payload.x || window.innerWidth / 2, payload.y || window.innerHeight / 2);
            this.flashAlpha = Math.max(this.flashAlpha, 0.15);
          }
          // BGM pause on cascade
          if (payload.isCascade && game && game._bgmRunning && !game._bgmPaused) {
            game.pauseMusic();
            game.resumeMusic(400);
          }
          break;
        }
        case 'combo': {
          // Show combo multiplier as separate floating label
          const multLabel = 'x' + (payload.chainDepth || 1);
          // Extra particles for combo
          const cx = payload.center?.x || window.innerWidth / 2;
          const cy = payload.center?.y || window.innerHeight / 2;
          for (let i = 0; i < 8; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 80 + Math.random() * 150;
            this.particles.push({
              x: cx, y: cy,
              vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
              size: 2 + Math.random() * 3,
              color: '#ffd700',
              life: 0.5 + Math.random() * 0.3,
              gravity: -0.2,
              friction: 0.96,
              shape: 'diamond',
              glow: true,
              rot: Math.random() * Math.PI * 2,
              rotSpeed: (Math.random() - 0.5) * 4,
              trail: true,
              trailLife: 0.4
            });
          }
          break;
        }
        case 'special-activate': {
          // BGM pause during special activation
          if (game && game._bgmRunning && !game._bgmPaused) { game.pauseMusic(); }
          // Special activation: 60 particles (mixed explosion)
          const cx = payload.cx, cy = payload.cy;
          for (let i = 0; i < 60; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 150 + Math.random() * 400;
            const cell = payload.destroyedCells[i % payload.destroyedCells.length];
            const color = cell ? (cell.color ? CANDY_DETAIL[cell.color]?.bg1 || '#ff1493' : '#ff1493') : '#ff1493';
            this.particles.push({
              x: cell ? cell.c * cellSize + cellSize / 2 : cx,
              y: cell ? cell.r * cellSize + cellSize / 2 : cy,
              vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
              size: 4 + Math.random() * 8,
              color: color,
              life: 0.8 + Math.random() * 0.4,
              gravity: -0.3,
              friction: 0.96,
              shape: 'diamond',
              glow: true,
              rot: Math.random() * Math.PI * 2,
              rotSpeed: (Math.random() - 0.5) * 8,
              trail: true,
              trailLife: 0.5,
              trailFade: 0.02
            });
          }
          spawnLightRaysAt(cx, cy);
          this.shake.intensity = (this.shake.intensity || 0) + 6;
          this.shake.decay = 0.75;
          this.shake.active = true;
          break;
        }
        case 'explosion': {
          // BGM pause during explosion
          if (game && game._bgmRunning && !game._bgmPaused) { game.pauseMusic(); }
          const cx = payload.cx, cy = payload.cy;
          for (let i = 0; i < 60; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 150 + Math.random() * 400;
            const cell = payload.cells[i % payload.cells.length];
            const color = cell ? (CANDY_DETAIL[cell.color]?.bg1 || '#ff1493') : '#ff1493';
            this.particles.push({
              x: cell ? cell.c * cellSize + cellSize / 2 : cx,
              y: cell ? cell.r * cellSize + cellSize / 2 : cy,
              vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
              size: 4 + Math.random() * 8,
              color: color,
              life: 0.8 + Math.random() * 0.4,
              gravity: -0.3,
              friction: 0.96,
              shape: 'diamond',
              glow: true,
              rot: Math.random() * Math.PI * 2,
              rotSpeed: (Math.random() - 0.5) * 8,
              trail: true,
              trailLife: 0.5
            });
          }
          spawnLightRaysAt(cx, cy);
          this.shake.intensity = (this.shake.intensity || 0) + 6;
          this.shake.decay = 0.78;
          this.shake.active = true;
          break;
        }
        case 'gravity-fall': {
          // Falling candy sparkles with physics
          for (const col of payload.columns) {
            for (const row of col.newRows) {
              if (row.fromRow != null && row.fromRow - row.r >= 2) {
                for (let s = 0; s < 3; s++) {
                  this.particles.push({
                    x: col.c * cellSize + cellSize / 2 + (Math.random() - 0.5) * cellSize * 0.4,
                    y: (row.r + 0.5) * cellSize,
                    vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
                    size: 1 + Math.random() * 2,
                    color: CANDY_DETAIL[col.color]?.bg1 || '#fff',
                    life: 0.3,
                    gravity: 0.3,
                    friction: 0.98,
                    shape: 'diamond',
                    glow: false,
                    rot: 0, rotSpeed: 0,
                    trail: false
                  });
                }
              }
            }
          }
          break;
        }
      }
    };

    // UI subscriber (Phase 2: tiered labels, combo multiplier display)
    const uiSubscriber = (event, payload) => {
      switch (event) {
        case 'match': {
          const labels = ['Nice!', 'Sweet!', 'Tasty!', 'Delicious!', 'Sugar Crush!'];
          const labelIdx = Math.min(4, Math.max(0, payload.matchSize - 3 + (payload.chainDepth - 1)));
          const label = labels[labelIdx] || `+${payload.score}`;
          this._showScorePop(payload.score, payload.center, label);
          this._updateUI();
          break;
        }
        case 'combo': {
          // Combo multiplier display: "x2!", "x3!", etc.
          const mult = payload.chainDepth || 1;
          const label = mult >= 5 ? 'Sugar Crush!' : `x${mult}!`;
          this._showScorePop(0, payload.center, label);
          this._updateUI();
          break;
        }
        case 'special-spawn':
        case 'special-activate':
        case 'explosion':
          this._showScorePop(payload.score, payload.center);
          this._updateUI();
          break;
        case 'level-clear':
          // handled by _showWin/_showLose directly
          break;
      }
    };

    // Render subscriber
    const renderSubscriber = (event, payload) => {
      switch (event) {
        case 'swap':
        case 'match':
        case 'move-fail':
        case 'special-activate':
          this._render();
          break;
      }
    };

    // Register all
    this.events.on('swap', audioSubscriber);
    this.events.on('move-fail', audioSubscriber);
    this.events.on('match', audioSubscriber);
    this.events.on('combo', audioSubscriber);
    this.events.on('special-spawn', audioSubscriber);
    this.events.on('special-activate', audioSubscriber);
    this.events.on('match', vfxSubscriber);
    this.events.on('special-activate', vfxSubscriber);
    this.events.on('explosion', vfxSubscriber);
    this.events.on('gravity-fall', vfxSubscriber);
    this.events.on('match', uiSubscriber);
    this.events.on('combo', uiSubscriber);
    this.events.on('special-spawn', uiSubscriber);
    this.events.on('special-activate', uiSubscriber);
    this.events.on('explosion', uiSubscriber);
    this.events.on('swap', renderSubscriber);
    this.events.on('match', renderSubscriber);
    this.events.on('move-fail', renderSubscriber);
    this.events.on('special-activate', renderSubscriber);
  }

  _initUI() {
    this.startBtn.addEventListener('click', () => this.start());
    canvas.addEventListener('mousedown', (e) => this._onPointer(e));
    canvas.addEventListener('touchstart', (e) => { e.preventDefault(); this._onPointer(e.touches[0]); }, {passive:false});
    canvas.addEventListener('touchmove', (e) => { e.preventDefault(); }, {passive:false});
    document.querySelectorAll('.powerup-btn').forEach(btn => { btn.addEventListener('click', () => this._usePowerup(btn.dataset.type)); });
  }

  start() {
    initAudio();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(()=>{});
    this.level = 1;
    this.totalScore = 0;
    this.startMusic();
    this._startLevel();
  }

  _startLevel() {
    const lvl = generateLevel(this.level);
    this.moves = lvl.moves; this.maxMoves = lvl.moves;
    this.target = lvl.target; this.levelScore = 0;
    this.comboCount = 0; this.colors = [...lvl.colors];
    this.obstacles = {};
    lvl.obstacles.forEach(o => { this.obstacles[`${o.r},${o.c}`] = {...o}; });
    this._generateBoard();
    this.state = 'selecting'; this.selected = null;
    this.overlay.classList.add('hidden');
    this._updateUI(); this._startRenderLoop();
  }

  _generateBoard() {
    this.board = [];
    for (let r = 0; r < ROWS; r++) {
      this.board[r] = [];
      for (let c = 0; c < COLS; c++) {
        let color, tries = 0;
        do {
          color = this.colors[Math.floor(Math.random() * this.colors.length)];
          tries++;
        } while (tries < 50 && (
          (c >= 2 && this.board[r][c-1]?.color === color && this.board[r][c-2]?.color === color) ||
          (r >= 2 && this.board[r-1]?.[c]?.color === color && this.board[r-2]?.[c]?.color === color)
        ));
        this.board[r][c] = { color, stripedH: false, stripedV: false, wrapped: false, colorBomb: false };
      }
    }
    this._removeExistingMatches();
  }

  _removeExistingMatches() {
    let found = true;
    while (found) {
      found = false;
      const matches = this._findAllMatches();
      if (matches.length > 0) {
        found = true;
        for (const {cells} of matches) for (const {r,c} of cells) this.board[r][c] = { color: this.colors[Math.floor(Math.random()*this.colors.length)] };
      }
    }
  }

  /* ─── RENDER ─── */
  _startRenderLoop() {
    if (this.animFrame) cancelAnimationFrame(this.animFrame);
    this.lastTime = performance.now();
    this._renderLoop(performance.now());
  }

  _renderLoop(t) {
    const dt = (t - this.lastTime) / 1000;
    this.lastTime = t;
    this._updateParticles(dt);
    this._render();

    /* decay shake after render */
    if (this.shake.active) {
      this.shake.intensity *= Math.pow(this.shake.decay, dt * 60);
      if (this.shake.intensity < 0.5) this.shake.active = false;
    }

    this._updateLightRays(dt);
    this.animFrame = requestAnimationFrame((t2) => this._renderLoop(t2));
  }

  _updateParticles(dt) {
    this.particles = this.particles.filter(p => {
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; p.vy += (p.gravity||0) * dt;
      if (p.rotSpeed) p.rot += p.rotSpeed * dt;
      if (p.trail && p.trailLife > 0) p.trailLife -= dt;
      return p.life > 0;
    });

    /* Trail dust */
    const now = performance.now();
    const trailDt = (now - this._particleLastTime) / 1000;
    if (trailDt > 0.016) {
      this._particleLastTime = now;
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        if (p.trail && p.life > 0.2 && Math.random() < 0.3) {
          this.particles.push({
            x: p.x + (Math.random()-0.5)*p.size, y: p.y + (Math.random()-0.5)*p.size,
            vx: (Math.random()-0.5)*50, vy: (Math.random()-0.5)*50,
            size: p.size * 0.3, color: p.color, life: 0.3, gravity: 0,
            shape: 'circle', glow: false, rot: 0, rotSpeed: 0, trail: false
          });
        }
      }
    }
  }

  _updateLightRays(dt) {
    this.lightRays = this.lightRays.filter(ray => { ray.life -= dt * 1.5; return ray.life > 0; });
  }

  render() { this._render(); }

  _render() {
    if (!ctx) return;
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    /* Screen shake */
    if (this.shake.active) {
      ctx.save();
      ctx.translate((Math.random()-0.5)*this.shake.intensity, (Math.random()-0.5)*this.shake.intensity);
    }

    /* Board background */
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#a8d8ea'); grad.addColorStop(0.5, '#8ecae6'); grad.addColorStop(1, '#a8d8ea');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);

    /* Grid lines */
    ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 1;
    for (let i = 0; i <= COLS; i++) { ctx.beginPath(); ctx.moveTo(i*cellSize, 0); ctx.lineTo(i*cellSize, h); ctx.stroke(); }
    for (let i = 0; i <= ROWS; i++) { ctx.beginPath(); ctx.moveTo(0, i*cellSize); ctx.lineTo(w, i*cellSize); ctx.stroke(); }

    /* Checkerboard overlay */
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.02)';
      ctx.fillRect(c * cellSize, r * cellSize, cellSize, cellSize);
    }

    /* Obstacles */
    for (const key in this.obstacles) {
      const [r,c] = key.split(',').map(Number);
      const o = this.obstacles[key];
      const cx = c*cellSize + cellSize/2, cy = r*cellSize + cellSize/2;
      if (o.type === 'chocolate') {
        ctx.fillStyle = '#4e342e'; ctx.fillRect(c*cellSize+1, r*cellSize+1, cellSize-2, cellSize-2);
        ctx.fillStyle = '#6d4c41'; ctx.beginPath(); ctx.arc(cx, cy, cellSize*0.3, 0, Math.PI*2); ctx.fill();
      } else if (o.type === 'checkered') {
        ctx.fillStyle = `rgba(141,110,99,${o.hp * 0.5})`; ctx.fillRect(c*cellSize+1, r*cellSize+1, cellSize-2, cellSize-2);
        ctx.strokeStyle = '#5d4037'; ctx.lineWidth = 2; ctx.strokeRect(c*cellSize+2, r*cellSize+2, cellSize-4, cellSize-4);
      } else if (o.type === 'jelly') {
        ctx.fillStyle = `rgba(124,77,255,${o.hp * 0.35})`; ctx.fillRect(c*cellSize+1, r*cellSize+1, cellSize-2, cellSize-2);
        ctx.fillStyle = '#b388ff'; ctx.beginPath(); ctx.arc(cx, cy, cellSize*0.2, 0, Math.PI*2); ctx.fill();
      } else if (o.type === 'ice') {
        ctx.save(); ctx.fillStyle = 'rgba(200,240,255,0.55)'; ctx.fillRect(c*cellSize+2, r*cellSize+2, cellSize-4, cellSize-4);
        ctx.beginPath(); ctx.moveTo(cx-cellSize*0.2,cy-cellSize*0.25); ctx.lineTo(cx+cellSize*0.05,cy+cellSize*0.05); ctx.lineTo(cx-cellSize*0.1,cy+cellSize*0.15);
        ctx.moveTo(cx+cellSize*0.15,cy-cellSize*0.2); ctx.lineTo(cx+cellSize*0.25,cy+cellSize*0.25);
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(1, cellSize*0.06); ctx.stroke(); ctx.restore();
      } else { ctx.fillStyle = '#ff00ff'; ctx.fillRect(c*cellSize+1, r*cellSize+1, cellSize-2, cellSize-2); }
    }

    /* Candies */
    const t = performance.now() / 1000;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const candy = this.board[r]?.[c]; if (!candy) continue;
      const x = c*cellSize, y = r*cellSize;
      const pad = cellSize * 0.08, sz = cellSize - pad*2;
      const cx = x + cellSize/2, cy = y + cellSize/2;
      const base = CANDY_DETAIL[candy.color]; if (!base) continue;

      ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
      const g = ctx.createRadialGradient(cx-cellSize*0.2, cy-cellSize*0.2, 0, cx, cy, cellSize*0.5);
      g.addColorStop(0, base.bg1); g.addColorStop(1, base.bg2);
      ctx.fillStyle = g;
      const radius = sz * 0.42;
      ctx.beginPath(); this._drawCandyShape(ctx, cx, cy, radius, candy); ctx.fill();

      ctx.shadowColor = 'transparent';
      const shine = ctx.createRadialGradient(cx-cellSize*0.15, cy-cellSize*0.15, 0, cx, cy, radius);
      shine.addColorStop(0, 'rgba(255,255,255,0.4)'); shine.addColorStop(0.5, 'rgba(255,255,255,0.1)'); shine.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = shine;
      ctx.beginPath(); this._drawCandyShape(ctx, cx, cy, radius, candy); ctx.fill();

      this._drawCandyDetail(ctx, cx, cy, radius, candy, t);

      if (candy.stripedH) {
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2;
        for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(cx+i*cellSize*0.12, cy-cellSize*0.25); ctx.lineTo(cx+i*cellSize*0.12, cy+cellSize*0.25); ctx.stroke(); }
      }
      if (candy.stripedV) {
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2;
        for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(cx-cellSize*0.25, cy+i*cellSize*0.12); ctx.lineTo(cx+cellSize*0.25, cy+i*cellSize*0.12); ctx.stroke(); }
      }
      if (candy.wrapped) {
        ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; ctx.setLineDash([3,3]);
        ctx.strokeRect(x+pad, y+pad, sz, sz); ctx.setLineDash([]);
      }
      if (candy.colorBomb) {
        ctx.fillStyle = 'rgba(255,255,255,0.15)';
        ctx.beginPath(); ctx.arc(cx + Math.sin(t*3)*3, cy + Math.cos(t*2)*3, radius*0.3, 0, Math.PI*2); ctx.fill();
      }
      if (this.selected && this.selected.r === r && this.selected.c === c) {
        // Sparkle ring: rotating sparkle ring around selected candy
        ctx.save(); ctx.translate(cx, cy);
        const ringR = radius + 6;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + t * 2;
          const sx = Math.cos(a) * ringR, sy = Math.sin(a) * ringR;
          const sparkleAlpha = 0.5 + 0.5 * Math.sin(t * 6 + i);
          ctx.fillStyle = `rgba(255,255,255,${sparkleAlpha})`;
          ctx.beginPath();
          // 4-point star
          for (let j = 0; j < 8; j++) {
            const sr2 = j % 2 === 0 ? 3 : 1.2;
            const sa = (j / 8) * Math.PI * 2;
            const px = sx + Math.cos(sa) * sr2, py = sy + Math.sin(sa) * sr2;
            j === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
          }
          ctx.closePath(); ctx.fill();
        }
        ctx.restore();
      }
    }

    /* Light Rays */
    if (this.lightRays.length > 0) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const ray of this.lightRays) {
        const alpha = ray.life * 0.6;
        const g2 = ctx.createLinearGradient(ray.cx, ray.cy, ray.cx + Math.cos(ray.angle)*ray.length, ray.cy + Math.sin(ray.angle)*ray.length);
        g2.addColorStop(0, ray.color + hexAlpha(alpha));
        g2.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.strokeStyle = g2; ctx.lineWidth = ray.width * ray.life;
        ctx.beginPath(); ctx.moveTo(ray.cx, ray.cy);
        ctx.lineTo(ray.cx + Math.cos(ray.angle)*ray.length, ray.cy + Math.sin(ray.angle)*ray.length);
        ctx.stroke();
      }
      ctx.restore();
    }

    /* Particles */
    for (const p of this.particles) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      const sz = p.size * Math.max(0.3, p.life);
      if (p.glow) { ctx.shadowColor = p.color; ctx.shadowBlur = sz * 1.5; }
      switch (p.shape) {
        case 'circle':
          ctx.beginPath(); ctx.arc(0, 0, sz, 0, Math.PI*2); ctx.fillStyle = p.color; ctx.fill(); break;
        case 'star':
          this._drawStar(ctx, 0, 0, sz, 5); ctx.fillStyle = p.color; ctx.fill(); break;
        case 'diamond':
          ctx.beginPath(); ctx.moveTo(0,-sz); ctx.lineTo(sz*0.6,0); ctx.lineTo(0,sz); ctx.lineTo(-sz*0.6,0); ctx.closePath();
          ctx.fillStyle = p.color; ctx.fill(); break;
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    /* Flash overlay */
    if (this.flashAlpha > 0) { ctx.fillStyle = `rgba(255,255,255,${this.flashAlpha})`; ctx.fillRect(0, 0, w, h); }

    if (this.shake.active) ctx.restore();
  }

  _drawStar(ctx, cx, cy, r, points) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const radius = i % 2 === 0 ? r : r * 0.4;
      const angle = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(angle) * radius, y = cy + Math.sin(angle) * radius;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  _drawCandyShape(ctx, cx, cy, r, candy) {
    const shape = CANDY_DETAIL[candy.color]?.shape || 'circle';
    ctx.beginPath();
    switch (shape) {
      case 'bean': ctx.ellipse(cx, cy, r*1.1, r*0.72, 0, 0, Math.PI*2); break;
      case 'oval': ctx.ellipse(cx, cy, r*0.75, r*1.05, 0, 0, Math.PI*2); break;
      case 'teardrop':
        ctx.moveTo(cx, cy-r*0.6); ctx.bezierCurveTo(cx+r,cy-r*0.6,cx+r*0.9,cy+r*0.8,cx,cy+r*0.95);
        ctx.bezierCurveTo(cx-r*0.9,cy+r*0.8,cx-r,cy-r*0.6,cx,cy-r*0.6); ctx.closePath(); break;
      case 'square':
        ctx.moveTo(cx-r,cy-r*0.7); ctx.lineTo(cx-r,cy+r*0.7); ctx.quadraticCurveTo(cx-r,cy+r*0.7,cx-r*0.7,cy+r);
        ctx.lineTo(cx+r*0.7,cy+r); ctx.quadraticCurveTo(cx+r,cy+r,cx+r,cy+r*0.7);
        ctx.lineTo(cx+r,cy-r*0.7); ctx.quadraticCurveTo(cx+r,cy-r,cx+r*0.7,cy-r);
        ctx.lineTo(cx-r*0.7,cy-r); ctx.quadraticCurveTo(cx-r,cy-r,cx-r,cy-r*0.7); ctx.closePath(); break;
      case 'hex':
        for (let i = 0; i < 6; i++) {
          const oR = r*0.95, iR = r*0.5;
          const a1 = (i/6)*Math.PI*2-Math.PI/2, a2 = ((i+0.5)/6)*Math.PI*2-Math.PI/2;
          i===0 ? ctx.moveTo(cx+Math.cos(a1)*oR, cy+Math.sin(a1)*oR) : ctx.lineTo(cx+Math.cos(a1)*oR, cy+Math.sin(a1)*oR);
          ctx.lineTo(cx+Math.cos(a2)*iR, cy+Math.sin(a2)*iR);
        } ctx.closePath(); break;
      default: ctx.arc(cx, cy, r, 0, Math.PI*2); break;
    }
  }

  _drawCandyDetail(ctx, cx, cy, r, candy, t) {
    ctx.save(); ctx.globalAlpha = 0.6;
    const detail = CANDY_DETAIL[candy.color];
    if (candy.wrapped) {
      ctx.strokeStyle='#fff'; ctx.lineWidth=r*0.15;
      ctx.beginPath(); ctx.moveTo(cx-r,cy); ctx.lineTo(cx+r,cy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx,cy-r); ctx.lineTo(cx,cy+r); ctx.stroke();
    } else if (candy.stripedH) {
      ctx.strokeStyle='#fff'; ctx.lineWidth=r*0.12;
      for (let i=-2;i<=2;i++){ctx.beginPath();ctx.moveTo(cx-r,cy+i*r*0.35);ctx.lineTo(cx+r,cy+i*r*0.35);ctx.stroke();}
    } else if (candy.stripedV) {
      ctx.strokeStyle='#fff'; ctx.lineWidth=r*0.12;
      for (let i=-2;i<=2;i++){ctx.beginPath();ctx.moveTo(cx+i*r*0.35,cy-r);ctx.lineTo(cx+i*r*0.35,cy+r);ctx.stroke();}
    } else if (detail.detail==='swirl') {
      ctx.strokeStyle='#fff'; ctx.lineWidth=2;
      for (let a=0;a<Math.PI*4;a+=0.1){const sr=r*0.3+a*r*0.08;ctx.beginPath();ctx.arc(cx+Math.cos(a+t)*sr*0.3,cy+Math.sin(a+t)*sr*0.3,1,0,Math.PI*2);ctx.stroke();}
    } else if (detail.detail==='dots') {
      ctx.fillStyle='#fff';
      for (let a=0;a<6;a++){const a2=(a/6)*Math.PI*2+t;ctx.beginPath();ctx.arc(cx+Math.cos(a2)*r*0.4,cy+Math.sin(a2)*r*0.4,2,0,Math.PI*2);ctx.fill();}
    } else if (detail.detail==='star') {
      ctx.fillStyle='#fff';
      for (let i=0;i<4;i++){const a=i*Math.PI/2+t*0.001;ctx.beginPath();ctx.arc(cx+Math.cos(a)*r*0.35,cy+Math.sin(a)*r*0.35,2.5,0,Math.PI*2);ctx.fill();}
    } else if (detail.detail==='leaf') {
      ctx.fillStyle='rgba(255,255,255,0.3)'; ctx.beginPath(); ctx.ellipse(cx,cy,r*0.15,r*0.5,Math.PI/4,0,Math.PI*2); ctx.fill();
    } else if (detail.detail==='wave') {
      ctx.strokeStyle='#fff'; ctx.lineWidth=2;
      for(let y=-r*0.6;y<r*0.6;y+=4){ctx.beginPath();for(let x=-r*0.8;x<r*0.8;x+=2){const yy=y+Math.sin(x*0.3+t)*3;x===-r*0.8?ctx.moveTo(cx+x,cy+yy):ctx.lineTo(cx+x,cy+yy);}ctx.stroke();}
    } else if (detail.detail==='sparkle') {
      ctx.fillStyle='#fff'; const sx=cx+Math.sin(t*2)*r*0.2,sy=cy+Math.cos(t*2)*r*0.2;
      ctx.beginPath();ctx.arc(sx,sy,3,0,Math.PI*2);ctx.fill();
    }
    ctx.restore();
  }

  /* ─── INTERACTION ─── */
  _onPointer(e) {
    if (this.state !== 'selecting') return;
    if (Date.now() - (this._lastPointerTime||0) < 200) return;
    this._lastPointerTime = Date.now();
    const rect = canvas.getBoundingClientRect();
    const c = Math.floor((e.clientX - rect.left) / cellSize);
    const r = Math.floor((e.clientY - rect.top) / cellSize);
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return;
    if (!this.selected) { this.selected = {r, c}; this._render(); return; }
    const dr = Math.abs(this.selected.r - r), dc = Math.abs(this.selected.c - c);
    if ((dr === 1 && dc === 0) || (dr === 0 && dc === 1)) {
      const sr = this.selected.r, sc = this.selected.c;
      this.selected = null;
      this._swapCandies(sr, sc, r, c);
    } else { this.selected = {r, c}; this._render(); }
  }

  /* ─── GAME LOGIC ─── */
  async _swapCandies(r1, c1, r2, c2) {
    this.state = 'animating'; this.events.emit('swap', { r1, c1, r2, c2 }); this.events.emit('render', null);
    [this.board[r1][c1], this.board[r2][c2]] = [this.board[r2][c2], this.board[r1][c1]];
    const matches = this._findAllMatches();
    if (matches.length > 0) {
      this.moves--;
      await this._processMatches(matches);
    } else {
      [this.board[r1][c1], this.board[r2][c2]] = [this.board[r2][c2], this.board[r1][c1]];
      this.events.emit('move-fail', { r1, c1, r2, c2 }); this.events.emit('render', null); this.state = 'selecting'; this._checkGameState();
    }
  }

  _findAllMatches() {
    const visited = Array.from({length: ROWS}, () => Array(COLS).fill(false));
    const matches = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (visited[r][c] || !this.board[r][c]) continue;
      let hc = c; while (hc+1 < COLS && this.board[r][hc+1]?.color === this.board[r][c]?.color) hc++;
      if (hc - c >= 2) { const cells = []; for (let cc = c; cc <= hc; cc++) { cells.push({r, c:cc}); visited[r][cc] = true; } matches.push({cells, dir:'h'}); }
      let vr = r; while (vr+1 < ROWS && this.board[vr+1]?.[c]?.color === this.board[r][c]?.color) vr++;
      if (vr - r >= 2) { const cells = []; for (let rr = r; rr <= vr; rr++) { cells.push({r:rr, c}); visited[rr][c] = true; } matches.push({cells, dir:'v'}); }
    }
    return matches;
  }

  async _processMatches(matches) {
    let hasSpecial = false, hasColorBomb = false;
    for (const m of matches) for (const {r,c} of m.cells) {
      const candy = this.board[r][c];
      if (candy?.wrapped) hasSpecial = true;
      if (candy?.colorBomb) { hasColorBomb = true; }
      if (candy?.stripedH || candy?.stripedV) hasSpecial = true;
    }

    if (hasColorBomb) { await this._triggerColorBomb(null, matches); return; }

    const allCells = new Set();
    for (const m of matches) for (const {r,c} of m.cells) allCells.add(`${r},${c}`);

    this.comboCount++;
    const multiplier = Math.max(1, this.comboCount);
    const totalMatchCells = allCells.size;
    let scoreGained = totalMatchCells * 10 * multiplier;

    /* Match center */
    let cxSum = 0, cySum = 0;
    for (const key of allCells) { const [r,c] = key.split(',').map(Number); cxSum += c*cellSize+cellSize/2; cySum += r*cellSize+cellSize/2; }
    const matchCenter = { x: cxSum/allCells.size, y: cySum/allCells.size };

    /* Enhanced particles */
    for (const key of allCells) {
      const [r,c] = key.split(',').map(Number);
      const candy = this.board[r][c]; if (!candy) continue;
      const px = c*cellSize + cellSize/2, py = r*cellSize + cellSize/2;
      const pType = totalMatchCells >= 5 ? 2 : (totalMatchCells >= 4 ? 1 : 0);
      this.particles.push(...spawnManyParticles(px, py, candy.color, pType));
    }

    this.levelScore += scoreGained;
    this.totalScore += scoreGained;

    const first = [...allCells][0].split(',').map(Number);
    const [sr, sc] = first;
    this.board[sr][sc] = this._determineSpecial(matches);
    for (const key of allCells) {
      const [r,c] = key.split(',').map(Number);
      if (!(r === sr && c === sc)) this.board[r][c] = null;
    }

    /* Emit events instead of inline juice */
    this.events.emit('match', { cells: [...allCells].map(s => { const [r,c] = s.split(',').map(Number); return {r,c}; }), matchSize: totalMatchCells, chainDepth: this.comboCount, isCascade: false, x: matchCenter.x, y: matchCenter.y, score: scoreGained, center: matchCenter });
    if (multiplier > 1) this.events.emit('combo', { chainDepth: this.comboCount, totalCellsMatched: totalMatchCells });
    if (hasSpecial) this.events.emit('special-spawn', { r: sr, c: sc, type: this.board[sr][sc].wrapped ? 'wrapped' : (this.board[sr][sc].stripedH ? 'stripedH' : (this.board[sr][sc].stripedV ? 'stripedV' : 'colorBomb')) });

    /* Screen shake (direct set after event for performance) */
    const isSpecial = checkSpecialMatch(matches);
    const shakeIntensity = isSpecial || totalMatchCells >= 5 ? 7 : 4;
    const shakeExtra = multiplier >= 3 ? Math.min(5, (multiplier - 2) * 2) : 0;
    if (totalMatchCells >= 4 || isSpecial) {
      this.shake.intensity = Math.min(12, shakeIntensity + shakeExtra);
      this.shake.decay = isSpecial || totalMatchCells >= 5 ? 0.75 : 0.80;
      this.shake.active = true;
    }

    /* Light rays + flash (direct set after event for performance) */
    if (isSpecial) {
      this.flashAlpha = 0.15;
    }

    this.events.emit('render', null);

    await this._applyGravity(); this._render();

    const cascadeMatches = this._findAllMatches();
    if (cascadeMatches.length > 0) {
      await this._processMatches(cascadeMatches);
    } else {
      this.comboCount = 0; this.state = 'selecting'; this._checkGameState();
    }
  }

  _determineSpecial(matches) {
    for (const m of matches) if (m.cells.length >= 5) return { color: this.board[m.cells[0].r][m.cells[0].c].color, colorBomb: true };
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (this._countInRow(r, c, 'h') >= 2 && this._countInCol(r, c, 'v') >= 2)
        return { color: this.board[r][c].color, wrapped: true };
    }
    for (const m of matches) if (m.cells.length === 4) return { color: this.board[m.cells[0].r][m.cells[0].c].color, stripedH: m.dir==='h', stripedV: m.dir==='v' };
    return { color: this.board[matches[0].cells[0].r][matches[0].cells[0].c].color };
  }

  _countInRow(r, c) {
    if (!this.board[r]?.[c]) return 0;
    const color = this.board[r][c].color; let count = 1;
    for (let d = -1; d <= 1; d += 2) for (let i = 1; i < COLS; i++) { const nc = c+d*i; if (nc<0||nc>=COLS||this.board[r][nc]?.color!==color) break; count++; }
    return count;
  }
  _countInCol(r, c) {
    if (!this.board[r]?.[c]) return 0;
    const color = this.board[r][c].color; let count = 1;
    for (let d = -1; d <= 1; d += 2) for (let i = 1; i < ROWS; i++) { const nr = r+d*i; if (nr<0||nr>=ROWS||this.board[nr]?.[c]?.color!==color) break; count++; }
    return count;
  }

  async _triggerColorBomb(cb, matches) {
    const colorCounts = {};
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const candy = this.board[r][c];
      if (candy?.color) colorCounts[candy.color] = (colorCounts[candy.color]||0) + 1;
    }
    const targetColor = Object.entries(colorCounts).sort((a,b)=>b[1]-a[1])[0]?.[0] || this.colors[0];

    this.comboCount++;
    const mult = Math.max(1, this.comboCount);
    let scoreGained = 0;

    let cxSum = 0, cySum = 0, cc = 0;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (this.board[r][c]?.color === targetColor) { cxSum += c; cySum += r; cc++; }
    }
    const centerX = cc ? cxSum/cc : 0, centerY = cc ? cySum/cc : 0;
    const centerPx = centerX * cellSize + cellSize/2, centerPy = centerY * cellSize + cellSize/2;

    /* Emit event for color bomb destruction */
    this.events.emit('special-activate', { type: 'colorBomb', cx: centerPx, cy: centerPy, destroyedCells: [] });

    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (this.board[r][c]?.color === targetColor) {
        const px = c*cellSize+cellSize/2, py = r*cellSize+cellSize/2;
        this.particles.push(...spawnManyParticles(px, py, targetColor, 2));
        this.board[r][c] = null;
      }
    }

    scoreGained = Object.values(colorCounts).reduce((a,b)=>a+b, 0) * 20 * mult;
    this.levelScore += scoreGained; this.totalScore += scoreGained;

    /* Emit events for color bomb activation */
    const destroyedCells = Object.entries(colorCounts).flatMap(([color]) => {
      const cells = [];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        if (this.board[r]?.[c]?.color === color) cells.push({r, c, color});
      }
      return cells;
    });
    this.events.emit('special-activate', {
      type: 'colorBomb',
      cx: centerPx,
      cy: centerPy,
      destroyedCells,
      score: scoreGained,
      center: {x: centerPx, y: centerPy}
    });
    this.events.emit('render', null);
    this.events.emit('ui-update', null);
    await this._applyGravity(); this.events.emit('render', null);
    const cm = this._findAllMatches();
    if (cm.length > 0) await this._processMatches(cm);
    else { this.comboCount = 0; this.state = 'selecting'; this._checkGameState(); }
  }

  async _applyGravity() {
    for (let c = 0; c < COLS; c++) {
      let writeRow = ROWS - 1;
      for (let r = ROWS - 1; r >= 0; r--) {
        if (this.board[r][c]) {
          this.board[writeRow][c] = this.board[r][c];
          if (writeRow !== r) this.board[r][c] = null;
          writeRow--;
        }
      }
      for (let r = writeRow; r >= 0; r--) {
        this.board[r][c] = { color: this.colors[Math.floor(Math.random()*this.colors.length)], fromTop: true, offsetY: -cellSize*(writeRow-r+1) };
        /* Falling candy sparkles */
        if (writeRow - r >= 2) {
          for (let s = 0; s < 3; s++) {
            this.particles.push({
              x: c*cellSize+cellSize/2+(Math.random()-0.5)*cellSize*0.4+(Math.random()-0.5)*8,
              y: (r+0.5)*cellSize+(Math.random()-0.5)*8,
              vx: (Math.random()-0.5)*30, vy: (Math.random()-0.5)*30,
              size: 1+Math.random()*2, color: CANDY_DETAIL[this.board[r][c].color]?.bg1||'#fff',
              life: 0.2+Math.random()*0.2, gravity: 0,
              shape:'circle', glow:false, rot:0, rotSpeed:0, trail:false
            });
          }
        }
      }
    }
    const fallDuration = 250, startTime = performance.now();
    await new Promise(resolve => {
      const animate = (t) => {
        const progress = Math.min((t - startTime) / fallDuration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
          if (this.board[r][c]?.fromTop) this.board[r][c].renderY = eased * cellSize * (this.board[r][c].origRow - r);
        }
        this._render();
        if (progress < 1) requestAnimationFrame(animate);
        else { for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (this.board[r][c]?.fromTop) delete this.board[r][c].fromTop; resolve(); }
      };
      requestAnimationFrame(animate);
    });
  }

  /* ─── POWER-UPS ─── */
  _usePowerup(type) {
    if (this.state !== 'selecting' || this.powerups[type] <= 0) return;
    this.powerups[type]--; this._updateUI();
    if (type === 'hammer') { this.state = 'hammer_selecting'; this._render(); }
    else if (type === 'shuffle') { this._shuffleBoard(); }
    else if (type === 'bomb') { this._explodeCenter(); }
    else if (type === 'colorbomb') {
      if (this.selected) {
        this.board[this.selected.r][this.selected.c] = { color: this.colors[Math.floor(Math.random()*this.colors.length)], colorBomb: true };
        this._render();
      }
    }
  }

  _shuffleBoard() {
    const candies = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (this.board[r][c]) candies.push({...this.board[r][c]});
    for (let i = candies.length - 1; i > 0; i--) { const j = Math.floor(Math.random()*(i+1)); [candies[i],candies[j]] = [candies[j],candies[i]]; }
    let idx = 0; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (this.board[r][c]) this.board[r][c] = candies[idx++];
    this._removeExistingMatches(); this._render();
  }

  _explodeCenter() {
    const cr = Math.floor(ROWS/2), cc = Math.floor(COLS/2);
    let score = 0;
    let cxSum = 0, cySum = 0, count = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const nr = cr+dr, nc = cc+dc;
      if (nr<0||nr>=ROWS||nc<0||nc>=COLS) continue; count++;
      cxSum += nc; cySum += nr;
      const candy = this.board[nr][nc]; if (!candy) continue;
      const px = nc*cellSize+cellSize/2, py = nr*cellSize+cellSize/2;
      this.particles.push(...spawnManyParticles(px, py, candy.color, 2));
      this.board[nr][nc] = null; score += 10;
    }
    const centerPx = (cxSum/count||1)*cellSize+cellSize/2, centerPy = (cySum/count||1)*cellSize+cellSize/2;

    /* Emit explosion event — subscribers handle all VFX */
    const cellsForEvent = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const nr = cr+dr, nc = cc+dc;
      if (nr<0||nr>=ROWS||nc<0||nc>=COLS) continue;
      if (this.board[nr][nc]) cellsForEvent.push({r:nr, c:nc, color:this.board[nr][nc].color});
    }
    this.events.emit('explosion', { cx: centerPx, cy: centerPy, cells: cellsForEvent, score, center: {x:centerPx, y:centerPy} });
    this.events.emit('render', null);
    this.events.emit('ui-update', { score: score, center: {x:centerPx, y:centerPy} });

    /* Direct game state (not juice) */
    this.shake.intensity = 6; this.shake.decay = 0.78; this.shake.active = true;
    this.levelScore += score; this.totalScore += score;
    this._checkGameState();
  }

  /* ─── FX: Score Popup ─── */
  _showScorePop(score, pos, label) {
    const el = document.createElement('div');
    el.className = 'score-pop' + (score > 500 ? ' tier-pink' : score > 300 ? ' tier-orange' : score > 100 ? ' tier-yellow' : '');
    el.textContent = label ? label + ' +' + score : '+' + score;
    const x = pos?.x ?? (window.innerWidth/2 - 30);
    const y = pos?.y ?? (window.innerHeight * 0.4);
    el.style.left = (x + (canvas?.getBoundingClientRect()?.left || 0)) + 'px';
    el.style.top = (y + (canvas?.getBoundingClientRect()?.top || 0)) + 'px';
    document.body.appendChild(el);
    // Bounce animation: scale pulse 1.0→1.3→1.0 over 300ms + float up 40px over 800ms
    el.style.transition = 'none';
    el.style.transform = 'scale(1.0)';
    el.style.animation = 'scorePopBounce 800ms cubic-bezier(0.34,1.56,0.64,1) forwards';
    setTimeout(() => el.remove(), 1000);
  }

  /* ─── BGM ─── */
  startMusic() {
    if (!audioCtx || audioCtx.state !== 'running') return;
    if (this._bgmRunning) return;
    this._bgmRunning = true;
    // Generate BGM AudioBuffer (procedural 4-beat loop)
    if (!bgmAudioBuffer) generateBgmBuffer();
    if (bgmAudioBuffer) {
      this._bgmSource = audioCtx.createBufferSource();
      this._bgmSource.buffer = bgmAudioBuffer;
      this._bgmSource.loop = true;
      const gain = audioCtx.createGain();
      gain.gain.value = 0.4;
      this._bgmSource.connect(gain);
      gain.connect(audioCtx.destination);
      this._bgmSource.start();
      this._bgmGain = gain;
    }
    this._bgmBeat = 0;
    this._bgmNextBeatTime = audioCtx.currentTime + 0.05;
    scheduleBGM();
  }
  stopMusic() { 
    this._bgmRunning = false; this._bgmBeat = 0;
    if (this._bgmSource) { try { this._bgmSource.stop(); } catch(e) {}
      this._bgmSource.disconnect(); this._bgmSource = null; }
  }
  pauseMusic() {
    if (this._bgmPaused) return;
    this._bgmPaused = true;
    if (this._bgmResumeTimeout) clearTimeout(this._bgmResumeTimeout);
  }
  resumeMusic(delayMs) {
    const d = delayMs || 300;
    if (this._bgmResumeTimeout) clearTimeout(this._bgmResumeTimeout);
    this._bgmResumeTimeout = setTimeout(() => {
      if (this._bgmPaused) {
        this._bgmPaused = false;
      }
    }, d);
  }

  /* ─── GAME STATE ─── */
  _checkGameState() {
    if (this.levelScore >= this.target) this._showWin();
    else if (this.moves <= 0) this._showLose();
    else if (!this._hasValidMoves()) this._shuffleBoard();
  }

  _hasValidMoves() {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const candy = this.board[r][c]; if (!candy) continue;
      if (c+1 < COLS) {
        [this.board[r][c],this.board[r][c+1]]=[this.board[r][c+1],this.board[r][c]];
        if (this._findAllMatches().length > 0) { [this.board[r][c],this.board[r][c+1]]=[this.board[r][c+1],this.board[r][c]]; return true; }
        [this.board[r][c],this.board[r][c+1]]=[this.board[r][c+1],this.board[r][c]];
      }
      if (r+1 < ROWS) {
        [this.board[r][c],this.board[r+1][c]]=[this.board[r+1][c],this.board[r][c]];
        if (this._findAllMatches().length > 0) { [this.board[r][c],this.board[r+1][c]]=[this.board[r+1][c],this.board[r][c]]; return true; }
        [this.board[r][c],this.board[r+1][c]]=[this.board[r+1][c],this.board[r][c]];
      }
    }
    return false;
  }

  _showWin() {
    this.state = 'done'; this.stopMusic();
    this.overlayTitle.textContent = 'LEVEL COMPLETE!';
    this.overlaySubtitle.textContent = `On to level ${this.level + 1}`;
    this.overlayStats.style.display = 'block';
    this.finalScore.textContent = this.totalScore; this.finalTarget.textContent = this.target;
    this.finalCombos.textContent = this.comboCount;
    this.startBtn.textContent = 'NEXT LEVEL';
    this.overlay.classList.remove('hidden'); this._updateUI();
  }

  _showLose() {
    this.state = 'done'; this.stopMusic();
    this.overlayTitle.textContent = 'OUT OF MOVES';
    this.overlaySubtitle.textContent = 'Try again!';
    this.overlayStats.style.display = 'block';
    this.finalScore.textContent = this.totalScore; this.finalTarget.textContent = this.target;
    this.finalCombos.textContent = this.comboCount;
    this.startBtn.textContent = 'RETRY';
    this.overlay.classList.remove('hidden'); this._updateUI();
  }

  _updateUI() {
    this.scoreDisplay.textContent = this.totalScore;
    this.movesDisplay.textContent = this.moves;
    const pct = Math.min(100, (this.levelScore / this.target) * 100);
    this.progressFill.style.width = pct + '%';
    this.targetDisplay.textContent = `Target: ${this.target}`;
    this.levelLabel.textContent = `LEVEL ${this.level}`;
    document.getElementById('hammerCount').textContent = this.powerups.hammer;
    document.getElementById('shuffleCount').textContent = this.powerups.shuffle;
    document.getElementById('bombCount').textContent = this.powerups.bomb;
    document.getElementById('colorbombCount').textContent = this.powerups.colorbomb;
  }
}

/* ─── INIT ─── */
let game;
window.addEventListener('DOMContentLoaded', () => {
  setupCanvas();
  game = new CandyCrushGame();
  game.state = 'start';
  game.overlay.classList.remove('hidden');
  game._render();
});
