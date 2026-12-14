/* Scoring engine: turns a DexScreener pair (+ security + technicals) into explainable scores */
const AN = (() => {
  const clamp = (x, a = 0, b = 100) => Math.max(a, Math.min(b, x));
  const sq = (x, s) => 50 + 50 * Math.tanh(x / s);            // squash any real value to 0..100 around 50
  const n = x => +x || 0;
  function base(p) {
    const pc = p.priceChange || {}, v = p.volume || {}, t = p.txns || {};
    const liq = n(p.liquidity?.usd), mc = n(p.marketCap || p.fdv), fdv = n(p.fdv);
    const b = k => n(t[k]?.buys), s = k => n(t[k]?.sells);
    const ageH = p.pairCreatedAt ? (Date.now() - p.pairCreatedAt) / 36e5 : null;
    const bs1 = (b('h1') + 1) / (s('h1') + 1), bs5 = (b('m5') + 1) / (s('m5') + 1), bs24 = (b('h24') + 1) / (s('h24') + 1);
    const accel5 = v.h1 > 0 ? n(v.m5) * 12 / n(v.h1) : 0;           // 5m pace vs 1h pace
    const accel1 = v.h6 > 0 ? n(v.h1) * 6 / n(v.h6) : 0;             // 1h pace vs 6h pace
    const turnover = liq ? n(v.h24) / liq : 0, liqMc = mc ? liq / mc : 0;
    const impact = usd => liq ? usd / (liq / 2 + usd) * 100 : 100;    // constant-product price impact
    return { pc, v, t, liq, mc, fdv, ageH, bs1, bs5, bs24, accel5, accel1, turnover, liqMc, impact, tx1: b('h1') + s('h1'), tx24: b('h24') + s('h24'), b, s };
  }
  function score(p, sec, tech) {
    const m = base(p); const why = [];
    // Momentum: multi-timeframe price change + volume acceleration + order-flow
    const mom = clamp(0.18 * sq(n(m.pc.m5), 8) + 0.27 * sq(n(m.pc.h1), 20) + 0.15 * sq(n(m.pc.h6), 40) + 0.1 * sq(n(m.pc.h24), 80)
      + 0.15 * sq(Math.log(m.accel5 || 1e-3), 0.8) + 0.15 * sq(Math.log(m.bs1), 0.4));
    // Liquidity health
    let liqS = clamp(20 * Math.log10(Math.max(m.liq, 1)) - 60);                    // $10k→20, $100k→40, $1M→60, $10M→80
    liqS = clamp(liqS * 0.6 + (m.liqMc >= 0.05 && m.liqMc <= 0.5 ? 40 : m.liqMc > 0.5 ? 25 : m.liqMc * 800));
    // Hype / attention
    const socials = (p.info?.socials?.length || 0) + (p.info?.websites?.length || 0);
    const hype = clamp(8 * Math.log2(1 + m.tx1) + 4 * socials + Math.min(20, n(p.boosts?.active) / 25) + (m.accel1 > 1.5 ? 10 : 0));
    // Risk (higher = more dangerous)
    let risk = 10;
    const flag = (c, pts, msg) => { if (c) { risk += pts; why.push(['bad', msg]); } };
    flag(m.liq < 10000, 25, 'Likuiditas sangat tipis (< $10K) — mudah dimanipulasi');
    flag(m.liq >= 10000 && m.liq < 50000, 10, 'Likuiditas rendah (< $50K)');
    flag(m.ageH != null && m.ageH < 1, 15, 'Pair berumur < 1 jam — fase paling volatil');
    flag(m.ageH != null && m.ageH >= 1 && m.ageH < 24, 6, 'Pair berumur < 24 jam');
    flag(m.liqMc && m.liqMc < 0.03, 15, 'Rasio likuiditas/MC < 3% — exit sulit saat dump');
    flag(m.mc && m.liq > m.mc, 25, 'Likuiditas melebihi market cap — kemungkinan likuiditas palsu/harga tidak wajar');
    flag(m.turnover > 30, 10, 'Turnover volume ekstrem (>30× likuiditas) — kemungkinan wash trading/bot');
    flag(n(m.pc.h24) > 1000, 10, 'Naik >1000% dalam 24 jam — risiko distribusi/dump tinggi');
    flag(m.bs1 < 0.6 && m.tx1 > 20, 10, 'Tekanan jual dominan 1 jam terakhir');
    flag(!socials, 8, 'Tidak ada website/sosial terdaftar');
    if (sec) {
      flag(sec.rugged, 60, 'RugCheck: token ditandai RUGGED');
      flag(sec.mintAuth, 25, 'Mint authority masih aktif — supply bisa dicetak');
      flag(sec.freezeAuth, 25, 'Freeze authority aktif — wallet bisa dibekukan');
      flag(sec.top10 > 40, 12, `Top 10 holder menguasai ${sec.top10.toFixed(1)}% supply`);
      flag(sec.insiders > 2, 8, `${sec.insiders} wallet insider di top holder`);
      flag(sec.lpLocked != null && sec.src === 'RugCheck' && sec.lpLocked < 50 && !/pump/i.test(sec.launchpad), 10, `LP terkunci hanya ${(sec.lpLocked || 0).toFixed(0)}%`);
      flag(sec.honeypot, 70, 'HONEYPOT terdeteksi — token tidak bisa dijual');
      flag(n(sec.sellTax) > 10, 20, `Sell tax ${n(sec.sellTax).toFixed(1)}%`);
      flag(sec.openSource === false, 10, 'Kontrak tidak diverifikasi (closed source)');
      if (sec.src === 'RugCheck' && !sec.mintAuth && !sec.freezeAuth) why.push(['good', 'Mint & freeze authority sudah dicabut']);
      if (sec.honeypot === false) why.push(['good', `Simulasi jual sukses, tax ${n(sec.buyTax).toFixed(1)}%/${n(sec.sellTax).toFixed(1)}%`]);
    }
    risk = clamp(risk);
    if (m.bs1 > 1.4 && m.tx1 > 30) why.push(['good', `Buy pressure kuat: rasio beli/jual 1j ${m.bs1.toFixed(2)}×`]);
    if (m.accel5 > 2) why.push(['good', `Volume 5m ${m.accel5.toFixed(1)}× lebih cepat dari rata-rata 1 jam`]);
    if (m.liq > 250000) why.push(['good', 'Likuiditas dalam (> $250K)']);
    if (m.accel1 > 1.5) why.push(['good', 'Minat meningkat: volume 1j di atas rata-rata 6j']);
    // Technical rating from candles
    let techS = null;
    if (tech) { techS = tech.rating; why.push([tech.rating >= 60 ? 'good' : tech.rating <= 40 ? 'bad' : 'mid', `Rating teknikal ${tech.label} (${tech.buy} beli · ${tech.neutral} netral · ${tech.sell} jual)`]); }
    const parts = [[mom, .3], [liqS, .2], [hype, .15], [100 - risk, .35 - (techS != null ? .1 : 0)]];
    if (techS != null) parts.push([techS, .1]);
    let total = parts.reduce((s, [x, w]) => s + x * w, 0) / parts.reduce((s, [, w]) => s + w, 0);
    if (risk >= 80) total = Math.min(total, 25);
    total = clamp(Math.round(total));
    const sig = risk >= 80 ? ['Hindari', 'avoid'] : total >= 72 ? ['Strong Buy', 'sbuy'] : total >= 60 ? ['Buy', 'buy'] : total >= 45 ? ['Netral', 'neutral'] : total >= 33 ? ['Waspada', 'caution'] : ['Hindari', 'avoid'];
    return { m, mom: Math.round(mom), liq: Math.round(liqS), hype: Math.round(hype), risk: Math.round(risk), tech: techS, total, sig, why };
  }
  /* Run every indicator on candles and vote, like a technical summary gauge */
  function technical(k) {
    if (!k || k.length < 30) return null;
    const c = k.map(x => x.c), last = c.at(-1), i = c.length - 1;
    const e9 = TA.ema(c, 9), e21 = TA.ema(c, 21), e50 = TA.ema(c, 50), s20 = TA.sma(c, 20), r = TA.rsi(c), md = TA.macd(c), bb = TA.bollinger(c), st = TA.stoch(k), vw = TA.vwap(k), mf = TA.mfi(k), ad = TA.adx(k), su = TA.supertrend(k), ob = TA.obv(k), at = TA.atr(k);
    const rows = [];
    const add = (name, val, v, note) => rows.push({ name, val, v, note });
    const fmt = x => x == null ? '—' : x;
    const cmp = (a, b) => a == null || b == null ? 0 : a > b ? 1 : a < b ? -1 : 0;
    add('EMA 9', e9[i], cmp(last, e9[i]), 'Harga vs EMA cepat');
    add('EMA 21', e21[i], cmp(last, e21[i]), 'Harga vs EMA menengah');
    add('EMA 50', e50[i], cmp(last, e50[i]), 'Tren utama');
    add('EMA 9/21 cross', null, cmp(e9[i], e21[i]), e9[i] > e21[i] ? 'Golden alignment' : 'Death alignment');
    add('SMA 20', s20[i], cmp(last, s20[i]), 'Rata-rata 20 bar');
    add('VWAP', vw[i], cmp(last, vw[i]), 'Harga rata-rata tertimbang volume');
    add('RSI 14', r[i], r[i] == null ? 0 : r[i] < 30 ? 1 : r[i] > 75 ? -1 : r[i] > 55 ? 1 : r[i] < 45 ? -1 : 0, r[i] < 30 ? 'Oversold' : r[i] > 75 ? 'Overbought' : 'Zona normal');
    add('MACD (12,26,9)', md.hist[i], cmp(md.macd[i], md.signal[i]), md.hist[i] > md.hist[i - 1] ? 'Histogram menguat' : 'Histogram melemah');
    add('Stochastic %K', st.k[i], st.k[i] == null ? 0 : st.k[i] < 20 ? 1 : st.k[i] > 80 ? -1 : cmp(st.k[i], st.d[i]), st.k[i] < 20 ? 'Oversold' : st.k[i] > 80 ? 'Overbought' : '%K vs %D');
    add('Bollinger %B', bb.up[i] != null ? (last - bb.lo[i]) / (bb.up[i] - bb.lo[i] || 1) * 100 : null, bb.lo[i] == null ? 0 : last < bb.lo[i] ? 1 : last > bb.up[i] ? -1 : 0, last > bb.up[i] ? 'Di atas pita atas' : last < bb.lo[i] ? 'Di bawah pita bawah' : 'Di dalam pita');
    add('MFI 14', mf[i], mf[i] == null ? 0 : mf[i] < 20 ? 1 : mf[i] > 80 ? -1 : 0, 'Money Flow Index');
    add('ADX / DMI', ad.adx[i], ad.adx[i] > 20 ? cmp(ad.pdi[i], ad.mdi[i]) : 0, ad.adx[i] > 25 ? 'Tren kuat' : 'Tren lemah / sideways');
    add('Supertrend (10,3)', su[i]?.v, su[i] ? su[i].dir : 0, su[i]?.dir === 1 ? 'Uptrend' : 'Downtrend');
    add('OBV slope', null, cmp(ob[i], ob[Math.max(0, i - 10)]), 'Akumulasi vs distribusi');
    const buy = rows.filter(x => x.v > 0).length, sell = rows.filter(x => x.v < 0).length, neutral = rows.length - buy - sell;
    const rating = Math.round(50 + 50 * (buy - sell) / rows.length);
    const label = rating >= 75 ? 'Strong Buy' : rating >= 58 ? 'Buy' : rating > 42 ? 'Netral' : rating > 25 ? 'Sell' : 'Strong Sell';
    return { rows, buy, sell, neutral, rating, label, atr: at[i], rsi: r[i], series: { e9, e21, e50, bb, vw, r, md, su } };
  }
  /* Binance (CEX) coins: metrics from 1h candles + score */
  const clamp100 = x => Math.max(0, Math.min(100, x));
  function bnScore(r) {
    const why = [];
    const z = v => (isFinite(v) ? +v : 0), mom = clamp100(0.3 * sq(z(r.ch1), 3) + 0.3 * sq(z(r.ch4), 6) + 0.2 * sq(z(r.ch24), 12) + 0.2 * sq(z(r.buy ?? .5) - .5, .08));
    const vol = clamp100(sq(Math.log(r.rvol || 1), 0.6));
    const tech = r.tech?.rating ?? 50, trend = r.ema50 ? (r.price > r.ema50 ? (r.ema20 > r.ema50 ? 80 : 60) : (r.ema20 < r.ema50 ? 20 : 40)) : 50;
    const total = Math.round(.35 * mom + .2 * vol + .3 * tech + .15 * trend);
    if (r.rvol > 2) why.push(['good', `Volume jam ini ${r.rvol.toFixed(1)}× rata-rata 24 jam`]);
    if (r.buy > .56) why.push(['good', `Taker membeli ${(r.buy * 100).toFixed(0)}% volume 3 jam terakhir`]); if (r.buy < .44) why.push(['bad', `Taker menjual dominan: beli hanya ${(r.buy * 100).toFixed(0)}%`]);
    if (r.rsi > 75) why.push(['bad', `RSI 1j ${r.rsi.toFixed(0)}: overbought, rawan koreksi`]); if (r.rsi < 30) why.push(['mid', `RSI 1j ${r.rsi.toFixed(0)}: oversold, potensi pantulan`]);
    why.push([trend >= 60 ? 'good' : trend <= 40 ? 'bad' : 'mid', trend >= 60 ? 'Harga di atas EMA50 1j (uptrend)' : trend <= 40 ? 'Harga di bawah EMA50 1j (downtrend)' : 'Tren campuran']);
    if (r.tech) why.push([tech >= 60 ? 'good' : tech <= 40 ? 'bad' : 'mid', `Rating teknikal 1j ${r.tech.label} (${r.tech.buy} beli · ${r.tech.neutral} netral · ${r.tech.sell} jual)`]);
    const sig = total >= 72 ? ['Strong Buy', 'sbuy'] : total >= 60 ? ['Buy', 'buy'] : total >= 42 ? ['Netral', 'neutral'] : total >= 30 ? ['Lemah', 'caution'] : ['Sell', 'avoid'];
    return { mom: Math.round(mom), vol: Math.round(vol), tech, trend, total, sig, why };
  }
  function bnMetrics(r, k) {
    if (!k?.length) return; const c = k.map(x => x.c), L = k.length - 1;
    r.ch1 = (c[L] / c[L - 1] - 1) * 100; r.ch4 = (c[L] / c[Math.max(0, L - 4)] - 1) * 100;
    const prev = k.slice(-25, -1), avg = prev.reduce((a, x) => a + x.v, 0) / (prev.length || 1);
    const frac = Math.min(1, Math.max(.15, (Date.now() / 1000 - k[L].t) / 3600));
    r.rvol = avg ? (k[L].v / frac) / avg : 1;
    const l3 = k.slice(-3); r.buy = l3.reduce((a, x) => a + x.tb, 0) / (l3.reduce((a, x) => a + x.v, 0) || 1);
    r.rsi = TA.rsi(c).at(-1); r.ema20 = TA.ema(c, 20).at(-1); r.ema50 = TA.ema(c, 50).at(-1); r.tech = AN.technical(k); r.k1h = k;
  }
  return { base, score, technical, bnScore, bnMetrics };
})();
