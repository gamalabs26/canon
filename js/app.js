/* ═══════════════════════════════════════════════
   CANON — La orquesta que nunca repite.
   Motor de composición infinita:
   · Armonía funcional (grafo de funciones tonales)
   · Modulación por círculo de quintas
   · 4 voces: cuerdas, bajo, arpa, canto
   · TODO sintetizado — ni un sample, ni la reverb
   · Partitura pintada en vivo (río de notas)
   ═══════════════════════════════════════════════ */

'use strict';

/* ─────────── TEORÍA ─────────── */

const NOTE_ES = ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];   /* eólico */
const ROMAN_MAJ = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'];
const ROMAN_MIN = ['i', 'ii°', '♭III', 'iv', 'v', '♭VI', '♭VII'];

/* grafo de funciones: a dónde puede ir cada grado (índices 0-6) */
const FLOW_MAJ = {
  0: [3, 4, 5, 1, 2], 1: [4, 6, 4], 2: [5, 3], 3: [4, 0, 1, 6],
  4: [0, 5, 0, 3], 5: [3, 1, 4, 2], 6: [0, 4],
};
const FLOW_MIN = {
  0: [3, 5, 6, 1, 4], 1: [4, 6], 2: [5, 6, 3], 3: [4, 0, 6],
  4: [0, 5, 0], 5: [3, 1, 6], 6: [0, 4, 2],
};

const state = {
  root: 9,               /* La */
  minor: true,
  degree: 0,
  bar: 0,
  barsInPhrase: 4,
  phraseCount: 0,
  bpm: 66,
  density: 1,            /* 0 tenue, 1 media, 2 plena */
  playing: false,
  notesPlayed: 0,
};

function scale() { return state.minor ? MINOR : MAJOR; }
function keyName() {
  return NOTE_ES[state.root] + (state.minor ? ' menor' : ' mayor');
}
function chordName() {
  const rn = (state.minor ? ROMAN_MIN : ROMAN_MAJ)[state.degree];
  const rootPc = (state.root + scale()[state.degree]) % 12;
  return NOTE_ES[rootPc] + ' · ' + rn;
}
function degreesToMidi(deg, oct) {
  const sc = scale();
  const o = Math.floor(deg / 7), d = ((deg % 7) + 7) % 7;
  return 12 * (oct + o) + state.root + sc[d];
}
function chordTones(degree) {
  return [degree, degree + 2, degree + 4];  /* tríada por terceras del modo */
}
function midiToFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }

function nextDegree() {
  const flow = state.minor ? FLOW_MIN : FLOW_MAJ;
  const opts = flow[state.degree];
  return opts[Math.floor(Math.random() * opts.length)];
}

function modulate() {
  /* vecinos del círculo de quintas o relativo */
  const moves = [
    () => { state.root = (state.root + 7) % 12; },                      /* dominante */
    () => { state.root = (state.root + 5) % 12; },                      /* subdominante */
    () => {                                                              /* relativo */
      if (state.minor) { state.root = (state.root + 3) % 12; state.minor = false; }
      else { state.root = (state.root + 9) % 12; state.minor = true; }
    },
  ];
  moves[Math.floor(Math.random() * moves.length)]();
  state.degree = 0;
  flashKey();
}

/* ─────────── AUDIO ─────────── */

let AC = null, master = null, reverb = null, wetGain = null;

function makeReverbIR(ctx, seconds = 3.2, decay = 2.4) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
  }
  return buf;
}

function initAudio() {
  AC = new (window.AudioContext || window.webkitAudioContext)();
  master = AC.createGain();
  master.gain.value = 0.85;
  const comp = AC.createDynamicsCompressor();
  comp.threshold.value = -18; comp.ratio.value = 3;
  master.connect(comp); comp.connect(AC.destination);
  reverb = AC.createConvolver();
  reverb.buffer = makeReverbIR(AC);
  wetGain = AC.createGain();
  wetGain.gain.value = 0.45;
  reverb.connect(wetGain); wetGain.connect(master);
}

function out(node, wet = 0.5, pan = 0) {
  const p = AC.createStereoPanner ? AC.createStereoPanner() : null;
  const dry = AC.createGain(); dry.gain.value = 1 - wet * 0.4;
  if (p) { p.pan.value = pan; node.connect(p); p.connect(dry); p.connect(reverb); }
  else { node.connect(dry); node.connect(reverb); }
  dry.connect(master);
}

/* cuerdas: 2 sierras desafinadas + lowpass, ataque lento */
function strings(midi, t, dur, vel = 0.05, pan = 0) {
  const f = midiToFreq(midi);
  const g = AC.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vel, t + Math.min(1.4, dur * 0.4));
  g.gain.setValueAtTime(vel, t + dur - 0.9);
  g.gain.linearRampToValueAtTime(0, t + dur + 1.6);
  const lp = AC.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.4;
  const o1 = AC.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = f * 0.997;
  const o2 = AC.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = f * 1.004;
  o1.connect(lp); o2.connect(lp); lp.connect(g);
  out(g, 0.7, pan);
  o1.start(t); o2.start(t);
  o1.stop(t + dur + 1.8); o2.stop(t + dur + 1.8);
}

/* bajo: seno + octava en triángulo */
function bass(midi, t, dur, vel = 0.11) {
  const f = midiToFreq(midi);
  const g = AC.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vel, t + 0.06);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.6);
  const o1 = AC.createOscillator(); o1.type = 'sine'; o1.frequency.value = f;
  const o2 = AC.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f * 2;
  const g2 = AC.createGain(); g2.gain.value = 0.25;
  o1.connect(g); o2.connect(g2); g2.connect(g);
  out(g, 0.25, 0);
  o1.start(t); o2.start(t); o1.stop(t + dur + 0.8); o2.stop(t + dur + 0.8);
}

/* arpa/celesta: FM con índice que decae */
function pluck(midi, t, vel = 0.07, pan = 0, bright = 2.01) {
  const f = midiToFreq(midi);
  const g = AC.createGain();
  g.gain.setValueAtTime(vel, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
  const car = AC.createOscillator(); car.frequency.value = f;
  const mod = AC.createOscillator(); mod.frequency.value = f * bright;
  const modG = AC.createGain();
  modG.gain.setValueAtTime(f * 1.8, t);
  modG.gain.exponentialRampToValueAtTime(1, t + 0.9);
  mod.connect(modG); modG.connect(car.frequency);
  car.connect(g);
  out(g, 0.6, pan);
  car.start(t); mod.start(t); car.stop(t + 2.4); mod.stop(t + 2.4);
}

/* canto: seno con vibrato y formante suave */
function voiceLead(midi, t, dur, vel = 0.075, pan = 0) {
  const f = midiToFreq(midi);
  const g = AC.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vel, t + 0.14);
  g.gain.setValueAtTime(vel * 0.9, t + dur - 0.12);
  g.gain.linearRampToValueAtTime(0, t + dur + 0.5);
  const o = AC.createOscillator(); o.type = 'sine'; o.frequency.value = f;
  const o2 = AC.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f;
  const g2 = AC.createGain(); g2.gain.value = 0.12;
  const vib = AC.createOscillator(); vib.frequency.value = 5.1;
  const vibG = AC.createGain(); vibG.gain.value = f * 0.006;
  vib.connect(vibG); vibG.connect(o.frequency);
  const bp = AC.createBiquadFilter(); bp.type = 'peaking'; bp.frequency.value = 1400; bp.gain.value = 5;
  o.connect(bp); o2.connect(g2); g2.connect(bp); bp.connect(g);
  out(g, 0.75, pan);
  o.start(t); o2.start(t); vib.start(t);
  o.stop(t + dur + 0.7); o2.stop(t + dur + 0.7); vib.stop(t + dur + 0.7);
}

/* ─────────── PARTITURA VISUAL (río) ─────────── */

const canvas = document.getElementById('river');
const ctx2d = canvas.getContext('2d');
let W = 0, H = 0;
function resize() {
  W = canvas.width = innerWidth * devicePixelRatio;
  H = canvas.height = innerHeight * devicePixelRatio;
}
addEventListener('resize', resize);
resize();

const VOICE_COLOR = {
  strings: [186, 140, 255],   /* violeta */
  bass:    [110, 170, 255],   /* azul */
  pluck:   [232, 196, 106],   /* oro */
  lead:    [255, 150, 150],   /* rosa */
};
/* eventos visuales: {t, dur, midi, voice} en tiempo de audio */
let visualEvents = [];
const PXPS = 60;   /* pixeles por segundo del río */

function noteY(midi) {
  /* midi 30..90 → parte baja..alta con margen */
  const k = (midi - 30) / 60;
  return H * (0.86 - k * 0.62);
}

function drawRiver() {
  requestAnimationFrame(drawRiver);
  ctx2d.fillStyle = 'rgba(10, 8, 18, 0.16)';
  ctx2d.fillRect(0, 0, W, H);
  if (!AC) return;
  const now = AC.currentTime;
  const nowX = W * 0.72;
  /* línea de "ahora" */
  ctx2d.strokeStyle = 'rgba(232, 196, 106, 0.12)';
  ctx2d.lineWidth = 1 * devicePixelRatio;
  ctx2d.beginPath(); ctx2d.moveTo(nowX, 0); ctx2d.lineTo(nowX, H); ctx2d.stroke();

  visualEvents = visualEvents.filter((e) => now - e.t < 26);
  for (const e of visualEvents) {
    const x0 = nowX - (now - e.t) * PXPS * devicePixelRatio;
    const x1 = x0 + e.dur * PXPS * devicePixelRatio;
    const y = noteY(e.midi);
    const [r, g, b] = VOICE_COLOR[e.voice];
    const sounding = now >= e.t && now <= e.t + e.dur;
    const age = Math.max(0, (now - (e.t + e.dur)) / 20);
    const alpha = sounding ? 0.95 : Math.max(0.06, 0.55 - age);
    const h = (e.voice === 'strings' ? 4.5 : e.voice === 'bass' ? 6 : 3) * devicePixelRatio;
    ctx2d.fillStyle = `rgba(${r},${g},${b},${alpha})`;
    ctx2d.beginPath();
    ctx2d.roundRect(x1 > x0 ? x0 : x0 - 2, y - h / 2, Math.max(x1 - x0, 3 * devicePixelRatio), h, h);
    ctx2d.fill();
    if (sounding) {
      ctx2d.shadowColor = `rgba(${r},${g},${b},0.9)`;
      ctx2d.shadowBlur = 18 * devicePixelRatio;
      ctx2d.beginPath();
      ctx2d.arc(nowX, y, h * 0.9, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.shadowBlur = 0;
    }
  }
}
drawRiver();

function vis(t, dur, midi, voice) { visualEvents.push({ t, dur, midi, voice }); }

/* ─────────── COMPOSITOR ─────────── */

let nextBarTime = 0;
let melodyDeg = 7;         /* grado melódico continuo (random walk) */
let lastLeadRest = false;

function spb() { return 60 / state.bpm; }

function scheduleBar(t) {
  const beat = spb();
  const barDur = beat * 4;
  const deg = state.degree;
  const tones = chordTones(deg);

  /* CUERDAS: tríada sostenida, voicing abierto */
  const stringVel = [0.028, 0.042, 0.05][state.density];
  strings(degreesToMidi(tones[0], 4), t, barDur, stringVel, -0.3);
  strings(degreesToMidi(tones[1], 4), t, barDur, stringVel, 0.25);
  strings(degreesToMidi(tones[2], 4), t, barDur, stringVel * 0.9, 0.05);
  vis(t, barDur, degreesToMidi(tones[0], 4), 'strings');
  vis(t, barDur, degreesToMidi(tones[1], 4), 'strings');
  vis(t, barDur, degreesToMidi(tones[2], 4), 'strings');
  state.notesPlayed += 3;

  /* BAJO: fundamental al 1, quinta al 3 (a veces) */
  bass(degreesToMidi(deg, 2), t, beat * 2);
  vis(t, beat * 2, degreesToMidi(deg, 2), 'bass');
  state.notesPlayed++;
  if (Math.random() < 0.6) {
    bass(degreesToMidi(deg + 4, 2), t + beat * 2, beat * 2, 0.08);
    vis(t + beat * 2, beat * 2, degreesToMidi(deg + 4, 2), 'bass');
    state.notesPlayed++;
  }

  /* ARPA: arpegio — probabilidad por densidad */
  const arpChance = [0.35, 0.7, 0.95][state.density];
  if (Math.random() < arpChance) {
    const pattern = [0, 1, 2, 1, 0, 2, 1, 2];
    const subdiv = Math.random() < 0.5 ? 8 : 6;
    for (let i = 0; i < subdiv; i++) {
      const tone = tones[pattern[i % pattern.length] % 3];
      const tt = t + (barDur / subdiv) * i;
      const m = degreesToMidi(tone, 5);
      pluck(m, tt, 0.05 + Math.random() * 0.02, (i % 2 ? 0.35 : -0.35));
      vis(tt, 0.35, m, 'pluck');
      state.notesPlayed++;
    }
  }

  /* CANTO: caminata aleatoria sesgada a notas del acorde en tiempos fuertes */
  const leadChance = [0.5, 0.8, 0.92][state.density];
  if (Math.random() < leadChance && !(lastLeadRest && Math.random() < 0.3)) {
    lastLeadRest = false;
    const rhythms = [
      [2, 1, 1], [1, 1, 2], [3, 1], [2, 2], [1.5, 0.5, 2], [4],
    ];
    const rhythm = rhythms[Math.floor(Math.random() * rhythms.length)];
    let cursor = 0;
    for (const rDur of rhythm) {
      const strong = cursor === 0 || cursor === 2;
      if (strong && Math.random() < 0.75) {
        /* aterrizar en nota del acorde más cercana */
        const target = tones.map((x) => x + 7)
          .reduce((a, b) => Math.abs(b - melodyDeg) < Math.abs(a - melodyDeg) ? b : a);
        melodyDeg = target + (Math.random() < 0.2 ? (Math.random() < 0.5 ? 7 : -7) : 0);
      } else {
        melodyDeg += Math.random() < 0.5 ? 1 : -1;
        if (Math.random() < 0.12) melodyDeg += Math.random() < 0.5 ? 2 : -2;
      }
      melodyDeg = Math.max(4, Math.min(17, melodyDeg));
      const m = degreesToMidi(melodyDeg, 4);
      const tt = t + cursor * beat;
      if (Math.random() > 0.12) {
        voiceLead(m, tt, rDur * beat * 0.92, 0.06 + Math.random() * 0.02, Math.random() * 0.4 - 0.2);
        vis(tt, rDur * beat * 0.92, m, 'lead');
        state.notesPlayed++;
      }
      cursor += rDur;
    }
  } else lastLeadRest = true;

  /* avanzar armonía */
  state.bar++;
  const phraseEnd = state.bar % state.barsInPhrase === 0;
  if (phraseEnd) {
    state.phraseCount++;
    /* cadencia: al final de frase, ir a dominante o tónica */
    state.degree = Math.random() < 0.5 ? 4 : 0;
    if (state.phraseCount % 6 === 0) modulate();
    else if (Math.random() < 0.18) modulate();
  } else {
    state.degree = nextDegree();
  }
  updateHUD();
}

function scheduler() {
  if (!state.playing) return;
  while (nextBarTime < AC.currentTime + 1.2) {
    scheduleBar(nextBarTime);
    nextBarTime += spb() * 4;
  }
  setTimeout(scheduler, 120);
}

/* ─────────── HUD ─────────── */

function updateHUD() {
  document.getElementById('keyName').textContent = keyName();
  document.getElementById('chordName').textContent = chordName();
  document.getElementById('barCount').textContent = state.bar;
}
function flashKey() {
  const el = document.getElementById('keyName');
  el.style.color = '#e8c46a';
  setTimeout(() => { el.style.color = ''; }, 1800);
}

/* ─────────── CONTROLES ─────────── */

document.getElementById('startBtn').addEventListener('click', () => {
  initAudio();
  if (AC.state === 'suspended') AC.resume();
  document.getElementById('gate').classList.add('is-gone');
  document.getElementById('hud').hidden = false;
  document.getElementById('perfId').textContent =
    Math.random().toString(36).slice(2, 8).toUpperCase();
  state.playing = true;
  nextBarTime = AC.currentTime + 0.3;
  scheduler();
});

document.getElementById('pauseBtn').addEventListener('click', (e) => {
  if (!AC) return;
  if (state.playing) {
    state.playing = false;
    AC.suspend();
    e.target.textContent = '▶ REANUDAR';
  } else {
    state.playing = true;
    AC.resume();
    nextBarTime = Math.max(nextBarTime, AC.currentTime + 0.2);
    scheduler();
    e.target.textContent = '❚❚ PAUSA';
  }
});

document.getElementById('densBtn').addEventListener('click', (e) => {
  state.density = (state.density + 1) % 3;
  e.target.textContent = '✦ INTENSIDAD: ' + ['TENUE', 'MEDIA', 'PLENA'][state.density];
});

/* QA hook */
window.__canon = state;
