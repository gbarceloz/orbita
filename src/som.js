// Som ambiente feito na hora, sem arquivo nenhum: um acorde grave que respira e um vento que segue a rolagem.
export class Som {
  constructor() { this.ligado = false; }
  async alternar() {
    if (!this.ctx) this.montar();
    this.ligado = !this.ligado;
    if (this.ligado) await this.ctx.resume();
    const t = this.ctx.currentTime;
    this.saida.gain.cancelScheduledValues(t); this.saida.gain.setTargetAtTime(this.ligado ? 0.5 : 0, t, this.ligado ? 0.9 : 0.25);
    if (!this.ligado) setTimeout(() => { if (!this.ligado) this.ctx.suspend(); }, 1500);
    return this.ligado;
  }
  montar() {
    const c = this.ctx = new AudioContext(), s = this.saida = c.createGain(); s.gain.value = 0;
    const comp = c.createDynamicsCompressor(); s.connect(comp).connect(c.destination);
    const eco = c.createDelay(2), volta = c.createGain(); eco.delayTime.value = 0.61; volta.gain.value = 0.46; eco.connect(volta).connect(eco); eco.connect(s); this.eco = eco;
    const filtro = c.createBiquadFilter(); filtro.type = 'lowpass'; filtro.frequency.value = 420; filtro.connect(s); filtro.connect(eco);
    for (const [f, g, r] of [[55, 0.2, 0.031], [82.4, 0.12, 0.043], [110.3, 0.08, 0.057], [164.6, 0.05, 0.037], [246.9, 0.022, 0.071]]) {
      const o = c.createOscillator(), a = c.createGain(), l = c.createOscillator(), la = c.createGain();
      o.type = f < 100 ? 'sine' : 'triangle'; o.frequency.value = f; a.gain.value = g; l.frequency.value = r; la.gain.value = g * 0.5;
      l.connect(la).connect(a.gain); o.connect(a).connect(filtro); o.start(); l.start();
    }
    const n = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = n.getChannelData(0); let b = 0;
    for (let i = 0; i < d.length; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = b * 6; }
    const r = c.createBufferSource(); r.buffer = n; r.loop = true;
    this.vento = c.createGain(); this.vento.gain.value = 0; this.vf = c.createBiquadFilter(); this.vf.type = 'bandpass'; this.vf.frequency.value = 300; this.vf.Q.value = 0.8;
    r.connect(this.vf).connect(this.vento).connect(s); r.start();
  }
  /** velocidade da rolagem, em telas por segundo */
  seguir(vel) {
    if (!this.ligado) return;
    const v = Math.min(1, Math.abs(vel) / 3), t = this.ctx.currentTime;
    this.vento.gain.setTargetAtTime(v * 0.32, t, 0.12); this.vf.frequency.setTargetAtTime(240 + v * 900, t, 0.15);
  }
  /** Uma nota a cada capítulo novo. */
  nota(i) {
    if (!this.ligado) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.value = [329.6, 392, 440, 493.9, 587.3, 659.3, 784, 880][i % 8]; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.07, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    o.connect(g); g.connect(this.saida); g.connect(this.eco); o.start(t); o.stop(t + 1.7);
  }
}
