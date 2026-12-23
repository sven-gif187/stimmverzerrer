/* Maskenwerk Stimmverzerrer – die Handy-Fassung.
   Filter, Vorlagen und Reihenfolge sind aus studio/stimme.py übernommen, gerechnet wird aber direkt im
   Browser (Web Audio API + AudioWorklet), damit es ohne PC läuft – auf dem iPhone im Browser und auf
   Android als App (WebView). */
{
'use strict';
const $ = (s) => document.querySelector(s);

/* ══════════ Filter & Vorlagen (wie studio/stimme.py) ══════════ */
const FILTER = {
  tonhoehe:    { name: 'Tonhöhe', info: 'tiefer (−) oder höher (+), Sprechtempo bleibt', min: -12, max: 12, std: -3, einheit: 'Halbtöne' },
  klangfarbe:  { name: 'Klangfarbe', info: 'dunkler (−) oder heller (+) – verändert, wie „groß“ die Stimme klingt', min: -8, max: 8, std: -2, einheit: 'Stufen' },
  unterstimme: { name: 'Unterstimme', info: 'dieselbe Stimme eine Oktave tiefer läuft mit – dunkel, bedrohlich', min: 1, max: 3, std: 1, einheit: 'Stärke' },
  oberstimme:  { name: 'Oberstimme', info: 'dieselbe Stimme eine Oktave höher läuft leise mit – hell, schwebend', min: 1, max: 3, std: 1, einheit: 'Stärke' },
  roboter:     { name: 'Roboter', info: 'metallisch, ohne Tonhöhe', min: 1, max: 3, std: 2, einheit: 'Stärke' },
  fluestern:   { name: 'Flüstern', info: 'nur Hauch, keine Stimme', min: 1, max: 3, std: 2, einheit: 'Stärke' },
  telefon:     { name: 'Telefon', info: 'dünn wie am Telefon', min: 1, max: 3, std: 2, einheit: 'Stärke' },
  funk:        { name: 'Funkgerät', info: 'kratzig wie ein Walkie-Talkie', min: 1, max: 3, std: 2, einheit: 'Stärke' },
  verzerrung:  { name: 'Verzerrung', info: 'digital zerbröselt', min: 1, max: 3, std: 1, einheit: 'Stärke' },
  knurren:     { name: 'Knurren', info: 'rau und grollend, wie aus der Kehle', min: 1, max: 3, std: 1, einheit: 'Stärke' },
  chor:        { name: 'Chor', info: 'mehrere Stimmen gleichzeitig', min: 1, max: 3, std: 2, einheit: 'Stärke' },
  vibrato:     { name: 'Vibrato', info: 'zitternde Stimme', min: 1, max: 3, std: 1, einheit: 'Stärke' },
  tiefe:       { name: 'Bass (Fülle)', info: 'mehr Fülle und Druck untenrum – klingt mächtiger', min: 1, max: 3, std: 1, einheit: 'Stärke' },
  glanz:       { name: 'Höhen (Glanz)', info: 'klarer und luftiger, mehr Präsenz', min: 1, max: 3, std: 1, einheit: 'Stärke' },
  hall:        { name: 'Hall', info: 'großer Raum, Echo', min: 1, max: 3, std: 1, einheit: 'Stärke' },
};
const REIHENFOLGE = Object.keys(FILTER);
const _s = (o) => Object.entries(o).map(([typ, wert]) => ({ typ, wert }));
const VORLAGEN = {
  'Original': [],
  'Anonym tief': _s({ tonhoehe: -3, klangfarbe: -4 }),
  'Anonym hoch': _s({ tonhoehe: 3, klangfarbe: 2 }),
  'Hacker': _s({ tonhoehe: -2, klangfarbe: -3, verzerrung: 1, chor: 1 }),
  'Roboter': _s({ tonhoehe: -1, roboter: 2 }),
  'Telefon': _s({ tonhoehe: -2, telefon: 2 }),
  'Funkgerät': _s({ tonhoehe: -2, klangfarbe: -2, funk: 2 }),
  'Geist': _s({ fluestern: 2, hall: 2 }),
  'Mahner – tief & böse': _s({ tonhoehe: -5, klangfarbe: -3, unterstimme: 1, knurren: 1, tiefe: 2, hall: 1 }),
  'Aufklärer – hell & ruhig': _s({ tonhoehe: 3, klangfarbe: 1, tiefe: 1, glanz: 1 }),
  'Riese (sehr tief)': _s({ tonhoehe: -9, klangfarbe: -5 }),
  'Bass (tief)': _s({ tonhoehe: -6, klangfarbe: -3 }),
  'Bariton (etwas tiefer)': _s({ tonhoehe: -3, klangfarbe: -2 }),
  'Tenor (etwas höher)': _s({ tonhoehe: 3, klangfarbe: 1 }),
  'Alt (hoch)': _s({ tonhoehe: 6, klangfarbe: 3 }),
  'Sopran (sehr hoch)': _s({ tonhoehe: 9, klangfarbe: 4 }),
  'Zeichentrick (extrem hoch)': _s({ tonhoehe: 12, klangfarbe: 6 }),
};
const GRUPPEN = {
  'Anonym': ['Original', 'Anonym tief', 'Anonym hoch', 'Hacker', 'Roboter', 'Telefon', 'Funkgerät', 'Geist'],
  'Charakter': ['Mahner – tief & böse', 'Aufklärer – hell & ruhig'],
  'Tonlage': ['Riese (sehr tief)', 'Bass (tief)', 'Bariton (etwas tiefer)', 'Tenor (etwas höher)', 'Alt (hoch)', 'Sopran (sehr hoch)', 'Zeichentrick (extrem hoch)'],
  'Eigene': [],
};
const MAX_EIGENE = 40;

/** wie stimme.pruefen: nur bekannte Filter, Werte im Bereich, jeder höchstens einmal, feste Reihenfolge */
function pruefen(schritte) {
  if (!Array.isArray(schritte)) return [];
  const aus = [], gesehen = new Set();
  for (const s of schritte) {
    if (!s || !FILTER[s.typ] || gesehen.has(s.typ)) continue;
    const f = FILTER[s.typ];
    let w = Math.round(Number(s.wert));
    if (!Number.isFinite(w)) w = f.std;
    w = Math.max(f.min, Math.min(f.max, w));
    if ((s.typ === 'tonhoehe' || s.typ === 'klangfarbe') && w === 0) continue;
    gesehen.add(s.typ); aus.push({ typ: s.typ, wert: w });
  }
  return aus.sort((a, b) => REIHENFOLGE.indexOf(a.typ) - REIHENFOLGE.indexOf(b.typ));
}
const wertVon = (sch, typ) => { const s = sch.find((x) => x.typ === typ); return s ? s.wert : 0; };
function beschreiben(sch) {
  if (!sch.length) return 'Originalstimme';
  return sch.map((s) => FILTER[s.typ].name + (s.typ === 'tonhoehe' || s.typ === 'klangfarbe' ? ' ' + (s.wert > 0 ? '+' : '−') + Math.abs(s.wert) : ' ' + s.wert)).join(' · ');
}

const store = {
  get(k, d) { try { const v = localStorage.getItem('mw-stimme.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('mw-stimme.' + k, JSON.stringify(v)); } catch (e) { /* egal */ } },
};
const eigene = (() => { const e = store.get('eigene', {}); return e && typeof e === 'object' && !Array.isArray(e) ? e : {}; })();
function alleVorlagen() { return Object.assign({}, VORLAGEN, eigene); }

const state = {
  mode: 'memo',
  vorlage: store.get('vorlage', 'Anonym tief'),
  schritte: pruefen(store.get('schritte', VORLAGEN['Anonym tief'])),
  gruppe: 'Anonym',
  vol: store.get('vol', 1),
  f0: 220,             // geschätzte obere Stimmlage (Hz) – für die Klangfarben-Rechnung
  busy: null,          // 'start' | 'rec' | 'video' | 'live' | 'conv'
  raw: null, rawName: 'aufnahme', videoFile: null, videoBlob: null, videoName: '',
};
if (!(state.vorlage in alleVorlagen())) state.vorlage = '';

/* ══════════ Audio-Bausteine ══════════ */
function setP(param, val, now) {
  if (now == null) { param.value = val; return; }
  param.cancelScheduledValues(now); param.setTargetAtTime(val, now, 0.025);
}
const isOffline = (c) => typeof c.startRendering === 'function';

// Tonhöhe: zwei überlappende Verzögerungs-„Körner“ mit Hann-Fenster. Tempo bleibt, der Klangraum wandert mit
// (wie Stufe 1 in stimme.py) – die Klangfarbe holt danach der Worklet dorthin, wo sie hin soll.
function makePitch(ctx, T) {
  const sr = ctx.sampleRate, n = Math.round((T || 0.09) * sr);
  T = n / sr;
  const ramp = ctx.createBuffer(1, n, sr), win = ctx.createBuffer(1, n, sr);
  const r = ramp.getChannelData(0), w = win.getChannelData(0);
  for (let i = 0; i < n; i++) { r[i] = i / n; const s = Math.sin(Math.PI * i / n); w[i] = s * s; }
  const input = ctx.createGain(), output = ctx.createGain();
  const t0 = isOffline(ctx) ? 0 : ctx.currentTime + 0.03;
  const voices = [0, 1].map((k) => {
    const d = ctx.createDelay(1), g = ctx.createGain(), depth = ctx.createGain();
    d.delayTime.value = 0; g.gain.value = 0; depth.gain.value = 0;
    const rs = ctx.createBufferSource(), ws = ctx.createBufferSource();
    rs.buffer = ramp; ws.buffer = win; rs.loop = ws.loop = true;
    rs.connect(depth); depth.connect(d.delayTime); ws.connect(g.gain);
    input.connect(d); d.connect(g); g.connect(output);
    rs.start(t0, k * T / 2); ws.start(t0, k * T / 2);
    return { d, depth };
  });
  return {
    input, output,
    set(ratio, now) {
      const base = Math.max(0, (ratio - 1) * T), depth = (1 - ratio) * T;
      voices.forEach((v) => { setP(v.d.delayTime, base, now); setP(v.depth.gain, depth, now); });
    },
  };
}
function biq(ctx, type, f, q, g) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q || 0.707; if (g) b.gain.value = g; return b; }
function gain(ctx, v) { const g = ctx.createGain(); g.gain.value = v == null ? 1 : v; return g; }
function chainNodes(list) { for (let i = 0; i < list.length - 1; i++) list[i].connect(list[i + 1]); return { input: list[0], output: list[list.length - 1] }; }
function curve(fn, n) { const c = new Float32Array(n || 4096); for (let i = 0; i < c.length; i++) c[i] = fn(i * 2 / (c.length - 1) - 1); return c; }
function crushCurve(bits) {
  const L = Math.pow(2, bits - 1), mu = 255, lm = Math.log1p(mu);
  return curve((x) => { const s = x < 0 ? -1 : 1, q = Math.round(Math.log1p(Math.abs(x) * mu) / lm * L) / L; return s * (Math.exp(q * lm) - 1) / mu; }, 16384);
}
function lfo(ctx, freq, amount, target) {
  const o = ctx.createOscillator(), g = gain(ctx, amount);
  o.frequency.value = freq; o.connect(g); g.connect(target); o.start(isOffline(ctx) ? 0 : undefined);
  return { o, g };
}
// Umschalter: an = bearbeiteter Weg, aus = unverändert (weich überblendet)
function sw(ctx, fx) {
  const input = gain(ctx), output = gain(ctx), dry = gain(ctx, 1), wet = gain(ctx, 0);
  input.connect(dry); dry.connect(output); input.connect(fx.input); fx.output.connect(wet); wet.connect(output);
  return { input, output, set(s, now) { setP(dry.gain, s ? 0 : 1, now); setP(wet.gain, s ? 1 : 0, now); fx.set(s, now); } };
}
function stftNode(ctx, mode, n) {
  const node = new AudioWorkletNode(ctx, 'mw-stft', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { mode, n } });
  node.channelCount = 1; node.channelCountMode = 'explicit';
  return node;
}

/** Die ganze Kette: Stufe 1 Tonhöhe → Stufe 2 Klangfarbe → Stufe 3 Effekte (in der Reihenfolge von REIHENFOLGE) */
function makeChain(ctx, wk) {
  const input = gain(ctx), output = gain(ctx);
  const hp = biq(ctx, 'highpass', 55, 0.6);
  const pitch = makePitch(ctx);
  const formant = wk ? stftNode(ctx, 'formant', 1024) : gain(ctx);
  const st = {};

  // Unterstimme: eine Oktave tiefer mitlaufen lassen (Klangfarbe wandert mit → großer, dunkler Körper)
  st.unterstimme = (() => {
    const i = gain(ctx), o = gain(ctx), ps = makePitch(ctx, 0.12), mix = gain(ctx, 0);
    i.connect(o); i.connect(ps.input); ps.output.connect(mix); mix.connect(o); ps.set(0.5, null);
    return { input: i, output: o, set(s, now) { setP(mix.gain, s ? [0, 0.35, 0.55, 0.8][s] : 0, now); } };
  })();
  // Oberstimme: eine Oktave höher, Klangfarbe bleibt (schwebend statt Mickey Mouse), erst ab 300 Hz
  st.oberstimme = (() => {
    const i = gain(ctx), o = gain(ctx), ps = makePitch(ctx, 0.06), mix = gain(ctx, 0);
    const fm = wk ? stftNode(ctx, 'formant', 1024) : null;
    if (fm) fm.port.postMessage({ factor: 0.5, active: false });
    const hp3 = biq(ctx, 'highpass', 300);
    i.connect(o); i.connect(ps.input);
    if (fm) { ps.output.connect(fm); fm.connect(hp3); } else ps.output.connect(hp3);
    hp3.connect(mix); mix.connect(o); ps.set(2, null);
    return {
      input: i, output: o,
      set(s, now) {
        setP(mix.gain, s ? [0, 0.15, 0.25, 0.4][s] * (fm ? 1 : 0.6) : 0, now);
        if (fm) fm.port.postMessage({ active: !!s, f0: state.f0 * 2 });
      },
    };
  })();
  // Roboter: Phase weg (wie afftfilt …sin(0)); ohne Worklet ein Ringmodulator als Ersatz
  st.roboter = sw(ctx, (() => {
    if (wk) {
      const nd = stftNode(ctx, 'robot', 1024);
      return { input: nd, output: nd, set(s) { nd.port.postMessage(s ? { n: [0, 1024, 512, 256][s], active: true } : { active: false }); } };
    }
    const i = gain(ctx), vca = gain(ctx, 0), o = gain(ctx, 1.6);
    const car = ctx.createOscillator(); car.frequency.value = 90; car.connect(vca.gain); car.start(isOffline(ctx) ? 0 : undefined);
    i.connect(vca); vca.connect(o);
    return { input: i, output: o, set(s) { car.frequency.value = [90, 90, 160, 280][s || 0]; } };
  })());
  // Flüstern: Zufallsphase (nur Hauch)
  st.fluestern = sw(ctx, (() => {
    if (wk) {
      const nd = stftNode(ctx, 'whisper', 256);
      return { input: nd, output: nd, set(s) { nd.port.postMessage(s ? { n: [0, 256, 128, 64][s], active: true } : { active: false }); } };
    }
    const i = gain(ctx), hpw = biq(ctx, 'highpass', 900), o = gain(ctx, 0.8);
    i.connect(hpw); hpw.connect(o);
    return { input: i, output: o, set() {} };
  })());
  // Zerbröseln (acrusher mode=log): mit Worklet inkl. Abtast-Halten, sonst als Kennlinie
  const cruncher = () => {
    if (wk) {
      const nd = new AudioWorkletNode(ctx, 'mw-crush', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      return { node: nd, set(bits, samples) { nd.port.postMessage({ bits, samples }); } };
    }
    const ws = ctx.createWaveShaper();
    return { node: ws, set(bits) { ws.curve = bits ? crushCurve(bits) : null; } };
  };
  st.telefon = sw(ctx, (() => {
    const lo = biq(ctx, 'highpass', 300), hi = biq(ctx, 'lowpass', 3400), cr = cruncher();
    const c = chainNodes([lo, hi, cr.node]);
    return { input: c.input, output: c.output, set(s) { if (!s) return; lo.frequency.value = [0, 200, 300, 450][s]; hi.frequency.value = [0, 4500, 3400, 2800][s]; cr.set([0, 12, 10, 8][s], 1); } };
  })());
  st.funk = sw(ctx, (() => {
    const lo = biq(ctx, 'highpass', 500), hi = biq(ctx, 'lowpass', 2800), ws = ctx.createWaveShaper(), ex = biq(ctx, 'highshelf', 3500, 0.7, 4);
    ws.oversample = '2x';
    const c = chainNodes([lo, hi, ws, ex]);
    let p0 = 0;
    return { input: c.input, output: c.output, set(s) { if (!s) return; lo.frequency.value = [0, 350, 500, 700][s]; hi.frequency.value = [0, 3500, 2800, 2200][s]; if (s !== p0) { p0 = s; ws.curve = curve((x) => Math.tanh(x * s)); } } };
  })());
  st.verzerrung = sw(ctx, (() => {
    const cr = cruncher();
    return { input: cr.node, output: cr.node, set(s) { if (s) cr.set([0, 9, 7, 5][s], [0, 1, 2, 3][s]); } };
  })());
  // Knurren: schnelles Pulsieren (Tremolo 35–55 Hz)
  st.knurren = (() => {
    const g = gain(ctx, 1), l = lfo(ctx, 45, 0, g.gain);
    return { input: g, output: g, set(s, now) { const d = s ? [0, 0.35, 0.5, 0.65][s] : 0; l.o.frequency.value = [45, 35, 45, 55][s || 0]; setP(g.gain, 1 - d / 2, now); setP(l.g.gain, d / 2, now); } };
  })();
  // Chor (wie ffmpeg chorus): bis zu 3 schwankende Verzögerungen
  st.chor = (() => {
    const i = gain(ctx), o = gain(ctx);
    i.connect(o);
    const taps = [0, 1, 2].map(() => { const d = ctx.createDelay(0.2), g = gain(ctx, 0), l = lfo(ctx, 0.25, 0, d.delayTime); d.delayTime.value = 0.05; i.connect(d); d.connect(g); g.connect(o); return { d, g, l }; });
    const P = [null,
      { in: 0.7, t: [[55, 0.4, 0.25, 2]] },
      { in: 0.6, t: [[50, 0.4, 0.25, 2], [60, 0.32, 0.4, 1.3]] },
      { in: 0.5, t: [[50, 0.4, 0.25, 2], [60, 0.32, 0.4, 2.3], [40, 0.3, 0.3, 1.3]] }];
    return {
      input: i, output: o,
      set(s, now) {
        const p = P[s || 0];
        taps.forEach((tp, k) => {
          const t = p && p.t[k];
          setP(tp.g.gain, t ? t[1] / p.in : 0, now);           // gegen den trockenen Anteil ausgeglichen
          if (t) { tp.d.delayTime.value = t[0] / 1000; tp.l.o.frequency.value = t[2]; tp.l.g.gain.value = t[3] / 2000; }
        });
      },
    };
  })();
  // Vibrato (wie ffmpeg vibrato: schwankende Verzögerung bis 2,5 ms)
  st.vibrato = sw(ctx, (() => {
    const d = ctx.createDelay(0.05), l = lfo(ctx, 5, 0, d.delayTime);
    return { input: d, output: d, set(s) { if (!s) return; const dd = [0, 0.15, 0.3, 0.5][s] * 0.0025; d.delayTime.value = dd + 0.0002; l.o.frequency.value = [0, 5, 6, 7][s]; l.g.gain.value = dd; } };
  })());
  st.tiefe = (() => { const b = biq(ctx, 'lowshelf', 120, 0.7, 0); return { input: b, output: b, set(s, now) { setP(b.gain, s ? [0, 3, 6, 9][s] : 0, now); } }; })();
  st.glanz = (() => { const b = biq(ctx, 'highshelf', 3500, 0.7, 0); return { input: b, output: b, set(s, now) { setP(b.gain, s ? [0, 3, 5, 8][s] : 0, now); } }; })();
  // Hall (wie ffmpeg aecho): Echos dazumischen, Pegel ausgeglichen
  st.hall = (() => {
    const i = gain(ctx), o = gain(ctx);
    i.connect(o);
    const taps = [0, 1, 2].map(() => { const d = ctx.createDelay(0.5), g = gain(ctx, 0); i.connect(d); d.connect(g); g.connect(o); return { d, g }; });
    const P = [null, [[40, 0.25], [70, 0.15]], [[60, 0.35], [120, 0.25]], [[80, 0.4], [160, 0.3], [240, 0.2]]];
    return { input: i, output: o, set(s, now) { const p = P[s || 0]; taps.forEach((tp, k) => { const t = p && p[k]; setP(tp.g.gain, t ? t[1] / 0.8 : 0, now); if (t) tp.d.delayTime.value = t[0] / 1000; }); } };
  })();

  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
  const vol = gain(ctx, 1);

  chainNodes([input, hp, pitch.input]);
  pitch.output.connect(formant);
  let last = formant;
  REIHENFOLGE.slice(2).forEach((t) => { last.connect(st[t].input); last = st[t].output; });
  chainNodes([last, lim, vol, output]);

  function set(schritte, volume, live) {
    const now = live ? ctx.currentTime : null;
    const sch = pruefen(schritte);
    const h = wertVon(sch, 'tonhoehe'), k = wertVon(sch, 'klangfarbe');
    const p = Math.pow(2, h / 12);
    pitch.set(p, now);
    if (wk) {
      const fak = Math.pow(2, (k - h) / 12);                       // wie stimme.formant_faktor
      formant.port.postMessage({ factor: fak, f0: state.f0 * p, active: Math.abs(fak - 1) > 1e-4 });
    }
    REIHENFOLGE.slice(2).forEach((t) => st[t].set(wertVon(sch, t), now));
    setP(vol.gain, volume, now);
  }
  return { input, output, set };
}

/* ══════════ Audio-Kontext & Routing ══════════ */
let ctx = null, chain = null, an = null, mon = null, silent = null, ctxReady = null;
let workletBlob = null;
async function addWorklet(c) {
  if (!c.audioWorklet) return false;
  try { await c.audioWorklet.addModule('stimme-worklet.js'); return true; } catch (e) { /* zweiter Weg unten */ }
  try {   // manche Hüllen (WebView) reichen Worklet-Dateien nicht durch – dann als Blob laden
    if (!workletBlob) workletBlob = URL.createObjectURL(new Blob([await (await fetch('stimme-worklet.js')).text()], { type: 'application/javascript' }));
    await c.audioWorklet.addModule(workletBlob); return true;
  } catch (e) { return false; }
}
function ensureCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
    an = ctx.createAnalyser(); an.fftSize = 2048;
    mon = gain(ctx, 1); silent = gain(ctx, 0); silent.connect(ctx.destination); mon.connect(ctx.destination);
    ctxReady = addWorklet(ctx).then((ok) => {
      chain = makeChain(ctx, ok);
      chain.output.connect(an); chain.output.connect(mon);
      applyParams();
      if (!ok) msg('Hinweis: Dieser Browser rechnet nur eingeschränkt (Klangfarbe, Roboter und Flüstern vereinfacht).');
    });
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctxReady;
}
function applyParams() { if (chain) chain.set(state.schritte, state.vol, true); }
function setMonitor(on) { if (mon) setP(mon.gain, on ? 1 : 0, ctx.currentTime); }

/* ══════════ Oberfläche: Vorlagen & Filter ══════════ */
const groupsEl = $('#groups'), presetsEl = $('#presets'), listEl = $('#filterList');
function esc(t) { return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function gruppeVon(name) {
  if (name in eigene) return 'Eigene';
  return Object.keys(GRUPPEN).find((g) => GRUPPEN[g].includes(name)) || state.gruppe;
}
function renderGroups() {
  const ne = Object.keys(eigene).length;
  groupsEl.innerHTML = Object.keys(GRUPPEN).map((g) => `<button type="button" data-g="${g}" aria-pressed="${g === state.gruppe}">${g}${g === 'Eigene' && ne ? ' (' + ne + ')' : ''}</button>`).join('');
}
function renderPresets() {
  const namen = state.gruppe === 'Eigene' ? Object.keys(eigene) : GRUPPEN[state.gruppe];
  presetsEl.innerHTML = namen.length
    ? namen.map((n) => `<button type="button" data-n="${esc(n)}" aria-pressed="${n === state.vorlage}">${esc(n)}</button>`).join('')
    : '<p class="empty-g">Noch keine eigenen Vorlagen. Unter „Filter übereinander“ mischen und als eigene Vorlage speichern.</p>';
}
groupsEl.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; state.gruppe = b.dataset.g; renderGroups(); renderPresets(); });
presetsEl.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const name = b.dataset.n, v = alleVorlagen()[name]; if (!v) return;
  state.vorlage = name; state.schritte = pruefen(v);
  syncUI(); applyParams(); save();
});
listEl.innerHTML = REIHENFOLGE.map((t) => {
  const f = FILTER[t];
  return `<div class="frow" data-t="${t}"><input type="checkbox" id="c-${t}" aria-label="${f.name} an oder aus"><label class="fn" for="c-${t}">${f.name}</label><span class="fv" id="v-${t}"></span>` +
    `<input type="range" id="r-${t}" min="${f.min}" max="${f.max}" step="1" aria-label="${f.name} Stärke"><span class="fi">${f.info}</span></div>`;
}).join('');
function readFilters() { return pruefen(REIHENFOLGE.filter((t) => $('#c-' + t).checked).map((t) => ({ typ: t, wert: +$('#r-' + t).value }))); }
function filterChanged() {
  state.schritte = readFilters();
  const jetzt = JSON.stringify(state.schritte), alle = alleVorlagen();
  // erst die gerade gewählte Vorlage prüfen (zwei Vorlagen können gleich sein), dann alle anderen
  state.vorlage = (state.vorlage in alle && JSON.stringify(pruefen(alle[state.vorlage])) === jetzt) ? state.vorlage
    : (Object.keys(alle).find((n) => JSON.stringify(pruefen(alle[n])) === jetzt) || '');
  syncUI(true); applyParams(); save();
}
REIHENFOLGE.forEach((t) => {
  const c = $('#c-' + t), r = $('#r-' + t);
  c.addEventListener('change', () => { if (c.checked && FILTER[t].min < 0 && +r.value === 0) r.value = FILTER[t].std; filterChanged(); });
  r.addEventListener('input', () => { if (!c.checked) c.checked = true; filterChanged(); });
});
$('#k-vol').addEventListener('input', (e) => { state.vol = e.target.value / 100; $('#o-vol').textContent = e.target.value + ' %'; applyParams(); store.set('vol', state.vol); });
function zahl(t, w) { const f = FILTER[t]; return (f.min < 0 && w > 0 ? '+' : '') + w + ' ' + f.einheit; }
function syncUI(nurAnzeige) {
  if (!nurAnzeige) {
    const nach = {}; state.schritte.forEach((s) => { nach[s.typ] = s.wert; });
    REIHENFOLGE.forEach((t) => { const on = t in nach; $('#c-' + t).checked = on; $('#r-' + t).value = on ? nach[t] : FILTER[t].std; });
  }
  REIHENFOLGE.forEach((t) => { $('#c-' + t).closest('.frow').classList.toggle('on', $('#c-' + t).checked); $('#v-' + t).textContent = zahl(t, +$('#r-' + t).value); });
  if (state.vorlage) state.gruppe = gruppeVon(state.vorlage);
  renderGroups(); renderPresets();
  $('#presetName').textContent = state.vorlage || 'Eigene Mischung';
  const n = state.schritte.length;
  $('#filterCount').textContent = n ? n + ' aktiv' : 'Originalstimme';
  $('#lcdSub').textContent = beschreiben(state.schritte);
  $('#ownDel').hidden = !(state.vorlage in eigene);
  $('#k-vol').value = Math.round(state.vol * 100); $('#o-vol').textContent = Math.round(state.vol * 100) + ' %';
}
function save() { store.set('vorlage', state.vorlage); store.set('schritte', state.schritte); }
$('#ownSave').addEventListener('click', () => {
  const name = $('#ownName').value.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!state.schritte.length) { msg('Erst Filter wählen – die Originalstimme braucht keine Vorlage.', true); return; }
  if (!name) { msg('Bitte einen Namen eintippen.', true); $('#ownName').focus(); return; }
  if (name in VORLAGEN) { msg('So heißt schon eine feste Vorlage – bitte einen anderen Namen wählen.', true); return; }
  if (!(name in eigene) && Object.keys(eigene).length >= MAX_EIGENE) { msg('Höchstens ' + MAX_EIGENE + ' eigene Vorlagen.', true); return; }
  eigene[name] = state.schritte.map((s) => ({ typ: s.typ, wert: s.wert }));
  store.set('eigene', eigene);
  state.vorlage = name; state.gruppe = 'Eigene'; $('#ownName').value = '';
  save(); syncUI(); msg('Vorlage „' + name + '“ gespeichert.');
});
$('#ownDel').addEventListener('click', () => {
  const name = state.vorlage; if (!(name in eigene)) return;
  delete eigene[name]; store.set('eigene', eigene); state.vorlage = ''; save(); syncUI(); msg('Vorlage „' + name + '“ gelöscht.');
});

/* ══════════ Display ══════════ */
const scope = $('#scope'), sctx = scope.getContext('2d');
let scopeData = null;
function drawScope() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), W = scope.clientWidth, H = scope.clientHeight;
  if (W && (scope.width !== Math.round(W * dpr) || scope.height !== Math.round(H * dpr))) { scope.width = Math.round(W * dpr); scope.height = Math.round(H * dpr); }
  sctx.setTransform(dpr, 0, 0, dpr, 0, 0); sctx.clearRect(0, 0, W, H);
  sctx.strokeStyle = 'rgba(245,197,24,.07)'; sctx.lineWidth = 1;
  for (let x = 0; x < W; x += 24) { sctx.beginPath(); sctx.moveTo(x + 0.5, 0); sctx.lineTo(x + 0.5, H); sctx.stroke(); }
  for (let y = 0; y < H; y += 24) { sctx.beginPath(); sctx.moveTo(0, y + 0.5); sctx.lineTo(W, y + 0.5); sctx.stroke(); }
  sctx.strokeStyle = '#f5c518'; sctx.lineWidth = 2.2; sctx.shadowColor = 'rgba(245,197,24,.7)'; sctx.shadowBlur = 8;
  sctx.beginPath();
  const mid = H * 0.52, amp = H * 0.36;
  if (an && chain) {
    if (!scopeData) scopeData = new Float32Array(an.fftSize);
    an.getFloatTimeDomainData(scopeData);
    for (let i = 0; i < W; i++) { const v = Math.max(-1, Math.min(1, scopeData[Math.floor(i / W * scopeData.length)] * 2.2)); i ? sctx.lineTo(i, mid - v * amp) : sctx.moveTo(i, mid - v * amp); }
  } else {
    const t = performance.now() / 900;
    for (let i = 0; i < W; i++) { const v = Math.sin(i / 22 + t) * 0.06 * Math.sin(i / W * Math.PI); i ? sctx.lineTo(i, mid - v * amp) : sctx.moveTo(i, mid - v * amp); }
  }
  sctx.stroke(); sctx.shadowBlur = 0;
  requestAnimationFrame(drawScope);
}
requestAnimationFrame(drawScope);

/* ══════════ Status ══════════ */
let timerId = 0;
function status(t, rec) { const s = $('#status'); s.textContent = t; s.classList.toggle('rec', !!rec); }
function startTimer() { const t0 = Date.now(); clearInterval(timerId); $('#timer').textContent = '00:00'; timerId = setInterval(() => { $('#timer').textContent = fmt((Date.now() - t0) / 1000); }, 250); }
function stopTimer(keep) { clearInterval(timerId); if (!keep) $('#timer').textContent = '00:00'; }
function fmt(s) { s = Math.max(0, Math.round(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
let toastId = 0;
function msg(t, err) {
  const m = $('#msg'); m.textContent = t || ''; m.classList.toggle('err', !!err);
  const to = $('#toast'); clearTimeout(toastId);
  if (!t) { to.hidden = true; return; }
  to.textContent = t; to.classList.toggle('err', !!err); to.hidden = false;
  toastId = setTimeout(() => { to.hidden = true; }, err ? 9000 : 5000);
}
$('#toast').addEventListener('click', () => { $('#toast').hidden = true; });
function progress(f) { $('#bar').hidden = f == null; $('#barFill').style.width = Math.round((f || 0) * 100) + '%'; }
function stamp() { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`; }
function zeigeErgebnis() { if (window.innerWidth < 900) $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' }); }

/* ══════════ Modi ══════════ */
const MODES = {
  memo:  { label: 'Aufnehmen', stop: 'Stopp', hint: 'Sprich los – die Vorlage kannst du nach der Aufnahme noch wechseln.' },
  video: { label: 'Video aufnehmen', stop: 'Stopp', hint: 'Die Stimme wird schon beim Filmen verändert – Vorlage vorher wählen.' },
  live:  { label: 'Live starten', stop: 'Live stoppen', hint: 'Nur mit Kopfhörer oder Bluetooth-Lautsprecher – sonst pfeift es.' },
  datei: { label: 'Video aufnehmen oder Datei wählen', stop: '', hint: 'Tippen → „Video aufnehmen“ filmt mit der Handy-Kamera, oder ein Sprachmemo/Video aus Fotos oder Dateien wählen. Sprachmemos vorher in der Sprachmemos-App über Teilen → „In Dateien sichern“.' },
};
const framed = window.top !== window.self;
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
function setMode(m) {
  if (state.busy) { msg('Bitte zuerst die laufende Aufnahme stoppen.', true); return; }
  state.mode = m;
  document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === m)));
  $('#footLabel').textContent = MODES[m].label; $('#footHint').textContent = MODES[m].hint;
  $('#btnMain').setAttribute('aria-label', MODES[m].label);
  $('#btnMain').classList.toggle('file', m === 'datei');
  $('#monWrap').hidden = !(m === 'memo' || m === 'video');
  $('#btnFlip').hidden = m !== 'video';
  $('#fileIn').hidden = m !== 'datei';
  if (m === 'video' && !framed) startCam(); else stopCam();
  msg('');
}

/* ══════════ Mikrofon / Kamera ══════════ */
let mic = null, micSrc = null, cam = null, facing = 'user';
const AUDIO_C = { echoCancellation: false, noiseSuppression: true, autoGainControl: true };
function mediaError(e) {
  if (framed) return 'In dieser Vorschau sind Mikrofon und Kamera gesperrt. Nutze „Datei“ oder öffne die App direkt.';
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'Dieser Browser erlaubt hier keinen Mikrofon-Zugriff (die Seite muss über https laufen).';
  if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) return 'Kein Zugriff erlaubt. Bitte Mikrofon (und Kamera) für diese App in den Einstellungen freigeben.';
  if (e && e.name === 'NotFoundError') return 'Kein Mikrofon bzw. keine Kamera gefunden.';
  return 'Mikrofon/Kamera ließ sich nicht starten: ' + ((e && e.message) || e);
}
function getMic() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error('nogum'));
  return navigator.mediaDevices.getUserMedia({ audio: AUDIO_C });
}
function stopStream(s) { if (s) s.getTracks().forEach((t) => t.stop()); }
async function startCam() {
  stopCam();
  const v = $('#cam');
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nogum');
    const s = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_C, video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } } });
    if (state.mode !== 'video') { stopStream(s); return; }
    cam = s; v.srcObject = cam; v.hidden = false; $('#screen').classList.add('cam');
    v.style.transform = facing === 'user' ? 'scaleX(-1)' : '';
    v.play().catch(() => {});
    status('Kamera bereit');
  } catch (e) { msg(mediaError(e), true); status('Keine Kamera'); }
}
function stopCam() { stopStream(cam); cam = null; const v = $('#cam'); v.srcObject = null; v.hidden = true; $('#screen').classList.remove('cam'); }
$('#btnFlip').addEventListener('click', () => { if (state.busy) return; facing = facing === 'user' ? 'environment' : 'user'; startCam(); });
$('#monitor').addEventListener('change', (e) => { if (state.busy === 'rec' || state.busy === 'video') setMonitor(e.target.checked); });

let wake = null;
async function keepAwake(on) {
  try { if (window.StimmNative && window.StimmNative.keepAwake) window.StimmNative.keepAwake(!!on); } catch (e) { /* egal */ }
  try { if (on && navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); else if (wake) { wake.release(); wake = null; } } catch (e) { /* egal */ }
}
function setBusy(b) {
  state.busy = b;
  const down = !!b && b !== 'conv';
  $('#btnMain').classList.toggle('down', down); $('#led').classList.toggle('on', down);
  $('#footLabel').textContent = down ? MODES[state.mode].stop : MODES[state.mode].label;
  keepAwake(!!b);
}

/* ══════════ Hauptschalter ══════════ */
$('#btnMain').addEventListener('click', async () => {
  const m = state.mode;
  if (m === 'datei') { if (!state.busy) $('#fileIn').click(); return; }
  if (state.busy === 'rec') return stopMemo();
  if (state.busy === 'video') return stopVideo();
  if (state.busy === 'live') return stopLive();
  if (state.busy) return;
  const ready = ensureCtx(); stopPlayback();
  state.busy = 'start';
  try {
    await ready;
    if (m === 'memo') await startMemo(); else if (m === 'video') await startVideo(); else if (m === 'live') await startLive();
  } finally { if (state.busy === 'start') state.busy = null; }
});

/* Memo: unbearbeitet aufnehmen – die Filter wirken beim Anhören/Speichern, darum nachträglich änderbar */
let proc = null, chunks = [], autoStop = 0;
async function startMemo() {
  try { mic = await getMic(); } catch (e) { msg(mediaError(e), true); return; }
  micSrc = ctx.createMediaStreamSource(mic); micSrc.connect(chain.input);
  proc = ctx.createScriptProcessor(4096, 1, 1); chunks = [];
  proc.onaudioprocess = (e) => { chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
  micSrc.connect(proc); proc.connect(silent);
  setMonitor($('#monitor').checked);
  setBusy('rec'); status('● Aufnahme', true); startTimer(); msg('');
  autoStop = setTimeout(() => { if (state.busy === 'rec') stopMemo(); }, 30 * 60 * 1000);
}
function stopMemo() {
  clearTimeout(autoStop);
  try { micSrc.disconnect(); proc.disconnect(); } catch (e) { /* egal */ }
  proc.onaudioprocess = null; stopStream(mic); mic = null;
  setMonitor(true); setBusy(null); stopTimer(true); status('Aufnahme fertig');
  const len = chunks.reduce((a, c) => a + c.length, 0);
  if (len < ctx.sampleRate * 0.3) { chunks = []; msg('Die Aufnahme war zu kurz.', true); return; }
  const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  let o = 0; chunks.forEach((c) => { d.set(c, o); o += c.length; }); chunks = [];
  setRaw(buf, 'memo-' + stamp(), null);
}

/* Live */
async function startLive() {
  try { mic = await getMic(); } catch (e) { msg(mediaError(e), true); return; }
  micSrc = ctx.createMediaStreamSource(mic); micSrc.connect(chain.input); setMonitor(true);
  setBusy('live'); status('● Live', true); startTimer(); msg('Live läuft – Vorlagen jederzeit umschalten.');
}
function stopLive() { try { micSrc.disconnect(); } catch (e) { /* egal */ } stopStream(mic); mic = null; setBusy(null); stopTimer(); status('Bereit'); msg(''); }

/* Video: Kamerabild + veränderte Stimme */
let rec = null, recDest = null, recChunks = [];
function pickMime() {
  if (!window.MediaRecorder) return null;
  for (const t of ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']) {
    try { if (MediaRecorder.isTypeSupported(t)) return t; } catch (e) { /* weiter */ }
  }
  return '';
}
const extFor = (mime) => (/mp4/.test(mime) ? 'mp4' : 'webm');
function recorder(stream, mime) {
  try { return new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 4e6, audioBitsPerSecond: 128000 } : undefined); }
  catch (e) { return new MediaRecorder(stream); }
}
async function startVideo() {
  if (!cam) await startCam();
  if (!cam) return;
  const mime = pickMime();
  if (mime == null) { msg('Dieses Gerät kann hier keine Videos aufnehmen.', true); return; }
  micSrc = ctx.createMediaStreamSource(new MediaStream(cam.getAudioTracks())); micSrc.connect(chain.input);
  recDest = ctx.createMediaStreamDestination(); chain.output.connect(recDest);
  setMonitor($('#monitor').checked);
  recChunks = [];
  const r = recorder(new MediaStream([...cam.getVideoTracks(), ...recDest.stream.getAudioTracks()]), mime);
  rec = r;
  r.ondataavailable = (e) => { if (e.data && e.data.size) recChunks.push(e.data); };
  const vorlage = $('#presetName').textContent;
  r.onstop = () => {
    const type = r.mimeType || mime || 'video/webm';
    finishVideo(new Blob(recChunks, { type }), 'video-' + stamp() + '.' + extFor(type), 'Aufgenommen mit „' + vorlage + '“');
  };
  r.start(1000);
  setBusy('video'); status('● Video', true); startTimer(); msg('');
}
function stopVideo() {
  try { rec.stop(); } catch (e) { /* egal */ }
  try { micSrc.disconnect(); chain.output.disconnect(recDest); } catch (e) { /* egal */ }
  setMonitor(true); setBusy(null); stopTimer(true); status('Video fertig');
}
function finishVideo(blob, name, meta) {
  state.videoBlob = blob; state.videoName = name;
  const v = $('#videoOut'); if (v.src) URL.revokeObjectURL(v.src);
  v.src = URL.createObjectURL(blob);
  $('#videoMeta').textContent = meta + ' · ' + (blob.size / 1048576).toFixed(1) + ' MB';
  $('#emptyState').hidden = true; $('#videoRes').hidden = false;
  zeigeErgebnis();
}

/* ══════════ Datei ══════════ */
$('#fileIn').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0]; e.target.value = '';
  if (!f) return;
  await ensureCtx(); stopPlayback();
  const isVideo = /^video\//.test(f.type) || /\.(mp4|mov|m4v|webm|3gp|mkv)$/i.test(f.name);
  const base = (f.name.replace(/\.[^.]+$/, '').replace(/[^\w\-äöüÄÖÜß ]+/g, '').trim() || 'datei') + '-verzerrt';
  status('Lade Datei …'); msg('Datei wird gelesen …');
  try {
    const buf = await decode(await f.arrayBuffer());
    setRaw(buf, base, isVideo ? f : null); status('Datei geladen'); msg('');
  } catch (err) {
    // z. B. iPhone-Videos (.mov): direkt nicht lesbar → Ton beim Abspielen mitschneiden (ein Tipp nötig)
    state.raw = null; state.videoFile = isVideo ? f : null; state.pendingFile = f; state.rawName = base;
    $('#emptyState').hidden = true; $('#audioRes').hidden = false;
    $('#extractRow').hidden = false; $('#vidConvRow').hidden = !isVideo;
    $('#audioTitle').textContent = f.name;
    $('#audioMeta').textContent = 'Noch ein Schritt: auf den gelben Knopf darunter tippen – die Datei läuft dafür einmal durch (so lange, wie sie dauert).';
    $('#btnExtract').textContent = isVideo ? 'Ton aus dem Video holen' : 'Ton aus der Datei holen';
    ['#btnPlay', '#btnOrig', '#btnSaveMp3', '#btnShareMp3'].forEach((s) => { $(s).disabled = true; });
    status('Datei geladen'); msg('Fast fertig: Tippe auf „' + $('#btnExtract').textContent + '“.');
    zeigeErgebnis();
  }
});
$('#btnExtract').addEventListener('click', async () => {
  const f = state.pendingFile; if (!f || state.busy) return;
  const ready = ensureCtx();
  const isVideo = /^video\//.test(f.type) || /\.(mp4|mov|m4v|webm|3gp|mkv)$/i.test(f.name);
  const el = document.createElement(isVideo ? 'video' : 'audio');
  el.playsInline = true; el.preload = 'auto'; el.src = URL.createObjectURL(f);
  const startet = el.play();                       // noch im Tipp starten – sonst blockt iOS den Ton
  setBusy('conv'); $('#btnExtract').disabled = true; status('Lese Ton …'); msg('Der Ton wird gelesen – bitte warten, die App offen lassen.');
  const fertig = (fehler) => { setBusy(null); $('#btnExtract').disabled = false; progress(null); URL.revokeObjectURL(el.src); if (fehler) { status('Fehler'); msg(fehler, true); } };
  try {
    await ready; await startet;
    const es = ctx.createMediaElementSource(el), pr = ctx.createScriptProcessor(4096, 1, 1), teile = [];
    pr.onaudioprocess = (e) => { if (!el.paused) teile.push(new Float32Array(e.inputBuffer.getChannelData(0))); progress(el.duration ? el.currentTime / el.duration : 0); };
    es.connect(pr); pr.connect(silent);
    el.currentTime = 0; teile.length = 0;
    await new Promise((res, rej) => { el.onended = res; el.onerror = () => rej(new Error('Datei bricht ab.')); });
    es.disconnect(); pr.disconnect(); pr.onaudioprocess = null;
    const len = teile.reduce((a, c) => a + c.length, 0);
    if (len < ctx.sampleRate * 0.3) throw new Error('In der Datei ist kein Ton.');
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let o = 0; teile.forEach((c) => { d.set(c, o); o += c.length; });
    fertig(); $('#extractRow').hidden = true; state.pendingFile = null;
    setRaw(buf, state.rawName, isVideo ? f : null); status('Ton geladen'); msg('Fertig – jetzt Vorlage wählen und anhören.');
  } catch (e) { fertig('Ton ließ sich nicht holen: ' + ((e && e.message) || e)); }
});
function decode(ab) {
  return new Promise((res, rej) => { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
}
// obere Stimmlage schätzen (90. Perzentil des Grundtons, wie _grundton_hoch) – für die Klangfarben-Rechnung
function grundtonHoch(buf) {
  const sr = buf.sampleRate, x = buf.getChannelData(0), N = Math.round(0.04 * sr), hop = Math.round(0.08 * sr);
  const lmin = Math.floor(sr / 500), lmax = Math.ceil(sr / 70), f0 = [];
  const mid = x.length >> 1, from = Math.max(0, mid - 30 * sr), to = Math.min(x.length - N - lmax, mid + 30 * sr);
  for (let s = from; s < to; s += hop) {
    let e = 0; for (let i = 0; i < N; i += 2) e += x[s + i] * x[s + i];
    if (e / (N / 2) < 1e-5) continue;
    let best = 0, bl = 0;
    for (let l = lmin; l <= lmax; l++) {
      let c = 0, e2 = 0;
      for (let i = 0; i < N; i += 2) { c += x[s + i] * x[s + i + l]; e2 += x[s + i + l] * x[s + i + l]; }
      const r = c / Math.sqrt(e * e2 + 1e-12);
      if (r > best) { best = r; bl = l; }
    }
    if (best > 0.6 && bl) f0.push(sr / bl);
  }
  if (f0.length < 20) return 220;
  f0.sort((a, b) => a - b);
  return Math.max(80, Math.min(600, f0[Math.floor(f0.length * 0.9)]));
}
function setRaw(buf, name, videoFile) {
  state.raw = buf; state.rawName = name; state.videoFile = videoFile;
  state.f0 = grundtonHoch(buf); applyParams();
  $('#emptyState').hidden = true; $('#audioRes').hidden = false;
  ['#btnPlay', '#btnOrig', '#btnSaveMp3', '#btnShareMp3'].forEach((s) => { $(s).disabled = false; });
  $('#audioTitle').textContent = videoFile ? videoFile.name : 'Deine Aufnahme';
  $('#audioMeta').textContent = (videoFile ? 'Ton aus dem Video · ' : /^memo-/.test(name) ? 'Memo · ' : 'Audiodatei · ') + fmt(buf.duration) + ' min';
  $('#vidConvRow').hidden = !videoFile; $('#extractRow').hidden = true;
  zeigeErgebnis();
}

/* ══════════ Anhören ══════════ */
let player = null;
function stopPlayback() {
  if (player) { try { player.onended = null; player.stop(); } catch (e) { /* egal */ } player = null; }
  $('#btnPlay').textContent = '▶ Mit Filtern anhören'; $('#btnOrig').textContent = 'Original';
}
async function play(withFx) {
  const wasFx = player ? player.fx : null;
  stopPlayback();
  if (wasFx === withFx) { status('Bereit'); return; }
  if (!state.raw) return;
  await ensureCtx();
  const s = ctx.createBufferSource(); s.buffer = state.raw; s.fx = withFx;
  s.connect(withFx ? chain.input : ctx.destination);
  setMonitor(true);
  s.onended = () => { if (player === s) { stopPlayback(); status('Bereit'); } };
  s.start(); player = s;
  $(withFx ? '#btnPlay' : '#btnOrig').textContent = '■ Stopp';
  status(withFx ? '▶ Mit Filtern' : '▶ Original');
}
$('#btnPlay').addEventListener('click', () => { if (!state.busy) play(true); });
$('#btnOrig').addEventListener('click', () => { if (!state.busy) play(false); });

/* ══════════ Rechnen & MP3 ══════════ */
async function render(raw, schritte, vol) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const sch = pruefen(schritte), tail = sch.some((s) => s.typ === 'hall' || s.typ === 'chor') ? 0.6 : 0.25, sr = raw.sampleRate;
  const off = new OAC(1, Math.ceil((raw.duration + tail) * sr), sr);
  const wk = await addWorklet(off);
  const ch = makeChain(off, wk); ch.set(sch, vol, false);
  const s = off.createBufferSource(); s.buffer = raw; s.connect(ch.input); ch.output.connect(off.destination); s.start(0);
  return new Promise((res, rej) => {
    off.oncomplete = (e) => res(e.renderedBuffer);
    const pr = off.startRendering(); if (pr && pr.then) pr.then(res, rej);
  });
}
// gleich laut wie das Original (wie stimme.probe: Sprechpegel angleichen, Spitze ≤ 0,98)
function sprechpegel(d, sr) {
  const k = Math.round(0.05 * sr), n = Math.floor(d.length / k); if (!n) return 0;
  const rms = new Float64Array(n);
  for (let j = 0; j < n; j++) { let e = 0; for (let i = j * k; i < (j + 1) * k; i++) e += d[i] * d[i]; rms[j] = Math.sqrt(e / k); }
  const grenze = Array.from(rms).sort((a, b) => a - b)[Math.floor(n * 0.6)];
  let e = 0, c = 0; for (let j = 0; j < n; j++) if (rms[j] > grenze) { e += rms[j] * rms[j]; c++; }
  return c ? Math.sqrt(e / c) : 0;
}
function angleichen(out, raw, vol) {
  const d = out.getChannelData(0), soll = sprechpegel(raw.getChannelData(0), raw.sampleRate) * vol, ist = sprechpegel(d, out.sampleRate);
  let g = soll > 0 && ist > 0 ? Math.max(0.25, Math.min(4, soll / ist)) : 1, peak = 0;
  for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i] * g); if (a > peak) peak = a; }
  if (peak > 0.98) g *= 0.98 / peak;
  for (let i = 0; i < d.length; i++) d[i] *= g;
  return out;
}
function loadScript(src) {
  return new Promise((res, rej) => { if (window.lamejs) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}
const tick = () => new Promise((r) => setTimeout(r, 0));
async function toMp3(buf) {
  await loadScript('vendor/lame.min.js');
  const sr = buf.sampleRate, f = buf.getChannelData(0), n = f.length;
  const enc = new window.lamejs.Mp3Encoder(1, sr, 128), parts = [], B = 1152, i16 = new Int16Array(B);
  for (let i = 0; i < n; i += B) {
    const m = Math.min(B, n - i);
    for (let j = 0; j < m; j++) { const v = Math.max(-1, Math.min(1, f[i + j])); i16[j] = v < 0 ? v * 0x8000 : v * 0x7fff; }
    const out = enc.encodeBuffer(m === B ? i16 : i16.subarray(0, m));
    if (out.length) parts.push(new Int8Array(out));
    if ((i / B) % 300 === 0) { progress(0.5 + 0.5 * i / n); await tick(); }
  }
  const end = enc.flush(); if (end.length) parts.push(new Int8Array(end));
  return new Blob(parts, { type: 'audio/mpeg' });
}
function toWav(buf) {
  const d = buf.getChannelData(0), n = d.length, ab = new ArrayBuffer(44 + n * 2), v = new DataView(ab), sr = buf.sampleRate;
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const s = Math.max(-1, Math.min(1, d[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Blob([ab], { type: 'audio/wav' });
}
let mp3Cache = null;
async function buildMp3() {
  const key = JSON.stringify([state.schritte, state.vol, state.rawName, state.raw && state.raw.length]);
  if (mp3Cache && mp3Cache.key === key) return mp3Cache;
  progress(0.05); msg('Wird gerechnet …');
  const out = angleichen(await render(state.raw, state.schritte, state.vol), state.raw, state.vol);
  progress(0.5);
  let blob, name;
  try { blob = await toMp3(out); name = state.rawName + '.mp3'; } catch (e) { blob = toWav(out); name = state.rawName + '.wav'; }
  progress(null); msg('');
  mp3Cache = { key, blob, name };
  return mp3Cache;
}
async function exportAudio(share) {
  if (!state.raw || state.busy) return;
  const btn = share ? $('#btnShareMp3') : $('#btnSaveMp3');
  btn.disabled = true;
  try { const r = await buildMp3(); await deliver(r.blob, r.name, share); }
  catch (e) { progress(null); msg('Fehler beim Rechnen: ' + ((e && e.message) || e), true); }
  btn.disabled = false;
}
$('#btnSaveMp3').addEventListener('click', () => exportAudio(false));
$('#btnShareMp3').addEventListener('click', () => exportAudio(true));
$('#btnSaveVid').addEventListener('click', () => { if (state.videoBlob) deliver(state.videoBlob, state.videoName, false); });
$('#btnShareVid').addEventListener('click', () => { if (state.videoBlob) deliver(state.videoBlob, state.videoName, true); });

/* ══════════ Video-Datei mit neuer Stimme (läuft einmal in Echtzeit durch) ══════════ */
$('#btnConvVideo').addEventListener('click', async () => {
  const f = state.videoFile; if (!f || state.busy) return;
  const ready = ensureCtx(); stopPlayback();
  const mime = pickMime(), cv = document.createElement('canvas');
  if (mime == null || !cv.captureStream) { msg('Dieser Browser kann keine Videos erzeugen. Speichere stattdessen den Ton als MP3.', true); return; }
  const v = document.createElement('video');
  v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(f);
  const startet = v.play().then(() => v.pause());      // im Tipp freischalten (iOS), richtig los geht es unten
  try { await ready; await startet; if (!v.videoWidth) await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('Video nicht lesbar.')); }); }
  catch (e) { msg('Video ließ sich nicht starten: ' + ((e && e.message) || e), true); return; }
  v.currentTime = 0;
  const sc = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
  cv.width = Math.round(v.videoWidth * sc / 2) * 2; cv.height = Math.round(v.videoHeight * sc / 2) * 2;
  const g = cv.getContext('2d');
  const es = ctx.createMediaElementSource(v); es.connect(chain.input);
  const dest = ctx.createMediaStreamDestination(); chain.output.connect(dest);
  const parts = [], r = recorder(new MediaStream([...cv.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]), mime);
  r.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
  let raf = 0;
  const draw = () => { g.drawImage(v, 0, 0, cv.width, cv.height); progress(v.duration ? v.currentTime / v.duration : 0); raf = requestAnimationFrame(draw); };
  const vorlage = $('#presetName').textContent;
  const done = () => {
    cancelAnimationFrame(raf); progress(null);
    try { es.disconnect(); chain.output.disconnect(dest); } catch (e) { /* egal */ }
    URL.revokeObjectURL(v.src); setBusy(null); $('#btnConvVideo').disabled = false;
  };
  r.onstop = () => {
    done(); status('Video fertig'); msg('');
    const type = r.mimeType || mime || 'video/webm';
    finishVideo(new Blob(parts, { type }), state.rawName + '.' + extFor(type), 'Umgewandelt mit „' + vorlage + '“');
  };
  v.onended = () => { try { r.stop(); } catch (e) { /* egal */ } };
  setBusy('conv'); $('#btnConvVideo').disabled = true;
  status('Wandle Video um …'); msg('Das Video läuft einmal in Echtzeit durch – bitte warten und die App offen lassen.');
  try { await v.play(); r.start(1000); draw(); }
  catch (e) { done(); msg('Video konnte nicht abgespielt werden: ' + ((e && e.message) || e), true); }
});

/* ══════════ Speichern / Teilen ══════════ */
const isAndroidApp = !!window.StimmNative;
let claudeDlP = null;
if (framed && window.claude && typeof window.claude.use === 'function') {
  try { claudeDlP = Promise.resolve(window.claude.use('downloads')).catch(() => null); } catch (e) { claudeDlP = null; }
}
function canWebShare(blob, name) {
  try { return !!(navigator.canShare && navigator.canShare({ files: [new File([blob], name, { type: blob.type })] })); } catch (e) { return false; }
}
{
  const ok = isAndroidApp || (!framed && canWebShare(new Blob(['x'], { type: 'audio/mpeg' }), 'x.mp3'));
  $('#btnShareMp3').hidden = !ok; $('#btnShareVid').hidden = !ok;
}
function b64(blob) {
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = rej; fr.readAsDataURL(blob); });
}
async function deliver(blob, name, share) {
  try {
    if (isAndroidApp) {
      msg(share ? 'Wird zum Teilen vorbereitet …' : 'Wird gespeichert …');
      const N = window.StimmNative, id = N.begin(name, blob.type || ''), CH = 768 * 1024;
      for (let o = 0; o < blob.size; o += CH) { N.append(id, await b64(blob.slice(o, o + CH))); progress(o / blob.size); }
      progress(null);
      const r = String(N.finish(id, share ? 'share' : 'save'));
      if (r.indexOf('ok') === 0) msg(share ? '' : 'Gespeichert in ' + r.slice(3)); else msg(r.replace(/^err:/, ''), true);
      return;
    }
    const dl = claudeDlP ? await Promise.race([claudeDlP, new Promise((r) => setTimeout(() => r(null), 6000))]) : null;
    if (dl) { await dl.save({ filename: name, data: blob }); msg('Gespeichert: ' + name); return; }
    if (framed && claudeDlP) { msg('Speichern geht in dieser Vorschau gerade nicht. Öffne die App im Browser.', true); return; }
    if (share && canWebShare(blob, name)) { await navigator.share({ files: [new File([blob], name, { type: blob.type })], title: name }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    msg('Heruntergeladen: ' + name + (/iPhone|iPad/.test(navigator.userAgent) ? ' (Dateien-App → Downloads)' : ''));
  } catch (e) {
    progress(null);
    if (e && (e.name === 'AbortError' || e.code === 'declined')) { msg(''); return; }
    msg('Speichern fehlgeschlagen: ' + ((e && (e.message || e.code)) || e), true);
  }
}

/* ══════════ Start ══════════ */
if (framed) {
  $('#frameNote').hidden = false;
  $('.tabs').hidden = true;
}
// Android im Browser: die richtige App (APK) liegt auf derselben Seite
if (/Android/i.test(navigator.userAgent) && !isAndroidApp && !framed) {
  fetch('Stimmverzerrer.apk', { method: 'HEAD', cache: 'no-store' }).then((r) => { if (r.ok) $('#apkRow').hidden = false; }).catch(() => {});
}
syncUI();
setMode(framed ? 'datei' : 'memo');
if ('serviceWorker' in navigator && !isAndroidApp && location.protocol === 'https:' && !framed) navigator.serviceWorker.register('sw.js').catch(() => {});
// für Tests: Rechenkern von außen erreichbar
window.MW_STIMME = { VORLAGEN, FILTER, pruefen, render, angleichen, sprechpegel, grundtonHoch, makeChain, addWorklet, state };
}
