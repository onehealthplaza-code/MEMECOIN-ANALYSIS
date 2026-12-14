{
/* ───────── helpers ───────── */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = x => +x || 0;
const SUB = '₀₁₂₃₄₅₆₇₈₉';
function fmtP(x) {
  x = +x; if (!isFinite(x) || x === 0) return '—';
  if (x >= 1000) return x.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (x >= 1) return x.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  if (x >= 0.001) return x.toPrecision(4);
  const s = x.toFixed(20).split('.')[1]; const z = s.match(/^0*/)[0].length;
  return '0.0' + String(z).split('').map(d => SUB[d]).join('') + s.slice(z, z + 4);
}
const fmtU = x => { x = n(x); const a = Math.abs(x); return (x < 0 ? '-$' : '$') + (a >= 1e9 ? (a / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (a / 1e6).toFixed(2) + 'M' : a >= 1e3 ? (a / 1e3).toFixed(1) + 'K' : a.toFixed(a < 10 ? 2 : 0)); };
const fmtN = x => { x = n(x); return x >= 1e6 ? (x / 1e6).toFixed(2) + 'M' : x >= 1e3 ? (x / 1e3).toFixed(1) + 'K' : String(Math.round(x)); };
const pct = (x, d = 1) => x == null || x === '' ? '<span class="mute">—</span>' : `<span class="${n(x) > 0 ? 'up' : n(x) < 0 ? 'dn' : 'mute'}">${n(x) > 0 ? '+' : ''}${n(x).toFixed(Math.abs(n(x)) >= 1000 ? 0 : d)}%</span>`;
const age = ms => { if (!ms) return '—'; const m = (Date.now() - ms) / 6e4; return m < 60 ? Math.max(1, m | 0) + 'm' : m < 1440 ? (m / 60 | 0) + 'j' : m < 43200 ? (m / 1440 | 0) + 'h' : (m / 43200 | 0) + 'bl'; };
const ago = t => { const s = (Date.now() - t) / 1000 | 0; return s < 60 ? s + 'd' : s < 3600 ? (s / 60 | 0) + 'm' : (s / 3600 | 0) + 'j'; };
const short = a => a ? a.slice(0, 4) + '…' + a.slice(-4) : '';
const colorFor = v => v >= 70 ? 'var(--up)' : v >= 50 ? '#8bd450' : v >= 35 ? 'var(--acc2)' : 'var(--dn)';
const riskColor = v => colorFor(100 - v);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('ms_' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('ms_' + k, JSON.stringify(v)); } catch { } } };
const CHAINS = { solana: 'Solana', base: 'Base', bsc: 'BSC', ethereum: 'Ethereum', other: 'Lainnya' };
const MAIN = ['solana', 'base', 'bsc', 'ethereum'];
const EXPL = { solana: 'https://solscan.io', ethereum: 'https://etherscan.io', bsc: 'https://bscscan.com', base: 'https://basescan.org', arbitrum: 'https://arbiscan.io' };
const avatar = (img, sym) => `<span class="av">${img ? `<img src="${esc(img)}" alt="" loading="lazy" onerror="this.remove()">` : ''}${img ? '' : esc((sym || '?').slice(0, 2))}</span>`;
const avatarFix = () => document.querySelectorAll('.av:empty').forEach(a => a.textContent = a.dataset.s || '?');
function toast(msg) { const d = document.createElement('div'); d.innerHTML = msg; $('#toast').append(d); setTimeout(() => d.remove(), 6000); }
function beep() { try { const c = new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.setValueAtTime(.15, c.currentTime); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + .4); o.start(); o.stop(c.currentTime + .4); } catch { } }
function notify(title, body) { toast(`<b>${esc(title)}</b><br>${esc(body)}`); beep(); try { if (Notification.permission === 'granted') new Notification(title, { body }); } catch { } }

/* ───────── state ───────── */
const S = {
  chain: store.get('chain', 'all'), src: 'all', sort: { k: 'total', d: -1 },
  seeds: new Map(), rows: new Map(), feed: [], lastSig: {}, first: true,
  watch: store.get('watch', []), alerts: store.get('alerts', []), heatTf: 'h1', sigF: 'all',
  interval: +store.get('interval', 15), token: null, pairTimer: null, discTimer: null,
  smart: store.get('smart', {}), smartSeen: {}, smartIdx: 0, smartStats: { scanned: 0, learned: 0, last: null }, smartBuys: []
};
const APP = location.href.split('#')[0];
S.alpha = new Map(); S.bn = { list: [], rows: new Map(), ready: false, sort: { k: 'qv', d: -1 } };
$('#interval').value = S.interval;
const keyOf = (chain, addr) => chain + ':' + (chain === 'solana' ? addr : addr.toLowerCase());

/* ───────── live ticker (Binance websocket) ───────── */
const TICK = ['BTC', 'ETH', 'SOL', 'BNB', 'DOGE', 'SHIB', 'PEPE', 'WIF', 'BONK', 'FLOKI', 'TRUMP', 'PENGU', 'BOME', 'POPCAT'];
const tick = {};
function drawTicker() {
  const h = TICK.filter(s => tick[s]).map(s => { const t = tick[s]; const ch = (t.c / t.o - 1) * 100; return `<span><b>${s}</b><span class="num">$${fmtP(t.c)}</span> ${pct(ch, 2)}</span>`; }).join('');
  $('#ticker').innerHTML = h + h;
}
function ticker() {
  try {
    const ws = new WebSocket('wss://data-stream.binance.vision/stream?streams=' + TICK.map(s => s.toLowerCase() + 'usdt@miniTicker').join('/'));
    let pend = false;
    ws.onmessage = e => { const d = JSON.parse(e.data).data; tick[d.s.replace('USDT', '')] = { c: +d.c, o: +d.o }; if (!pend) { pend = true; setTimeout(() => { pend = false; drawTicker(); }, 1500); } };
    ws.onclose = () => setTimeout(ticker, 5000);
  } catch { }
}

/* ───────── discovery + scanning ───────── */
function addSeed(chain, addr, src, extra = {}) {
  if (!chain || !addr) return; const k = keyOf(chain, addr);
  const s = S.seeds.get(k) || { chain, addr, src: new Set(), boost: 0, seen: Date.now() };
  s.src.add(src); s.boost = Math.max(s.boost, extra.boost || 0); S.seeds.delete(k); S.seeds.set(k, s);
}
async function discover() {
  try {
    const ds = await API.discovery(); ds.forEach(x => addSeed(x.chain, x.addr, x.src, x));
    // GeckoTerminal calls are queued (rate-limited); add seeds as each list arrives
    MAIN.flatMap(c => [API.gtPools(c, 'trending_pools'), API.gtPools(c, 'new_pools')]).forEach(pr => pr.then(l => l.forEach(x => addSeed(x.chain, x.addr, x.src))).catch(() => { }));
  } catch (e) { console.warn(e); }
  S.watch.forEach(w => addSeed(w.chain, w.addr, 'watch'));
  // prune: keep at most 320 seeds, drop oldest non-watched
  const over = S.seeds.size - 320;
  if (over > 0) [...S.seeds].filter(([, s]) => !s.src.has('watch')).slice(0, over).forEach(([k]) => { S.seeds.delete(k); S.rows.delete(k); });
}
async function scan() {
  const byChain = {}; S.seeds.forEach(s => s.junk || (byChain[s.chain] ||= []).push(s.addr));
  const res = await Promise.allSettled(Object.entries(byChain).map(([c, a]) => API.tokensPairs(c, a).then(p => [c, p])));
  let ok = 0;
  res.forEach(r => {
    if (r.status !== 'fulfilled') return; ok++;
    const [chain, pairs] = r.value; const best = {};
    pairs.forEach(p => { const k = keyOf(chain, p.baseToken.address); if (!S.seeds.has(k)) return; if (!best[k] || n(p.liquidity?.usd) > n(best[k].liquidity?.usd)) best[k] = p; });
    Object.entries(best).forEach(([k, p]) => { if (isJunk(p) && !S.seeds.get(k)?.src.has('watch')) { S.seeds.get(k).junk = true; S.rows.delete(k); return; } upsert(k, p); });
  });
  S.first = false; setLive(ok > 0);
  renderAll();
}
const NOT_MEME = /\b(inc|corp|corporation|technologies|holdings|fund|etf|treasury|usd[ct]?|tether|wrapped|staked|bridged)\b|^(trc20|erc20|bep20)$|\b(gold|paxg|xaut|reserve)\b/i;
const MAJORS = new Set(['SOL', 'WSOL', 'ETH', 'WETH', 'BNB', 'WBNB', 'BTC', 'WBTC', 'CBBTC', 'ENA', 'AERO', 'JUP', 'RAY', 'CAKE', 'UNI', 'LINK', 'ARB', 'OP', 'TRX', 'TON', 'SUI', 'USD1', 'DAI', 'FDUSD', 'PYUSD', 'VIRTUAL']);
const isJunk = p => { const liq = n(p.liquidity?.usd), mc = n(p.marketCap || p.fdv); const b = p.baseToken; return MAJORS.has(b.symbol.toUpperCase()) || NOT_MEME.test(b.name) || NOT_MEME.test(b.symbol) || /^[A-Z]{2,5}x?c$/.test(b.symbol) && /\b(inc|corp|platforms|alphabet|nvidia)/i.test(b.name) || (mc > 0 && liq > mc * 1.5) || (!mc && liq > 5e6); };
function upsert(k, p, sec, tech) {
  const prev = S.rows.get(k); const seed = S.seeds.get(k);
  const sc = AN.score(p, sec || prev?.sec, tech || prev?.tech);
  const row = { k, chain: p.chainId, pair: p, sc, sec: sec || prev?.sec, tech: tech || prev?.tech, src: seed?.src || new Set(['watch']), hist: (prev?.hist || []).concat(n(p.priceUsd)).slice(-40), prevPrice: prev ? n(prev.pair.priceUsd) : null, t0: prev?.t0 || Date.now(), t: Date.now() };
  S.rows.set(k, row); detect(prev, row); checkAlerts(row); return row;
}

/* ───────── signal detection ───────── */
function pushSig(row, type, ic, title, detail, force) {
  const id = row.k + type; if (!force && Date.now() - (S.lastSig[id] || 0) < 9e5) return; S.lastSig[id] = Date.now();
  tgSig(row, type, title, detail);
  S.feed.unshift({ k: row.k, chain: row.chain, pair: row.pair.pairAddress, sym: row.pair.baseToken.symbol, img: row.pair.info?.imageUrl, type, ic, title, detail, t: Date.now() });
  S.feed.length = Math.min(S.feed.length, 200);
  if (S.watch.some(w => keyOf(w.chain, w.addr) === row.k) && !S.first) notify(`${row.pair.baseToken.symbol}: ${title}`, detail);
}
function detect(prev, r) {
  const m = r.sc.m, p = r.pair;
  if (n(m.liq) < 5000) return;
  if (r.sc.total >= 72 && (!prev || prev.sc.total < 72)) pushSig(r, 'score', '★', `Masuk zona Strong Buy · skor ${r.sc.total}`, `Momentum ${r.sc.mom} · risiko ${r.sc.risk} · likuiditas ${fmtU(m.liq)}`);
  if (m.accel5 > 3 && n(m.v.m5) > 3000) pushSig(r, 'vol', '⚡', `Lonjakan volume ${m.accel5.toFixed(1)}×`, `Volume 5m ${fmtU(m.v.m5)} vs laju 1 jam ${fmtU(n(m.v.h1) / 12)}/5m`);
  if (m.ageH != null && m.ageH < 1 && m.liq > 15000 && !prev) pushSig(r, 'new', 'N', `Pair baru dengan likuiditas ${fmtU(m.liq)}`, `Umur ${age(p.pairCreatedAt)} · ${m.tx1} transaksi 1 jam`);
  if (m.bs5 > 3 && m.b('m5') + m.s('m5') > 25) pushSig(r, 'buy', '▲', `Gelombang beli: ${m.b('m5')} beli vs ${m.s('m5')} jual (5m)`, `Harga 5m ${n(m.pc.m5).toFixed(1)}%`);
  if (prev) {
    const d = (n(p.priceUsd) / n(prev.pair.priceUsd) - 1) * 100, dt = ((r.t - prev.t) / 1000) | 0;
    if (d > 8) pushSig(r, 'pump', '▲', `Breakout +${d.toFixed(1)}% dalam ${dt} detik`, `Harga $${fmtP(p.priceUsd)} · vol 1j ${fmtU(m.v.h1)}`);
    if (d < -12) pushSig(r, 'dump', '▼', `Dump ${d.toFixed(1)}% dalam ${dt} detik`, `Likuiditas ${fmtU(m.liq)} · cek keamanan`);
    if (prev.sc.risk < 80 && r.sc.risk >= 80) pushSig(r, 'risk', '!', 'Risiko melonjak ke zona bahaya', r.sc.why.filter(w => w[0] === 'bad').map(w => w[1]).slice(0, 2).join(' · '));
  }
}
const TGI = { macro: '🌐', score: '⭐', vol: '⚡', new: '🆕', buy: '🟢', pump: '🚀', dump: '🔻', risk: '⚠️', smart: '🧠', alert: '🔔' };
function tgMsg(row, icon, title, detail) {
  const p = row.pair, sc = row.sc;
  return `${icon} <b>${esc(p.baseToken.symbol)}</b> · ${esc(p.chainId)}\n<b>${esc(title)}</b>\n${esc(detail)}\n\n💲 $${fmtP(p.priceUsd)} · 5m ${n(p.priceChange?.m5).toFixed(1)}% · 1j ${n(p.priceChange?.h1).toFixed(1)}%\n💧 Liq ${fmtU(p.liquidity?.usd)} · MC ${fmtU(p.marketCap || p.fdv)} · Vol 24j ${fmtU(p.volume?.h24)}\n📊 Skor ${sc.total} (${sc.sig[0]}) · Risiko ${sc.risk}${S.alpha.get(row.k)?.spot ? `\n🟡 Ada di Binance Spot (${esc(S.alpha.get(row.k).cex)}/USDT)` : S.alpha.get(row.k)?.alpha ? '\n🟡 Bisa dibeli via Binance Alpha' : ''}\n<code>${esc(p.baseToken.address)}</code>\n<a href="${esc(APP)}#token/${esc(p.chainId)}/${esc(p.pairAddress)}">Analisis MemeScope</a> · <a href="${esc(p.url)}">DexScreener</a>`;
}
function tgSig(row, type, title, detail) {
  if (!TG.ready() || (S.first && type !== 'smart') || !TG.cfg.types[type]) return;
  if (TG.cfg.watchOnly && type !== 'smart' && !isWatched(row.k)) return;
  TG.send(tgMsg(row, TGI[type] || '📈', title, detail));
}
const SIGTYPE = { all: 'Semua', score: 'Skor', vol: 'Volume', new: 'Pair baru', buy: 'Tekanan beli', pump: 'Breakout', dump: 'Dump', risk: 'Risiko', smart: 'Smart money', macro: 'Makro' };
const icCls = t => ({ score: 'hot', vol: 'hot', new: 'new', buy: 'up', pump: 'up', dump: 'dn', risk: 'dn', smart: 'smart', macro: 'smart' }[t]);
function feedHTML(list) {
  if (!list.length) return `<div class="empty">Belum ada sinyal. Radar sedang memantau ${S.rows.size} token…</div>`;
  return list.map(e => `<div class="ev" ${e.chain === 'mx' ? `data-hash="${e.pair === 'reg' ? 'macro' : esc(e.pair)}"` : `data-go="${esc(e.chain)}/${esc(e.pair)}"`} role="button" tabindex="0"><span class="ic ${icCls(e.type)}">${e.ic}</span><p><b>${esc(e.sym)}</b> <span class="ch">${esc(e.lbl || e.chain)}</span> ${esc(e.title)}<span class="d">${esc(e.detail)}</span></p><time data-t="${e.t}">${ago(e.t)}</time></div>`).join('');
}

/* ───────── smart money ───────── */
const priceOf = t => n(t.kind === 'buy' ? t.price_to_in_usd : t.price_from_in_usd);
function processTrades(r, tr) {
  if (!r || !tr?.length) return [];
  const price = n(r.pair.priceUsd), ws = SM.wallets(tr, price, r.sc.m.liq);
  const buys = SM.smartBuys(S.smart, tr, S.smartSeen);
  const minP = Math.min(...tr.map(priceOf).filter(x => x > 0));
  const added = SM.learn(S.smart, { chain: r.chain, pair: r.pair.pairAddress, sym: r.pair.baseToken.symbol }, ws, minP, price);
  S.smartStats.scanned++; S.smartStats.learned += added; S.smartStats.last = { sym: r.pair.baseToken.symbol, t: Date.now() };
  if (buys.length) {
    const tot = buys.reduce((a, b) => a + b.usd, 0);
    buys.forEach(b => S.smartBuys.unshift({ ...b, sym: r.pair.baseToken.symbol, chain: r.chain, pair: r.pair.pairAddress, img: r.pair.info?.imageUrl }));
    S.smartBuys.length = Math.min(S.smartBuys.length, 200);
    const who = [...new Set(buys.map(b => b.wallet.addr))].slice(0, 3).map(a => `${short(a)} (${S.smart[a].wins.length} menang${S.smart[a].manual ? ', dilacak' : ''})`).join(', ');
    pushSig(r, 'smart', '$', `Smart money masuk: ${buys.length} pembelian, total ${fmtU(tot)}`, who, true);
  }
  if (added || buys.length) { SM.prune(S.smart); store.set('smart', S.smart); }
  return ws;
}
async function smartScan() {
  if (document.hidden) return;
  const hot = [...S.rows.values()].filter(r => API.GT_NET[r.chain] && r.sc.m.liq >= 15000 && r.sc.m.ageH != null && r.sc.m.ageH < 72 && (n(r.pair.priceChange?.h6) >= 40 || n(r.pair.priceChange?.h24) >= 80 || n(r.pair.priceChange?.h1) >= 20)).sort((a, b) => b.sc.total - a.sc.total).slice(0, 25);
  const watched = [...S.rows.values()].filter(r => isWatched(r.k) && API.GT_NET[r.chain]);
  const list = [...new Set([...watched, ...hot])]; if (!list.length) return;
  const r = list[S.smartIdx++ % list.length];
  try { processTrades(r, await API.trades(r.chain, r.pair.pairAddress)); } catch { }
  const old = Date.now() - 36e5; for (const k in S.smartSeen) if (S.smartSeen[k] < old) delete S.smartSeen[k];
  if (curView() === 'smart') renderSmart(); else $('#smartCount').textContent = Object.values(S.smart).filter(SM.isSmart).length;
}
const LBL = { bot: 'Bot/sniper', whale: 'Paus', winner: 'Untung ≥2×', accum: 'Akumulasi', dist: 'Distribusi', smart: 'Smart money' };
function renderSmart() {
  const all = Object.values(S.smart), smart = all.filter(SM.isSmart), day = Date.now() - 864e5;
  $('#smartCount').textContent = smart.length;
  const k = [['Wallet dipelajari', all.length, `${S.smartStats.scanned} pool dipindai sesi ini`], ['Smart money aktif', smart.length, '≥2 kemenangan, ROI ≥5×, atau dilacak'], ['Dilacak manual', all.filter(s => s.manual).length, 'wallet pilihan Anda'], ['Pembelian smart 24j', S.smartBuys.filter(b => b.ts > day).length, fmtU(S.smartBuys.filter(b => b.ts > day).reduce((a, b) => a + b.usd, 0))]];
  $('#smartKpis').innerHTML = k.map(([l, v, s]) => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s}</div></div>`).join('');
  $('#smartScan').textContent = S.smartStats.last ? `terakhir memindai ${S.smartStats.last.sym}, ${ago(S.smartStats.last.t)} lalu` : 'menunggu token pump…';
  const list = all.sort((a, b) => SM.score(b) - SM.score(a)).slice(0, 150);
  $('#smartB').innerHTML = list.length ? list.map(s => {
    const sc = SM.score(s), avg = s.wins.length ? s.wins.reduce((a, w) => a + w.roi, 0) / s.wins.length : 0, ex = EXPL[s.chain], last = s.wins.at(-1)?.t || s.first;
    return `<tr><td style="font-family:var(--mono)">${ex ? `<a href="${ex}/${s.chain === 'solana' ? 'account' : 'address'}/${esc(s.addr)}" target="_blank" rel="noopener">${short(s.addr)}</a>` : short(s.addr)} <span class="ch">${esc(s.chain)}</span>${SM.isSmart(s) ? '<span class="lb smart">SMART</span>' : ''}</td><td>${sbar(sc, colorFor(sc))}</td><td>${s.wins.length}</td><td class="up">${s.wins.length ? '+' + (avg * 100).toFixed(0) + '%' : '—'}</td><td style="font-family:var(--sans);white-space:normal;max-width:260px">${s.wins.slice(-5).map(w => `<span class="lb winner">${esc(w.sym)} ${(w.roi + 1).toFixed(1)}×</span>`).join('') || '<span class="mute">dilacak manual</span>'}</td><td>${ago(last)}</td><td><button class="btn" data-track="${esc(s.addr)}">${s.manual ? 'Berhenti lacak' : 'Lacak'}</button> <button class="btn" data-wdel="${esc(s.addr)}" aria-label="Hapus">✕</button></td></tr>`;
  }).join('') : '<tr><td colspan="7" class="empty">Belum ada wallet. Mesin belajar dari token yang pump (≥1.8× dalam 24 jam). Biarkan tab terbuka beberapa menit, atau lacak wallet manual.</td></tr>';
  $('#smartFeed').innerHTML = S.smartBuys.length ? S.smartBuys.slice(0, 60).map(b => `<div class="ev" data-go="${esc(b.chain)}/${esc(b.pair)}" role="button" tabindex="0"><span class="ic smart">$</span><p><b>${esc(b.sym)}</b> <span class="ch">${esc(b.chain)}</span> dibeli ${fmtU(b.usd)}<span class="d">${short(b.wallet.addr)} · ${b.wallet.wins.length} kemenangan${b.wallet.manual ? ' · dilacak' : ''}</span></p><time data-t="${b.ts}">${ago(b.ts)}</time></div>`).join('') : '<div class="empty">Belum ada pembelian dari wallet pintar dalam sesi ini.</div>';
}
function renderWallets(ws) {
  const box = $('#walletBox'); if (!box) return;
  if (!ws.length) { box.innerHTML = '<div class="empty">Belum ada transaksi.</div>'; return; }
  const vol = ws.reduce((a, w) => a + w.buyUsd + w.sellUsd, 0) || 1, cnt = l => ws.filter(w => w.labels.includes(l));
  const bots = cnt('bot'), smart = ws.filter(w => SM.isSmart(S.smart[w.addr]));
  const sum = [['Bot/sniper', bots.length, (bots.reduce((a, w) => a + w.buyUsd + w.sellUsd, 0) / vol * 100).toFixed(0) + '% volume'], ['Paus', cnt('whale').length, 'wallet volume besar'], ['Untung ≥2×', cnt('winner').length, 'di jendela trade ini'], ['Smart money', smart.length, smart.length ? fmtU(smart.reduce((a, w) => a + w.buyUsd, 0)) + ' dibeli' : 'tidak terdeteksi'], ['Akumulasi', cnt('accum').length, 'hanya membeli'], ['Distribusi', cnt('dist').length, 'menjual >70%']];
  const ex = EXPL[S.token.chain];
  box.innerHTML = `<dl class="kv" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr))">${sum.map(([a, b, c]) => `<div><dt>${a}</dt><dd>${b} <small class="mute" style="font-weight:400">${c}</small></dd></div>`).join('')}</dl>
  <div class="tbl" style="margin:12px -16px -16px"><table class="wl"><thead><tr><th>Wallet</th><th>Label</th><th>Beli</th><th>Jual</th><th>PnL est.</th><th>ROI</th><th>Trade</th><th></th></tr></thead><tbody>${ws.slice(0, 20).map(w => {
    const sm = SM.isSmart(S.smart[w.addr]), L = (sm ? ['smart'] : []).concat(w.labels);
    return `<tr><td>${ex ? `<a href="${ex}/${S.token.chain === 'solana' ? 'account' : 'address'}/${esc(w.addr)}" target="_blank" rel="noopener">${short(w.addr)}</a>` : short(w.addr)}</td><td style="text-align:left">${L.map(l => `<span class="lb ${l}">${LBL[l]}</span>`).join('')}</td><td class="up">${fmtU(w.buyUsd)}</td><td class="dn">${fmtU(w.sellUsd)}</td><td class="${w.pnl > 0 ? 'up' : w.pnl < 0 ? 'dn' : ''}">${w.pnl == null ? '—' : fmtU(w.pnl)}</td><td>${w.roi == null ? '—' : pct(w.roi * 100, 0)}</td><td>${w.n}</td><td><button class="btn" style="height:28px" data-track="${esc(w.addr)}" data-wchain="${esc(S.token.chain)}">${S.smart[w.addr]?.manual ? '✓ Dilacak' : 'Lacak'}</button></td></tr>`;
  }).join('')}</tbody></table></div>`;
  $('#wInfo').textContent = `${ws.length} wallet dari ${S.token.trades.size} trade terakhir`;
}

/* ───────── Binance: Alpha/spot mapping for DEX tokens ───────── */
const BCH = { BSC: 'bsc', Solana: 'solana', Base: 'base', Ethereum: 'ethereum', Arbitrum: 'arbitrum' };
async function loadAlpha() {
  try {
    const a = await API.bnAlpha(); S.alpha.clear();
    a.forEach(x => { const c = BCH[x.chainName]; if (!c || !x.contractAddress || !(x.listingCex || !x.offline)) return; S.alpha.set(keyOf(c, x.contractAddress), { spot: !!x.listingCex, alpha: !x.offline, cex: x.cexCoinName || x.symbol, sym: x.symbol }); });
    a.filter(x => !x.offline && MAIN.includes(BCH[x.chainName])).sort((p, q) => n(q.volume24h) - n(p.volume24h)).slice(0, 50).forEach(x => addSeed(BCH[x.chainName], x.contractAddress, 'binance'));
    if (S.token && !S.token.cex) renderBuy();
  } catch (e) { console.warn('alpha', e); }
}
function renderBuy() {
  const t = S.token, box = $('#buyBox'); if (!box || t.cex) return;
  const bi = S.alpha.get(t.k), a = esc(t.addr), sym = esc(t.sym);
  const dex = { solana: [`https://jup.ag/swap/SOL-${a}`, 'Jupiter'], bsc: [`https://pancakeswap.finance/swap?outputCurrency=${a}`, 'PancakeSwap'], base: [`https://app.uniswap.org/swap?chain=base&outputCurrency=${a}`, 'Uniswap'], ethereum: [`https://app.uniswap.org/swap?chain=mainnet&outputCurrency=${a}`, 'Uniswap'] }[t.chain];
  let h;
  if (bi?.spot) h = `<p><span class="tag bn" style="margin:0">BINANCE SPOT</span> ${sym} sudah listing di Binance sebagai <b>${esc(bi.cex)}/USDT</b>. Bisa dibeli langsung dari akun Binance biasa.</p><div class="row"><a class="btn acc" href="https://www.binance.com/en/trade/${esc(bi.cex)}_USDT?type=spot" target="_blank" rel="noopener">Buka di Binance</a><a class="btn" href="#token/binance/${esc(bi.cex)}USDT">Analisis data Binance</a></div>`;
  else if (bi?.alpha) h = `<p><span class="tag bn" style="margin:0">BINANCE ALPHA</span> Belum di Binance Spot, tapi bisa dibeli lewat <b>Binance Alpha</b>: buka aplikasi Binance → <b>Alpha</b> (atau Binance Wallet) → cari <b>${sym}</b>, lalu <b>pastikan alamat kontraknya sama</b>:</p><code style="font-size:12px">${a}</code>`;
  else h = `<p>${sym} <b>belum ada di Binance</b> (Spot maupun Alpha). Belinya lewat DEX di jaringan ${esc(t.chain)}:</p><ul style="margin:0;padding-left:18px"><li><b>Binance Wallet</b> (Web3) di aplikasi Binance → Swap → tempel alamat kontrak</li><li>Atau wallet ${t.chain === 'solana' ? 'Phantom / Solflare' : 'MetaMask / Trust Wallet'} → ${dex ? dex[1] : 'DEX'}</li></ul><code style="font-size:12px">${a}</code>${dex ? `<div class="row"><a class="btn" href="${dex[0]}" target="_blank" rel="noopener">Buka ${dex[1]}</a></div>` : ''}<p class="note">Selalu salin alamat kontrak dari sini/DexScreener. Token dengan nama sama tapi kontrak berbeda adalah palsu.</p>`;
  box.innerHTML = h;
}

/* ───────── Binance: every market (spot, futures, TradFi) + non-Binance stocks/FX/indices ───────── */
const bnScore = AN.bnScore, bnRowFromKlines = AN.bnMetrics;
/* market kinds: spot = Binance Spot, fut = Binance USDⓈ-M futures (incl. TradFi), hl = Hyperliquid HIP-3, fx = ECB reference rate */
const MK = {
  spot: { route: 'binance', pre: '', tag: 'BINANCE SPOT', lbl: 'Binance Spot' },
  fut: { route: 'bfut', pre: 'F:', tag: 'BINANCE FUTURES', lbl: 'Binance Futures' },
  hl: { route: 'hl', pre: 'H:', tag: 'HYPERLIQUID', lbl: 'Hyperliquid' },
  fx: { route: 'fx', pre: 'X:', tag: 'KURS ECB', lbl: 'Kurs ECB' },
  dx: { route: 'dx', pre: 'M:', tag: 'INDEKS DOLAR (DXY)', lbl: 'DXY' }
};
const ROUTE2M = { binance: 'spot', bfut: 'fut', hl: 'hl', fx: 'fx', dx: 'dx', mx: 'mx' };
const rowKey = (m, s) => MK[m].pre + s;
const rowRoute = r => `${MK[r.m].route}/${r.s}`;
const onBinance = r => r.m === 'spot' || r.m === 'fut';
const tradeUrl = r => r.m === 'spot' ? `https://www.binance.com/en/trade/${r.b}_USDT?type=spot` : r.m === 'fut' ? `https://www.binance.com/en/futures/${r.s}` : r.m === 'hl' ? `https://app.hyperliquid.xyz/trade/${r.s}` : '';
const MKTS = [['crypto', 'Crypto Spot'], ['fut', 'Crypto Futures'], ['stock', 'Saham'], ['cmdty', 'Komoditas'], ['fx', 'Forex'], ['index', 'Indeks & ETF'], ['alpha', 'Binance Alpha']];
const CATS = {
  crypto: [['all', 'Semua'], ['fav', '★ Favorit'], ['Meme', 'Meme'], ['AI', 'AI'], ['Layer1_Layer2', 'Layer 1/2'], ['defi', 'DeFi'], ['Gaming', 'Gaming'], ['RWA', 'RWA'], ['Infrastructure', 'Infrastruktur'], ['Solana', 'Ekosistem Solana'], ['BSC', 'Ekosistem BSC'], ['NFT', 'NFT'], ['Payments', 'Payments'], ['newListing', 'Listing baru'], ['Seed', 'Seed (risiko tinggi)']],
  fut: [['all', 'Semua'], ['fav', '★ Favorit'], ['Meme', 'Meme'], ['AI', 'AI'], ['Layer-1', 'Layer 1'], ['Layer-2', 'Layer 2'], ['DeFi', 'DeFi'], ['Infrastructure', 'Infrastruktur'], ['Gaming', 'Gaming'], ['RWA', 'RWA'], ['Alpha', 'Alpha'], ['Index', 'Indeks kripto']],
  stock: [['all', 'Semua'], ['fav', '★ Favorit'], ['US', 'Saham AS'], ['HK', 'Hong Kong'], ['KR', 'Korea'], ['TW', 'Taiwan'], ['CN', 'China'], ['preipo', 'Pre-IPO'], ['spot', 'Token saham (Spot)'], ['hl', 'Bukan di Binance']],
  cmdty: [['all', 'Semua'], ['fav', '★ Favorit'], ['metal', 'Logam'], ['energy', 'Energi'], ['spot', 'Token emas (Spot)'], ['hl', 'Bukan di Binance']],
  fx: [['all', 'Semua'], ['fav', '★ Favorit'], ['bn', 'Di Binance'], ['hl', 'Perp Hyperliquid'], ['ecb', 'Kurs ECB harian']],
  index: [['all', 'Semua'], ['fav', '★ Favorit'], ['etf', 'ETF di Binance'], ['hl', 'Indeks (bukan Binance)']]
};
const MKT_NOTE = {
  crypto: 'Semua koin di Binance Spot (pair USDT). Harga per detik dari WebSocket Binance.',
  fut: 'Kontrak perpetual USDⓈ-M Binance Futures: harga, funding rate dan skor. Futures memakai leverage, jadi risikonya lebih tinggi daripada spot.',
  stock: 'Saham AS & Asia yang bisa di-trade di Binance: kontrak TradFi perpetual di Binance Futures, plus token saham di Binance Spot. "Bukan di Binance" = hanya ada di Hyperliquid, sebagai pembanding.',
  cmdty: 'Emas, perak, platinum, paladium, tembaga, minyak WTI & Brent, gas alam: kontrak TradFi di Binance Futures, plus PAXG/XAUT (token emas) di Binance Spot.',
  fx: 'Forex di Binance baru USD/BRL (Futures). EUR, JPY, GBP diambil dari Hyperliquid, dan 30 kurs lain (termasuk USD/IDR) dari kurs referensi harian Bank Sentral Eropa. Kurs ECB hanya untuk analisis, tidak bisa di-trade.',
  index: 'ETF (QQQ, SPY, SOXL, EWY, dll.) di Binance Futures, plus indeks S&P 500, Nasdaq-100, Nikkei 225, KOSPI 200, Nifty dari Hyperliquid.',
  alpha: 'Token on-chain yang bisa dibeli lewat Binance Alpha di aplikasi Binance.'
};
const ETF = new Set(['SPY', 'QQQ', 'TQQQ', 'SQQQ', 'SOXL', 'SOXS', 'EWY', 'EWJ', 'EWZ', 'EWT', 'IWM', 'DIA', 'GLD', 'SLV', 'USO', 'XLE', 'XLF', 'XLK', 'SMH', 'ARKK', 'TLT', 'KORU', 'URNM', 'MAGS', 'XBI', 'IGV', 'GDX', 'KODEX200', 'CSOPSKHYNIX2L', 'CSOPSAMSUNG2L', 'NVDL', 'TSLL', 'MUU', 'SNXX', 'SPXL', 'UVXY', 'VOO', 'VTI', 'IBIT', 'ETHA']);
const METAL = new Set(['XAU', 'XAG', 'XPT', 'XPD', 'COPPER', 'GOLD', 'SILVER', 'PLATINUM', 'PALLADIUM', 'PAXG', 'XAUT', 'ALUMINIUM']);
const HL_FX = new Set(['EUR', 'JPY', 'GBP', 'AUD', 'CAD', 'CHF', 'CNH', 'MXN', 'KRW', 'INR', 'BRL', 'DXY']);
const HL_CMDTY = new Set(['GOLD', 'SILVER', 'PLATINUM', 'PALLADIUM', 'COPPER', 'CL', 'BRENTOIL', 'NATGAS', 'HO', 'WTI', 'URANIUM']);
const HL_INDEX = new Set(['XYZ100', 'SP500', 'JP225', 'KR200', 'NIFTY', '10Y', '2Y', 'BTCD', 'OTHERS', 'BVIV', 'US500', 'USTECH', 'DJI', 'HSI']);
const HL_ALIAS = { GOLD: 'XAU', SILVER: 'XAG', PLATINUM: 'XPT', PALLADIUM: 'XPD', BRENTOIL: 'BZ', SMSN: 'SAMSUNG', SKHX: 'SKHYNIX', SP500: 'SPY', XYZ100: 'QQQ' };
const NAMES = { XAU: 'Emas (Gold)', XAG: 'Perak (Silver)', XPT: 'Platinum', XPD: 'Paladium', COPPER: 'Tembaga', CL: 'Minyak WTI', BZ: 'Minyak Brent', NATGAS: 'Gas alam', GOLD: 'Emas (Gold)', SILVER: 'Perak (Silver)', PLATINUM: 'Platinum', PALLADIUM: 'Paladium', BRENTOIL: 'Minyak Brent', HO: 'Heating oil', PAXG: 'Pax Gold (1 oz emas)', XAUT: 'Tether Gold (1 oz emas)',
  TSLA: 'Tesla', NVDA: 'Nvidia', AAPL: 'Apple', MSFT: 'Microsoft', AMZN: 'Amazon', GOOGL: 'Alphabet (Google)', META: 'Meta Platforms', AMD: 'AMD', INTC: 'Intel', MU: 'Micron', TSM: 'TSMC', AVGO: 'Broadcom', ORCL: 'Oracle', NFLX: 'Netflix', COIN: 'Coinbase', MSTR: 'Strategy (MicroStrategy)', HOOD: 'Robinhood', PLTR: 'Palantir', CRCL: 'Circle', BABA: 'Alibaba', QCOM: 'Qualcomm', DIS: 'Disney', UBER: 'Uber', CSCO: 'Cisco', HD: 'Home Depot', WMT: 'Walmart', JPM: 'JPMorgan', V: 'Visa', BRKB: 'Berkshire Hathaway B', MRVL: 'Marvell', CRWV: 'CoreWeave', SNDK: 'SanDisk', LITE: 'Lumentum', COST: 'Costco', LLY: 'Eli Lilly', ASML: 'ASML', ARM: 'Arm Holdings', IBM: 'IBM', DELL: 'Dell', GME: 'GameStop', RIVN: 'Rivian', PAYP: 'PayPal', GEV: 'GE Vernova', NBIS: 'Nebius', RKLB: 'Rocket Lab', SMCI: 'Super Micro', PANW: 'Palo Alto Networks', SNOW: 'Snowflake', CRWD: 'CrowdStrike', NET: 'Cloudflare', RDDT: 'Reddit', APP: 'AppLovin', AMAT: 'Applied Materials', LRCX: 'Lam Research',
  SPY: 'ETF S&P 500', QQQ: 'ETF Nasdaq-100', TQQQ: 'Nasdaq-100 3× long', SQQQ: 'Nasdaq-100 3× short', SOXL: 'Semikonduktor 3× long', SOXS: 'Semikonduktor 3× short', EWY: 'ETF Korea Selatan', EWJ: 'ETF Jepang', EWZ: 'ETF Brasil', EWT: 'ETF Taiwan', SMH: 'ETF Semikonduktor', XLE: 'ETF Energi', TLT: 'Obligasi AS 20+ th', KORU: 'Korea 3× long', URNM: 'ETF Uranium', MAGS: 'ETF Magnificent 7', XBI: 'ETF Bioteknologi',
  SKHYNIX: 'SK hynix', SAMSUNG: 'Samsung Electronics', SAMSUNGEM: 'Samsung Electro-Mechanics', HYUNDAI: 'Hyundai Motor', HANMI: 'Hanmi Semiconductor', LGELECTRONICS: 'LG Electronics', NAVER: 'Naver', KODEX200: 'ETF KOSPI 200', TENCENT: 'Tencent', XIAOMI: 'Xiaomi', MEITUAN: 'Meituan', BYD: 'BYD', POPMART: 'Pop Mart', KUAISHOU: 'Kuaishou', MEDIATEK: 'MediaTek', FOXCONN: 'Foxconn', ASE: 'ASE Technology', OPENAI: 'OpenAI (pra-IPO)', MOONSHOT: 'Moonshot AI (pra-IPO)', OURA: 'Oura (pra-IPO)', UNITREE: 'Unitree Robotics', CXMT: 'CXMT', MINIMAX: 'MiniMax', ZHIPU: 'Zhipu AI', SMSN: 'Samsung Electronics', SKHX: 'SK hynix',
  USDBRL: 'Dolar AS / Real Brasil', EUR: 'Euro / Dolar AS', JPY: 'Dolar AS / Yen', GBP: 'Pound / Dolar AS', SP500: 'Indeks S&P 500', XYZ100: 'Indeks Nasdaq-100 (XYZ100)', JP225: 'Nikkei 225', KR200: 'KOSPI 200', NIFTY: 'Nifty 50 India', '10Y': 'Yield obligasi AS 10 th', '2Y': 'Yield obligasi AS 2 th', BTCD: 'Dominasi Bitcoin' };
const REGION = { EQUITY: 'US', HK_EQUITY: 'HK', KR_EQUITY: 'KR', TW_EQUITY: 'TW', CN_EQUITY: 'CN', PREMARKET: 'preipo' };
const GRPL = { US: 'Saham AS', HK: 'Saham Hong Kong', KR: 'Saham Korea', TW: 'Saham Taiwan', CN: 'Saham China', preipo: 'Pre-IPO', spot: 'Token di Spot', hl: 'Bukan di Binance', metal: 'Logam', energy: 'Energi', etf: 'ETF', bn: 'Binance', ecb: 'Kurs ECB' };
const NONCRYPTO = t => t.includes('stablecoin') || t.includes('bStocks') || t.includes('tCommodities');
const WS_STABLE = new Set(['USDC', 'FDUSD', 'TUSD', 'USDP', 'DAI', 'EUR', 'USD1', 'RLUSD', 'BFUSD', 'XUSD', 'USDE', 'AEUR', 'EURI', 'PYUSD', 'BUSD', 'U']);
const isCrypto = r => r.cls === 'crypto' || r.cls === 'fut';
S.bn.cat = store.get('bncat', 'all'); S.bn.mkt = store.get('bnmkt', 'crypto'); if (!CATS[S.bn.mkt] && S.bn.mkt !== 'alpha') S.bn.mkt = 'crypto';
S.bn.fav = new Set(store.get('bnfav', [])); S.bn.alpha = []; S.bn.err = {};
const mrow = (key, o) => { const r = S.bn.rows.get(key) || { key }; Object.assign(r, o); S.bn.rows.set(key, r); return r; };

function pushCex(r, type, ic, title, detail) {
  const id = 'bn:' + r.key + type; if (Date.now() - (S.lastSig[id] || 0) < 18e5) return; S.lastSig[id] = Date.now();
  S.feed.unshift({ k: 'bn:' + r.key, chain: MK[r.m].route, lbl: MK[r.m].lbl, cexF: true, pair: r.s, sym: r.b, type, ic, title, detail, t: Date.now() }); S.feed.length = Math.min(S.feed.length, 200);
  const fav = S.bn.fav.has(r.key), u = tradeUrl(r);
  if (TG.ready() && TG.cfg.types[type] && (!TG.cfg.watchOnly || fav)) TG.send(`${TGI[type]} <b>${esc(r.b)}</b> · ${esc(MK[r.m].lbl)}${r.cls !== 'crypto' && r.cls !== 'fut' ? ' · ' + esc(MKTS.find(x => x[0] === r.cls)?.[1] || '') : ''}${fav ? ' ★' : ''}\n<b>${esc(title)}</b>\n${esc(detail)}\n\n💲 $${fmtP(r.price)} · 1j ${n(r.ch1).toFixed(2)}% · 24j ${n(r.ch24).toFixed(2)}%${r.funding != null ? ` · funding ${r.funding.toFixed(4)}%` : ''}\n📊 Skor ${r.sc.total} (${r.sc.sig[0]}) · RSI 1j ${n(r.rsi).toFixed(0)}\n<a href="${esc(APP)}#token/${esc(rowRoute(r))}">Analisis MemeScope</a>${u ? ` · <a href="${esc(u)}">${onBinance(r) ? 'Binance' : 'Hyperliquid'}</a>` : ''}`);
}
function bnDetect(r, prev) {
  if (!S.bn.live || r.m === 'fx' || (n(r.qv) < 2e6 && !S.bn.fav.has(r.key)) || (r.m === 'spot' && NONCRYPTO(r.tags || []) && !S.bn.fav.has(r.key))) return;
  const big = r.cls === 'crypto' || r.cls === 'fut' ? 5 : 2.5;   // stocks/FX/metals move less: lower breakout threshold
  if (r.sc.total >= 72 && prev < 72) pushCex(r, 'score', '★', `Masuk zona Strong Buy · skor ${r.sc.total}`, `Momentum ${r.sc.mom} · teknikal ${r.sc.tech} · volume relatif ${n(r.rvol).toFixed(1)}×`);
  if (r.rvol > 3 && r.ch1 > 0.3) pushCex(r, 'vol', '⚡', `Lonjakan volume ${r.rvol.toFixed(1)}× rata-rata`, `Harga 1j +${r.ch1.toFixed(2)}%${r.buy != null ? `, taker beli ${(r.buy * 100).toFixed(0)}%` : ''}`);
  if (r.ch1 > big) pushCex(r, 'pump', '▲', `Breakout +${r.ch1.toFixed(1)}% dalam 1 jam`, `Volume 24j ${fmtU(r.qv)}`);
  if (r.ch1 < -big) pushCex(r, 'dump', '▼', `Turun ${r.ch1.toFixed(1)}% dalam 1 jam`, `RSI 1j ${n(r.rsi).toFixed(0)}`);
}

/* ── loaders ── */
async function bnInit() {
  try {
    const list = await API.bnSpot(); S.bn.lite = !!list[0]?.lite;
    list.forEach(x => {
      const t = x.tags, stock = t.includes('bStocks'), gold = t.includes('tCommodities');
      mrow(x.s, { m: 'spot', s: x.s, b: x.b, name: stock || gold ? (NAMES[x.b.replace(/B$/, '')] || x.name) : x.name, tags: t, cls: stock ? 'stock' : gold ? 'cmdty' : t.includes('stablecoin') ? 'stable' : 'crypto', grp: stock || gold ? 'spot' : '', price: S.bn.rows.get(x.s)?.price || 0 });
    });
    const tk = await API.bnTicker();
    tk.forEach(t => { const r = S.bn.rows.get(t.symbol); if (r) Object.assign(r, { price: +t.lastPrice, ch24: +t.priceChangePercent, qv: +t.quoteVolume }); });
    bnWs(); bnQueue(); S.bn.ready = true; bnCount(); renderAll();
    setTimeout(() => { S.bn.live = true; }, 90000);   // signals start once first scores exist
  } catch (e) { console.warn('binance', e); S.bn.err.spot = true; S.bn.wsBuild = true; S.bn.lite = true; bnWs(); renderAll(); }
  bnAlphaLoad(); setInterval(bnAlphaLoad, 60000);
  futInit(); hlInit(); fxInit();
  setInterval(() => { if (!document.hidden && S.bn.hlOk) hlInit(); }, 30000);
  setInterval(futFunding, 60000);
}
const bnCount = () => { $('#bnCount').textContent = [...S.bn.rows.values()].filter(r => r.cls !== 'stable' && r.cls !== 'mx').length; };
async function bnAlphaLoad() { try { S.bn.alpha = await API.bnAlpha(55000); if (curView() === 'binance' && S.bn.mkt === 'alpha') renderBn(); } catch { } }
async function futInit() {
  try {
    const [info, tk] = await Promise.all([API.fInfo(), API.fTicker()]);
    const T = Object.fromEntries(tk.map(t => [t.symbol, t]));
    info.forEach(x => {
      let cls = 'fut', grp = (x.sub.find(s => s !== 'Crypto' && s !== 'USDC') || '');
      const b = x.b;
      if (x.tradfi) {
        if (x.type === 'COMMODITY') { cls = 'cmdty'; grp = METAL.has(b) ? 'metal' : 'energy'; }
        else if (x.type === 'FX') { cls = 'fx'; grp = 'bn'; }
        else if (ETF.has(b)) { cls = 'index'; grp = 'etf'; }
        else { cls = 'stock'; grp = REGION[x.type] || 'US'; }
      } else if (x.type === 'INDEX') grp = 'Index';
      const t = T[x.s];
      mrow('F:' + x.s, { m: 'fut', s: x.s, b, name: NAMES[b] || (x.tradfi ? GRPL[grp] || 'TradFi' : b + ' perpetual'), cls, grp, sub: x.sub, tradfi: x.tradfi, price: t ? +t.lastPrice : 0, ch24: t ? +t.priceChangePercent : 0, qv: t ? +t.quoteVolume : 0, hi: t && +t.highPrice, lo: t && +t.lowPrice });
    });
    S.bn.futOk = true; futFunding(); futWs(); bnCount(); bnDirty(true);
  } catch (e) { console.warn('futures', e); S.bn.err.fut = true; bnDirty(true); }
}
async function futFunding() {
  if (!S.bn.futOk || document.hidden) return;
  try { (await API.fPremium()).forEach(p => { const r = S.bn.rows.get('F:' + p.symbol); if (r) r.funding = +p.lastFundingRate * 100; }); bnDirty(); } catch { }
}
/* futures prices: WebSocket where reachable, otherwise poll the 24h ticker while the table is on screen */
function futWs() {
  let got = false;
  try {
    const ws = new WebSocket('wss://fstream.binance.com/ws/!miniTicker@arr');
    ws.onmessage = e => { got = true; S.bn.futWs = true; JSON.parse(e.data).forEach(d => { const r = S.bn.rows.get('F:' + d.s); if (!r) return; r.prev = r.price; r.price = +d.c; r.ch24 = (d.c / d.o - 1) * 100; r.qv = +d.q; if (r.k1h?.length > 1) r.ch1 = (r.price / r.k1h.at(-2).c - 1) * 100; }); bnDirty(); };
    ws.onclose = () => { S.bn.futWs = false; if (got) setTimeout(futWs, 5000); };
  } catch { }
  clearInterval(S.futPoll);
  S.futPoll = setInterval(async () => {
    if (S.bn.futWs || document.hidden || curView() !== 'binance' || S.bn.mkt === 'crypto' || S.bn.mkt === 'alpha') return;
    try { (await API.fTicker()).forEach(t => { const r = S.bn.rows.get('F:' + t.symbol); if (!r) return; r.prev = r.price; r.price = +t.lastPrice; r.ch24 = +t.priceChangePercent; r.qv = +t.quoteVolume; }); bnDirty(); } catch { }
  }, 15000);
}
async function hlInit() {
  try {
    const all = await API.hlMarkets(), have = new Set([...S.bn.rows.values()].filter(onBinance).map(r => r.b.replace(/^1000+/, '')));
    const best = new Map(); all.forEach(x => { const o = best.get(x.name); if (!o || x.qv > o.qv) best.set(x.name, x); });
    best.forEach(x => {
      const nm = x.name; if (have.has(HL_ALIAS[nm] || nm) || x.qv < 1000) return;
      const cls = HL_FX.has(nm) ? 'fx' : HL_CMDTY.has(nm) ? 'cmdty' : HL_INDEX.has(nm) || ETF.has(nm) ? 'index' : 'stock';
      const r = mrow('H:' + x.coin, { m: 'hl', s: x.coin, b: nm, name: NAMES[nm] || nm, cls, grp: 'hl', dex: x.dex, prev: S.bn.rows.get('H:' + x.coin)?.price, price: x.price, ch24: x.prev ? (x.price / x.prev - 1) * 100 : 0, qv: x.qv, funding: x.funding, oi: x.oi, lev: x.lev });
      if (r.k1h?.length > 1) r.ch1 = (r.price / r.k1h.at(-2).c - 1) * 100;
    });
    S.bn.hlOk = true; bnCount(); bnDirty();
  } catch (e) { console.warn('hyperliquid', e); }
}
async function fxInit() {
  try {
    const [ser, names] = await Promise.all([API.fxSeries(), API.fxNames().catch(() => ({}))]);
    const curs = Object.keys(ser.at(-1).r);
    curs.forEach(c => {
      const k = []; ser.forEach((d, i) => { const v = d.r[c]; if (!v) return; const o = k.length ? k.at(-1).c : v; k.push({ t: d.t, o, h: Math.max(o, v), l: Math.min(o, v), c: v, v: 0 }); });
      if (k.length < 30) return;
      const cl = k.map(x => x.c), L = k.length - 1;
      const r = mrow('X:' + c, { m: 'fx', s: c, b: 'USD/' + c, name: 'Dolar AS → ' + (names[c] || c), cls: 'fx', grp: 'ecb', price: cl[L], ch24: (cl[L] / cl[L - 1] - 1) * 100, ch1: null, ch4: null, chW: (cl[L] / cl[Math.max(0, L - 5)] - 1) * 100, qv: 0, kd: k, kt: Date.now(), daily: true, day: new Date(k[L].t * 1000).toISOString().slice(0, 10) });
      r.rsi = TA.rsi(cl).at(-1); r.ema20 = TA.ema(cl, 20).at(-1); r.ema50 = TA.ema(cl, 50).at(-1); r.tech = AN.technical(k); r.rvol = 1;
      r.sc = bnScore({ ...r, ch1: (cl[L] / cl[L - 1] - 1) * 100 * 4, ch4: r.chW * 2, ch24: r.chW * 2, buy: .5 });   // FX moves ~10× less than crypto: scale daily/weekly change into the score's range
    });
    S.bn.fxOk = true; bnCount(); bnDirty();
  } catch (e) { console.warn('fx', e); }
}

/* 1h candles: one rolling queue over every market, refreshing what is on screen first */
let hlLast = 0;
const KLF = { spot: r => API.bnKlines(r.s, '1h', 120), fut: r => API.fKlines(r.s, '1h', 120), hl: r => API.hlKlines(r.s, '1h', 120), dx: () => dxyKlines('1h') };
function bnNext() {
  const now = Date.now(), hlOk = now - hlLast > 1500, ok = r => r.m !== 'fx' && (r.m !== 'hl' || hlOk);
  const vis = S.bn.mkt === 'alpha' ? [] : bnVisible().slice(0, 120);
  return vis.find(r => ok(r) && (!r.kt || now - r.kt > 60000)) || [...S.bn.rows.values()].filter(r => ok(r) && r.cls !== 'stable' && n(r.qv) > (r.m === 'fut' && !r.tradfi ? 5e6 : r.m === 'hl' ? 2e5 : 2e5)).sort((a, b) => n(b.qv) - n(a.qv)).find(r => !r.kt || now - r.kt > 300000);
}
async function bnQueue() {
  const r = document.hidden ? null : bnNext();
  if (r) { r.kt = Date.now(); if (r.m === 'hl') hlLast = Date.now(); try { const prev = r.sc?.total ?? 0; bnRowFromKlines(r, await KLF[r.m](r)); if (r.m === 'hl') r.buy = null; r.sc = bnScore(r); bnDetect(r, prev); bnDirty(); } catch { } }
  setTimeout(bnQueue, r ? 250 : 2000);
}
let bnPend = false;
function bnDirty(now) { if (S.bn.cntDirty) { S.bn.cntDirty = false; bnCount(); } if (bnPend || curView() !== 'binance' || S.bn.mkt === 'alpha') return; bnPend = true; setTimeout(() => { bnPend = false; renderBn(); }, now ? 50 : 2000); }
function bnWs() {
  try {
    const ws = new WebSocket('wss://data-stream.binance.vision/ws/!miniTicker@arr');
    ws.onmessage = e => { JSON.parse(e.data).forEach(d => { let r = S.bn.rows.get(d.s); if (!r) { if (!S.bn.wsBuild || !/USDT$/.test(d.s)) return; const b = d.s.slice(0, -4); r = mrow(d.s, { m: 'spot', s: d.s, b, name: b, tags: [], cls: WS_STABLE.has(b) ? 'stable' : 'crypto', grp: '' }); S.bn.ready = true; S.bn.err.spot = false; S.bn.cntDirty = true; } r.prev = r.price; r.price = +d.c; r.ch24 = (d.c / d.o - 1) * 100; r.qv = +d.q; if (r.k1h?.length > 1) r.ch1 = (r.price / r.k1h.at(-2).c - 1) * 100; }); bnDirty(); };
    ws.onclose = () => setTimeout(bnWs, 5000);
  } catch { }
}

/* ── table ── */
const BK = { b: r => r.b, price: r => r.price, ch1: r => n(r.ch1), ch4: r => n(r.ch4), ch24: r => n(r.ch24), qv: r => n(r.qv), rvol: r => n(r.rvol), buy: r => n(r.buy), fund: r => r.funding ?? -99, rsi: r => n(r.rsi), tech: r => r.tech?.rating ?? -1, total: r => r.sc?.total ?? -1 };
function bnVisible() {
  const q = ($('#bnQ')?.value || '').trim().toUpperCase(), mv = +($('#bnVol')?.value || 0), c = S.bn.cat, mk = S.bn.mkt, f = BK[S.bn.sort.k];
  return [...S.bn.rows.values()].filter(r => {
    if (q) { if (!r.b.toUpperCase().includes(q) && !(r.name || '').toUpperCase().includes(q) && !r.s.toUpperCase().includes(q)) return false; }
    if (c === 'fav') return S.bn.fav.has(r.key) && (q || r.cls === mk || mk === 'crypto');
    if (r.cls !== mk) return false;
    if (c !== 'all' && !(mk === 'crypto' ? (r.tags || []).includes(c) : mk === 'fut' ? (r.sub || []).includes(c) : r.grp === c)) return false;
    return q || r.m === 'fx' || n(r.qv) >= mv;
  }).sort((a, b) => { const x = f(a), y = f(b); return (x > y ? 1 : x < y ? -1 : 0) * S.bn.sort.d; });
}
const bhead = mk => [['b', mk === 'crypto' ? 'Koin' : mk === 'fut' ? 'Kontrak' : 'Aset'], ['price', 'Harga'], ['ch1', '1j'], ['ch4', '4j'], ['ch24', '24j'], ['qv', 'Volume 24j'], ['rvol', 'Vol relatif'], mk === 'crypto' ? ['buy', 'Beli taker'] : ['fund', 'Funding'], ['rsi', 'RSI 1j'], ['tech', 'Teknikal'], ['total', 'Skor'], ['', 'Sinyal'], ['', '']];
const mtag = r => r.m === 'spot' ? (r.cls === 'crypto' ? '' : '<span class="tag bn">SPOT</span>') : r.m === 'fut' ? '<span class="tag bn">PERP</span>' : r.m === 'hl' ? '<span class="tag hl">HYPERLIQUID</span>' : '<span class="tag fx">ECB</span>';
function bnRowHTML(r) {
  const fl = r.prev ? (r.price > r.prev ? 'flash-up' : r.price < r.prev ? 'flash-dn' : '') : '', t = r.tags || [];
  const cat = r.m === 'spot' && r.cls === 'crypto' ? (t.includes('Meme') ? 'MEME' : t.includes('AI') ? 'AI' : t.includes('newListing') ? 'BARU' : '') : r.m === 'fut' && r.cls === 'fut' ? ((r.sub || []).includes('Meme') ? 'MEME' : (r.sub || []).includes('AI') ? 'AI' : '') : '';
  const sub = r.m === 'fx' ? `${r.name} · harian ${r.day || ''}` : r.cls !== 'crypto' && r.cls !== 'fut' && r.grp && r.name !== GRPL[r.grp] ? `${r.name} · ${GRPL[r.grp] || ''}` : r.name;
  const third = S.bn.mkt === 'crypto' ? `<td>${r.buy != null ? `<span class="bsr"><u style="width:${r.buy * 100}%"></u></span>${(r.buy * 100).toFixed(0)}%` : '—'}</td>` : `<td class="${r.funding > .03 ? 'dn' : r.funding < 0 ? 'up' : ''}">${r.funding != null ? r.funding.toFixed(4) + '%' : '—'}</td>`;
  return `<tr class="${fl}" data-go="${esc(rowRoute(r))}"><td><div class="tok"><span class="av" style="background:#f0b90b22;color:#f0b90b">${esc(r.b.replace(/^USD\//, '').slice(0, 2))}</span><span><b>${esc(r.b)}</b>${mtag(r)}${cat ? `<span class="tag bn">${cat}</span>` : ''}${t.includes('Seed') ? '<span class="tag hot">SEED</span>' : ''}<span class="sub">${esc(sub)}</span></span></div></td><td>${r.m === 'fx' ? '' : '$'}${fmtP(r.price)}</td><td>${r.daily ? '<span class="mute">—</span>' : pct(r.ch1, 2)}</td><td>${r.daily ? '<span class="mute">—</span>' : pct(r.ch4, 2)}</td><td>${pct(r.ch24, 2)}</td><td>${r.m === 'fx' ? '<span class="mute">—</span>' : fmtU(r.qv)}</td><td class="${r.rvol > 2 ? 'up' : ''}">${r.rvol && !r.daily ? r.rvol.toFixed(2) + '×' : '—'}</td>${third}<td class="${r.rsi > 70 ? 'dn' : r.rsi < 30 ? 'up' : ''}">${r.rsi ? r.rsi.toFixed(0) : '—'}</td><td>${r.tech ? `<span class="vt ${r.tech.rating >= 58 ? 'b' : r.tech.rating <= 42 ? 's' : 'n'}">${r.tech.label}</span>` : '—'}</td><td><b>${r.sc?.total ?? '—'}</b></td><td>${r.sc ? `<span class="sig ${r.sc.sig[1]}">${r.sc.sig[0]}</span>` : '<span class="mute">menghitung…</span>'}</td><td><button class="star ${S.bn.fav.has(r.key) ? 'on' : ''}" data-bstar="${esc(r.key)}" aria-label="Favorit">★</button></td></tr>`;
}
function renderBn() {
  const mk = S.bn.mkt, cnt = k => [...S.bn.rows.values()].filter(r => r.cls === k).length;
  $('#bnMkts').innerHTML = MKTS.map(([k, l]) => `<button data-bmkt="${k}" class="${mk === k ? 'on' : ''}">${l} <small>${k === 'alpha' ? (S.bn.alpha.filter(x => !x.offline).length || '') : cnt(k) || ''}</small></button>`).join('');
  $('#bnNote').textContent = MKT_NOTE[mk] + (S.bn.err.fut && mk !== 'crypto' && mk !== 'alpha' ? ' ⚠ Binance Futures tidak terjangkau dari jaringan Anda, jadi tab ini hanya menampilkan data pembanding (Hyperliquid/ECB).' : '') + (S.bn.lite && mk === 'crypto' ? ' ⚠ Nama & kategori koin tidak bisa dimuat dari jaringan Anda; daftar dibuat dari data harga Binance.' : '');
  $('#bnCats').innerHTML = mk === 'alpha' ? '' : CATS[mk].map(([k, l]) => `<button class="chip ${S.bn.cat === k ? 'on' : ''}" data-bcat="${k}">${l}${k === 'fav' && S.bn.fav.size ? ' ' + S.bn.fav.size : ''}</button>`).join('');
  bnKpis();
  if (mk === 'alpha') return renderAlphaList();
  $('#bnH').innerHTML = '<tr>' + bhead(mk).map(([k, l]) => `<th ${k ? `data-bk="${k}"` : ''} class="${k && k === S.bn.sort.k ? 's' + (S.bn.sort.d > 0 ? ' asc' : '') : ''}">${l}</th>`).join('') + '</tr>';
  const rows = bnVisible(), show = rows.slice(0, 600);
  $('#bnShown').textContent = `${rows.length} aset ditampilkan`;
  const loading = mk === 'crypto' ? !S.bn.ready : mk === 'fut' ? !S.bn.futOk : !(S.bn.futOk || S.bn.hlOk || S.bn.fxOk);
  const err = (mk === 'crypto' && S.bn.err.spot) || (mk === 'fut' && S.bn.err.fut) ? 'Data Binance tidak bisa dimuat dari jaringan ini (server Binance kemungkinan diblokir operator internet). Coba refresh, ganti jaringan (Wi-Fi/seluler), atau ubah DNS ke 1.1.1.1.' : '';
  $('#bnB').innerHTML = show.length ? show.map(bnRowHTML).join('') : `<tr><td colspan="13" class="empty">${err || (loading ? 'Memuat pasar…' : S.bn.cat === 'fav' ? 'Belum ada favorit. Klik ★ pada aset.' : 'Tidak ada aset yang cocok.')}</td></tr>`;
  $('#bnFeed').innerHTML = feedHTML(S.feed.filter(e => e.cexF).slice(0, 40)); $('#bnInfo').textContent = mk === 'crypto' ? 'harga via WebSocket' : S.bn.futWs ? 'harga via WebSocket' : 'diperbarui tiap 15 dtk';
}
function bnKpis() {
  const mk = S.bn.mkt === 'alpha' ? 'crypto' : S.bn.mkt, all = [...S.bn.rows.values()].filter(r => r.cls === mk), sc = all.filter(r => r.sc);
  const vol = all.reduce((a, r) => a + n(r.qv), 0), up = all.filter(r => r.ch24 > 0).length, minV = isCrypto({ cls: mk }) ? 1e6 : 1e5;
  const liq = all.filter(r => r.m === 'fx' || n(r.qv) >= minV), g = [...liq].sort((a, b) => n(b.ch24) - n(a.ch24))[0], h = liq.filter(r => r.ch1 != null && !r.daily).sort((a, b) => n(b.ch1) - n(a.ch1))[0];
  const tot = [...S.bn.rows.values()].filter(r => r.cls !== 'stable'), bnN = tot.filter(onBinance).length;
  const k = [['Total aset dipantau', tot.length, `${bnN} bisa di-trade di Binance + ${S.bn.alpha.filter(x => !x.offline).length || '…'} token Alpha`], ['Di tab ini', all.length, mk === 'fx' ? 'pasangan mata uang' : vol ? 'volume 24j ' + fmtU(vol) : ''], ['Naik 24j', `${up} / ${all.length}`, `${(up / (all.length || 1) * 100).toFixed(0)}% hijau`], ['Top gainer 24j', g ? esc(g.b) : '—', g ? pct(g.ch24, 2) : ''], ['Paling kencang 1j', h ? esc(h.b) : '—', h ? pct(h.ch1, 2) : ''], ['Buy / Strong Buy', sc.filter(r => ['buy', 'sbuy'].includes(r.sc.sig[1])).length, `dari ${sc.length} aset yang sudah dinilai`]];
  $('#bnKpis').innerHTML = k.map(([l, v, s]) => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s}</div></div>`).join('');
}
function renderAlphaList() {
  const q = ($('#bnQ')?.value || '').trim().toUpperCase(), mv = +($('#bnVol')?.value || 0);
  const list = S.bn.alpha.filter(x => !x.offline && (!q || (x.symbol + ' ' + x.name).toUpperCase().includes(q)) && n(x.volume24h) >= Math.min(mv, 1e5)).sort((a, b) => n(b.volume24h) - n(a.volume24h));
  $('#bnH').innerHTML = '<tr><th>Token</th><th>Chain</th><th>Harga</th><th>24j</th><th>Volume 24j</th><th>Market cap</th><th>Likuiditas</th><th>Holder</th><th>Status</th></tr>';
  $('#bnShown').textContent = `${list.length} token Alpha aktif`;
  $('#bnB').innerHTML = list.length ? list.slice(0, 800).map(x => `<tr data-ca="${esc(BCH[x.chainName] || '')}|${esc(x.contractAddress)}"><td><div class="tok">${avatar(x.iconUrl, x.symbol)}<span><b>${esc(x.symbol)}</b><span class="tag bn">ALPHA</span><span class="sub">${esc(x.name)}</span></span></div></td><td><span class="ch">${esc(x.chainName)}</span></td><td>$${fmtP(x.price)}</td><td>${pct(x.percentChange24h, 2)}</td><td>${fmtU(x.volume24h)}</td><td>${fmtU(x.marketCap)}</td><td>${fmtU(x.liquidity)}</td><td>${fmtN(x.holders)}</td><td style="font-family:var(--sans)">${x.listingCex ? '<span class="sig buy">Juga di Spot</span>' : '<span class="sig neutral">Alpha</span>'}</td></tr>`).join('') : '<tr><td colspan="9" class="empty">Memuat token Binance Alpha…</td></tr>';
  $('#bnFeed').innerHTML = feedHTML(S.feed.filter(e => e.cexF).slice(0, 40));
}
async function openCa(chain, addr) {
  if (!chain) return toast('Chain token ini belum didukung untuk analisis on-chain.');
  toast('Mencari pair DEX terdalam…');
  try { const ps = await API.tokensPairs(chain, [addr]); const p = ps.sort((a, b) => n(b.liquidity?.usd) - n(a.liquidity?.usd))[0]; if (p) go(`${chain}/${p.pairAddress}`); else toast('Pair DEX untuk token ini tidak ditemukan.'); } catch { toast('Gagal memuat data token.'); }
}

/* ── asset deep-dive (any market) ── */
const KL = { spot: (t, tf) => API.bnKlines(t.pairAddr, tf), fut: (t, tf) => API.fKlines(t.pairAddr, tf), hl: (t, tf) => API.hlKlines(t.pairAddr, tf), fx: t => Promise.resolve(S.bn.rows.get(t.key)?.kd || []), dx: (t, tf) => dxyKlines(tf) };
/* instrument pages (#btc, #gold, #dxy): pick the first source this network can reach */
const INST = { btc: { name: 'Bitcoin', b: 'BTC' }, gold: { name: 'Emas (XAU)', b: 'GOLD' }, dxy: { name: 'Indeks Dolar AS', b: 'DXY' } };
async function mxResolve(id) {
  mxLive();
  if (id === 'btc') { try { await API.bnTicker(['BTCUSDT']); return ['binance', 'BTCUSDT']; } catch { return ['hl', 'BTC']; } }
  if (id === 'gold') { try { await API.fTicker('XAUUSDT'); MX.goldMode = 'bn'; return ['bfut', 'XAUUSDT']; } catch { MX.goldMode = 'hl'; return ['hl', 'xyz:GOLD']; } }
  await mxEcb(); return ['dx', 'DXY'];
}
async function openCex(route, sym) {
  let mx = null;
  if (route === 'mx') {
    mx = sym; $('#tokenRoot').innerHTML = '<div class="panel"><div class="skel" style="width:40%;height:28px"></div><br><div class="skel" style="height:360px"></div></div>';
    try { [route, sym] = await mxResolve(mx); } catch { $('#tokenRoot').innerHTML = '<div class="panel empty">Data instrumen ini tidak bisa dimuat dari jaringan Anda. Coba refresh.</div>'; return; }
    if (curView() !== mx) return;
    const m0 = ROUTE2M[route], k0 = 'M:' + mx;
    mrow(k0, { m: m0, s: sym, b: INST[mx].b, name: INST[mx].name, cls: 'mx', price: MX.i[mx].price || S.bn.rows.get(k0)?.price || 0 });
  }
  const m = ROUTE2M[route] || 'spot', key = mx ? 'M:' + mx : rowKey(m, sym);
  if (m !== 'spot' && !S.bn.rows.get(key)) { $('#tokenRoot').innerHTML = '<div class="panel"><div class="skel" style="height:300px"></div></div>'; await (m === 'fut' ? futInit() : m === 'hl' ? hlInit() : fxInit()); if (curView() !== 'token') return; }
  const row0 = S.bn.rows.get(key), base = row0?.b || sym.replace(/USDT$/, '');
  S.token = { cex: true, m, mx, chain: route, pairAddr: sym, key, sym: base, k: 'bn:' + key, tf: m === 'fx' ? '1d' : store.get('tf', '15m'), ind: store.get('ind', { ema: true, bb: false, vwap: true, st: true, mc: true }), tr: [], cvd: 0, buyV: 0, sellV: 0 };
  const t = S.token, r0 = row0 || {}, link = tradeUrl({ ...r0, m, s: sym, b: base });
  $('#tokenTab').hidden = !!mx; $('#tokenTab').href = `#token/${route}/${sym}`;
  const tfs = m === 'fx' ? ['1d'] : ['1m', '5m', '15m', '1h', '4h', '1d'], inds = [['ema', 'EMA 9/21/50'], ['bb', 'Bollinger'], ['vwap', 'VWAP'], ['st', 'Supertrend'], ['mc', 'Proyeksi MC']];
  const buyTxt = mx && m === 'hl' ? `<p><span class="tag bn" style="margin:0">ADA DI BINANCE</span> Server Binance tidak terjangkau dari jaringan Anda, jadi grafik & analisis memakai harga ${mx === 'btc' ? 'BTC' : 'emas'} dari Hyperliquid (selisih hanya beberapa dolar). Trading tetap bisa lewat aplikasi Binance:</p><div class="row"><a class="btn acc" href="${mx === 'btc' ? 'https://www.binance.com/en/trade/BTC_USDT?type=spot' : 'https://www.binance.com/en/futures/XAUUSDT'}" target="_blank" rel="noopener">${mx === 'btc' ? 'BTC/USDT di Binance' : 'XAUUSDT di Binance Futures'}</a></div>`
    : m === 'spot' ? `<p><span class="tag bn" style="margin:0">BINANCE SPOT</span> ${esc(base)}/USDT diperdagangkan langsung di Binance Spot.</p><div class="row"><a class="btn acc" href="${esc(link)}" target="_blank" rel="noopener">Buka ${esc(base)}/USDT di Binance</a></div>`
    : m === 'fut' ? `<p><span class="tag bn" style="margin:0">BINANCE FUTURES</span> Kontrak perpetual <b>${esc(sym)}</b> di Binance Futures (USDⓈ-M)${r0.tradfi ? ': harga mengikuti aset dunia nyata, tanpa memiliki aset aslinya' : ''}. Butuh akun Futures yang aktif. Pakai leverage rendah dan selalu pasang stop-loss.</p><div class="row"><a class="btn acc" href="${esc(link)}" target="_blank" rel="noopener">Buka ${esc(sym)} di Binance Futures</a></div>`
    : m === 'hl' ? `<p><span class="tag hl" style="margin:0">BUKAN DI BINANCE</span> ${esc(base)} tidak ada di Binance. Data ini dari pasar perpetual Hyperliquid (DEX), ditampilkan sebagai pembanding dan untuk analisis.</p><div class="row"><a class="btn" href="${esc(link)}" target="_blank" rel="noopener">Lihat di Hyperliquid</a></div>`
    : m === 'dx' ? `<p><span class="tag fx" style="margin:0">BUKAN DI BINANCE</span> DXY tidak bisa di-trade di Binance. Dihitung live dengan rumus resmi ICE dari 6 mata uang. Dolar menguat biasanya menekan emas &amp; kripto: pakai sebagai filter arah untuk BTC dan emas.</p><div id="dxComp"></div>`
    : `<p><span class="tag fx" style="margin:0">KURS ECB</span> Kurs referensi harian Bank Sentral Eropa, diperbarui sekitar pukul 16:00 CET pada hari kerja. Hanya untuk analisis: kurs ini tidak bisa di-trade di Binance.</p>`;
  $('#tokenRoot').innerHTML = `<div class="thead" id="tHead"></div><div class="tgrid"><div class="col">
    <div class="panel" style="padding-bottom:8px"><div class="ph"><div class="tfs" id="tfBtns">${tfs.map(x => `<button data-tf="${x}" class="${x === t.tf ? 'on' : ''}">${x}</button>`).join('')}</div><div class="tfs" id="indBtns">${inds.map(([k, l]) => `<button class="ind ${t.ind[k] ? 'on' : ''}" data-ind="${k}">${l}</button>`).join('')}</div></div>
      <div class="legend" id="legend">Memuat candle…</div><div id="chart"></div><div class="legend">RSI 14</div><div id="rsiC"></div><div class="legend">MACD 12·26·9</div><div id="macdC"></div></div>
    <div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr));margin:0">
      <div class="panel"><div class="ph"><h2>Ringkasan teknikal</h2><span id="techLbl"></span></div><div id="techBox" class="mute">Menunggu candle…</div></div>
      <div class="panel"><div class="ph"><h2>Order book</h2><small class="mute" id="bookInfo"></small></div><div id="bookBox">${m === 'dx' ? '<div class="empty">DXY adalah indeks hitungan, tidak punya order book.</div>' : m === 'fx' ? '<div class="empty">Kurs referensi tidak punya order book.</div>' : '<div class="skel"></div>'}</div></div></div>
    <div class="panel"><div class="ph"><h2>Transaksi langsung &amp; order besar</h2><small class="mute" id="trInfo"></small></div><div id="flowBox"></div><div class="trades" id="tradesBox" style="margin-top:10px">${m === 'dx' ? '<div class="empty">DXY adalah indeks hitungan, tidak punya transaksi.</div>' : m === 'fx' ? '<div class="empty">Kurs referensi tidak punya data transaksi.</div>' : '<div class="skel"></div>'}</div></div>
  </div><div class="col">
    <div class="panel"><div class="ph"><h2>Skor MemeScope</h2><small class="mute" id="scoreSrc">${m === 'fx' ? 'data harian' : 'data 1 jam'}</small></div><div id="scoreBox"><div class="skel"></div></div></div>
    <div class="panel"><div class="ph"><h2>${onBinance({ m }) ? 'Trading di Binance' : 'Di mana bisa di-trade?'}</h2></div><div class="buy">${buyTxt}</div></div>
    <div class="panel"><div class="ph"><h2>Pasar 24 jam</h2></div><div id="mktBox"></div></div>
    <div class="panel"><div class="ph"><h2>Futures: funding, open interest, long/short</h2></div><div id="futBox" class="mute">${m === 'dx' ? 'Tidak berlaku untuk indeks.' : m === 'fx' ? 'Tidak berlaku untuk kurs referensi.' : 'Memuat…'}</div></div>
    <div class="panel"><div class="ph"><h2>Statistik &amp; proyeksi Monte Carlo</h2></div><div id="statBox" class="mute">Menunggu candle…</div></div>
    <div class="panel"><div class="ph"><h2>Support, resistance &amp; Fibonacci</h2></div><div id="lvlBox" class="mute">Menunggu candle…</div></div>
  </div></div>`;
  try { t.tk = await cexTicker(t); } catch { $('#tokenRoot').innerHTML = `<div class="panel empty"><p>${m === 'fut' ? 'Data Binance Futures tidak bisa dimuat dari jaringan Anda (server www.binance.com / fapi.binance.com tidak terjangkau, biasanya karena diblokir operator internet).' : 'Pasar ini tidak ditemukan atau tidak bisa dimuat dari jaringan Anda.'}</p><div class="row" style="justify-content:center;margin-top:10px"><a class="btn acc" href="#macro">Buka BTC · Gold · DXY</a><a class="btn" href="#binance">Kembali ke Pasar</a>${m === 'fut' && /^XAU/.test(sym) ? '<a class="btn" href="#token/hl/xyz:GOLD">Emas via Hyperliquid</a>' : ''}</div></div>`; return; }
  if (t !== S.token) return;
  t.price = +t.tk.lastPrice; if (mx) { const rr = S.bn.rows.get(key); rr.price = t.price; rr.ch24 = (t.price / +t.tk.openPrice - 1) * 100; rr.qv = +t.tk.quoteVolume || 0; } renderCexHead(); buildChart(); loadCandles(true);
  const row = S.bn.rows.get(key) || mrow(key, { m, s: sym, b: base, name: base, price: t.price, cls: m === 'spot' ? 'crypto' : 'fut' });
  if (!row.sc && m !== 'fx') KLF[m](row).then(k => { bnRowFromKlines(row, k); if (m === 'hl' || m === 'dx') row.buy = null; row.sc = bnScore(row); renderCexPanels(); renderCexHead(); }).catch(() => { });
  if (m === 'spot') API.get(`https://data-api.binance.vision/api/v3/aggTrades?symbol=${sym}&limit=300`).then(a => seedTrades(t, a)).catch(() => { });
  if (m === 'fut') API.fTrades(sym).then(a => seedTrades(t, a)).catch(() => { });
  if (m === 'dx') { renderCexPanels(); renderDxComp(); $('#trInfo').textContent = ''; }
  if (!(m === 'fx' || m === 'dx')) { cexWs(t); book(); fut(); S.bookTimer = setInterval(book, 5000); S.futTimer = setInterval(fut, 60000); }
  else { renderCexPanels(); $('#trInfo').textContent = ''; }
  S.candleTimer = setInterval(() => loadCandles(false), m === 'fx' ? 36e5 : 30000);
  if (mx) S.mxTimer = setInterval(() => { const o = MX.i[mx]; if (t !== S.token || !o.price || o.price === t.price || (m !== 'dx' && t.tr.length)) { if (m === 'dx') renderDxComp(); return; } t.prevPrice = t.price; t.price = o.price; liveCandle(t.price); renderCexHead(); if (m === 'dx') renderDxComp(); }, 1000);
  document.title = `${base} $${fmtP(t.price)} — MemeScope`;
}
function seedTrades(t, a) { if (t !== S.token || t.tr.length) return; t.tr = a.reverse().map(d => ({ ts: d.T, side: d.m ? 'sell' : 'buy', usd: d.p * d.q, p: +d.p })); t.tr.forEach(x => x.side === 'buy' ? t.buyV += x.usd : t.sellV += x.usd); renderCexTrades(); }
async function cexTicker(t) {
  if (t.mx && (t.m === 'hl' || t.m === 'dx')) { const k = await KL[t.m](t, '1h'); const d = k.slice(-24), p = MX.i[t.mx].price || k.at(-1).c; return { lastPrice: p, openPrice: d[0].o, highPrice: Math.max(...d.map(x => x.h)), lowPrice: Math.min(...d.map(x => x.l)), quoteVolume: t.m === 'dx' ? 0 : d.reduce((a, x) => a + x.v, 0), count: null }; }
  if (t.m === 'spot') return (await API.bnTicker([t.pairAddr]))[0];
  if (t.m === 'fut') return API.fTicker(t.pairAddr);
  const r = S.bn.rows.get(t.key); if (!r) throw new Error('not found');
  if (t.m === 'hl') { const k = await API.hlKlines(t.pairAddr, '1h', 24).catch(() => []); return { lastPrice: r.price, openPrice: r.price / (1 + n(r.ch24) / 100), highPrice: k.length ? Math.max(...k.map(x => x.h)) : r.price, lowPrice: k.length ? Math.min(...k.map(x => x.l)) : r.price, quoteVolume: r.qv, count: null }; }
  const k = r.kd.slice(-2); return { lastPrice: r.price, openPrice: k[0].c, highPrice: Math.max(...r.kd.slice(-5).map(x => x.c)), lowPrice: Math.min(...r.kd.slice(-5).map(x => x.c)), quoteVolume: 0, count: null };
}
function cexWs(t) {
  const flush = (() => { let pend = false; return () => { if (pend) return; pend = true; setTimeout(() => { pend = false; if (t !== S.token) return; liveCandle(t.price); renderCexHead(); renderCexTrades(); }, 1000); }; })();
  const addTr = (ts, side, p, q) => { const usd = p * q; t.tr.unshift({ ts, side, usd, p }); t.tr.length = Math.min(t.tr.length, 400); if (side === 'buy') t.buyV += usd; else t.sellV += usd; t.prevPrice = t.price; t.price = p; };
  try {
    if (t.m === 'hl') {
      const ws = new WebSocket('wss://api.hyperliquid.xyz/ws'); S.cexWs = ws;
      ws.onopen = () => ws.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'trades', coin: t.pairAddr } }));
      ws.onmessage = e => { if (t !== S.token) return ws.close(); const m = JSON.parse(e.data); if (m.channel !== 'trades') return; m.data.slice().reverse().forEach(d => addTr(d.time, d.side === 'B' ? 'buy' : 'sell', +d.px, +d.sz)); flush(); };
      API.hlTrades(t.pairAddr).then(a => { if (t !== S.token || t.tr.length) return; a.slice().reverse().forEach(d => addTr(d.time, d.side === 'B' ? 'buy' : 'sell', +d.px, +d.sz)); flush(); }).catch(() => { });
      return;
    }
    const s = t.pairAddr.toLowerCase(), host = t.m === 'fut' ? 'wss://fstream.binance.com' : 'wss://data-stream.binance.vision';
    const ws = new WebSocket(`${host}/stream?streams=${s}@aggTrade/${s}@miniTicker`); S.cexWs = ws; let got = false;
    ws.onmessage = e => {
      if (t !== S.token) return ws.close(); got = true; const m = JSON.parse(e.data), d = m.data;
      if (m.stream.endsWith('miniTicker')) { t.prevPrice = t.price; t.price = +d.c; t.mini = d; }
      else addTr(d.T, d.m ? 'sell' : 'buy', +d.p, +d.q);
      flush();
    };
    if (t.m === 'fut') setTimeout(() => { if (got || t !== S.token) return; t.poll = true; $('#trInfo') && ($('#trInfo').dataset.p = '1'); }, 8000);   // WebSocket blocked: book() polls trades instead
  } catch { }
}
async function pollFutTrades(t) {
  let a; try { a = await API.fTrades(t.pairAddr); } catch { return; } if (t !== S.token) return;
  const last = t.tr[0]?.ts || 0; a.filter(d => d.T > last).forEach(d => { const usd = d.p * d.q, side = d.m ? 'sell' : 'buy'; t.tr.unshift({ ts: d.T, side, usd, p: +d.p }); if (side === 'buy') t.buyV += usd; else t.sellV += usd; });
  t.tr.length = Math.min(t.tr.length, 400); if (a.length) { t.prevPrice = t.price; t.price = +a.at(-1).p; } liveCandle(t.price); renderCexHead(); renderCexTrades();
}
function renderCexHead() {
  const t = S.token, tk = t.tk, mini = t.mini; if (!$('#tHead') || !tk) return;
  const o = mini ? +mini.o : +tk.openPrice, ch24 = (t.price / o - 1) * 100, r = S.bn.rows.get(t.key), M = MK[t.m];
  const cls = t.prevPrice ? (t.price > t.prevPrice ? 'up' : t.price < t.prevPrice ? 'dn' : '') : '', link = tradeUrl({ ...(r || {}), m: t.m, s: t.pairAddr, b: t.sym });
  const quote = (t.m === 'fx' || t.m === 'dx') ? '' : t.m === 'hl' ? 'USD' : 'USDT';
  $('#tHead').innerHTML = `<div class="tid"><span class="av" style="background:#f0b90b22;color:#f0b90b">${esc(t.sym.replace(/^USD\//, '').slice(0, 2))}</span><div><h1>${esc(t.sym)} ${quote ? `<span class="mute" style="font-size:.55em;font-weight:500">/ ${quote}${t.m === 'fut' ? ' perp' : ''}</span>` : ''}</h1><div class="meta"><span class="tag ${t.m === 'hl' ? 'hl' : (t.m === 'fx' || t.m === 'dx') ? 'fx' : 'bn'}" style="margin:0">${M.tag}</span>${t.mx && t.m === 'hl' ? '<span>sumber cadangan: Binance tidak terjangkau dari jaringan Anda</span>' : ''}${r?.name && r.name !== t.sym ? `<span>${esc(r.name)}</span>` : ''}<span>${t.m === 'fx' ? 'kurs harian ' + esc(r?.day || '') : t.poll ? 'harga diperbarui tiap 5 dtk' : 'harga live'}</span>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener">${onBinance(t) ? 'Binance' : 'Hyperliquid'}</a>` : ''}</div></div></div>
    <div class="price"><div class="p ${cls}">${(t.m === 'fx' || t.m === 'dx') ? '' : '$'}${fmtP(t.price)}</div><div class="chg">${t.m === 'fx' ? `<span>1 hari ${pct(r?.ch24, 2)}</span><span>1 minggu ${pct(r?.chW, 2)}</span>` : `<span>1j ${pct(r?.ch1, 2)}</span><span>4j ${pct(r?.ch4, 2)}</span><span>24j ${pct(ch24, 2)}</span>`}</div></div>`;
  document.title = `${t.sym} ${(t.m === 'fx' || t.m === 'dx') ? '' : '$'}${fmtP(t.price)} — MemeScope`;
}
function renderCexTrades() {
  const t = S.token, box = $('#tradesBox'); if (!box || (t.m === 'fx' || t.m === 'dx')) return;
  const big = Math.max(t.m === 'hl' ? 2000 : 10000, n(t.tk?.quoteVolume) / 86400 * 2);
  const tot = t.buyV + t.sellV, list = t.tr.slice(0, 80), bigs = t.tr.filter(x => x.usd >= big);
  $('#trInfo').textContent = `${t.tr.length} transaksi terakhir · order besar ≥ ${fmtU(big)}`;
  $('#flowBox').innerHTML = `<div class="flow"><div><span>CVD</span><i><u style="width:${tot ? t.buyV / tot * 100 : 50}%">${tot ? (t.buyV / tot * 100).toFixed(0) : 50}%</u></i><span class="${t.buyV >= t.sellV ? 'up' : 'dn'}">${fmtU(t.buyV - t.sellV)}</span></div></div><dl class="kv" style="margin-top:10px"><div><dt>Beli taker</dt><dd class="up">${fmtU(t.buyV)}</dd></div><div><dt>Jual taker</dt><dd class="dn">${fmtU(t.sellV)}</dd></div><div><dt>Order besar beli</dt><dd>${bigs.filter(x => x.side === 'buy').length} · ${fmtU(bigs.filter(x => x.side === 'buy').reduce((a, x) => a + x.usd, 0))}</dd></div><div><dt>Order besar jual</dt><dd>${bigs.filter(x => x.side === 'sell').length} · ${fmtU(bigs.filter(x => x.side === 'sell').reduce((a, x) => a + x.usd, 0))}</dd></div></dl>`;
  box.innerHTML = list.length ? `<table><thead><tr><th>Waktu</th><th>Tipe</th><th>USD</th><th>Harga</th></tr></thead><tbody>${list.map(x => `<tr class="${x.usd >= big ? 'whale' : ''}"><td>${new Date(x.ts).toLocaleTimeString()}</td><td class="${x.side === 'buy' ? 'up' : 'dn'}">${x.side === 'buy' ? 'Beli' : 'Jual'}</td><td>${fmtU(x.usd)}</td><td>$${fmtP(x.p)}</td></tr>`).join('')}</tbody></table>` : `<div class="empty">${t.m === 'hl' ? 'Menunggu transaksi… (saham AS hanya ramai saat jam bursa)' : 'Menunggu transaksi…'}</div>`;
}
const DEPTH = { spot: t => API.bnDepth(t.pairAddr), fut: t => API.fDepth(t.pairAddr), hl: t => API.hlBook(t.pairAddr) };
async function book() {
  const t = S.token; if (!t?.cex || (t.m === 'fx' || t.m === 'dx')) return;
  if (t.poll) pollFutTrades(t);
  let d; try { d = await DEPTH[t.m](t); } catch { if (t.mx !== 'btc') return; try { d = await API.hlBook('BTC'); } catch { return; } } if (t !== S.token || !d.bids.length || !d.asks.length) return;
  const bids = d.bids.map(([p, q]) => [+p, p * q]), asks = d.asks.map(([p, q]) => [+p, p * q]), mid = (bids[0][0] + asks[0][0]) / 2;
  const within = (a, pc) => a.filter(([p]) => Math.abs(p / mid - 1) <= pc).reduce((s, x) => s + x[1], 0);
  const b1 = within(bids, .01), a1 = within(asks, .01), b2 = within(bids, .02), a2 = within(asks, .02);
  t.imb = (b2 - a2) / (b2 + a2 || 1);
  const walls = (a) => [...a].filter(([p]) => Math.abs(p / mid - 1) <= .05).sort((x, y) => y[1] - x[1]).slice(0, 4).sort((x, y) => y[0] - x[0]);
  const mx = Math.max(...walls(bids).map(x => x[1]), ...walls(asks).map(x => x[1]));
  const wl = (a, col) => walls(a).map(([p, u]) => `<div style="background-image:linear-gradient(90deg,${col} ${u / mx * 100}%,transparent 0)"><span>$${fmtP(p)}</span><span>${fmtU(u)} · ${((p / mid - 1) * 100).toFixed(2)}%</span></div>`).join('');
  $('#bookInfo').textContent = `diperbarui tiap 5 dtk${t.m === 'hl' ? ' · 20 level' : ''}`;
  $('#bookBox').innerHTML = `<div class="flow"><div><span>±1%</span><i><u style="width:${b1 / (b1 + a1 || 1) * 100}%">${(b1 / (b1 + a1 || 1) * 100).toFixed(0)}%</u></i><span>${fmtU(b1)} / ${fmtU(a1)}</span></div><div><span>±2%</span><i><u style="width:${b2 / (b2 + a2 || 1) * 100}%">${(b2 / (b2 + a2 || 1) * 100).toFixed(0)}%</u></i><span>${fmtU(b2)} / ${fmtU(a2)}</span></div></div>
    <dl class="kv" style="margin:10px 0"><div><dt>Spread</dt><dd>${((asks[0][0] / bids[0][0] - 1) * 100).toFixed(3)}%</dd></div><div><dt>Imbalance ±2%</dt><dd class="${t.imb > .1 ? 'up' : t.imb < -.1 ? 'dn' : ''}">${t.imb > 0 ? '+' : ''}${(t.imb * 100).toFixed(1)}% ${t.imb > .1 ? 'dominan beli' : t.imb < -.1 ? 'dominan jual' : 'seimbang'}</dd></div></dl>
    <div class="book"><div><h3>Tembok beli ±5%</h3>${wl(bids, '#1fc77e33')}</div><div><h3>Tembok jual ±5%</h3>${wl(asks, '#f0475c33')}</div></div>`;
  renderCexPanels();
}
async function fut() {
  const t = S.token; if (!t?.cex || (t.m === 'fx' || t.m === 'dx')) return; const box = $('#futBox');
  let f;
  if (t.m === 'hl') { await hlInit(); const r = S.bn.rows.get(t.key)?.funding != null ? S.bn.rows.get(t.key) : [...S.bn.rows.values()].find(x => x.m === 'hl' && x.s === t.pairAddr && x.funding != null); if (!r) { if (box) box.innerHTML = 'Data funding belum tersedia untuk sumber ini.'; return; } f = r ? { sym: t.pairAddr, funding: r.funding, hourly: true, oiNow: r.oi, lev: r.lev } : null; }
  else f = await API.bnFutures(t.sym, t.m === 'fut' ? t.pairAddr : null).catch(() => null);
  if (t !== S.token) return; t.fut = f; if (!box) return;
  if (!f) { box.innerHTML = `${esc(t.sym)} tidak punya pasar futures USDT-M di Binance.`; return; }
  if (f.blocked) { box.innerHTML = 'Data futures tidak bisa dimuat dari jaringan Anda saat ini.'; return; }
  const oiCh = f.oi24 ? (f.oiNow / f.oi24 - 1) * 100 : null, hot = f.hourly ? .005 : .03;
  box.classList.remove('mute');
  box.innerHTML = `<dl class="kv"><div><dt>Funding rate${f.hourly ? ' / jam' : ' / 8 jam'}</dt><dd class="${f.funding > hot ? 'dn' : f.funding < 0 ? 'up' : ''}">${f.funding.toFixed(4)}%</dd></div><div><dt>Open interest</dt><dd>${f.oiNow ? fmtU(f.oiNow) : '—'} ${oiCh != null ? pct(oiCh, 1) : ''}</dd></div><div><dt>${f.hourly ? 'Leverage maks' : 'Long/short top trader'}</dt><dd>${f.hourly ? (f.lev ? f.lev + '×' : '—') : f.ls ? f.ls.toFixed(2) : '—'}</dd></div><div><dt>Kontrak</dt><dd>${esc(f.sym)}</dd></div></dl>
    <p class="note">${f.funding > hot ? 'Funding tinggi: posisi long ramai, rawan long squeeze. ' : f.funding < 0 ? 'Funding negatif: banyak short, potensi short squeeze jika harga naik. ' : 'Funding normal. '}${oiCh > 10 ? 'OI naik tajam 24j: leverage baru masuk.' : oiCh < -10 ? 'OI turun 24j: posisi ditutup (deleveraging).' : ''}</p>`;
  renderCexPanels();
}
function renderDxComp() {
  const box = $('#dxComp'); if (!box || !MX.ecb) return; const fx = MX.fx, k1 = MX.i.dxy.k1;
  const rows = [['EUR', 'EUR/USD', fx?.e, 'live'], ['JPY', 'USD/JPY', fx?.j, 'live'], ['GBP', 'GBP/USD', fx?.g, 'live'], ['CAD', 'USD/CAD', MX.ecb.CAD, 'ECB ' + (MX.ecbDay || '')], ['SEK', 'USD/SEK', MX.ecb.SEK, 'ECB'], ['CHF', 'USD/CHF', MX.ecb.CHF, 'ECB']];
  box.innerHTML = `<table class="mxt" style="margin-top:10px;font-size:12.5px"><thead><tr><th>Mata uang</th><th>Bobot</th><th>Kurs</th><th>Efek ke DXY</th></tr></thead><tbody>${rows.map(([c, pair, v, src]) => `<tr><td style="text-align:left">${pair} <small class="mute">${src}</small></td><td>${(Math.abs(DXW[c]) * 100).toFixed(1)}%</td><td>${v ? fmtP(v) : '…'}</td><td class="mute">${DXW[c] < 0 ? `${c} naik → DXY turun` : `USD/${c} naik → DXY naik`}</td></tr>`).join('')}</tbody></table>`;
}
function renderCexPanels() {
  const t = S.token, r = S.bn.rows.get(t.key); if (!$('#scoreBox')) return;
  const tk = t.tk; if (tk) $('#mktBox').innerHTML = t.m === 'fx'
    ? `<dl class="kv"><div><dt>Kurs terakhir</dt><dd>${fmtP(r?.price)}</dd></div><div><dt>Tanggal</dt><dd>${esc(r?.day || '—')}</dd></div><div><dt>Tertinggi 5 hari</dt><dd>${fmtP(tk.highPrice)}</dd></div><div><dt>Terendah 5 hari</dt><dd>${fmtP(tk.lowPrice)}</dd></div><div><dt>1 minggu</dt><dd>${pct(r?.chW, 2)}</dd></div><div><dt>RSI harian</dt><dd>${r?.rsi ? r.rsi.toFixed(0) : '—'}</dd></div></dl>`
    : `<dl class="kv"><div><dt>High 24j</dt><dd>${t.m === 'dx' ? '' : '$'}${fmtP(tk.highPrice)}</dd></div><div><dt>Low 24j</dt><dd>${t.m === 'dx' ? '' : '$'}${fmtP(tk.lowPrice)}</dd></div><div><dt>Volume 24j</dt><dd>${fmtU(r?.qv || tk.quoteVolume)}</dd></div><div><dt>Transaksi 24j</dt><dd>${tk.count ? fmtN(tk.count) : '—'}</dd></div><div><dt>Volume relatif 1j</dt><dd>${r?.rvol ? r.rvol.toFixed(2) + '×' : '—'}</dd></div><div><dt>Beli taker 3j</dt><dd>${r?.buy != null ? (r.buy * 100).toFixed(1) + '%' : '—'}</dd></div></dl>`;
  if (!r?.sc) return;
  const sc = r.sc, why = [...sc.why].filter(w => !((t.m === 'fx' || t.m === 'dx') && /Volume|Taker/.test(w[1]))).map(w => t.m === 'fx' ? [w[0], w[1].replace(/ 1j/g, ' harian')] : w);
  if (t.imb != null) why.push([t.imb > .1 ? 'good' : t.imb < -.1 ? 'bad' : 'mid', `Order book ±2%: ${t.imb > 0 ? 'beli' : 'jual'} lebih tebal ${Math.abs(t.imb * 100).toFixed(0)}%`]);
  if (t.fut && !t.fut.blocked) { const hot = t.fut.hourly ? .005 : .03; if (t.fut.funding > hot) why.push(['bad', `Funding ${t.fut.funding.toFixed(4)}%: long terlalu ramai`]); if (t.fut.funding < 0) why.push(['mid', 'Funding negatif: potensi short squeeze']); }
  if (r.tradfi || r.m === 'hl' && r.cls === 'stock') why.push(['mid', 'Saham AS ramai hanya saat jam bursa (21:30–04:00 WIB); di luar itu harga bisa tipis dan melompat saat pasar buka.']);
  const br = [['Momentum', sc.mom], ['Volume', sc.vol], [t.m === 'fx' ? 'Teknikal harian' : 'Teknikal 1j', sc.tech], ['Tren', sc.trend]].filter(x => !((t.m === 'fx' || t.m === 'dx') && x[0] === 'Volume'));
  $('#scoreBox').innerHTML = `<div class="gauge"><div>${gauge(sc.total, sc.sig[0], sc.sig[1])}</div><div class="brk">${br.map(([l, v]) => `<div><span>${l}</span><i><u style="width:${v}%;background:${colorFor(v)}"></u></i><b>${v}</b></div>`).join('')}</div></div><ul class="why">${why.map(([c, w]) => `<li class="${c}">${esc(w)}</li>`).join('')}</ul>`;
}

/* ───────── alerts ───────── */
function checkAlerts(r) {
  let changed = false;
  S.alerts.forEach(a => {
    if (a.fired || a.k !== r.k) return; const m = r.sc.m, p = n(r.pair.priceUsd);
    const hit = { above: p >= a.v, below: p > 0 && p <= a.v, pc5: n(m.pc.m5) >= a.v, dn5: n(m.pc.m5) <= -a.v, score: r.sc.total >= a.v, vol5: n(m.v.m5) >= a.v }[a.type];
    if (hit) { a.fired = Date.now(); changed = true; notify(`Alert ${a.sym}`, `${alertTxt(a)} · harga sekarang $${fmtP(p)}`); if (TG.ready() && TG.cfg.types.alert) TG.send(tgMsg(r, TGI.alert, `Alert terpicu: ${alertTxt(a)}`, 'Alert ini sekarang nonaktif, aktifkan lagi di tab Alert.')); }
  });
  if (changed) { store.set('alerts', S.alerts); renderAlerts(); }
}
const alertTxt = a => ({ above: `Harga ≥ $${fmtP(a.v)}`, below: `Harga ≤ $${fmtP(a.v)}`, pc5: `Naik 5m ≥ ${a.v}%`, dn5: `Turun 5m ≥ ${a.v}%`, score: `Skor ≥ ${a.v}`, vol5: `Volume 5m ≥ ${fmtU(a.v)}` }[a.type]);

/* ───────── watchlist ───────── */
const isWatched = k => S.watch.some(w => keyOf(w.chain, w.addr) === k);
function toggleWatch(chain, addr, pairAddr, sym, img) {
  const k = keyOf(chain, addr);
  if (isWatched(k)) S.watch = S.watch.filter(w => keyOf(w.chain, w.addr) !== k);
  else { S.watch.push({ chain, addr, pair: pairAddr, sym, img }); addSeed(chain, addr, 'watch'); }
  store.set('watch', S.watch); renderAll(); if (S.token) renderTokenHead();
}

/* ───────── radar render ───────── */
const SK = { sym: r => r.pair.baseToken.symbol.toLowerCase(), price: r => n(r.pair.priceUsd), age: r => -(r.pair.pairCreatedAt || 0), m5: r => n(r.pair.priceChange?.m5), h1: r => n(r.pair.priceChange?.h1), h6: r => n(r.pair.priceChange?.h6), h24: r => n(r.pair.priceChange?.h24), vol: r => n(r.pair.volume?.h24), liq: r => n(r.pair.liquidity?.usd), mc: r => n(r.pair.marketCap || r.pair.fdv), bs: r => r.sc.m.bs1, mom: r => r.sc.mom, risk: r => r.sc.risk, total: r => r.sc.total, sig: r => r.sc.total };
function filtered() {
  const liq = +$('#fLiq').value, ag = +$('#fAge').value, sg = $('#fSig').value;
  return [...S.rows.values()].filter(r => {
    if (S.chain !== 'all' && (S.chain === 'other' ? MAIN.includes(r.chain) : r.chain !== S.chain)) return false;
    if (S.src !== 'all' && !(S.src === 'binance' ? S.alpha.has(r.k) : r.src.has(S.src))) return false;
    if (n(r.pair.liquidity?.usd) < liq) return false;
    if (ag && (r.sc.m.ageH == null || r.sc.m.ageH > ag)) return false;
    if (sg === 'sbuy' && r.sc.sig[1] !== 'sbuy') return false;
    if (sg === 'buy' && !['sbuy', 'buy'].includes(r.sc.sig[1])) return false;
    if (sg === 'safe' && r.sc.risk > 35) return false;
    return true;
  });
}
const sbar = (v, col) => `<span class="sbar"><i><u style="width:${v}%;background:${col}"></u></i>${v}</span>`;
function rowHTML(r, full = true) {
  const p = r.pair, m = r.sc.m, b = p.baseToken, src = r.src;
  const fl = r.prevPrice ? (n(p.priceUsd) > r.prevPrice ? 'flash-up' : n(p.priceUsd) < r.prevPrice ? 'flash-dn' : '') : '';
  const tags = (m.ageH != null && m.ageH < 24 ? '<span class="tag new">BARU</span>' : '') + (src.has('boost') ? '<span class="tag boost">BOOST</span>' : '') + (r.sc.total >= 72 ? '<span class="tag hot">HOT</span>' : '') + (S.alpha.get(r.k)?.spot ? '<span class="tag bn">BINANCE</span>' : S.alpha.get(r.k)?.alpha ? '<span class="tag bn">ALPHA</span>' : '');
  const bsTot = m.b('h1') + m.s('h1'), bw = bsTot ? m.b('h1') / bsTot * 100 : 50;
  const tok = `<td><div class="tok">${avatar(p.info?.imageUrl, b.symbol)}<span><b>${esc(b.symbol)}</b><span class="ch">${esc(p.chainId)}</span>${tags}<span class="sub">${esc(b.name)} · ${age(p.pairCreatedAt)}</span></span></div></td>`;
  const star = `<td><button class="star ${isWatched(r.k) ? 'on' : ''}" data-star="${esc(r.k)}" aria-label="Watchlist">★</button></td>`;
  if (!full) return `<tr class="${fl}" data-go="${esc(p.chainId)}/${esc(p.pairAddress)}">${tok}<td>$${fmtP(p.priceUsd)}</td><td>${pct(p.priceChange?.m5)}</td><td>${pct(p.priceChange?.h1)}</td><td>${pct(p.priceChange?.h24)}</td><td>${fmtU(p.volume?.h24)}</td><td>${fmtU(p.liquidity?.usd)}</td><td>${sbar(r.sc.total, colorFor(r.sc.total))}</td><td><span class="sig ${r.sc.sig[1]}">${r.sc.sig[0]}</span></td>${star}</tr>`;
  return `<tr class="${fl}" data-go="${esc(p.chainId)}/${esc(p.pairAddress)}">${tok}<td>$${fmtP(p.priceUsd)}</td><td>${pct(p.priceChange?.m5)}</td><td>${pct(p.priceChange?.h1)}</td><td class="h6">${pct(p.priceChange?.h6)}</td><td>${pct(p.priceChange?.h24, 0)}</td><td>${fmtU(p.volume?.h24)}</td><td>${fmtU(p.liquidity?.usd)}</td><td class="h6">${fmtU(p.marketCap || p.fdv)}</td><td><span class="bsr"><u style="width:${bw}%"></u></span>${m.bs1.toFixed(2)}</td><td>${sbar(r.sc.mom, colorFor(r.sc.mom))}</td><td>${sbar(r.sc.risk, riskColor(r.sc.risk))}</td><td><b>${r.sc.total}</b></td><td><span class="sig ${r.sc.sig[1]}">${r.sc.sig[0]}</span></td>${star}</tr>`;
}
function renderRadar() {
  const list = filtered(); const f = SK[S.sort.k];
  list.sort((a, b) => { const x = f(a), y = f(b); return (x > y ? 1 : x < y ? -1 : 0) * S.sort.d; });
  $('#radarB').innerHTML = list.length ? list.slice(0, 200).map(r => rowHTML(r)).join('') : `<tr><td colspan="15" class="empty">${S.rows.size ? 'Tidak ada token yang cocok dengan filter.' : 'Memindai pasar…'}</td></tr>`;
  document.querySelectorAll('#radarT th').forEach(th => { th.classList.toggle('s', th.dataset.k === S.sort.k); th.classList.toggle('asc', th.dataset.k === S.sort.k && S.sort.d > 0); });
  // KPIs
  const all = [...S.rows.values()].filter(r => n(r.pair.liquidity?.usd) >= 10000);
  const vol = all.reduce((s, r) => s + n(r.pair.volume?.h24), 0);
  const bsum = all.reduce((s, r) => s + r.sc.m.b('h1'), 0), ssum = all.reduce((s, r) => s + r.sc.m.s('h1'), 0);
  const g = all.filter(r => n(r.pair.liquidity?.usd) > 30000).sort((a, b) => n(b.pair.priceChange?.h1) - n(a.pair.priceChange?.h1))[0];
  const nw = all.filter(r => r.sc.m.ageH != null && r.sc.m.ageH < 24).length;
  const sb = all.filter(r => r.sc.sig[1] === 'sbuy').length, av = all.filter(r => r.sc.risk >= 80).length;
  const k = [
    ['Token dipantau', S.rows.size, `${S.seeds.size} kandidat · ${API.stats.calls} panggilan API`],
    ['Volume 24j (radar)', fmtU(vol), `likuiditas ≥ $10K`],
    ['Tekanan beli 1j', bsum + ssum ? (bsum / (bsum + ssum) * 100).toFixed(1) + '%' : '—', `${fmtN(bsum)} beli · ${fmtN(ssum)} jual`],
    ['Top gainer 1j', g ? esc(g.pair.baseToken.symbol) : '—', g ? `+${n(g.pair.priceChange?.h1).toFixed(1)}% · ${fmtU(g.pair.liquidity?.usd)} liq` : ''],
    ['Strong Buy', sb, `${av} token di zona bahaya`],
    ['Pair baru < 24j', nw, 'dari seluruh chain']
  ];
  $('#kpis').innerHTML = k.map(([l, v, s]) => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s}</div></div>`).join('');
  $('#feedMini').innerHTML = feedHTML(S.feed.slice(0, 40));
  $('#feedInfo').textContent = `${S.feed.length} sinyal`;
}
function renderHeat() {
  const tf = S.heatTf;
  const list = [...S.rows.values()].filter(r => n(r.pair.liquidity?.usd) >= 10000).sort((a, b) => n(b.pair.volume?.h24) - n(a.pair.volume?.h24)).slice(0, 60);
  const max = Math.sqrt(n(list[0]?.pair.volume?.h24) || 1);
  $('#heat').innerHTML = list.length ? list.map(r => {
    const c = n(r.pair.priceChange?.[tf]), a = Math.min(1, Math.abs(c) / (tf === 'h24' ? 60 : tf === 'h6' ? 30 : tf === 'h1' ? 15 : 6));
    const bg = c >= 0 ? `rgba(31,199,126,${.18 + a * .72})` : `rgba(240,71,92,${.18 + a * .72})`;
    const w = 90 + 260 * Math.sqrt(n(r.pair.volume?.h24)) / max;
    return `<button class="cell" style="flex:${w} 1 ${w}px;background:${bg};min-height:${60 + w / 4}px" data-go="${esc(r.chain)}/${esc(r.pair.pairAddress)}"><b>${esc(r.pair.baseToken.symbol)}</b><span>${c > 0 ? '+' : ''}${c.toFixed(1)}% · ${fmtU(r.pair.volume?.h24)}</span></button>`;
  }).join('') : '<div class="empty">Memuat…</div>';
}
function renderSignals() {
  const l = S.sigF === 'all' ? S.feed : S.feed.filter(e => e.type === S.sigF);
  $('#feedFull').innerHTML = feedHTML(l); $('#sigCount').textContent = S.feed.length;
}
function renderWatch() {
  $('#watchCount').textContent = S.watch.length;
  $('#watchB').innerHTML = S.watch.length ? S.watch.map(w => { const r = S.rows.get(keyOf(w.chain, w.addr)); return r ? rowHTML(r, false) : `<tr data-go="${esc(w.chain)}/${esc(w.pair)}"><td><div class="tok">${avatar(w.img, w.sym)}<b>${esc(w.sym)}</b></div></td><td colspan="8" class="mute">Memuat data…</td><td><button class="star on" data-star="${esc(keyOf(w.chain, w.addr))}">★</button></td></tr>`; }).join('')
    : '<tr><td colspan="10" class="empty">Belum ada token. Klik ★ pada baris radar atau halaman token.</td></tr>';
}
function renderAlerts() {
  $('#alertCount').textContent = S.alerts.filter(a => !a.fired).length;
  const opts = new Map(); S.watch.forEach(w => opts.set(keyOf(w.chain, w.addr), w.sym + ' · ' + w.chain));
  [...S.rows.values()].sort((a, b) => b.sc.total - a.sc.total).slice(0, 60).forEach(r => opts.has(r.k) || opts.set(r.k, r.pair.baseToken.symbol + ' · ' + r.chain));
  if (S.token && !S.token.cex) opts.set(S.token.k, S.token.sym + ' · ' + S.token.chain);
  const cur = $('#aTok').value; $('#aTok').innerHTML = [...opts].map(([k, l]) => `<option value="${esc(k)}">${esc(l)}</option>`).join(''); if (cur) $('#aTok').value = cur;
  $('#alertB').innerHTML = S.alerts.length ? S.alerts.map((a, i) => `<tr><td style="font-family:var(--sans)"><b>${esc(a.sym)}</b> <span class="ch">${esc(a.k.split(':')[0])}</span></td><td>${alertTxt(a)}</td><td>${a.fired ? `<span class="up">Terpicu ${new Date(a.fired).toLocaleTimeString()}</span>` : '<span class="mute">Aktif</span>'}</td><td>${a.fired ? `<button class="btn" data-rearm="${i}">Aktifkan lagi</button> ` : ''}<button class="btn" data-del="${i}">Hapus</button></td></tr>`).join('') : '<tr><td colspan="4" class="empty">Belum ada alert.</td></tr>';
}
function renderAll() {
  const v = curView();
  if (v === 'radar') renderRadar(); if (v === 'heatmap') renderHeat(); if (v === 'signals') renderSignals(); if (v === 'watch') renderWatch(); if (v === 'alerts') { renderAlerts(); renderTG(); } if (v === 'smart') renderSmart(); if (v === 'binance') renderBn(); if (v === 'macro') openMacro();
  $('#sigCount').textContent = S.feed.length; $('#watchCount').textContent = S.watch.length; $('#alertCount').textContent = S.alerts.filter(a => !a.fired).length;
}
function setLive(ok) { $('#dot').classList.toggle('off', !ok); $('#liveTxt').textContent = ok ? 'Live · ' + new Date().toLocaleTimeString() : 'Koneksi terganggu, mencoba lagi…'; }

/* ───────── token deep-dive ───────── */
const T = {}; // chart handles
async function openToken(chain, pairAddr) {
  clearInterval(S.pairTimer); clearInterval(S.candleTimer); clearInterval(S.bookTimer); clearInterval(S.futTimer); clearInterval(S.mxTimer); try { S.cexWs?.close(); } catch { }
  if (ROUTE2M[chain]) return openCex(chain, pairAddr);
  S.token = { chain, pairAddr, tf: store.get('tf', '15m'), ind: store.get('ind', { ema: true, bb: false, vwap: true, st: true, mc: true }), trades: new Map(), sec: undefined };
  $('#tokenTab').hidden = false; $('#tokenTab').href = `#token/${chain}/${pairAddr}`;
  $('#tokenRoot').innerHTML = `<div class="panel"><div class="skel" style="width:40%;height:28px"></div><br><div class="skel"></div><br><div class="skel" style="height:300px"></div></div>`;
  let p; try { p = await API.pair(chain, pairAddr); } catch (e) { }
  if (!p) { $('#tokenRoot').innerHTML = '<div class="panel empty">Pair tidak ditemukan. Coba cari ulang token.</div>'; return; }
  Object.assign(S.token, { p, k: keyOf(chain, p.baseToken.address), sym: p.baseToken.symbol, addr: p.baseToken.address });
  document.title = `${p.baseToken.symbol} $${fmtP(p.priceUsd)} — MemeScope`;
  tokenLayout(); renderTokenHead(); renderTokenPanels(); buildChart();
  loadCandles(true); loadTrades();
  API.security(chain, p.baseToken.address).then(s => { S.token.sec = s; renderTokenPanels(); }).catch(() => { S.token.sec = null; S.token.secErr = true; renderSecurity(); });
  S.pairTimer = setInterval(refreshToken, 8000);
  S.candleTimer = setInterval(() => loadCandles(false), 30000);
}
async function refreshToken() {
  const t = S.token; if (!t || t.cex || curView() !== 'token') return;
  try { const p = await API.pair(t.chain, t.pairAddr); if (p) { t.prevPrice = n(t.p.priceUsd); t.p = p; liveCandle(n(p.priceUsd)); renderTokenHead(); renderTokenPanels(); setLive(true); } } catch { setLive(false); }
  if ((t.tick = (t.tick || 0) + 1) % 2 === 0) loadTrades();
}
function tokenLayout() {
  const tfs = ['1m', '5m', '15m', '1h', '4h', '1d'], inds = [['ema', 'EMA 9/21/50'], ['bb', 'Bollinger'], ['vwap', 'VWAP'], ['st', 'Supertrend'], ['mc', 'Proyeksi MC']];
  $('#tokenRoot').innerHTML = `
  <div class="thead" id="tHead"></div>
  <div class="tgrid">
    <div class="col">
      <div class="panel" style="padding-bottom:8px">
        <div class="ph"><div class="tfs" id="tfBtns">${tfs.map(x => `<button data-tf="${x}" class="${x === S.token.tf ? 'on' : ''}">${x}</button>`).join('')}</div>
        <div class="tfs" id="indBtns">${inds.map(([k, l]) => `<button class="ind ${S.token.ind[k] ? 'on' : ''}" data-ind="${k}">${l}</button>`).join('')}</div></div>
        <div class="legend" id="legend">Memuat candle…</div>
        <div id="chart"></div><div class="legend">RSI 14</div><div id="rsiC"></div><div class="legend">MACD 12·26·9</div><div id="macdC"></div>
      </div>
      <div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr));margin:0">
        <div class="panel"><div class="ph"><h2>Ringkasan teknikal</h2><span id="techLbl"></span></div><div id="techBox" class="mute">Menunggu candle…</div></div>
        <div class="panel"><div class="ph"><h2>Order flow</h2><small class="mute">transaksi beli vs jual</small></div><div id="flowBox"></div></div>
      </div>
      <div class="panel"><div class="ph"><h2>Transaksi langsung</h2><small class="mute" id="trInfo"></small></div><div class="trades" id="tradesBox"><div class="skel"></div></div></div>
      <div class="panel"><div class="ph"><h2>Analisis wallet &amp; smart money</h2><small class="mute" id="wInfo"></small></div><div id="walletBox"><div class="skel"></div></div></div>
    </div>
    <div class="col">
      <div class="panel"><div class="ph"><h2>Skor MemeScope</h2><small class="mute" id="scoreSrc"></small></div><div id="scoreBox"></div></div>
      <div class="panel"><div class="ph"><h2>Beli di mana?</h2></div><div id="buyBox" class="buy"></div></div>
      <div class="panel"><div class="ph"><h2>Pasar &amp; likuiditas</h2></div><div id="mktBox"></div></div>
      <div class="panel"><div class="ph"><h2>Keamanan kontrak</h2><small class="mute" id="secSrc"></small></div><div id="secBox"><div class="skel"></div></div></div>
      <div class="panel"><div class="ph"><h2>Statistik &amp; proyeksi Monte Carlo</h2></div><div id="statBox" class="mute">Menunggu candle…</div></div>
      <div class="panel"><div class="ph"><h2>Support, resistance &amp; Fibonacci</h2></div><div id="lvlBox" class="mute">Menunggu candle…</div></div>
    </div>
  </div>`;
}
function renderTokenHead() {
  if (S.token.cex) return renderCexHead();
  const t = S.token, p = t.p, b = p.baseToken, links = [];
  links.push(`<a href="${esc(p.url)}" target="_blank" rel="noopener">DexScreener</a>`);
  (p.info?.websites || []).slice(0, 1).forEach(w => links.push(`<a href="${esc(w.url)}" target="_blank" rel="noopener">Website</a>`));
  (p.info?.socials || []).slice(0, 3).forEach(s => links.push(`<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.type)}</a>`));
  if (EXPL[t.chain]) links.push(`<a href="${EXPL[t.chain]}/${t.chain === 'solana' ? 'token' : 'token'}/${esc(b.address)}" target="_blank" rel="noopener">Explorer</a>`);
  const pc = p.priceChange || {};
  const cls = t.prevPrice ? (n(p.priceUsd) > t.prevPrice ? 'up' : n(p.priceUsd) < t.prevPrice ? 'dn' : '') : '';
  $('#tHead').innerHTML = `<div class="tid">${avatar(p.info?.imageUrl, b.symbol)}<div><h1>${esc(b.symbol)} <span class="mute" style="font-size:.55em;font-weight:500">${esc(b.name)} / ${esc(p.quoteToken.symbol)}</span> <button class="star ${isWatched(t.k) ? 'on' : ''}" id="tStar" aria-label="Watchlist" style="font-size:22px">★</button></h1>
    <div class="meta"><span class="ch">${esc(p.chainId)}</span><span>${esc(p.dexId)}</span><span>umur ${age(p.pairCreatedAt)}</span><button class="addr" id="copyAddr" title="Salin alamat token">${short(b.address)} ⧉</button>${links.join(' · ')}</div></div></div>
    <div class="price"><div class="p ${cls}">$${fmtP(p.priceUsd)}</div><div class="chg"><span>5m ${pct(pc.m5)}</span><span>1j ${pct(pc.h1)}</span><span>6j ${pct(pc.h6)}</span><span>24j ${pct(pc.h24)}</span></div></div>`;
  document.title = `${b.symbol} $${fmtP(p.priceUsd)} — MemeScope`;
}
function gauge(v, lbl, cls) {
  const a = Math.PI * (1 - v / 100), x = 75 + 60 * Math.cos(a), y = 82 - 60 * Math.sin(a);
  return `<svg viewBox="0 0 150 96"><path d="M15 82A60 60 0 0 1 135 82" fill="none" stroke="#262b34" stroke-width="12" stroke-linecap="round"/><path d="M15 82A60 60 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}" fill="none" stroke="${colorFor(v)}" stroke-width="12" stroke-linecap="round"/><text x="75" y="72" text-anchor="middle" fill="currentColor" font-family="JetBrains Mono" font-size="28" font-weight="600">${v}</text><text x="75" y="92" text-anchor="middle" fill="#8b93a1" font-size="11">/ 100</text></svg><div style="text-align:center;margin-top:4px"><span class="sig ${cls}">${lbl}</span></div>`;
}
function renderTokenPanels() {
  const t = S.token; if (!t) return; if (t.cex) return renderCexPanels(); const p = t.p;
  const r = upsertToken(); const sc = r.sc, m = sc.m;
  $('#scoreSrc').textContent = (t.sec ? 'pasar + keamanan' : 'pasar') + (t.tech ? ' + teknikal' : '');
  const br = [['Momentum', sc.mom, colorFor(sc.mom)], ['Likuiditas', sc.liq, colorFor(sc.liq)], ['Hype', sc.hype, colorFor(sc.hype)], ['Keamanan', 100 - sc.risk, colorFor(100 - sc.risk)]];
  if (sc.tech != null) br.push(['Teknikal', sc.tech, colorFor(sc.tech)]);
  $('#scoreBox').innerHTML = `<div class="gauge"><div>${gauge(sc.total, sc.sig[0], sc.sig[1])}</div><div class="brk">${br.map(([l, v, c]) => `<div><span>${l}</span><i><u style="width:${v}%;background:${c}"></u></i><b>${v}</b></div>`).join('')}</div></div>
    <ul class="why">${sc.why.map(([c, w]) => `<li class="${c}">${esc(w)}</li>`).join('') || '<li class="mid">Tidak ada catatan khusus.</li>'}</ul>`;
  const kv = [['Market cap', fmtU(p.marketCap)], ['FDV', fmtU(p.fdv)], ['Likuiditas', fmtU(m.liq)], ['Volume 24j', fmtU(p.volume?.h24)], ['Volume 1j', fmtU(p.volume?.h1)], ['Volume 5m', fmtU(p.volume?.m5)], ['Turnover 24j', m.turnover.toFixed(2) + '× liq'], ['Liq / MC', (m.liqMc * 100).toFixed(1) + '%'], ['Transaksi 24j', fmtN(m.tx24)], ['Akselerasi vol 5m', m.accel5.toFixed(2) + '×'], ['Harga native', fmtP(p.priceNative) + ' ' + esc(p.quoteToken.symbol)], ['Boost aktif', n(p.boosts?.active) || '0']];
  const amt = +($('#slipIn')?.value || 1000);
  $('#mktBox').innerHTML = `<dl class="kv">${kv.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
    <div class="calc"><span class="mute">Simulasi slippage beli</span><input id="slipIn" type="number" min="1" value="${amt}" aria-label="Jumlah USD"><span class="num" id="slipOut"></span></div>
    <div class="note">Estimasi dampak harga model AMM x·y=k dari likuiditas pool: $1K → ${m.impact(1000).toFixed(2)}% · $10K → ${m.impact(10000).toFixed(2)}% · $50K → ${m.impact(50000).toFixed(1)}%</div>`;
  slip(); renderBuy();
  const tf = [['5m', 'm5'], ['1j', 'h1'], ['6j', 'h6'], ['24j', 'h24']];
  const tr = [...t.trades.values()]; const bv = tr.filter(x => x.kind === 'buy').reduce((s, x) => s + n(x.volume_in_usd), 0), sv = tr.filter(x => x.kind === 'sell').reduce((s, x) => s + n(x.volume_in_usd), 0);
  const wal = {}; tr.forEach(x => { wal[x.tx_from_address] = (wal[x.tx_from_address] || 0) + n(x.volume_in_usd); });
  const wv = Object.values(wal).sort((a, b) => b - a), tot = bv + sv;
  $('#flowBox').innerHTML = `<div class="flow">${tf.map(([l, k]) => { const b = m.b(k), s = m.s(k), w = b + s ? b / (b + s) * 100 : 50; return `<div><span>${l}</span><i><u style="width:${w}%">${w.toFixed(0)}%</u></i><span>${fmtN(b)} / ${fmtN(s)}</span></div>`; }).join('')}</div>
    ${tr.length ? `<dl class="kv" style="margin-top:12px"><div><dt>Net flow (${tr.length} trade terakhir)</dt><dd class="${bv >= sv ? 'up' : 'dn'}">${fmtU(bv - sv)}</dd></div><div><dt>Volume beli / jual</dt><dd>${fmtU(bv)} / ${fmtU(sv)}</dd></div><div><dt>Wallet unik</dt><dd>${Object.keys(wal).length}</dd></div><div><dt>Top 5 wallet</dt><dd>${tot ? (wv.slice(0, 5).reduce((a, b) => a + b, 0) / tot * 100).toFixed(1) : 0}% volume</dd></div></dl>` : ''}`;
  renderSecurity();
}
function slip() { const r = S.token && S.rows.get(S.token.k); const o = $('#slipOut'); if (!r || !o) return; const v = +$('#slipIn').value || 0; o.innerHTML = `≈ <b class="${r.sc.m.impact(v) > 5 ? 'dn' : 'up'}">${r.sc.m.impact(v).toFixed(2)}%</b>`; }
function upsertToken() {
  const t = S.token; const k = t.k;
  if (!S.seeds.has(k)) addSeed(t.chain, t.addr, 'view');
  return upsert(k, t.p, t.sec || undefined, t.techR || undefined);
}
function renderSecurity() {
  const t = S.token, s = t.sec, box = $('#secBox'); if (!box) return;
  if (s === undefined) return;
  if (!s) { $('#secSrc').textContent = ''; box.innerHTML = t.secErr ? `<p class="mute">Layanan pemeriksa keamanan (${t.chain === 'solana' ? 'RugCheck' : 'Honeypot.is'}) belum punya data untuk token ini atau sedang sibuk. Cek kontrak manual di explorer sebelum membeli.</p>` : `<p class="mute">Pemeriksaan otomatis tersedia untuk Solana (RugCheck) dan Ethereum/BSC/Base/Arbitrum (Honeypot.is). Untuk chain ini, cek kontrak manual di explorer.</p>`; return; }
  $('#secSrc').textContent = 'sumber: ' + s.src;
  const ck = (ok, l, v) => `<div><dt>${l}</dt><dd class="${ok == null ? '' : ok ? 'up' : 'dn'}">${v}</dd></div>`;
  let kv;
  if (s.src === 'RugCheck') kv = [ck(!s.mintAuth, 'Mint authority', s.mintAuth ? 'AKTIF ✗' : 'Dicabut ✓'), ck(!s.freezeAuth, 'Freeze authority', s.freezeAuth ? 'AKTIF ✗' : 'Dicabut ✓'), ck(s.top10 < 30, 'Top 10 holder', s.top10.toFixed(1) + '%'), ck(s.lpLocked > 80 || /pump/i.test(s.launchpad), 'LP terkunci/burn', s.lpLocked.toFixed(0) + '%'), ck(s.insiders === 0, 'Insider di top holder', s.insiders), ck(null, 'Total holder', fmtN(s.holders)), ck(!s.mutable, 'Metadata', s.mutable ? 'Bisa diubah' : 'Immutable'), ck(s.score <= 20, 'Skor risiko RugCheck', (s.score ?? '—') + ' / 100'), ck(null, 'Launchpad', esc(s.launchpad || '—')), ck(!s.transferFee, 'Transfer fee', s.transferFee + '%')];
  else kv = [ck(!s.honeypot, 'Honeypot', s.honeypot ? 'YA ✗' : 'Tidak ✓'), ck(n(s.buyTax) < 5, 'Buy tax', n(s.buyTax).toFixed(1) + '%'), ck(n(s.sellTax) < 5, 'Sell tax', n(s.sellTax).toFixed(1) + '%'), ck(s.openSource, 'Kode terverifikasi', s.openSource ? 'Ya ✓' : 'Tidak ✗'), ck(!s.proxy, 'Proxy contract', s.proxy ? 'Ya' : 'Tidak'), ck(null, 'Total holder', fmtN(s.holders)), ck(s.riskLevel <= 1, 'Level risiko', esc(s.risk || '—'))];
  const top = (s.top || []).slice(0, 8);
  box.innerHTML = `<dl class="kv">${kv.join('')}</dl>
    ${top.length ? `<h3 style="margin-top:12px">Distribusi top holder</h3><div class="flow">${top.map((h, i) => `<div><span>#${i + 1}</span><i style="background:var(--panel2)"><u style="width:${Math.min(100, h.pct * 3)}%;background:${h.insider ? 'var(--dn)' : 'var(--blue)'}"></u></i><span>${h.pct.toFixed(2)}%${h.insider ? ' insider' : ''}</span></div>`).join('')}</div>` : ''}
    ${s.risks.length ? `<div class="risks">${s.risks.slice(0, 8).map(r => `<div class="${esc(r.level)}"><b>${esc(r.name)}</b>${r.desc ? ' — ' + esc(r.desc) : ''}</div>`).join('')}</div>` : '<div class="risks"><div>Tidak ada flag risiko dari ' + s.src + '.</div></div>'}`;
}

/* chart */
const pf = { type: 'custom', formatter: fmtP, minMove: 1e-12 };
function mkChart(el, opts = {}) {
  return LightweightCharts.createChart(el, Object.assign({ autoSize: true, layout: { background: { color: 'transparent' }, textColor: '#8b93a1', fontFamily: 'JetBrains Mono', fontSize: 11 }, grid: { vertLines: { color: '#1b1f26' }, horzLines: { color: '#1b1f26' } }, rightPriceScale: { borderColor: '#262b34', minimumWidth: 90 }, timeScale: { borderColor: '#262b34', timeVisible: true, secondsVisible: false }, crosshair: { mode: 0 } }, opts));
}
function buildChart() {
  if (!window.LightweightCharts) { $('#legend').textContent = 'Library chart gagal dimuat.'; return; }
  const c = mkChart($('#chart')); T.c = c;
  T.candle = c.addCandlestickSeries({ upColor: '#1fc77e', downColor: '#f0475c', borderVisible: false, wickUpColor: '#1fc77e', wickDownColor: '#f0475c', priceFormat: pf });
  T.vol = c.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
  c.priceScale('vol').applyOptions({ scaleMargins: { top: .82, bottom: 0 } });
  const line = (color, w = 1, st = 0) => c.addLineSeries({ color, lineWidth: w, lineStyle: st, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: pf });
  T.l = { e9: line('#ffb020'), e21: line('#4c8dff'), e50: line('#c86bff'), bbu: line('#8b93a166', 1, 2), bbm: line('#8b93a144', 1, 2), bbl: line('#8b93a166', 1, 2), vw: line('#ff5a36', 1, 1), st: line('#1fc77e', 2), p10: line('#f0475caa', 1, 2), p50: line('#e8ebf0aa', 1, 2), p90: line('#1fc77eaa', 1, 2) };
  const r = mkChart($('#rsiC'), { timeScale: { visible: false } }); T.r = r;
  T.rsi = r.addLineSeries({ color: '#c86bff', lineWidth: 1, priceLineVisible: false });
  [70, 30].forEach(v => T.rsi.createPriceLine({ price: v, color: '#8b93a155', lineStyle: 2, lineWidth: 1, axisLabelVisible: false }));
  const m = mkChart($('#macdC')); T.m = m;
  T.mh = m.addHistogramSeries({ priceLineVisible: false, priceFormat: pf }); T.ml = m.addLineSeries({ color: '#4c8dff', lineWidth: 1, priceLineVisible: false, priceFormat: pf }); T.ms = m.addLineSeries({ color: '#ffb020', lineWidth: 1, priceLineVisible: false, priceFormat: pf });
  let syncing = false;
  [c, r, m].forEach(a => a.timeScale().subscribeVisibleLogicalRangeChange(rg => { if (syncing || !rg) return; syncing = true;[c, r, m].forEach(b => b !== a && b.timeScale().setVisibleLogicalRange(rg)); syncing = false; }));
  c.subscribeCrosshairMove(prm => {
    const d = prm.seriesData?.get(T.candle); const v = prm.seriesData?.get(T.vol);
    if (d) $('#legend').innerHTML = `O <b>${fmtP(d.open)}</b> H <b>${fmtP(d.high)}</b> L <b>${fmtP(d.low)}</b> C <b>${fmtP(d.close)}</b> ${pct((d.close / d.open - 1) * 100, 2)} · Vol ${fmtU(v?.value)}`;
  });
}
async function loadCandles(fit) {
  const t = S.token; if (!t || !T.c) return; const tf = t.tf;
  let k; try { k = t.cex ? await KL[t.m](t, tf) : await API.ohlcv(t.chain, t.pairAddr, tf); } catch (e) { $('#legend').textContent = 'Candle tidak tersedia untuk pair ini (' + e.message.split(' ')[0] + ').'; return; }
  if (t !== S.token || tf !== t.tf) return;
  t.kl = k; drawCandles(fit);
}
function drawCandles(fit) {
  const t = S.token, k = t.kl; if (!k?.length) { $('#legend').textContent = 'Belum ada data candle.'; return; }
  const ts = x => x.t, wd = (arr, f = v => v) => arr.map((v, i) => v == null ? { time: k[i].t } : { time: k[i].t, value: f(v) });
  T.candle.setData(k.map(x => ({ time: x.t, open: x.o, high: x.h, low: x.l, close: x.c })));
  T.vol.setData(k.map(x => ({ time: x.t, value: x.v, color: x.c >= x.o ? '#1fc77e55' : '#f0475c55' })));
  const tech = AN.technical(k); t.tech = tech;
  const I = t.ind, L = T.l, E = [];
  const set = (s, on, data) => s.setData(on && data ? data : E);
  set(L.e9, I.ema, tech && wd(tech.series.e9)); set(L.e21, I.ema, tech && wd(tech.series.e21)); set(L.e50, I.ema, tech && wd(tech.series.e50));
  set(L.bbu, I.bb, tech && wd(tech.series.bb.up)); set(L.bbm, I.bb, tech && wd(tech.series.bb.mid)); set(L.bbl, I.bb, tech && wd(tech.series.bb.lo));
  set(L.vw, I.vwap, tech && wd(tech.series.vw));
  set(L.st, I.st, tech && tech.series.su.map((s, i) => s ? { time: k[i].t, value: s.v, color: s.dir > 0 ? '#1fc77e' : '#f0475c' } : { time: k[i].t }));
  // Monte Carlo projection drawn into the future
  const mc = TA.monteCarlo(k.slice(-150), 20, 800); t.mc = mc;
  const step = k.length > 1 ? k.at(-1).t - k.at(-2).t : 60;
  ['p10', 'p50', 'p90'].forEach(q => set(L[q], I.mc && mc, mc && [{ time: k.at(-1).t, value: k.at(-1).c }, ...mc.paths[q].map((v, i) => ({ time: k.at(-1).t + step * (i + 1), value: v }))]));
  if (tech) {
    T.rsi.setData(wd(tech.series.r));
    T.ml.setData(wd(tech.series.md.macd)); T.ms.setData(wd(tech.series.md.signal));
    T.mh.setData(tech.series.md.hist.map((v, i) => v == null ? { time: k[i].t } : { time: k[i].t, value: v, color: v >= 0 ? '#1fc77e88' : '#f0475c88' }));
  }
  if (fit) { [T.c, T.r, T.m].forEach(c => c.timeScale().fitContent()); }
  const l = k.at(-1); $('#legend').innerHTML = `${k.length} candle ${t.tf} · O <b>${fmtP(l.o)}</b> H <b>${fmtP(l.h)}</b> L <b>${fmtP(l.l)}</b> C <b>${fmtP(l.c)}</b>`;
  t.techR = tech ? { rating: tech.rating, label: tech.label, buy: tech.buy, sell: tech.sell, neutral: tech.neutral } : null;
  renderTech(); renderStats(); renderTokenPanels();
}
function liveCandle(price) {
  const t = S.token; if (!t?.kl?.length || !T.candle || !price) return; let l = t.kl.at(-1);
  const step = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 }[t.tf];
  if (t.cex && Date.now() / 1000 >= l.t + step) { l = { t: l.t + step, o: l.c, h: l.c, l: l.c, c: l.c, v: 0 }; t.kl.push(l); }
  l.c = price; l.h = Math.max(l.h, price); l.l = Math.min(l.l, price);
  T.candle.update({ time: l.t, open: l.o, high: l.h, low: l.l, close: l.c });
}
function renderTech() {
  const t = S.token, tech = t.tech; if (!tech) { $('#techBox').innerHTML = 'Data candle kurang (butuh ≥ 30 bar).'; return; }
  $('#techLbl').innerHTML = `<span class="sig ${tech.rating >= 75 ? 'sbuy' : tech.rating >= 58 ? 'buy' : tech.rating > 42 ? 'neutral' : tech.rating > 25 ? 'caution' : 'avoid'}">${tech.label}</span>`;
  const vv = v => v > 0 ? '<span class="vt b">Beli</span>' : v < 0 ? '<span class="vt s">Jual</span>' : '<span class="vt n">Netral</span>';
  const fv = (r) => r.val == null ? '' : ['RSI 14', 'Stochastic %K', 'Bollinger %B', 'MFI 14', 'ADX / DMI'].includes(r.name) ? r.val.toFixed(1) : fmtP(r.val);
  $('#techBox').innerHTML = `<div class="flow" style="margin-bottom:10px"><div><span>Vote</span><i style="background:var(--panel2)"><u style="width:${tech.buy / tech.rows.length * 100}%"></u><u style="width:${tech.neutral / tech.rows.length * 100}%;background:#3a414d"></u><u style="width:${tech.sell / tech.rows.length * 100}%;background:var(--dn)"></u></i><span>${tech.buy}·${tech.neutral}·${tech.sell}</span></div></div>
    <table class="tech"><tbody>${tech.rows.map(r => `<tr title="${esc(r.note)}"><td>${r.name}<br><small class="mute">${esc(r.note)}</small></td><td>${fv(r)}</td><td>${vv(r.v)}</td></tr>`).join('')}</tbody></table>`;
}
function renderStats() {
  const t = S.token, k = t.kl; if (!k || k.length < 20) return;
  const vs = TA.volStats(k), mc = t.mc, lv = TA.levels(k.slice(-120)), last = k.at(-1).c, atrP = t.tech?.atr ? t.tech.atr / last * 100 : null;
  const tfMin = { '1m': 1, '5m': 5, '15m': 15, '1h': 60, '4h': 240, '1d': 1440 }[t.tf];
  const kv = [['Volatilitas / bar', (vs.sd * 100).toFixed(2) + '%'], ['ATR 14', atrP ? atrP.toFixed(2) + '%' : '—'], ['Max drawdown', (vs.mdd * 100).toFixed(1) + '%'], ['Sharpe / bar', vs.sharpe.toFixed(3)], ['Sortino / bar', vs.sortino.toFixed(3)], ['Jarak dari high', ((last / lv.hh - 1) * 100).toFixed(1) + '%']];
  let mcH = '';
  if (mc) {
    const W = $('#statBox').clientWidth || 340, H = 120, hist = k.slice(-40).map(x => x.c), all = [...hist, ...mc.paths.p10, ...mc.paths.p90];
    const lo = Math.min(...all), hi = Math.max(...all), N = hist.length + mc.paths.p50.length;
    const X = i => i / (N - 1) * (W - 4) + 2, Y = v => H - 6 - (v - lo) / (hi - lo || 1) * (H - 12);
    const pl = (arr, off) => arr.map((v, i) => `${X(i + off).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    const o = hist.length - 1, band = mc.paths.p90.map((v, i) => `${X(i + o + 1).toFixed(1)},${Y(v).toFixed(1)}`).concat(mc.paths.p10.map((v, i) => `${X(i + o + 1).toFixed(1)},${Y(v).toFixed(1)}`).reverse());
    mcH = `<h3 style="margin-top:14px">Proyeksi ${mc.paths.p50.length} bar ke depan (~${fmtDur(tfMin * mc.paths.p50.length)})</h3>
      <svg class="mc" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polygon points="${X(o).toFixed(1)},${Y(hist[o]).toFixed(1)} ${band.join(' ')}" fill="#4c8dff22"/><polyline points="${pl(hist, 0)}" fill="none" stroke="#e8ebf0" stroke-width="1.5"/><polyline points="${X(o)},${Y(hist[o])} ${pl(mc.paths.p50, o + 1)}" fill="none" stroke="#4c8dff" stroke-dasharray="4 3" stroke-width="1.5"/></svg>
      <dl class="kv"><div><dt>Pesimis (P10)</dt><dd class="dn">$${fmtP(mc.p10)} · ${((mc.p10 / last - 1) * 100).toFixed(1)}%</dd></div><div><dt>Optimis (P90)</dt><dd class="up">$${fmtP(mc.p90)} · +${((mc.p90 / last - 1) * 100).toFixed(1)}%</dd></div><div><dt>Median (P50)</dt><dd>$${fmtP(mc.p50)}</dd></div><div><dt>Peluang naik</dt><dd class="${mc.up >= .5 ? 'up' : 'dn'}">${(mc.up * 100).toFixed(0)}%</dd></div></dl>
      <p class="note">800 simulasi bootstrap dari return historis ${t.tf}. Ini distribusi statistik, bukan ramalan.</p>`;
  }
  $('#statBox').classList.remove('mute');
  $('#statBox').innerHTML = `<dl class="kv">${kv.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>${mcH}`;
  const rows = [...lv.fib.map(f => ({ l: `Fib ${(f.r * 100).toFixed(1)}%`, v: f.v })), { l: 'Resistance terdekat', v: lv.res }, { l: 'Support terdekat', v: lv.sup }, { l: 'Harga sekarang', v: last, cur: 1 }].sort((a, b) => b.v - a.v);
  $('#lvlBox').classList.remove('mute');
  $('#lvlBox').innerHTML = `<div class="lvl">${rows.map(r => `<div class="${r.cur ? 'cur' : ''}"><span>${r.l}</span><b>$${fmtP(r.v)}</b><span class="mute">${r.cur ? '' : ((r.v / last - 1) * 100).toFixed(1) + '%'}</span></div>`).join('')}</div><p class="note">Pivot swing 3-bar & retracement dari high/low ${Math.min(120, k.length)} candle terakhir (${t.tf}).</p>`;
}
const fmtDur = m => m < 60 ? m + ' menit' : m < 1440 ? (m / 60).toFixed(m % 60 ? 1 : 0) + ' jam' : (m / 1440).toFixed(1) + ' hari';
async function loadTrades() {
  const t = S.token; if (!t || t.cex) return; let tr;
  try { tr = await API.trades(t.chain, t.pairAddr); } catch { return; }
  if (t !== S.token) return;
  const fresh = new Set(); tr.forEach(x => { const id = x.tx_hash + x.kind + x.volume_in_usd; if (!t.trades.has(id)) { fresh.add(id); t.trades.set(id, x); } });
  if (t.trades.size > 400) t.trades = new Map([...t.trades].sort((a, b) => new Date(b[1].block_timestamp) - new Date(a[1].block_timestamp)).slice(0, 300));
  const whale = Math.max(1000, n(t.p.liquidity?.usd) * 0.01);
  const list = [...t.trades.entries()].sort((a, b) => new Date(b[1].block_timestamp) - new Date(a[1].block_timestamp)).slice(0, 120);
  const ex = EXPL[t.chain];
  const first = !t.tradesLoaded; t.tradesLoaded = true;
  $('#trInfo').textContent = `${t.trades.size} trade · paus ≥ ${fmtU(whale)}`;
  $('#tradesBox').innerHTML = list.length ? `<table><thead><tr><th>Waktu</th><th>Tipe</th><th>USD</th><th>Harga</th><th>Wallet</th></tr></thead><tbody>${list.map(([id, x]) => {
    const pr = x.kind === 'buy' ? x.price_to_in_usd : x.price_from_in_usd;
    return `<tr class="${!first && fresh.has(id) ? 'new' : ''} ${n(x.volume_in_usd) >= whale ? 'whale' : ''}"><td>${ago(new Date(x.block_timestamp))}</td><td class="${x.kind === 'buy' ? 'up' : 'dn'}">${x.kind === 'buy' ? 'Beli' : 'Jual'}</td><td>${fmtU(x.volume_in_usd)}</td><td>$${fmtP(pr)}</td><td>${ex ? `<a href="${ex}/${t.chain === 'solana' ? 'account' : 'address'}/${esc(x.tx_from_address)}" target="_blank" rel="noopener">${short(x.tx_from_address)}</a>` : short(x.tx_from_address)}</td></tr>`;
  }).join('')}</tbody></table>` : '<div class="empty">Belum ada transaksi.</div>';
  renderWallets(processTrades(S.rows.get(t.k), [...t.trades.values()]));
  renderTokenPanels();
}

/* ───────── search ───────── */
let sTimer;
async function doSearch(q) {
  const box = $('#sres'); if (q.length < 2) { box.classList.remove('on'); return; }
  box.innerHTML = '<div class="empty">Mencari…</div>'; box.classList.add('on');
  try {
    const ps = (await API.search(q)).sort((a, b) => n(b.liquidity?.usd) - n(a.liquidity?.usd)).slice(0, 12);
    const qi = q.toLowerCase(), inst = [['btc', /^(btc|bitc)/, '₿ Bitcoin (BTC)', 'Halaman analisis BTC'], ['gold', /^(gold|emas|xau|paxg)/, '🥇 Emas (Gold / XAU)', 'Halaman analisis emas'], ['dxy', /^(dxy|dolar|dollar|indeks dolar)/, '$ Indeks Dolar AS (DXY)', 'Halaman analisis DXY'], ['macro', /^(makro|macro|risk)/, 'Makro: BTC · Emas · DXY', 'Korelasi & rezim pasar']].filter(x => x[1].test(qi));
    const bq = q.toUpperCase(), bn = [...S.bn.rows.values()].filter(r => r.cls !== 'stable' && (r.b.toUpperCase().startsWith(bq) || r.b.toUpperCase().endsWith('/' + bq) || (r.name || '').toUpperCase().includes(bq))).sort((a, b) => (onBinance(b) - onBinance(a)) || n(b.qv) - n(a.qv)).slice(0, 6);
    const al = S.bn.alpha.filter(x => !x.offline && !x.listingCex && (x.symbol.toUpperCase().startsWith(bq) || x.name.toUpperCase().includes(bq))).slice(0, 3);
    box.innerHTML = inst.map(([id, , l, d]) => `<button data-hash="${id}"><span class="av" style="background:#4c8dff22;color:#8fb0ff">${id === 'btc' ? '₿' : id === 'gold' ? 'Au' : id === 'dxy' ? '$' : '◎'}</span><span style="flex:1"><b>${l}</b><br><small class="mute">${d} · live</small></span><span class="num" style="text-align:right">${MX.i[id]?.price ? (id === 'dxy' ? '' : '$') + fmtP(MX.i[id].price) : ''}</span></button>`).join('') + bn.map(r => `<button data-go="${esc(rowRoute(r))}"><span class="av" style="background:#f0b90b22;color:#f0b90b">${esc(r.b.replace(/^USD\//, '').slice(0, 2))}</span><span style="flex:1"><b>${esc(r.b)}</b><span class="tag ${r.m === 'hl' ? 'hl' : r.m === 'fx' ? 'fx' : 'bn'}">${MK[r.m].tag}</span><br><small class="mute">${esc(r.name)}</small></span><span class="num" style="text-align:right">${r.m === 'fx' ? '' : '$'}${fmtP(r.price)}<br><small>${pct(r.ch24, 2)}</small></span></button>`).join('') + al.map(x => `<button data-ca="${esc(BCH[x.chainName] || '')}|${esc(x.contractAddress)}">${avatar(x.iconUrl, x.symbol)}<span style="flex:1"><b>${esc(x.symbol)}</b><span class="tag bn">BINANCE ALPHA</span><span class="ch">${esc(x.chainName)}</span><br><small class="mute">${esc(x.name)}</small></span><span class="num" style="text-align:right">$${fmtP(x.price)}<br><small>${pct(x.percentChange24h, 2)}</small></span></button>`).join('') + (ps.length ? ps.map(p => `<button data-go="${esc(p.chainId)}/${esc(p.pairAddress)}">${avatar(p.info?.imageUrl, p.baseToken.symbol)}<span style="flex:1"><b>${esc(p.baseToken.symbol)}</b> <span class="mute">/${esc(p.quoteToken.symbol)}</span><span class="ch">${esc(p.chainId)}</span><br><small class="mute">${esc(p.baseToken.name)} · ${esc(p.dexId)}</small></span><span class="num" style="text-align:right">$${fmtP(p.priceUsd)}<br><small class="mute">liq ${fmtU(p.liquidity?.usd)} · ${pct(p.priceChange?.h24, 0)}</small></span></button>`).join('') : (bn.length || al.length || inst.length ? '' : '<div class="empty">Tidak ditemukan di Binance maupun DEX. Coba alamat kontrak.</div>'));
  } catch { box.innerHTML = '<div class="empty">Pencarian gagal, coba lagi.</div>'; }
}

/* ───────── methodology ───────── */
const METHOD = [
  ['1 · Penemuan token', '<p>Radar menggabungkan 7 sumber setiap 60 detik: token yang di-boost (top & terbaru) dan profil terbaru dari DexScreener, plus <em>trending pools</em> dan <em>new pools</em> GeckoTerminal untuk Solana, Base, BSC dan Ethereum. Token di watchlist selalu ikut dipantau.</p><p>Data harga, volume, transaksi dan likuiditas diambil ulang setiap 8–60 detik (bisa diatur), memakai pair dengan likuiditas terdalam untuk tiap token.</p>'],
  ['2 · Skor momentum', '<ul><li>Perubahan harga multi-timeframe 5m (18%), 1j (27%), 6j (15%), 24j (10%), dinormalisasi dengan <code>tanh</code> agar pump ekstrem tidak mendominasi.</li><li>Akselerasi volume: <code>vol5m × 12 ÷ vol1j</code> (15%).</li><li>Rasio transaksi beli/jual 1 jam dalam skala log (15%).</li></ul>'],
  ['3 · Skor likuiditas', '<ul><li>Kedalaman pool dalam skala log ($10K≈20, $1M≈60, $10M≈80).</li><li>Rasio likuiditas/market cap — sehat di 5–50%. Di bawah 3% artinya exit akan menghancurkan harga.</li><li>Simulasi slippage AMM <code>x·y=k</code>: dampak = jumlah ÷ (liq/2 + jumlah).</li></ul>'],
  ['4 · Skor hype', '<ul><li>Jumlah transaksi 1 jam (log₂).</li><li>Website & sosial terdaftar.</li><li>Boost DexScreener aktif.</li><li>Volume 1 jam di atas rata-rata 6 jam (+10).</li></ul>'],
  ['5 · Skor risiko', '<p>Mulai dari 10, ditambah untuk setiap bendera: likuiditas tipis, umur pair muda, liq/MC rendah, turnover ekstrem (indikasi wash trading), pump >1000%, tekanan jual dominan, tanpa sosial.</p><p>Di halaman token ditambah data on-chain: mint/freeze authority, konsentrasi top 10 holder, insider, LP terkunci (RugCheck), honeypot, pajak jual, kontrak tidak terverifikasi (Honeypot.is). Risiko ≥ 80 memaksa sinyal “Hindari”.</p>'],
  ['6 · Analisis teknikal (14 indikator)', '<p>Dari candle GeckoTerminal (1m–1d, 300 bar): EMA 9/21/50, persilangan EMA, SMA 20, VWAP, RSI 14, MACD 12·26·9, Stochastic, Bollinger %B, MFI, ADX/DMI, Supertrend 10·3 dan kemiringan OBV. Masing-masing memberi suara Beli/Netral/Jual; hasilnya rating 0–100 seperti gauge teknikal.</p>'],
  ['7 · Order flow & paus', '<p>Rasio beli/jual pada 4 timeframe dari hitungan transaksi, lalu dari ~300 trade terakhir: net flow USD, wallet unik, porsi volume 5 wallet teratas (deteksi bot/manipulasi), dan trade paus ≥ maks($1K, 1% likuiditas) ditandai 🐋.</p>'],
  ['8 · Statistik & Monte Carlo', '<p>Volatilitas log-return per bar, ATR, max drawdown, rasio Sharpe & Sortino per bar. Proyeksi Monte Carlo: 800 jalur bootstrap dari return historis untuk 20 bar ke depan → pita P10–P90, median, dan peluang harga berakhir lebih tinggi.</p>'],
  ['9 · Level harga', '<p>Support & resistance dari pivot swing 3 bar, serta level retracement Fibonacci (23.6–78.6%) dari high/low 120 candle terakhir.</p>'],
  ['10 · Skor akhir & sinyal', '<p><code>Skor = 30% momentum + 20% likuiditas + 15% hype + 25–35% keamanan (+10% teknikal bila tersedia)</code>.</p><ul><li>≥ 72 Strong Buy · ≥ 60 Buy · ≥ 45 Netral · ≥ 33 Waspada · lainnya Hindari.</li></ul><p>Sinyal otomatis memicu saat skor masuk zona Strong Buy, volume 5m melonjak >3×, pair baru <1 jam dengan likuiditas >$15K, gelombang beli >3:1, breakout >8% atau dump >12% antar refresh.</p>'],
  ['11 · Smart money', '<p>Dari ~300 trade terakhir tiap pool, setiap wallet diprofilkan: total beli/jual, harga rata-rata, PnL terealisasi + belum terealisasi, ROI, frekuensi trade. Label: <b>Bot/sniper</b> (≥8 trade dengan jeda rata-rata <20 dtk, atau beli-jual <1 menit), <b>Paus</b> (volume ≥ maks($1K, 1% likuiditas)), <b>Untung ≥2×</b>, <b>Akumulasi</b>, <b>Distribusi</b>.</p><p>Pemindai berputar tiap 25 detik ke token muda (<72 jam) yang sedang pump. Jika harga pool naik ≥1.8× di jendela trade, wallet non-bot yang untung ≥2× dicatat sebagai kemenangan. Wallet dengan ≥2 kemenangan, satu kemenangan ≥5×, atau yang Anda lacak manual menjadi <b>smart money</b>; pembelian mereka dalam 15 menit terakhir memicu sinyal 🧠.</p>'],
  ['12 · Alert Telegram', '<p>Dari web: sinyal & alert dikirim lewat Bot API Telegram selama tab terbuka (token disimpan di browser). Untuk 24 jam: bot Node.js di folder <code>bot/</code> berjalan di GitHub Actions tiap ±5 menit memakai mesin skor yang sama, tanpa server.</p>'],
  ['13 · Binance', '<p><b>Tab Binance</b>: semua pair USDT di Binance Spot (±400 aset kripto, dikelompokkan memakai tag resmi Binance: Meme, AI, Layer 1/2, DeFi, dll; stablecoin & saham token dipisah) plus seluruh token Binance Alpha. Skor dihitung bergiliran, koin yang sedang tampil didahulukan. Harga lewat WebSocket Binance (per detik); tiap 60 detik candle 1 jam dihitung ulang: perubahan 1j/4j, volume relatif (laju jam ini ÷ rata-rata 24 jam), porsi beli taker 3 jam, RSI, EMA20/50, rating 14 indikator. <code>Skor = 35% momentum + 20% volume + 30% teknikal + 15% tren</code>.</p><p>Halaman koin Binance: order book ±1%/±2% (imbalance, spread, tembok beli/jual), transaksi live + order besar + CVD, data futures (funding, open interest, long/short top trader) jika tersedia di wilayah Anda.</p><p><b>Label di radar DEX</b>: BINANCE = sudah listing di Binance Spot; ALPHA = bisa dibeli lewat Binance Alpha. Dicocokkan lewat alamat kontrak resmi dari Binance, bukan nama.</p>'],
  ['14 · Saham, komoditas, forex & futures', '<p><b>Binance Futures</b> (USDⓈ-M): semua kontrak perpetual kripto, plus kontrak <b>TradFi</b>: saham AS, Hong Kong, Korea, Taiwan, China, pra-IPO, emas, perak, platinum, paladium, tembaga, minyak WTI/Brent, gas alam, USD/BRL dan ETF (QQQ, SPY, SOXL, …). Daftar kontrak, harga, funding dan candle diambil dari API publik Binance; skornya memakai rumus yang sama dengan koin Spot, tapi ambang breakout lebih rendah (2,5%) karena aset tradisional bergerak lebih pelan.</p><p><b>Bukan di Binance</b> (untuk pembanding): indeks, EUR/JPY/GBP dan saham lain dari pasar perpetual Hyperliquid, serta 30 kurs referensi harian Bank Sentral Eropa (termasuk USD/IDR) dengan analisis teknikal harian. Aset yang sudah ada di Binance tidak ditampilkan dua kali.</p><p>Catatan: kontrak TradFi meniru harga aset asli tanpa memberi kepemilikan. Saham ramai hanya saat jam bursa; futures memakai leverage.</p>'],
  ['15 · BTC · Emas · DXY', '<p>BTC dari WebSocket Binance Spot (per transaksi), emas dari kontrak XAUUSDT Binance Futures (WebSocket, atau tiap 2 detik bila diblokir), DXY dihitung tiap 3 detik dengan rumus resmi ICE: <code>50,14348112 × EURUSD^−0,576 × USDJPY^0,136 × GBPUSD^−0,119 × USDCAD^0,091 × USDSEK^0,042 × USDCHF^0,036</code>. EUR, JPY, GBP live dari Hyperliquid; CAD, SEK, CHF dari kurs harian ECB.</p><p>Per instrumen: tren EMA20/50, RSI, rating 14 indikator, ATR, posisi dalam range 120 candle. Korelasi Pearson dari log-return 100 candle terakhir. Bar BTC · Gold · DXY tampil di atas semua halaman. Sinyal makro (rezim berubah, atau BTC/emas/DXY menembus EMA50) masuk ke tab Sinyal dan Telegram, maksimal 1× per jam per kejadian. Rezim: <b>Risk-on</b> (BTC naik, DXY turun), <b>Risk-off</b> (DXY naik, BTC turun), <b>Safe haven</b> (emas naik, BTC turun), <b>Debasement</b> (BTC & emas naik, DXY turun).</p>'],
  ['Batasan', '<p>Semua data berasal dari API publik gratis dan dapat tertunda beberapa detik. Skor adalah alat penyaring, bukan rekomendasi investasi. Meme coin bisa kehilangan 100% nilainya dalam hitungan menit.</p>']
];
$('#methodBox').innerHTML = METHOD.map(([h, b]) => `<div class="panel"><h2 style="margin-bottom:8px">${h}</h2>${b}</div>`).join('');

/* ───────── BTC · Gold · DXY instrument (real-time macro view) ───────── */
/* DXY = ICE US Dollar Index formula. EUR, JPY, GBP (83% of the weight) are live from Hyperliquid FX perps;
   CAD, SEK, CHF (17%) use the latest ECB daily rate. */
const DXW = { EUR: -0.576, JPY: 0.136, GBP: -0.119, CAD: 0.091, SEK: 0.042, CHF: 0.036 };
const dxyOf = (eurusd, usdjpy, gbpusd, ecb) => 50.14348112 * Math.pow(eurusd, DXW.EUR) * Math.pow(usdjpy, DXW.JPY) * Math.pow(gbpusd, DXW.GBP) * Math.pow(ecb.CAD, DXW.CAD) * Math.pow(ecb.SEK, DXW.SEK) * Math.pow(ecb.CHF, DXW.CHF);
const MI = {
  btc: { name: 'Bitcoin', sym: 'BTC/USDT', src: 'Binance Spot · WebSocket', color: '#f7931a', go: '#btc', trade: 'https://www.binance.com/en/trade/BTC_USDT?type=spot' },
  gold: { name: 'Emas (XAU)', sym: 'XAU/USDT perp', src: 'Binance Futures TradFi', color: '#f0c419', go: 'bfut/XAUUSDT', trade: 'https://www.binance.com/en/futures/XAUUSDT' },
  dxy: { name: 'Indeks Dolar AS', sym: 'DXY', src: 'Dihitung live (rumus ICE)', color: '#4c8dff', go: '#dxy', trade: '' }
};
const MTF = [['15m', '15 menit'], ['1h', '1 jam'], ['4h', '4 jam'], ['1d', '1 hari']];
const MX = { tf: store.get('mtf', '1h'), i: { btc: {}, gold: {}, dxy: {} }, ecb: null, ch: {}, on: false };
const dayKey = t => new Date(t * 1000).toISOString().slice(0, 10);
async function mxEcb() {
  if (MX.ecbSer) return;
  const ser = await API.fxSeries(); MX.ecbSer = ser; const l = ser.at(-1).r; MX.ecb = { CAD: l.CAD, SEK: l.SEK, CHF: l.CHF }; MX.ecbDay = dayKey(ser.at(-1).t);
}
const ecbAt = t => { const s = MX.ecbSer, d = dayKey(t); let r = s[0].r; for (const x of s) { if (dayKey(x.t) > d) break; r = x.r; } return { CAD: r.CAD, SEK: r.SEK, CHF: r.CHF }; };
async function dxyKlines(tf) {
  await mxEcb();
  const [e, j, g] = await Promise.all(['xyz:EUR', 'xyz:JPY', 'xyz:GBP'].map(c => API.hlKlines(c, tf, 300)));
  const J = new Map(j.map(x => [x.t, x])), G = new Map(g.map(x => [x.t, x]));
  return e.filter(x => J.has(x.t) && G.has(x.t)).map(x => {
    const y = J.get(x.t), z = G.get(x.t), c = ecbAt(x.t);   // DXY rises when EUR/GBP fall and USD/JPY rises
    return { t: x.t, o: dxyOf(x.o, y.o, z.o, c), h: dxyOf(x.l, y.h, z.l, c), l: dxyOf(x.h, y.l, z.h, c), c: dxyOf(x.c, y.c, z.c, c), v: 0 };
  });
}
/* gold: Binance Futures XAUUSDT; if this network cannot reach Binance Futures, Hyperliquid's GOLD perp (same spot-gold price) */
async function goldKlines(tf) {
  if (MX.goldMode !== 'hl') { try { const k = await API.fKlines('XAUUSDT', tf, 300); MX.goldMode = 'bn'; return k; } catch { MX.goldMode = 'hl'; } }
  return API.hlKlines('xyz:GOLD', tf, 300);
}
const goldInfo = () => MX.goldMode === 'hl' ? { sym: 'GOLD/USD perp', src: 'Hyperliquid (Binance Futures tidak terjangkau dari jaringan Anda)', go: '#gold' } : { sym: 'XAU/USDT perp', src: 'Binance Futures TradFi', go: '#gold' };
const MXK = { btc: tf => API.bnKlines('BTCUSDT', tf, 300), gold: goldKlines, dxy: dxyKlines };
async function mxLoad() {
  const tf = MX.tf;
  await Promise.all(Object.keys(MXK).map(async id => {
    try { const k = await MXK[id](tf); if (tf !== MX.tf || !k.length) return; const o = MX.i[id]; o.k = k; if (!o.price) o.price = k.at(-1).c; o.err = 0; mxAnalyse(id); }
    catch (e) { MX.i[id].err = 1; console.warn('macro', id, e); }
  }));
  // 24h reference prices from 1h candles (independent of the chart timeframe)
  await Promise.all(Object.keys(MXK).map(async id => { const o = MX.i[id]; if (o.ref && Date.now() - o.refT < 3e5) return; try { const k = MX.tf === '1h' && o.k ? o.k : await MXK[id]('1h'); o.k1 = k; o.ref = k.at(-25)?.c; o.ref7 = k.at(-169)?.c; o.refT = Date.now(); } catch { } }));
  mxSignals(); renderMxBar(); if (curView() === 'macro') renderMacro(true);
}
function mxAnalyse(id) {
  const o = MX.i[id], k = o.k; if (!k?.length) return;
  const c = k.map(x => x.c), L = c.length - 1;
  o.tech = AN.technical(k); o.rsi = TA.rsi(c).at(-1); o.e20 = TA.ema(c, 20).at(-1); o.e50 = TA.ema(c, 50).at(-1); o.e200 = c.length > 200 ? TA.ema(c, 200).at(-1) : null;
  const at = TA.atr(k, 14).at(-1); o.atrP = at / c[L] * 100;
  const rets = c.slice(1).map((v, i) => Math.log(v / c[i])); const sd = Math.sqrt(rets.slice(-100).reduce((a, r) => a + r * r, 0) / Math.min(100, rets.length)); o.vol = sd * 100;
  const hi = Math.max(...k.slice(-120).map(x => x.h)), lo = Math.min(...k.slice(-120).map(x => x.l)); o.hi = hi; o.lo = lo; o.pos = (c[L] - lo) / (hi - lo || 1);
  const p = o.price || c[L];
  o.trend = p > o.e50 ? (o.e20 > o.e50 ? 2 : 1) : (o.e20 < o.e50 ? -2 : -1);
}
function corr(a, b) {
  const n = Math.min(a.length, b.length); if (n < 10) return null; a = a.slice(-n); b = b.slice(-n);
  const ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n;
  let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
  return sab / Math.sqrt(saa * sbb || 1);
}
function mxCorr(N = 100) {
  const ks = ['btc', 'gold', 'dxy'].map(id => MX.i[id].k || []); const common = ks.map(k => new Map(k.map(x => [x.t, x.c])));
  const ts = [...common[0].keys()].filter(t => common[1].has(t) && common[2].has(t)).sort((a, b) => a - b).slice(-(N + 1));
  const r = m => ts.slice(1).map((t, i) => Math.log(m.get(t) / m.get(ts[i])));
  const [b, g, d] = common.map(r);
  return { bg: corr(b, g), bd: corr(b, d), gd: corr(g, d), n: ts.length - 1 };
}
/* live feeds */
function mxLive() {
  if (MX.on) return; MX.on = true;
  const fl = (() => { let p = false; return () => { if (p) return; p = true; setTimeout(() => { p = false; renderMxBar(); if (curView() === 'macro') renderMacro(false); }, 700); }; })();
  const upd = (id, price) => { const o = MX.i[id]; if (!price) return; o.prev = o.price; o.price = price; o.ts = Date.now(); const l = o.k?.at(-1); if (l) { const step = { '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 }[MX.tf]; if (Date.now() / 1000 >= l.t + step) o.k.push({ t: l.t + step, o: l.c, h: price, l: price, c: price, v: 0 }); else { l.c = price; l.h = Math.max(l.h, price); l.l = Math.min(l.l, price); } } fl(); };
  const btcWs = () => { try { const ws = new WebSocket('wss://data-stream.binance.vision/ws/btcusdt@aggTrade'); ws.onmessage = e => upd('btc', +JSON.parse(e.data).p); ws.onclose = () => setTimeout(btcWs, 4000); } catch { } };
  btcWs();
  let goldWs = false;
  try { const ws = new WebSocket('wss://fstream.binance.com/ws/xauusdt@aggTrade'); ws.onmessage = e => { goldWs = true; MX.goldSrc = 'WebSocket'; upd('gold', +JSON.parse(e.data).p); }; } catch { }
  setInterval(async () => { if (goldWs || document.hidden || MX.goldMode === 'hl') return; try { const d = await API.fPrice('XAUUSDT'); MX.goldSrc = 'tiap 2 dtk'; upd('gold', +d.price); } catch { MX.goldMode = 'hl'; } }, 2000);
  setInterval(async () => {
    if (document.hidden) return; if (!MX.ecb) { mxEcb().catch(() => { }); return; }
    try { const m = await API.hlMids('xyz'); const e = +m['xyz:EUR'], j = +m['xyz:JPY'], g = +m['xyz:GBP']; if (e && j && g) { MX.fx = { e, j, g }; upd('dxy', dxyOf(e, j, g, MX.ecb)); } if (MX.goldMode === 'hl' && +m['xyz:GOLD']) { MX.goldSrc = 'tiap 3 dtk'; upd('gold', +m['xyz:GOLD']); } } catch { }
  }, 3000);
  setInterval(() => { if (!document.hidden) mxLoad(); }, 60000);
}
/* charts */
function mxCharts() {
  if (!window.LightweightCharts || MX.ch.cmp) return;
  MX.ch.cmp = mkChart($('#mxCmp')); MX.ch.cmpS = {};
  ['btc', 'gold', 'dxy'].forEach(id => { MX.ch.cmpS[id] = MX.ch.cmp.addLineSeries({ color: MI[id].color, lineWidth: 2, priceLineVisible: false, priceFormat: { type: 'custom', formatter: v => (v > 0 ? '+' : '') + v.toFixed(2) + '%' } }); });
  ['btc', 'gold', 'dxy'].forEach(id => {
    const c = mkChart($('#mxC-' + id)); const s = c.addCandlestickSeries({ upColor: '#1fc77e', downColor: '#f0475c', borderVisible: false, wickUpColor: '#1fc77e', wickDownColor: '#f0475c', priceFormat: pf });
    const e20 = c.addLineSeries({ color: '#ffb020', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }), e50 = c.addLineSeries({ color: '#c86bff', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    MX.ch[id] = { c, s, e20, e50 };
  });
}
function mxDraw(fit) {
  mxCharts(); if (!MX.ch.cmp) return;
  const base = {}, ks = { btc: MX.i.btc.k, gold: MX.i.gold.k, dxy: MX.i.dxy.k };
  const t0 = Math.max(...Object.values(ks).filter(Boolean).map(k => k[Math.max(0, k.length - 150)].t));
  Object.entries(ks).forEach(([id, k]) => {
    if (!k?.length) return;
    const vis = k.filter(x => x.t >= t0); base[id] = vis[0]?.c;
    MX.ch.cmpS[id].setData(vis.map(x => ({ time: x.t, value: (x.c / base[id] - 1) * 100 })));
    const h = MX.ch[id]; h.s.setData(k.map(x => ({ time: x.t, open: x.o, high: x.h, low: x.l, close: x.c })));
    const c = k.map(x => x.c), w = (arr) => arr.map((v, i) => v == null ? { time: k[i].t } : { time: k[i].t, value: v });
    h.e20.setData(w(TA.ema(c, 20))); h.e50.setData(w(TA.ema(c, 50)));
    if (fit) h.c.timeScale().fitContent();
  });
  if (fit) MX.ch.cmp.timeScale().fitContent();
}
/* text */
const trendTxt = t => ({ 2: ['Uptrend kuat', 'up'], 1: ['Di atas EMA50', 'up'], '-1': ['Di bawah EMA50', 'dn'], '-2': ['Downtrend kuat', 'dn'] }[t] || ['—', '']);
const cTxt = v => v == null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(2)}`;
const cWord = v => v == null ? 'belum cukup data' : Math.abs(v) < .15 ? 'tidak berkorelasi' : `${Math.abs(v) >= .5 ? 'kuat' : 'lemah'} ${v > 0 ? 'searah' : 'berlawanan'}`;
function mxRead(cr) {
  const B = MX.i.btc, G = MX.i.gold, D = MX.i.dxy, out = [];
  if (!B.tech || !G.tech || !D.tech) return out;
  const up = o => o.trend > 0, dn = o => o.trend < 0;
  let reg;
  if (up(B) && dn(D)) reg = ['Risk-on', 'buy', 'Dolar melemah dan BTC naik: likuiditas mengalir ke aset berisiko.'];
  else if (dn(B) && up(D)) reg = ['Risk-off', 'avoid', 'Dolar menguat dan BTC turun: pasar menghindari risiko.'];
  else if (up(G) && dn(B)) reg = ['Safe haven', 'caution', 'Emas naik sementara BTC turun: uang pindah ke aset aman.'];
  else if (up(B) && up(G) && dn(D)) reg = ['Debasement trade', 'sbuy', 'BTC & emas sama-sama naik saat dolar turun: lindung nilai terhadap pelemahan dolar.'];
  else if (up(B) && up(D)) reg = ['Campuran', 'neutral', 'BTC naik walau dolar menguat: kekuatan BTC dari faktor internal kripto.'];
  else reg = ['Campuran', 'neutral', 'Tidak ada pola makro yang dominan di timeframe ini.'];
  out.push(['reg', reg]);
  if (up(D)) out.push(['bad', `DXY ${trendTxt(D.trend)[0].toLowerCase()} (${fmtP(D.price)}): dolar kuat biasanya menekan emas dan kripto.`]); else out.push(['good', `DXY ${trendTxt(D.trend)[0].toLowerCase()} (${fmtP(D.price)}): dolar lemah biasanya mendukung emas dan kripto.`]);
  if (cr.gd != null) out.push([cr.gd < -.3 ? 'mid' : 'mid', `Emas vs DXY ${cWord(cr.gd)} (${cTxt(cr.gd)}).${cr.gd > .15 ? ' Tidak biasa: emas naik bersama dolar = permintaan safe-haven kuat.' : ''}`]);
  if (cr.bd != null) out.push(['mid', `BTC vs DXY ${cWord(cr.bd)} (${cTxt(cr.bd)}).${cr.bd < -.3 ? ' Pergerakan dolar sedang relevan untuk BTC.' : ' BTC lebih digerakkan faktor kripto sendiri.'}`]);
  if (cr.bg != null) out.push(['mid', `BTC vs emas ${cWord(cr.bg)} (${cTxt(cr.bg)}).`]);
  [['BTC', B], ['Emas', G], ['DXY', D]].forEach(([n, o]) => { if (o.rsi > 70) out.push(['bad', `${n}: RSI ${o.rsi.toFixed(0)} overbought, rawan koreksi.`]); if (o.rsi < 30) out.push(['mid', `${n}: RSI ${o.rsi.toFixed(0)} oversold, potensi pantulan.`]); });
  if (G.trend > 0 && D.trend > 0) out.push(['mid', 'Divergensi: emas dan dolar sama-sama naik, tanda ketidakpastian/geopolitik.']);
  if (B.trend > 0 && G.trend < 0) out.push(['mid', 'BTC naik sementara emas turun: rotasi dari safe haven ke aset berisiko.']);
  return out;
}
function mxCard(id) {
  const o = MX.i[id], I = id === 'gold' ? { ...MI.gold, ...goldInfo() } : MI[id], ch24 = o.ref ? (o.price / o.ref - 1) * 100 : null, ch7 = o.ref7 ? (o.price / o.ref7 - 1) * 100 : null;
  const fl = o.prev ? (o.price > o.prev ? 'up' : o.price < o.prev ? 'dn' : '') : '';
  const tr = trendTxt(o.trend), t = o.tech;
  const extra = id === 'gold' ? `${S.bn.rows.get('PAXGUSDT')?.price ? `PAXG spot $${fmtP(S.bn.rows.get('PAXGUSDT').price)} · ` : ''}harga ${esc(MX.goldSrc || 'live')}` : id === 'dxy' ? (MX.fx ? `EUR ${MX.fx.e.toFixed(4)} · JPY ${MX.fx.j.toFixed(2)} · GBP ${MX.fx.g.toFixed(4)}` : 'Memuat komponen…') : `Volume 24j ${fmtU(S.bn.rows.get('BTCUSDT')?.qv)}`;
  return `<div class="ph"><div><h2 style="display:flex;gap:8px;align-items:center"><i style="width:10px;height:10px;border-radius:50%;background:${I.color};display:inline-block"></i>${I.name} <small class="mute" style="font-weight:400">${I.sym}</small></h2><small class="mute">${I.src}</small></div>${t ? `<span class="sig ${t.rating >= 75 ? 'sbuy' : t.rating >= 58 ? 'buy' : t.rating > 42 ? 'neutral' : t.rating > 25 ? 'caution' : 'avoid'}">${t.label}</span>` : ''}</div>
    <div class="mxp"><b class="${fl}">${id === 'dxy' ? '' : '$'}${o.price ? fmtP(o.price) : '…'}</b><span>24j ${pct(ch24, 2)}</span><span>7 hari ${pct(ch7, 2)}</span></div>
    <small class="mute">${extra}</small>
    <div id="mxC-${id}" class="mxc"></div>
    <dl class="kv mxkv"><div><dt>Tren (EMA20/50)</dt><dd class="${tr[1]}">${tr[0]}</dd></div><div><dt>RSI 14</dt><dd class="${o.rsi > 70 ? 'dn' : o.rsi < 30 ? 'up' : ''}">${o.rsi ? o.rsi.toFixed(1) : '—'}</dd></div><div><dt>Teknikal</dt><dd>${t ? `${t.rating} · ${t.buy}B/${t.neutral}N/${t.sell}S` : '—'}</dd></div><div><dt>ATR 14</dt><dd>${o.atrP ? o.atrP.toFixed(2) + '%' : '—'}</dd></div><div><dt>Range 120 bar</dt><dd>${o.hi ? `${fmtP(o.lo)} – ${fmtP(o.hi)}` : '—'}</dd></div><div><dt>Posisi di range</dt><dd>${o.pos != null ? (o.pos * 100).toFixed(0) + '%' : '—'}</dd></div></dl>
    ${o.err ? '<p class="note">Data instrumen ini gagal dimuat, mencoba lagi tiap menit.</p>' : ''}
    <div class="row" style="margin-top:10px"><a class="btn" href="${I.go}">Analisis lengkap</a>${I.trade ? `<a class="btn acc" href="${I.trade}" target="_blank" rel="noopener">Trade di Binance</a>` : '<span class="note">DXY tidak ada di Binance. Untuk "main" dolar di Binance, pakai pair forex atau emas sebagai proksi.</span>'}</div>`;
}
let mxDrawn = '';
function renderMacro(full) {
  if (!$('#mxRoot')) return;
  if (!MX.built) {
    MX.built = true;
    $('#mxRoot').innerHTML = `<div class="ph" style="margin-bottom:10px"><div class="tfs" id="mxTf"></div><small class="mute" id="mxInfo"></small></div>
      <div class="panel"><div class="ph"><h2>Perbandingan performa (%)</h2><small class="mute"><span style="color:${MI.btc.color}">● BTC</span> &nbsp;<span style="color:${MI.gold.color}">● Emas</span> &nbsp;<span style="color:${MI.dxy.color}">● DXY</span></small></div><div id="mxCmp"></div></div>
      <div class="mxg">${['btc', 'gold', 'dxy'].map(id => `<div class="panel" id="mxK-${id}"></div>`).join('')}</div>
      <div class="mxg2"><div class="panel"><div class="ph"><h2>Bacaan makro</h2><span id="mxReg"></span></div><ul class="why" id="mxRead"></ul></div>
      <div class="panel"><div class="ph"><h2>Korelasi return</h2><small class="mute" id="mxCn"></small></div><div id="mxCorr"></div><p class="note">+1 = selalu searah, −1 = selalu berlawanan, 0 = tidak berhubungan. Dihitung dari return per candle pada timeframe terpilih.</p></div></div>
      <p class="note">DXY di sini dihitung sendiri dengan rumus resmi ICE: EUR, JPY, GBP (83% bobot) live dari pasar FX Hyperliquid; CAD, SEK, CHF (17%) dari kurs harian ECB. Nilainya bisa beda sedikit (±0,1–0,3) dari DXY di TradingView. Emas = kontrak XAUUSDT Binance Futures.</p>`;
    ['btc', 'gold', 'dxy'].forEach(id => $('#mxK-' + id).innerHTML = mxCard(id));
  }
  $('#mxTf').innerHTML = MTF.map(([k, l]) => `<button data-mtf="${k}" class="${MX.tf === k ? 'on' : ''}">${l}</button>`).join('');
  ['btc', 'gold', 'dxy'].forEach(id => {
    const box = $('#mxK-' + id), chart = $('#mxC-' + id);
    const tmp = document.createElement('div'); tmp.innerHTML = mxCard(id); tmp.querySelector('.mxc').replaceWith(chart); box.replaceChildren(...tmp.childNodes);
  });
  const sig = Object.values(MX.i).map(o => o.k?.length + ':' + o.k?.[0]?.t).join() + MX.tf;
  if (full || sig !== mxDrawn) { mxDraw(sig !== mxDrawn); mxDrawn = sig; }
  else ['btc', 'gold', 'dxy'].forEach(id => { const o = MX.i[id], l = o.k?.at(-1), h = MX.ch[id]; if (l && h) h.s.update({ time: l.t, open: l.o, high: l.h, low: l.l, close: l.c }); });
  const cr = mxCorr(); MX.cr = cr;
  $('#mxCn').textContent = `${cr.n > 0 ? cr.n : 0} candle ${MX.tf}`;
  const cell = v => `<td style="background:${v == null ? 'transparent' : v > 0 ? `rgba(31,199,126,${Math.abs(v) * .45})` : `rgba(240,71,92,${Math.abs(v) * .45})`}">${cTxt(v)}</td>`;
  $('#mxCorr').innerHTML = `<table class="mxt"><thead><tr><th></th><th>BTC</th><th>Emas</th><th>DXY</th></tr></thead><tbody><tr><th>BTC</th>${cell(1)}${cell(cr.bg)}${cell(cr.bd)}</tr><tr><th>Emas</th>${cell(cr.bg)}${cell(1)}${cell(cr.gd)}</tr><tr><th>DXY</th>${cell(cr.bd)}${cell(cr.gd)}${cell(1)}</tr></tbody></table>`;
  const rd = mxRead(cr), reg = rd.find(x => x[0] === 'reg');
  $('#mxReg').innerHTML = reg ? `<span class="sig ${reg[1][1]}">${reg[1][0]}</span>` : '';
  $('#mxRead').innerHTML = rd.length ? rd.map(([c, w]) => c === 'reg' ? `<li class="mid"><b>${esc(w[0])}:</b> ${esc(w[2])}</li>` : `<li class="${c}">${esc(w)}</li>`).join('') : '<li class="mid">Memuat data ketiga instrumen…</li>';
  $('#mxInfo').textContent = `BTC & emas live per detik · DXY tiap 3 dtk · analisis ${MX.tf}`;
}
/* ── integration: live bar on every page, macro signals into the feed + Telegram ── */
const mxRegime = () => { const r = mxRead(MX.cr || mxCorr()).find(x => x[0] === 'reg'); return r ? r[1] : null; };
function renderMxBar() {
  const box = $('#mxBar'); if (!box) return; const reg = mxRegime(), v = curView();
  const item = (id, lbl) => { const o = MX.i[id], ch = o.ref ? (o.price / o.ref - 1) * 100 : null, t = o.tech;
    return `<a href="#${id}" class="${v === id ? 'on' : ''}"><b>${lbl}</b><span class="num ${o.prev ? (o.price > o.prev ? 'up' : o.price < o.prev ? 'dn' : '') : ''}">${o.price ? (id === 'dxy' ? '' : '$') + fmtP(o.price) : '…'}</span>${pct(ch, 2)}${t ? `<span class="sig ${t.rating >= 75 ? 'sbuy' : t.rating >= 58 ? 'buy' : t.rating > 42 ? 'neutral' : t.rating > 25 ? 'caution' : 'avoid'}">${t.label}</span>` : ''}</a>`; };
  box.innerHTML = item('btc', '₿ BTC') + item('gold', '🥇 Gold') + item('dxy', '$ DXY') + `<a href="#macro" class="reg ${v === 'macro' ? 'on' : ''}"><b>Rezim</b>${reg ? `<span class="sig ${reg[1]}">${reg[0]}</span>` : '<span class="mute">menghitung…</span>'}</a>`;
}
const MXN = { btc: 'BTC', gold: 'Emas', dxy: 'DXY' };
function mxPush(type, id, title, detail) {
  const sid = 'mx:' + id + title; if (Date.now() - (S.lastSig[sid] || 0) < 36e5) return; S.lastSig[sid] = Date.now();
  S.feed.unshift({ k: 'mx:' + id, chain: 'mx', lbl: 'makro', cexF: true, pair: id, sym: MXN[id] || 'Makro', type, ic: type === 'macro' ? '◎' : type === 'pump' ? '▲' : '▼', title, detail, t: Date.now() }); S.feed.length = Math.min(S.feed.length, 200);
  renderAll();
  const B = MX.i.btc, G = MX.i.gold, D = MX.i.dxy;
  if (TG.ready() && TG.cfg.types[type] !== false) TG.send(`${TGI[type] || '🌐'} <b>${esc(MXN[id] || 'Makro')}</b> · BTC·Gold·DXY\n<b>${esc(title)}</b>\n${esc(detail)}\n\n₿ BTC $${fmtP(B.price)} · 🥇 Emas $${fmtP(G.price)} · $ DXY ${fmtP(D.price)}\n<a href="${esc(APP)}#${id === 'reg' ? 'macro' : id}">Analisis MemeScope</a>`);
}
function mxSignals() {
  const reg = mxRegime(); if (!reg) return; const st = MX.sig ||= {};
  if (st.tf && st.tf !== MX.tf) { MX.sig = { tf: MX.tf }; return; }   // timeframe changed: re-baseline, no alerts
  st.tf = MX.tf;
  if (st.reg && st.reg !== reg[0]) mxPush('macro', 'reg', `Rezim pasar berubah: ${st.reg} → ${reg[0]}`, reg[2]);
  st.reg = reg[0];
  ['btc', 'gold', 'dxy'].forEach(id => {
    const o = MX.i[id]; if (o.trend == null) return; const prev = st[id];
    if (prev != null && Math.sign(prev) !== Math.sign(o.trend)) mxPush(o.trend > 0 ? 'pump' : 'dump', id, `${MXN[id]} berbalik ${o.trend > 0 ? 'naik: tembus ke atas' : 'turun: jatuh ke bawah'} EMA50 (${MX.tf})`, id === 'dxy' ? (o.trend > 0 ? 'Dolar menguat: waspada tekanan ke emas & kripto.' : 'Dolar melemah: biasanya mendukung emas & kripto.') : `RSI ${n(o.rsi).toFixed(0)} · teknikal ${o.tech?.label || '—'}`);
    st[id] = o.trend;
  });
}
function openMacro() { mxLive(); if (!MX.i.btc.k || MX.loadedTf !== MX.tf) { MX.loadedTf = MX.tf; mxLoad(); } renderMacro(false); }

/* ───────── routing ───────── */
const curView = () => { const h = location.hash.slice(1); if (h.startsWith('token')) return 'token'; return ['radar', 'binance', 'macro', 'btc', 'gold', 'dxy', 'heatmap', 'signals', 'smart', 'watch', 'alerts', 'method'].includes(h) ? h : 'binance'; };
function route() {
  const h = location.hash.slice(1), v = curView();
  const ins = !!INST[v];
  document.querySelectorAll('.view').forEach(e => e.classList.toggle('on', e.id === 'v-' + (ins ? 'token' : v)));
  document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
  if (ins) { if (!S.token || S.token.mx !== v) openToken('mx', v); else setTimeout(() => [T.c, T.r, T.m].forEach(x => x?.timeScale()), 0); }
  else if (v === 'token') { const [, c, ...pp] = h.split('/'), p = pp.join('/'); if (c && p && (!S.token || S.token.pairAddr !== p)) openToken(c, p); else if (S.token) setTimeout(() => [T.c, T.r, T.m].forEach(x => x?.timeScale()), 0); }
  else { document.title = 'MemeScope — Analisis Meme Coin Real-time'; if (S.token?.cex) { try { S.cexWs?.close(); } catch { } clearInterval(S.bookTimer); clearInterval(S.futTimer); clearInterval(S.candleTimer); clearInterval(S.mxTimer); S.token = null; $('#tokenTab').hidden = true; } }
  renderAll(); renderMxBar(); window.scrollTo(0, 0);
}
const go = s => { const [c, ...pp] = s.split('/'), p = pp.join('/'); location.hash = `token/${c}/${p}`; $('#sres').classList.remove('on'); };

/* ───────── events ───────── */
document.addEventListener('click', e => {
  const dh = e.target.closest('[data-hash]'); if (dh && !e.target.closest('a')) { location.hash = dh.dataset.hash; $('#sres').classList.remove('on'); return; }
  const mt = e.target.closest('[data-mtf]'); if (mt) { MX.tf = mt.dataset.mtf; store.set('mtf', MX.tf); openMacro(); return; }
  const bm = e.target.closest('[data-bmkt]'); if (bm) { S.bn.mkt = bm.dataset.bmkt; S.bn.cat = 'all'; store.set('bnmkt', S.bn.mkt); store.set('bncat', 'all'); renderBn(); return; }
  const bc = e.target.closest('[data-bcat]'); if (bc) { S.bn.cat = bc.dataset.bcat; store.set('bncat', S.bn.cat); renderBn(); return; }
  const bs = e.target.closest('[data-bstar]'); if (bs) { e.stopPropagation(); const k = bs.dataset.bstar; S.bn.fav.has(k) ? S.bn.fav.delete(k) : S.bn.fav.add(k); store.set('bnfav', [...S.bn.fav]); renderBn(); toast(S.bn.fav.has(k) ? `${esc(S.bn.rows.get(k)?.b || k)} masuk favorit: sinyalnya selalu dikirim ke Telegram.` : 'Dihapus dari favorit.'); return; }
  const ca = e.target.closest('[data-ca]'); if (ca) { const [c, a] = ca.dataset.ca.split('|'); openCa(c, a); return; }
  const st = e.target.closest('[data-star]');
  if (st) { e.stopPropagation(); const r = S.rows.get(st.dataset.star); const [c, a] = st.dataset.star.split(':'); const w = S.watch.find(x => keyOf(x.chain, x.addr) === st.dataset.star); toggleWatch(c, r?.pair.baseToken.address || w?.addr || a, r?.pair.pairAddress || w?.pair, r?.pair.baseToken.symbol || w?.sym, r?.pair.info?.imageUrl || w?.img); return; }
  const g = e.target.closest('[data-go]'); if (g && !e.target.closest('a')) { go(g.dataset.go); return; }
  if (e.target.closest('#tStar')) { const t = S.token; toggleWatch(t.chain, t.addr, t.pairAddr, t.sym, t.p.info?.imageUrl); return; }
  if (e.target.closest('#copyAddr')) { navigator.clipboard?.writeText(S.token.addr).then(() => toast('Alamat token disalin'), () => toast(esc(S.token.addr))); return; }
  const tf = e.target.closest('[data-tf]'); if (tf) { S.token.tf = tf.dataset.tf; store.set('tf', S.token.tf); document.querySelectorAll('#tfBtns button').forEach(b => b.classList.toggle('on', b === tf)); $('#legend').textContent = 'Memuat candle…'; loadCandles(true); return; }
  const ind = e.target.closest('[data-ind]'); if (ind) { const k = ind.dataset.ind; S.token.ind[k] = !S.token.ind[k]; store.set('ind', S.token.ind); ind.classList.toggle('on'); drawCandles(false); return; }
  const bth = e.target.closest('#bnT th[data-bk]'); if (bth) { const k = bth.dataset.bk; S.bn.sort = { k, d: S.bn.sort.k === k ? -S.bn.sort.d : (k === 'b' ? 1 : -1) }; renderBn(); return; }
  const th = e.target.closest('#radarT th[data-k]'); if (th) { const k = th.dataset.k; S.sort = { k, d: S.sort.k === k ? -S.sort.d : (k === 'sym' || k === 'risk' || k === 'age' ? 1 : -1) }; renderRadar(); return; }
  const tk = e.target.closest('[data-track]'); if (tk) { const a = tk.dataset.track; const s = S.smart[a] ||= { addr: a, chain: tk.dataset.wchain || S.token?.chain || 'solana', wins: [], first: Date.now() }; s.manual = !s.manual; if (!s.manual && !s.wins.length) delete S.smart[a]; store.set('smart', S.smart); tk.textContent = s.manual ? '✓ Dilacak' : 'Lacak'; if (curView() === 'smart') renderSmart(); toast(s.manual ? 'Wallet dilacak: pembeliannya akan memicu sinyal.' : 'Wallet tidak dilacak lagi.'); return; }
  const wd = e.target.closest('[data-wdel]'); if (wd) { delete S.smart[wd.dataset.wdel]; store.set('smart', S.smart); renderSmart(); return; }
  const tt = e.target.closest('[data-tgt]'); if (tt) { const k = tt.dataset.tgt; TG.cfg.types[k] = !TG.cfg.types[k]; TG.save(); renderTG(); return; }
  const tc = e.target.closest('[data-tgchat]'); if (tc) { $('#tgChat').value = tc.dataset.tgchat; return; }
  const ch = e.target.closest('[data-chain]'); if (ch) { S.chain = ch.dataset.chain; store.set('chain', S.chain); chips(); renderRadar(); return; }
  const sr = e.target.closest('[data-src]'); if (sr) { S.src = sr.dataset.src; chips(); renderRadar(); return; }
  const ht = e.target.closest('[data-htf]'); if (ht) { S.heatTf = ht.dataset.htf; chips(); renderHeat(); return; }
  const sg = e.target.closest('[data-sigf]'); if (sg) { S.sigF = sg.dataset.sigf; chips(); renderSignals(); return; }
  const del = e.target.closest('[data-del]'); if (del) { S.alerts.splice(+del.dataset.del, 1); store.set('alerts', S.alerts); renderAlerts(); return; }
  const re = e.target.closest('[data-rearm]'); if (re) { S.alerts[+re.dataset.rearm].fired = 0; store.set('alerts', S.alerts); renderAlerts(); return; }
  if (!e.target.closest('.search')) $('#sres').classList.remove('on');
});
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#q').focus(); $('#q').select(); }
  if (e.key === 'Enter' && e.target.matches('[data-hash]')) location.hash = e.target.dataset.hash;
  else if (e.key === 'Enter' && e.target.matches('.ev,[data-go]')) go(e.target.dataset.go);
  if (e.key === 'Escape') $('#sres').classList.remove('on');
});
document.addEventListener('input', e => { if (e.target.id === 'slipIn') slip(); });
$('#q').addEventListener('input', e => { clearTimeout(sTimer); sTimer = setTimeout(() => doSearch(e.target.value.trim()), 300); });
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') { const b = $('#sres button'); if (b?.dataset.hash) { location.hash = b.dataset.hash; $('#sres').classList.remove('on'); } else if (b) go(b.dataset.go); } if (e.key === 'ArrowDown') { e.preventDefault(); $('#sres button')?.focus(); } });
$('#sres').addEventListener('keydown', e => { if (e.key === 'ArrowDown') { e.preventDefault(); e.target.nextElementSibling?.focus(); } if (e.key === 'ArrowUp') { e.preventDefault(); (e.target.previousElementSibling || $('#q')).focus(); } });
['#fLiq', '#fAge', '#fSig'].forEach(s => $(s).addEventListener('change', renderRadar));
$('#bnQ').addEventListener('input', () => renderBn()); $('#bnVol').addEventListener('change', () => renderBn());
$('#fSort').addEventListener('change', e => { const k = e.target.value; S.sort = { k, d: k === 'age' ? 1 : -1 }; renderRadar(); });
$('#interval').addEventListener('change', e => { S.interval = +e.target.value; store.set('interval', S.interval); startLoops(); });
$('#clearSig').addEventListener('click', () => { S.feed = []; renderAll(); });
$('#notifBtn').addEventListener('click', async () => { try { const p = await Notification.requestPermission(); toast(p === 'granted' ? 'Notifikasi aktif untuk watchlist & alert.' : 'Izin notifikasi ditolak — alert tetap muncul di halaman.'); } catch { toast('Browser ini tidak mendukung notifikasi.'); } beep(); });
$('#alertForm').addEventListener('submit', e => {
  e.preventDefault(); const k = $('#aTok').value; if (!k) return;
  const r = S.rows.get(k); const w = S.watch.find(x => keyOf(x.chain, x.addr) === k);
  S.alerts.push({ k, sym: r?.pair.baseToken.symbol || w?.sym || k, type: $('#aType').value, v: +$('#aVal').value, fired: 0 });
  if (!isWatched(k) && r) toggleWatch(r.chain, r.pair.baseToken.address, r.pair.pairAddress, r.pair.baseToken.symbol, r.pair.info?.imageUrl);
  store.set('alerts', S.alerts); $('#aVal').value = ''; renderAlerts(); toast('Alert ditambahkan.');
});
const TGT = { macro: 'Makro BTC·Gold·DXY', score: 'Strong Buy', vol: 'Lonjakan volume', new: 'Pair baru', buy: 'Gelombang beli', pump: 'Breakout', dump: 'Dump', risk: 'Risiko', smart: 'Smart money', alert: 'Alert harga' };
function renderTG() {
  if (!$('#tgToken')) return; const c = TG.cfg;
  if (document.activeElement !== $('#tgToken')) $('#tgToken').value = c.token; if (document.activeElement !== $('#tgChat')) $('#tgChat').value = c.chat;
  $('#tgWatch').checked = c.watchOnly;
  $('#tgTypes').innerHTML = Object.entries(TGT).map(([k, l]) => `<button class="chip ${c.types[k] ? 'on' : ''}" data-tgt="${k}">${l}</button>`).join('');
  const st = $('#tgStatus'); st.className = 'sig ' + (TG.ready() ? 'buy' : 'neutral'); st.textContent = TG.ready() ? `Aktif · ${TG.sent} terkirim` : 'Belum aktif';
}
const tgTake = () => { TG.cfg.token = $('#tgToken').value.trim(); TG.cfg.chat = $('#tgChat').value.trim(); };
$('#tgFind').addEventListener('click', async () => { tgTake(); if (!TG.cfg.token) return toast('Isi token bot dulu.'); try { const c = await TG.chats(); $('#tgChats').innerHTML = c.length ? c.map(([id, nm]) => `<button class="chip" data-tgchat="${esc(id)}">${esc(nm)} · ${esc(id)}</button>`).join('') : '<span class="note">Belum ada pesan ke bot. Kirim /start ke bot Anda di Telegram, lalu klik lagi.</span>'; } catch (e) { toast('Token tidak valid: ' + esc(e.message)); } });
$('#tgTest').addEventListener('click', async () => { tgTake(); try { await TG.test(); toast('Pesan tes terkirim ke Telegram ✓'); } catch (e) { toast('Gagal kirim: ' + esc(e.message)); } });
$('#tgForm').addEventListener('submit', async e => { e.preventDefault(); tgTake(); try { const b = await TG.me(); if (!TG.cfg.chat) return toast('Isi chat ID dulu (klik Cari chat ID).'); TG.cfg.on = true; TG.save(); renderTG(); toast(`Bot @${esc(b.username)} aktif. Alert dikirim ke Telegram.`); } catch (err) { toast('Token tidak valid: ' + esc(err.message)); } });
$('#tgWatch').addEventListener('change', e => { TG.cfg.watchOnly = e.target.checked; TG.save(); });
$('#walletForm').addEventListener('submit', e => { e.preventDefault(); const a = $('#wAddr').value.trim(); if (a.length < 26) return toast('Alamat wallet tidak valid.'); const s = S.smart[a] ||= { addr: a, chain: $('#wChain').value, wins: [], first: Date.now() }; s.manual = true; store.set('smart', S.smart); $('#wAddr').value = ''; renderSmart(); toast('Wallet dilacak. Pembeliannya di token yang dipindai akan memicu sinyal.'); });
function chips() {
  $('#chainChips').innerHTML = [['all', 'Semua chain'], ...Object.entries(CHAINS)].map(([k, l]) => `<button class="chip ${S.chain === k ? 'on' : ''}" data-chain="${k}">${l}</button>`).join('');
  $('#srcChips').innerHTML = [['all', 'Semua'], ['trending', 'Trending'], ['new', 'Baru'], ['boost', 'Boosted'], ['binance', 'Bisa di Binance']].map(([k, l]) => `<button class="chip ${S.src === k ? 'on' : ''}" data-src="${k}">${l}</button>`).join('');
  $('#heatTf').innerHTML = [['m5', '5m'], ['h1', '1j'], ['h6', '6j'], ['h24', '24j']].map(([k, l]) => `<button data-htf="${k}" class="${S.heatTf === k ? 'on' : ''}">${l}</button>`).join('');
  $('#sigChips').innerHTML = Object.entries(SIGTYPE).map(([k, l]) => `<button class="chip ${S.sigF === k ? 'on' : ''}" data-sigf="${k}">${l}</button>`).join('');
}
function startLoops() {
  clearInterval(S.scanTimer); S.scanTimer = setInterval(() => document.hidden || scan(), S.interval * 1000);
  $('#radarTitle').textContent = `Radar meme coin, diperbarui setiap ${S.interval} detik`;
}
setInterval(() => document.querySelectorAll('time[data-t]').forEach(t => t.textContent = ago(+t.dataset.t)), 5000);
window.addEventListener('hashchange', route);

/* ───────── boot ───────── */
chips(); ticker(); route();
bnInit(); setInterval(loadAlpha, 6e5); if (TG.cfg.types.macro == null) { TG.cfg.types.macro = true; TG.save(); } mxLive(); mxLoad(); renderMxBar();
(async () => { await loadAlpha(); await discover(); await scan(); startLoops(); setInterval(smartScan, 25000); setTimeout(smartScan, 3000); S.discTimer = setInterval(async () => { if (!document.hidden) { await discover(); } }, 90000); })();
}
