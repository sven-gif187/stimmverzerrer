/* Maskenwerk Stimmverzerrer – Rechenkerne als AudioWorklet (laufen im Audio-Thread).
   Nachgebaut aus studio/stimme.py:
   • 'formant'  – Klanghülle verschieben, Tonhöhe bleibt (Cepstrum-Glättung wie formanten_verschieben)
   • 'robot'    – Roboter: Phase weg, Takt = Fensterversatz (wie afftfilt …sin(0)/cos(0))
   • 'whisper'  – Flüstern: Zufallsphase (wie afftfilt …random…)
   • 'crush'    – Bit-Zerbröseln + Abtast-Halten (wie acrusher mode=log)            */

function makeFFT(n) {
  const levels = Math.round(Math.log2(n));
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < levels; b++) r |= ((i >> b) & 1) << (levels - 1 - b);
    rev[i] = r;
  }
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  // inv=false: X = Σ x e^{-iωt};  inv=true: x = Σ X e^{+iωt} (ohne 1/n)
  return function fft(re, im, inv) {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    const sg = inv ? 1 : -1;
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const a = i + j, b = a + half;
          const wr = cos[k], wi = sg * sin[k];
          const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
        }
      }
    }
  };
}

class Stft extends AudioWorkletProcessor {
  constructor(opt) {
    super();
    const o = (opt && opt.processorOptions) || {};
    this.mode = o.mode || 'formant';
    this.active = false;
    this.factor = 1;
    this.f0 = 220;
    this.setup(o.n || 1024);
    this.port.onmessage = (e) => {
      const d = e.data || {};
      if (d.n && d.n !== this.n) this.setup(d.n);
      if (d.factor != null) this.factor = d.factor;
      if (d.f0 != null) this.f0 = d.f0;
      if (d.active != null) this.active = !!d.active;
    };
  }
  setup(n) {
    this.n = n; this.hop = n / 4; this.lat = n - this.hop;
    this.fft = makeFFT(n);
    this.win = new Float64Array(n);
    for (let i = 0; i < n; i++) this.win[i] = Math.sqrt(0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
    this.inF = new Float64Array(n); this.outF = new Float64Array(n); this.acc = new Float64Array(2 * n);
    this.re = new Float64Array(n); this.im = new Float64Array(n);
    this.cr = new Float64Array(n); this.ci = new Float64Array(n);
    this.env = new Float64Array(n / 2 + 1);
    this.rover = this.lat;
  }
  frame() {
    const n = this.n, h = n / 2, re = this.re, im = this.im, w = this.win, fft = this.fft;
    for (let i = 0; i < n; i++) { re[i] = this.inF[i] * w[i]; im[i] = 0; }
    fft(re, im, false);
    let scale = 0.5 / n;                       // √Hann hin und zurück = Hann, ¾ Überlappung → Summe 2
    if (this.mode === 'formant') {
      const cr = this.cr, ci = this.ci, env = this.env;
      for (let k = 0; k < n; k++) { cr[k] = Math.log(Math.hypot(re[k], im[k]) + 1e-9); ci[k] = 0; }
      fft(cr, ci, true);
      const sr = sampleRate;
      const g = Math.max(Math.round(40 * sr / 48000), Math.min(Math.round(240 * sr / 48000), Math.round(0.55 * sr / Math.max(this.f0, 60))));
      for (let k = g; k <= n - g; k++) { cr[k] = 0; }
      for (let k = 0; k < n; k++) { cr[k] /= n; ci[k] = 0; }
      fft(cr, ci, false);
      for (let k = 0; k <= h; k++) env[k] = cr[k];
      const f = this.factor;
      for (let k = 0; k <= h; k++) {
        const q = k / f;
        let nv;
        if (q >= h) nv = env[h];
        else { const i0 = Math.floor(q), a = q - i0; nv = env[i0] * (1 - a) + env[i0 + 1] * a; }
        let d = nv - env[k]; d = d < -3.5 ? -3.5 : d > 3.5 ? 3.5 : d;     // ± 30 dB
        const gain = Math.exp(d);
        re[k] *= gain; im[k] *= gain;
        if (k > 0 && k < h) { re[n - k] *= gain; im[n - k] *= gain; }
      }
    } else if (this.mode === 'robot') {
      // Betrag behalten, Phase weg → ein Puls je Fensterversatz = metallische Einheitstonhöhe
      for (let k = 0; k <= h; k++) {
        const m = Math.hypot(re[k], im[k]) * ((k & 1) ? -1 : 1);       // (−1)^k schiebt den Puls in die Fenstermitte
        re[k] = m; im[k] = 0;
        if (k > 0 && k < h) { re[n - k] = m; im[n - k] = 0; }
      }
      scale *= 1.6;
    } else if (this.mode === 'whisper') {
      for (let k = 0; k <= h; k++) {
        const m = Math.hypot(re[k], im[k]), p = Math.random() * 2 * Math.PI;
        re[k] = m * Math.cos(p); im[k] = (k === 0 || k === h) ? 0 : m * Math.sin(p);
        if (k > 0 && k < h) { re[n - k] = re[k]; im[n - k] = -im[k]; }
      }
      scale *= 1.25;
    }
    fft(re, im, true);
    const acc = this.acc;
    for (let i = 0; i < n; i++) acc[i] += re[i] * scale * w[i];
    const hop = this.hop;
    for (let i = 0; i < hop; i++) this.outF[i] = acc[i];
    acc.copyWithin(0, hop, 2 * n); acc.fill(0, 2 * n - hop);
    this.inF.copyWithin(0, hop, n);
  }
  process(inputs, outputs) {
    const inp = inputs[0] && inputs[0][0], out = outputs[0][0];
    if (!out) return true;
    if (!this.active) {
      if (inp) out.set(inp); else out.fill(0);
      return true;
    }
    const lat = this.lat;
    for (let i = 0; i < out.length; i++) {
      this.inF[this.rover] = inp ? inp[i] : 0;
      out[i] = this.outF[this.rover - lat];
      if (++this.rover >= this.n) { this.rover = lat; this.frame(); }
    }
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    return true;
  }
}
registerProcessor('mw-stft', Stft);

class Crush extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bits = 0; this.samples = 1; this.hold = 0; this.cnt = 0;
    this.port.onmessage = (e) => { const d = e.data || {}; if (d.bits != null) this.bits = d.bits; if (d.samples != null) this.samples = Math.max(1, d.samples | 0); };
  }
  process(inputs, outputs) {
    const inp = inputs[0] && inputs[0][0], out = outputs[0][0];
    if (!out) return true;
    if (!inp) { out.fill(0); return true; }
    if (!this.bits && this.samples <= 1) { out.set(inp); return true; }
    const L = this.bits ? Math.pow(2, this.bits - 1) : 0, mu = 255, lm = Math.log1p(mu);
    for (let i = 0; i < out.length; i++) {
      if (this.cnt <= 0) {
        let x = inp[i];
        if (L) {                                   // logarithmisch (wie acrusher mode=log): leise Stellen feiner
          const s = x < 0 ? -1 : 1, a = Math.min(1, Math.abs(x));
          const q = Math.round(Math.log1p(a * mu) / lm * L) / L;
          x = s * (Math.exp(q * lm) - 1) / mu;
        }
        this.hold = x; this.cnt = this.samples;
      }
      out[i] = this.hold; this.cnt--;
    }
    return true;
  }
}
registerProcessor('mw-crush', Crush);
