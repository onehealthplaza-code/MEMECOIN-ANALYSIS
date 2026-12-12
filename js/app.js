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
const TGI = { score: '⭐', vol: '⚡', new: '🆕', buy: '🟢', pump: '🚀', dump: '🔻', risk: '⚠️', smart: '🧠', alert: '🔔' };
function tgMsg(row, icon, title, detail) {
  const p = row.pair, sc = row.sc;
  return `${icon} <b>${esc(p.baseToken.symbol)}</b> · ${esc(p.chainId)}\n<b>${esc(title)}</b>\n${esc(detail)}\n\n💲 $${fmtP(p.priceUsd)} · 5m ${n(p.priceChange?.m5).toFixed(1)}% · 1j ${n(p.priceChange?.h1).toFixed(1)}%\n💧 Liq ${fmtU(p.liquidity?.usd)} · MC ${fmtU(p.marketCap || p.fdv)} · Vol 24j ${fmtU(p.volume?.h24)}\n📊 Skor ${sc.total} (${sc.sig[0]}) · Risiko ${sc.risk}\n<code>${esc(p.baseToken.address)}</code>\n<a href="${esc(APP)}#token/${esc(p.chainId)}/${esc(p.pairAddress)}">Analisis MemeScope</a> · <a href="${esc(p.url)}">DexScreener</a>`;
}
function tgSig(row, type, title, detail) {
  if (!TG.ready() || (S.first && type !== 'smart') || !TG.cfg.types[type]) return;
  if (TG.cfg.watchOnly && type !== 'smart' && !isWatched(row.k)) return;
  TG.send(tgMsg(row, TGI[type] || '📈', title, detail));
}
const SIGTYPE = { all: 'Semua', score: 'Skor', vol: 'Volume', new: 'Pair baru', buy: 'Tekanan beli', pump: 'Breakout', dump: 'Dump', risk: 'Risiko', smart: 'Smart money' };
const icCls = t => ({ score: 'hot', vol: 'hot', new: 'new', buy: 'up', pump: 'up', dump: 'dn', risk: 'dn', smart: 'smart' }[t]);
function feedHTML(list) {
  if (!list.length) return `<div class="empty">Belum ada sinyal. Radar sedang memantau ${S.rows.size} token…</div>`;
  return list.map(e => `<div class="ev" data-go="${esc(e.chain)}/${esc(e.pair)}" role="button" tabindex="0"><span class="ic ${icCls(e.type)}">${e.ic}</span><p><b>${esc(e.sym)}</b> <span class="ch">${esc(e.chain)}</span> ${esc(e.title)}<span class="d">${esc(e.detail)}</span></p><time data-t="${e.t}">${ago(e.t)}</time></div>`).join('');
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
    if (S.src !== 'all' && !r.src.has(S.src)) return false;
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
  const tags = (m.ageH != null && m.ageH < 24 ? '<span class="tag new">BARU</span>' : '') + (src.has('boost') ? '<span class="tag boost">BOOST</span>' : '') + (r.sc.total >= 72 ? '<span class="tag hot">HOT</span>' : '');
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
  if (S.token) opts.set(S.token.k, S.token.sym + ' · ' + S.token.chain);
  const cur = $('#aTok').value; $('#aTok').innerHTML = [...opts].map(([k, l]) => `<option value="${esc(k)}">${esc(l)}</option>`).join(''); if (cur) $('#aTok').value = cur;
  $('#alertB').innerHTML = S.alerts.length ? S.alerts.map((a, i) => `<tr><td style="font-family:var(--sans)"><b>${esc(a.sym)}</b> <span class="ch">${esc(a.k.split(':')[0])}</span></td><td>${alertTxt(a)}</td><td>${a.fired ? `<span class="up">Terpicu ${new Date(a.fired).toLocaleTimeString()}</span>` : '<span class="mute">Aktif</span>'}</td><td>${a.fired ? `<button class="btn" data-rearm="${i}">Aktifkan lagi</button> ` : ''}<button class="btn" data-del="${i}">Hapus</button></td></tr>`).join('') : '<tr><td colspan="4" class="empty">Belum ada alert.</td></tr>';
}
function renderAll() {
  const v = curView();
  if (v === 'radar') renderRadar(); if (v === 'heatmap') renderHeat(); if (v === 'signals') renderSignals(); if (v === 'watch') renderWatch(); if (v === 'alerts') { renderAlerts(); renderTG(); } if (v === 'smart') renderSmart();
  $('#sigCount').textContent = S.feed.length; $('#watchCount').textContent = S.watch.length; $('#alertCount').textContent = S.alerts.filter(a => !a.fired).length;
}
function setLive(ok) { $('#dot').classList.toggle('off', !ok); $('#liveTxt').textContent = ok ? 'Live · ' + new Date().toLocaleTimeString() : 'Koneksi terganggu, mencoba lagi…'; }

/* ───────── token deep-dive ───────── */
const T = {}; // chart handles
async function openToken(chain, pairAddr) {
  clearInterval(S.pairTimer); clearInterval(S.candleTimer);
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
  const t = S.token; if (!t || curView() !== 'token') return;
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
      <div class="panel"><div class="ph"><h2>Pasar &amp; likuiditas</h2></div><div id="mktBox"></div></div>
      <div class="panel"><div class="ph"><h2>Keamanan kontrak</h2><small class="mute" id="secSrc"></small></div><div id="secBox"><div class="skel"></div></div></div>
      <div class="panel"><div class="ph"><h2>Statistik &amp; proyeksi Monte Carlo</h2></div><div id="statBox" class="mute">Menunggu candle…</div></div>
      <div class="panel"><div class="ph"><h2>Support, resistance &amp; Fibonacci</h2></div><div id="lvlBox" class="mute">Menunggu candle…</div></div>
    </div>
  </div>`;
}
function renderTokenHead() {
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
  const t = S.token; if (!t) return; const p = t.p;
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
  slip();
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
  let k; try { k = await API.ohlcv(t.chain, t.pairAddr, tf); } catch (e) { $('#legend').textContent = 'Candle tidak tersedia untuk pair ini (' + e.message.split(' ')[0] + ').'; return; }
  if (t !== S.token || tf !== t.tf) return;
  t.k = k; drawCandles(fit);
}
function drawCandles(fit) {
  const t = S.token, k = t.k; if (!k?.length) { $('#legend').textContent = 'Belum ada data candle.'; return; }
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
  const t = S.token; if (!t?.k?.length || !T.candle || !price) return; const l = t.k.at(-1);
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
  const t = S.token, k = t.k; if (!k || k.length < 20) return;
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
  const t = S.token; if (!t) return; let tr;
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
    box.innerHTML = ps.length ? ps.map(p => `<button data-go="${esc(p.chainId)}/${esc(p.pairAddress)}">${avatar(p.info?.imageUrl, p.baseToken.symbol)}<span style="flex:1"><b>${esc(p.baseToken.symbol)}</b> <span class="mute">/${esc(p.quoteToken.symbol)}</span><span class="ch">${esc(p.chainId)}</span><br><small class="mute">${esc(p.baseToken.name)} · ${esc(p.dexId)}</small></span><span class="num" style="text-align:right">$${fmtP(p.priceUsd)}<br><small class="mute">liq ${fmtU(p.liquidity?.usd)} · ${pct(p.priceChange?.h24, 0)}</small></span></button>`).join('') : '<div class="empty">Tidak ditemukan.</div>';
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
  ['Batasan', '<p>Semua data berasal dari API publik gratis dan dapat tertunda beberapa detik. Skor adalah alat penyaring, bukan rekomendasi investasi. Meme coin bisa kehilangan 100% nilainya dalam hitungan menit.</p>']
];
$('#methodBox').innerHTML = METHOD.map(([h, b]) => `<div class="panel"><h2 style="margin-bottom:8px">${h}</h2>${b}</div>`).join('');

/* ───────── routing ───────── */
const curView = () => { const h = location.hash.slice(1); if (h.startsWith('token')) return 'token'; return ['radar', 'heatmap', 'signals', 'smart', 'watch', 'alerts', 'method'].includes(h) ? h : 'radar'; };
function route() {
  const h = location.hash.slice(1), v = curView();
  document.querySelectorAll('.view').forEach(e => e.classList.toggle('on', e.id === 'v-' + v));
  document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
  if (v === 'token') { const [, c, p] = h.split('/'); if (c && p && (!S.token || S.token.pairAddr !== p)) openToken(c, p); else if (S.token) setTimeout(() => [T.c, T.r, T.m].forEach(x => x?.timeScale()), 0); }
  else { document.title = 'MemeScope — Analisis Meme Coin Real-time'; }
  renderAll(); window.scrollTo(0, 0);
}
const go = s => { const [c, p] = s.split('/'); location.hash = `token/${c}/${p}`; $('#sres').classList.remove('on'); };

/* ───────── events ───────── */
document.addEventListener('click', e => {
  const st = e.target.closest('[data-star]');
  if (st) { e.stopPropagation(); const r = S.rows.get(st.dataset.star); const [c, a] = st.dataset.star.split(':'); const w = S.watch.find(x => keyOf(x.chain, x.addr) === st.dataset.star); toggleWatch(c, r?.pair.baseToken.address || w?.addr || a, r?.pair.pairAddress || w?.pair, r?.pair.baseToken.symbol || w?.sym, r?.pair.info?.imageUrl || w?.img); return; }
  const g = e.target.closest('[data-go]'); if (g && !e.target.closest('a')) { go(g.dataset.go); return; }
  if (e.target.closest('#tStar')) { const t = S.token; toggleWatch(t.chain, t.addr, t.pairAddr, t.sym, t.p.info?.imageUrl); return; }
  if (e.target.closest('#copyAddr')) { navigator.clipboard?.writeText(S.token.addr).then(() => toast('Alamat token disalin'), () => toast(esc(S.token.addr))); return; }
  const tf = e.target.closest('[data-tf]'); if (tf) { S.token.tf = tf.dataset.tf; store.set('tf', S.token.tf); document.querySelectorAll('#tfBtns button').forEach(b => b.classList.toggle('on', b === tf)); $('#legend').textContent = 'Memuat candle…'; loadCandles(true); return; }
  const ind = e.target.closest('[data-ind]'); if (ind) { const k = ind.dataset.ind; S.token.ind[k] = !S.token.ind[k]; store.set('ind', S.token.ind); ind.classList.toggle('on'); drawCandles(false); return; }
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
  if (e.key === 'Enter' && e.target.matches('.ev,[data-go]')) go(e.target.dataset.go);
  if (e.key === 'Escape') $('#sres').classList.remove('on');
});
document.addEventListener('input', e => { if (e.target.id === 'slipIn') slip(); });
$('#q').addEventListener('input', e => { clearTimeout(sTimer); sTimer = setTimeout(() => doSearch(e.target.value.trim()), 300); });
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') { const b = $('#sres button'); if (b) go(b.dataset.go); } if (e.key === 'ArrowDown') { e.preventDefault(); $('#sres button')?.focus(); } });
$('#sres').addEventListener('keydown', e => { if (e.key === 'ArrowDown') { e.preventDefault(); e.target.nextElementSibling?.focus(); } if (e.key === 'ArrowUp') { e.preventDefault(); (e.target.previousElementSibling || $('#q')).focus(); } });
['#fLiq', '#fAge', '#fSig'].forEach(s => $(s).addEventListener('change', renderRadar));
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
const TGT = { score: 'Strong Buy', vol: 'Lonjakan volume', new: 'Pair baru', buy: 'Gelombang beli', pump: 'Breakout', dump: 'Dump', risk: 'Risiko', smart: 'Smart money', alert: 'Alert harga' };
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
  $('#srcChips').innerHTML = [['all', 'Semua'], ['trending', 'Trending'], ['new', 'Baru'], ['boost', 'Boosted']].map(([k, l]) => `<button class="chip ${S.src === k ? 'on' : ''}" data-src="${k}">${l}</button>`).join('');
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
(async () => { await discover(); await scan(); startLoops(); setInterval(smartScan, 25000); setTimeout(smartScan, 3000); S.discTimer = setInterval(async () => { if (!document.hidden) { await discover(); } }, 90000); })();
}
