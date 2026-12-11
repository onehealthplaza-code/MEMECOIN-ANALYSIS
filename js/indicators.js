/* Technical indicator library — pure functions over arrays of candles {t,o,h,l,c,v} */
const TA = (() => {
  const sma = (a, n) => a.map((_, i) => i < n - 1 ? null : a.slice(i - n + 1, i + 1).reduce((s, x) => s + x, 0) / n);
  const ema = (a, n) => { const k = 2 / (n + 1); let p = null; return a.map((x, i) => { if (x == null) return null; p = p == null ? x : x * k + p * (1 - k); return i < n - 1 ? null : p; }); };
  const std = (a, n) => a.map((_, i) => { if (i < n - 1) return null; const s = a.slice(i - n + 1, i + 1); const m = s.reduce((x, y) => x + y, 0) / n; return Math.sqrt(s.reduce((x, y) => x + (y - m) ** 2, 0) / n); });
  function rsi(c, n = 14) {
    const out = Array(c.length).fill(null); let g = 0, l = 0;
    for (let i = 1; i < c.length; i++) {
      const d = c[i] - c[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0);
      if (i <= n) { g += up; l += dn; if (i === n) { g /= n; l /= n; out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } }
      else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
    }
    return out;
  }
  function macd(c, f = 12, s = 26, sig = 9) {
    const ef = ema(c, f), es = ema(c, s); const m = c.map((_, i) => ef[i] != null && es[i] != null ? ef[i] - es[i] : null);
    const start = m.findIndex(x => x != null); const sg = Array(c.length).fill(null);
    if (start >= 0) { const e = ema(m.slice(start), sig); e.forEach((x, i) => sg[start + i] = x); }
    return { macd: m, signal: sg, hist: m.map((x, i) => x != null && sg[i] != null ? x - sg[i] : null) };
  }
  function bollinger(c, n = 20, k = 2) { const m = sma(c, n), s = std(c, n); return { mid: m, up: m.map((x, i) => x == null ? null : x + k * s[i]), lo: m.map((x, i) => x == null ? null : x - k * s[i]) }; }
  function atr(k, n = 14) { const tr = k.map((x, i) => i === 0 ? x.h - x.l : Math.max(x.h - x.l, Math.abs(x.h - k[i - 1].c), Math.abs(x.l - k[i - 1].c))); const o = []; let p = null; tr.forEach((x, i) => { p = i < n ? null : p == null ? tr.slice(0, n).reduce((a, b) => a + b, 0) / n : (p * (n - 1) + x) / n; o.push(p); }); return o; }
  function vwap(k) { let pv = 0, vv = 0; return k.map(x => { const tp = (x.h + x.l + x.c) / 3; pv += tp * x.v; vv += x.v; return vv ? pv / vv : x.c; }); }
  function stoch(k, n = 14, d = 3) { const K = k.map((_, i) => { if (i < n - 1) return null; const s = k.slice(i - n + 1, i + 1); const hh = Math.max(...s.map(x => x.h)), ll = Math.min(...s.map(x => x.l)); return hh === ll ? 50 : (k[i].c - ll) / (hh - ll) * 100; }); const st = K.findIndex(x => x != null); const D = Array(k.length).fill(null); if (st >= 0) sma(K.slice(st), d).forEach((x, i) => D[st + i] = x); return { k: K, d: D }; }
  function obv(k) { let o = 0; return k.map((x, i) => { if (i) o += x.c > k[i - 1].c ? x.v : x.c < k[i - 1].c ? -x.v : 0; return o; }); }
  function mfi(k, n = 14) { const tp = k.map(x => (x.h + x.l + x.c) / 3); return k.map((_, i) => { if (i < n) return null; let p = 0, m = 0; for (let j = i - n + 1; j <= i; j++) { const f = tp[j] * k[j].v; if (tp[j] > tp[j - 1]) p += f; else if (tp[j] < tp[j - 1]) m += f; } return m === 0 ? 100 : 100 - 100 / (1 + p / m); }); }
  function adx(k, n = 14) {
    const out = Array(k.length).fill(null); if (k.length < n * 2 + 1) return { adx: out, pdi: out, mdi: out };
    const tr = [], pdm = [], mdm = [];
    for (let i = 1; i < k.length; i++) { const u = k[i].h - k[i - 1].h, d = k[i - 1].l - k[i].l; pdm.push(u > d && u > 0 ? u : 0); mdm.push(d > u && d > 0 ? d : 0); tr.push(Math.max(k[i].h - k[i].l, Math.abs(k[i].h - k[i - 1].c), Math.abs(k[i].l - k[i - 1].c))); }
    const sm = a => { const o = []; let s = a.slice(0, n).reduce((x, y) => x + y, 0); o[n - 1] = s; for (let i = n; i < a.length; i++) { s = s - s / n + a[i]; o[i] = s; } return o; };
    const str = sm(tr), sp = sm(pdm), smn = sm(mdm); const pdi = [], mdi = [], dx = [];
    for (let i = n - 1; i < tr.length; i++) { const p = str[i] ? 100 * sp[i] / str[i] : 0, m = str[i] ? 100 * smn[i] / str[i] : 0; pdi[i + 1] = p; mdi[i + 1] = m; dx[i + 1] = p + m ? 100 * Math.abs(p - m) / (p + m) : 0; }
    let a = null; const P = Array(k.length).fill(null), M = Array(k.length).fill(null);
    for (let i = n; i < k.length; i++) { P[i] = pdi[i]; M[i] = mdi[i]; if (i === 2 * n - 1) a = dx.slice(n, 2 * n).reduce((x, y) => x + (y || 0), 0) / n; else if (i > 2 * n - 1) a = (a * (n - 1) + dx[i]) / n; out[i] = a; }
    return { adx: out, pdi: P, mdi: M };
  }
  function supertrend(k, n = 10, mult = 3) {
    const a = atr(k, n); const out = []; let fu = null, fl = null, dir = 1;
    k.forEach((x, i) => {
      if (a[i] == null) { out.push(null); return; }
      const hl = (x.h + x.l) / 2, bu = hl + mult * a[i], bl = hl - mult * a[i], pc = k[i - 1].c;
      fu = fu == null || bu < fu || pc > fu ? bu : fu; fl = fl == null || bl > fl || pc < fl ? bl : fl;
      if (dir === 1 && x.c < fl) dir = -1; else if (dir === -1 && x.c > fu) dir = 1;
      out.push({ v: dir === 1 ? fl : fu, dir });
    });
    return out;
  }
  function pivots(k, w = 3) { const hi = [], lo = []; for (let i = w; i < k.length - w; i++) { const s = k.slice(i - w, i + w + 1); if (k[i].h === Math.max(...s.map(x => x.h))) hi.push(k[i].h); if (k[i].l === Math.min(...s.map(x => x.l))) lo.push(k[i].l); } return { hi, lo }; }
  function levels(k) {
    const p = pivots(k), c = k.at(-1).c;
    const res = p.hi.filter(x => x > c).sort((a, b) => a - b)[0] ?? Math.max(...k.map(x => x.h));
    const sup = p.lo.filter(x => x < c).sort((a, b) => b - a)[0] ?? Math.min(...k.map(x => x.l));
    const hh = Math.max(...k.map(x => x.h)), ll = Math.min(...k.map(x => x.l));
    const fib = [0, .236, .382, .5, .618, .786, 1].map(r => ({ r, v: hh - (hh - ll) * r }));
    return { res, sup, hh, ll, fib };
  }
  function logReturns(c) { const r = []; for (let i = 1; i < c.length; i++) if (c[i - 1] > 0 && c[i] > 0) r.push(Math.log(c[i] / c[i - 1])); return r; }
  function volStats(k) {
    const c = k.map(x => x.c), r = logReturns(c); const m = r.reduce((a, b) => a + b, 0) / (r.length || 1);
    const sd = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length || 1));
    let peak = c[0], mdd = 0; c.forEach(x => { peak = Math.max(peak, x); mdd = Math.min(mdd, x / peak - 1); });
    const down = r.filter(x => x < 0); const dsd = Math.sqrt(down.reduce((a, b) => a + b * b, 0) / (down.length || 1));
    return { mean: m, sd, mdd, sortino: dsd ? m / dsd : 0, sharpe: sd ? m / sd : 0, n: r.length };
  }
  /* Monte Carlo of geometric Brownian motion with bootstrapped returns */
  function monteCarlo(k, steps = 12, runs = 600) {
    const r = logReturns(k.map(x => x.c)); if (r.length < 10) return null; const p0 = k.at(-1).c; const ends = [];
    const paths = { p10: [], p50: [], p90: [] }; const grid = Array.from({ length: steps }, () => []);
    for (let j = 0; j < runs; j++) { let p = p0; for (let s = 0; s < steps; s++) { p *= Math.exp(r[(Math.random() * r.length) | 0]); grid[s].push(p); } ends.push(p); }
    const q = (a, x) => { const s = [...a].sort((u, v) => u - v); return s[Math.floor(x * (s.length - 1))]; };
    grid.forEach(g => { paths.p10.push(q(g, .1)); paths.p50.push(q(g, .5)); paths.p90.push(q(g, .9)); });
    return { p10: q(ends, .1), p50: q(ends, .5), p90: q(ends, .9), up: ends.filter(x => x > p0).length / runs, paths };
  }
  return { sma, ema, std, rsi, macd, bollinger, atr, vwap, stoch, obv, mfi, adx, supertrend, levels, volStats, monteCarlo };
})();
