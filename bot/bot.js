#!/usr/bin/env node
/* MemeScope Telegram bot — runs headless (GitHub Actions cron or any server).
   Reuses the web app's data layer, scoring engine and smart-money engine.
   Env: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID. Flags: --dry (print only), --loop <sec>. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const ctx = vm.createContext({ fetch, console, setTimeout, Date, Math, URLSearchParams });
for (const f of ['indicators', 'api', 'analysis', 'smart']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f + '.js'), 'utf8').replace(/^if \(typeof module.*$/m, ''), ctx, { filename: f + '.js' });
const { API, AN, SM } = vm.runInContext('({ API, AN, SM })', ctx);

const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const STATE = process.env.STATE_FILE || path.join(__dirname, 'state.json');
const DRY = process.argv.includes('--dry'), LOOP = +(process.argv[process.argv.indexOf('--loop') + 1] || 0) * (process.argv.includes('--loop') ? 1 : 0);
const TOKEN = process.env.TELEGRAM_BOT_TOKEN, CHAT = process.env.TELEGRAM_CHAT_ID;
if (!DRY && (!TOKEN || !CHAT)) { console.error('Set TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_ID (atau pakai --dry).'); process.exit(1); }

const n = x => +x || 0;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtU = x => { x = n(x); const a = Math.abs(x); return (x < 0 ? '-$' : '$') + (a >= 1e9 ? (a / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (a / 1e6).toFixed(2) + 'M' : a >= 1e3 ? (a / 1e3).toFixed(1) + 'K' : a.toFixed(2)); };
const fmtP = x => { x = +x; if (!x) return '—'; if (x >= 1) return x.toFixed(4).replace(/0+$/, '').replace(/\.$/, ''); if (x >= 0.001) return x.toPrecision(4); const s = x.toFixed(20).split('.')[1], z = s.match(/^0*/)[0].length; return '0.0' + String(z).split('').map(d => '₀₁₂₃₄₅₆₇₈₉'[d]).join('') + s.slice(z, z + 4); };
const short = a => a.slice(0, 4) + '…' + a.slice(-4);
const keyOf = (c, a) => c + ':' + (c === 'solana' ? a : a.toLowerCase());
const NOT_MEME = /\b(inc|corp|corporation|technologies|holdings|fund|etf|treasury|usd[ct]?|tether|wrapped|staked|bridged|gold|paxg|xaut|reserve)\b|^(trc20|erc20|bep20)$/i;
const MAJORS = new Set(['SOL', 'WSOL', 'ETH', 'WETH', 'BNB', 'WBNB', 'BTC', 'WBTC', 'CBBTC', 'ENA', 'AERO', 'JUP', 'RAY', 'CAKE', 'UNI', 'LINK', 'ARB', 'OP', 'TRX', 'TON', 'SUI', 'USD1', 'DAI', 'FDUSD', 'PYUSD', 'VIRTUAL']);
const isJunk = p => { const liq = n(p.liquidity?.usd), mc = n(p.marketCap || p.fdv), b = p.baseToken; return MAJORS.has(b.symbol.toUpperCase()) || NOT_MEME.test(b.name) || NOT_MEME.test(b.symbol) || (mc > 0 && liq > mc * 1.5) || (!mc && liq > 5e6); };

function load() { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return {}; } }
function save(st) { fs.writeFileSync(STATE, JSON.stringify(st)); }

async function tg(text) {
  if (DRY) { console.log('\n---\n' + text.replace(/<[^>]+>/g, '')); return; }
  for (let i = 0; i < 3; i++) {
    const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, { method: 'POST', body: new URLSearchParams({ chat_id: CHAT, text, parse_mode: 'HTML', disable_web_page_preview: 'true' }) });
    const d = await r.json().catch(() => ({}));
    if (d.ok) return; if (d.parameters?.retry_after) { await new Promise(x => setTimeout(x, d.parameters.retry_after * 1000)); continue; }
    console.error('Telegram:', d.description || r.status); return;
  }
}
const ICON = { watch: '👀',  score: '⭐', vol: '⚡', new: '🆕', buy: '🟢', pump: '🚀', dump: '🔻', risk: '⚠️', smart: '🧠', watch: '👀' };
let ALPHA = new Map();
const BCH = { BSC: 'bsc', Solana: 'solana', Base: 'base', Ethereum: 'ethereum', Arbitrum: 'arbitrum' };
const bnLine = p => { const b = ALPHA.get(keyOf(p.chainId, p.baseToken.address)); return b?.spot ? `\n🟡 Ada di Binance Spot (${esc(b.cex)}/USDT)` : b?.alpha ? '\n🟡 Bisa dibeli via Binance Alpha' : ''; };
const msg = (p, sc, type, title, detail) => `${ICON[type]} <b>${esc(p.baseToken.symbol)}</b> · ${esc(p.chainId)}\n<b>${esc(title)}</b>\n${esc(detail)}\n\n💲 $${fmtP(p.priceUsd)} · 5m ${n(p.priceChange?.m5).toFixed(1)}% · 1j ${n(p.priceChange?.h1).toFixed(1)}%\n💧 Liq ${fmtU(p.liquidity?.usd)} · MC ${fmtU(p.marketCap || p.fdv)} · Vol 24j ${fmtU(p.volume?.h24)}\n📊 Skor ${sc.total} (${sc.sig[0]}) · Risiko ${sc.risk}${bnLine(p)}\n<code>${esc(p.baseToken.address)}</code>\n<a href="${esc(cfg.appUrl)}#token/${esc(p.chainId)}/${esc(p.pairAddress)}">Analisis MemeScope</a> · <a href="${esc(p.url)}">DexScreener</a>`;

async function run() {
  const st = load(); st.rows ||= {}; st.lastSig ||= {}; st.smart ||= {}; st.seen ||= {};
  const firstRun = !Object.keys(st.rows).length;
  (cfg.trackWallets || []).forEach(w => { const a = w.address || w; const s = st.smart[a] ||= { addr: a, chain: w.chain || 'solana', wins: [], first: Date.now() }; s.manual = true; });
  try { ALPHA = new Map(); (await API.bnAlpha()).forEach(x => { const c = BCH[x.chainName]; if (c && x.contractAddress && (x.listingCex || !x.offline)) ALPHA.set(keyOf(c, x.contractAddress), { spot: !!x.listingCex, alpha: !x.offline, cex: x.cexCoinName || x.symbol }); }); } catch { }
  // 1) discovery
  const seeds = new Map(), add = (c, a, src) => c && a && (cfg.chains.includes(c) || src === 'watch') && seeds.set(keyOf(c, a), { c, a });
  (await API.discovery().catch(() => [])).forEach(x => add(x.chain, x.addr, x.src));
  for (const c of cfg.chains) for (const kind of ['trending_pools', 'new_pools']) (await API.gtPools(c, kind).catch(() => [])).forEach(x => add(x.chain, x.addr, 'gt'));
  (cfg.watchTokens || []).forEach(w => add(w.chain, w.address, 'watch'));
  const watchSet = new Set((cfg.watchTokens || []).map(w => keyOf(w.chain, w.address)));
  // 2) pairs + scoring
  const byChain = {}; seeds.forEach(s => (byChain[s.c] ||= []).push(s.a));
  const rows = [];
  for (const [c, addrs] of Object.entries(byChain)) {
    const best = {};
    (await API.tokensPairs(c, addrs)).forEach(p => { const k = keyOf(c, p.baseToken.address); if (seeds.has(k) && (!best[k] || n(p.liquidity?.usd) > n(best[k].liquidity?.usd))) best[k] = p; });
    Object.entries(best).forEach(([k, p]) => { if (!watchSet.has(k) && (isJunk(p) || n(p.liquidity?.usd) < cfg.minLiquidity)) return; rows.push({ k, p, sc: AN.score(p) }); });
  }
  console.log(`${seeds.size} kandidat, ${rows.length} token lolos filter`);
  // 3) signals
  const out = [], S = cfg.signals;
  const sig = (r, type, title, detail, force) => { const id = r.k + type; if (!S[type] || (!force && Date.now() - (st.lastSig[id] || 0) < 45 * 60e3)) return; st.lastSig[id] = Date.now(); out.push({ pri: { smart: 0, watch: 1, score: 2, pump: 3, vol: 4, new: 5, dump: 6, buy: 7, risk: 8 }[type], text: msg(r.p, r.sc, type, title, detail) }); };
  for (const r of rows) {
    const prev = st.rows[r.k], m = r.sc.m, p = r.p;
    if (!firstRun) {
      if (r.sc.total >= cfg.minScoreStrongBuy && (!prev || prev.total < cfg.minScoreStrongBuy)) sig(r, 'score', `Masuk zona Strong Buy · skor ${r.sc.total}`, `Momentum ${r.sc.mom} · likuiditas ${r.sc.liq} · hype ${r.sc.hype} · risiko ${r.sc.risk}`);
      if (m.accel5 > 3 && n(m.v.m5) > 3000) sig(r, 'vol', `Lonjakan volume ${m.accel5.toFixed(1)}×`, `Volume 5m ${fmtU(m.v.m5)} vs laju 1 jam ${fmtU(n(m.v.h1) / 12)}/5m`);
      if (m.ageH != null && m.ageH < 1 && m.liq > 15000 && !prev) sig(r, 'new', `Pair baru dengan likuiditas ${fmtU(m.liq)}`, `${m.tx1} transaksi dalam 1 jam pertama`);
      if (m.bs5 > 3 && m.b('m5') + m.s('m5') > 25) sig(r, 'buy', `Gelombang beli ${m.b('m5')}:${m.s('m5')} (5m)`, `Harga 5m ${n(m.pc.m5).toFixed(1)}%`);
      if (prev) {
        const d = (n(p.priceUsd) / prev.price - 1) * 100, mins = Math.round((Date.now() - prev.t) / 6e4);
        if (d > 15) sig(r, 'pump', `Naik +${d.toFixed(1)}% dalam ${mins} menit`, `Volume 1j ${fmtU(m.v.h1)}`);
        if (d < -20) sig(r, 'dump', `Turun ${d.toFixed(1)}% dalam ${mins} menit`, `Cek keamanan & likuiditas`);
        if (prev.risk < 80 && r.sc.risk >= 80) sig(r, 'risk', 'Risiko masuk zona bahaya', r.sc.why.filter(w => w[0] === 'bad').map(w => w[1]).slice(0, 2).join(' · '));
        if (watchSet.has(r.k) && Math.abs(d) >= 10) sig(r, 'watch', `Watchlist bergerak ${d > 0 ? '+' : ''}${d.toFixed(1)}%`, `dalam ${mins} menit`);
      }
    }
    st.rows[r.k] = { price: n(p.priceUsd), total: r.sc.total, risk: r.sc.risk, t: Date.now() };
  }
  // 4) smart money: scan trades of hot young tokens (+ watchlist)
  const hot = rows.filter(r => API.GT_NET[r.p.chainId] && (watchSet.has(r.k) || (r.sc.m.ageH != null && r.sc.m.ageH < 72 && (n(r.p.priceChange?.h6) >= 40 || n(r.p.priceChange?.h24) >= 80 || n(r.p.priceChange?.h1) >= 20))))
    .sort((a, b) => watchSet.has(b.k) - watchSet.has(a.k) || b.sc.total - a.sc.total).slice(0, cfg.smartTokensPerRun);
  let learned = 0;
  for (const r of hot) {
    const tr = await API.trades(r.p.chainId, r.p.pairAddress).catch(() => []); if (!tr.length) continue;
    const price = n(r.p.priceUsd), ws = SM.wallets(tr, price, r.sc.m.liq);
    const buys = firstRun ? [] : SM.smartBuys(st.smart, tr, st.seen, 20 * 60e3);
    if (firstRun) SM.smartBuys(st.smart, tr, st.seen, 20 * 60e3);
    const minP = Math.min(...tr.map(t => n(t.kind === 'buy' ? t.price_to_in_usd : t.price_from_in_usd)).filter(x => x > 0));
    learned += SM.learn(st.smart, { chain: r.p.chainId, pair: r.p.pairAddress, sym: r.p.baseToken.symbol }, ws, minP, price);
    if (buys.length) {
      const who = [...new Set(buys.map(b => b.wallet.addr))].slice(0, 3).map(a => `${short(a)} (${st.smart[a].wins.length} menang${st.smart[a].manual ? ', dilacak' : ''})`).join(', ');
      sig(r, 'smart', `Smart money masuk: ${buys.length} pembelian, ${fmtU(buys.reduce((a, b) => a + b.usd, 0))}`, who, true);
    }
  }
  SM.prune(st.smart, 1500);
  // 5) Binance Spot: every liquid USDT pair, scored with the web app's Binance formula
  const BC = cfg.binance || {};
  if (BC.enabled !== false) {
    try {
      const prods = await API.bnSpot(), tick = await API.bnTicker(), tk = Object.fromEntries(tick.map(t => [t.symbol, t]));
      const favs = new Set((BC.favorites || []).map(x => x.toUpperCase().replace(/USDT$/, '') + 'USDT'));
      const coins = prods.filter(x => !x.tags.some(t => ['stablecoin', 'bStocks', 'tCommodities'].includes(t)) && tk[x.s] && (favs.has(x.s) || +tk[x.s].quoteVolume >= (BC.minQuoteVolume ?? 2e6)))
        .filter(x => !BC.categories?.length || favs.has(x.s) || x.tags.some(t => BC.categories.includes(t)))
        .sort((a, b) => favs.has(b.s) - favs.has(a.s) || +tk[b.s].quoteVolume - +tk[a.s].quoteVolume).slice(0, BC.maxCoins ?? 150);
      st.bn ||= {};
      for (const x of coins) {
        let k; try { k = await API.bnKlines(x.s, '1h', 120); } catch { continue; }
        const t = tk[x.s], r = { s: x.s, b: x.b, price: +t.lastPrice, ch24: +t.priceChangePercent, qv: +t.quoteVolume };
        AN.bnMetrics(r, k); const sc = AN.bnScore(r), prev = st.bn[x.s], fav = favs.has(x.s);
        const bsig = (type, title, detail) => { const id = 'bn:' + x.s + type; if (!S[type] || Date.now() - (st.lastSig[id] || 0) < 90 * 60e3) return; st.lastSig[id] = Date.now();
          out.push({ pri: fav ? 0 : { score: 2, pump: 3, vol: 4, dump: 6 }[type], text: `${ICON[type]} <b>${esc(x.b)}</b> · Binance Spot${fav ? ' ★' : ''}${x.tags.includes('Meme') ? ' · Meme' : ''}\n<b>${esc(title)}</b>\n${esc(detail)}\n\n💲 $${fmtP(r.price)} · 1j ${r.ch1.toFixed(2)}% · 4j ${r.ch4.toFixed(2)}% · 24j ${r.ch24.toFixed(2)}%\n📊 Skor ${sc.total} (${sc.sig[0]}) · RSI 1j ${r.rsi.toFixed(0)} · Vol 24j ${fmtU(r.qv)}\n<a href="${esc(cfg.appUrl)}#token/binance/${esc(x.s)}">Analisis MemeScope</a> · <a href="https://www.binance.com/en/trade/${esc(x.b)}_USDT?type=spot">Trade di Binance</a>` }); };
        if (prev && !firstRun) {
          if (sc.total >= cfg.minScoreStrongBuy && prev.total < cfg.minScoreStrongBuy) bsig('score', `Masuk zona Strong Buy · skor ${sc.total}`, `Momentum ${sc.mom} · teknikal ${sc.tech} · volume relatif ${r.rvol.toFixed(1)}×`);
          if (r.rvol > 3 && r.ch1 > 0.5) bsig('vol', `Lonjakan volume ${r.rvol.toFixed(1)}× rata-rata`, `Taker membeli ${(r.buy * 100).toFixed(0)}% volume 3 jam`);
          if (r.ch1 > 5) bsig('pump', `Breakout +${r.ch1.toFixed(1)}% dalam 1 jam`, `RSI 1j ${r.rsi.toFixed(0)}`);
          if (r.ch1 < -5) bsig('dump', `Turun ${r.ch1.toFixed(1)}% dalam 1 jam`, `RSI 1j ${r.rsi.toFixed(0)}`);
        }
        st.bn[x.s] = { total: sc.total, t: Date.now() };
      }
      console.log(`Binance: ${coins.length} koin dipindai`);
    } catch (e) { console.error('Binance:', e.message); }
  }
  // 5b) Binance Futures: TradFi perpetuals (stocks, gold, oil, FX, ETFs) and optionally crypto perps
  const FC = cfg.futures || {};
  if (FC.enabled !== false) {
    try {
      const info = await API.fInfo(), tick = await API.fTicker(), tk = Object.fromEntries(tick.map(t => [t.symbol, t]));
      const fund = Object.fromEntries((await API.fPremium().catch(() => [])).map(p => [p.symbol, +p.lastFundingRate * 100]));
      const favs = new Set((FC.favorites || []).map(x => x.toUpperCase().replace(/USDT$/, '') + 'USDT'));
      const KIND = x => x.type === 'COMMODITY' ? 'Komoditas' : x.type === 'FX' ? 'Forex' : x.type === 'PREMARKET' ? 'Pre-IPO' : /EQUITY/.test(x.type) ? 'Saham' : 'Crypto Futures';
      const list = info.filter(x => tk[x.s] && (favs.has(x.s) || ((x.tradfi ? FC.tradfi !== false : FC.crypto === true) && +tk[x.s].quoteVolume >= (FC.minQuoteVolume ?? 2e7))))
        .sort((a, b) => favs.has(b.s) - favs.has(a.s) || +tk[b.s].quoteVolume - +tk[a.s].quoteVolume).slice(0, FC.maxContracts ?? 80);
      st.fut ||= {};
      for (const x of list) {
        let k; try { k = await API.fKlines(x.s, '1h', 120); } catch { continue; }
        const t = tk[x.s], r = { s: x.s, b: x.b, price: +t.lastPrice, ch24: +t.priceChangePercent, qv: +t.quoteVolume };
        AN.bnMetrics(r, k); const sc = AN.bnScore(r), prev = st.fut[x.s], fav = favs.has(x.s), big = x.tradfi ? 2.5 : 5;
        const fsig = (type, title, detail) => { const id = 'f:' + x.s + type; if (!S[type] || Date.now() - (st.lastSig[id] || 0) < 90 * 60e3) return; st.lastSig[id] = Date.now();
          out.push({ pri: fav ? 0 : { score: 2, pump: 3, vol: 4, dump: 6 }[type], text: `${ICON[type]} <b>${esc(x.b)}</b> · Binance Futures · ${KIND(x)}${fav ? ' ★' : ''}\n<b>${esc(title)}</b>\n${esc(detail)}\n\n💲 $${fmtP(r.price)} · 1j ${r.ch1.toFixed(2)}% · 4j ${r.ch4.toFixed(2)}% · 24j ${r.ch24.toFixed(2)}%\n📊 Skor ${sc.total} (${sc.sig[0]}) · RSI 1j ${r.rsi.toFixed(0)} · funding ${(fund[x.s] ?? 0).toFixed(4)}%\n<a href="${esc(cfg.appUrl)}#token/bfut/${esc(x.s)}">Analisis MemeScope</a> · <a href="https://www.binance.com/en/futures/${esc(x.s)}">Trade di Binance Futures</a>` }); };
        if (prev && !firstRun) {
          if (sc.total >= cfg.minScoreStrongBuy && prev.total < cfg.minScoreStrongBuy) fsig('score', `Masuk zona Strong Buy · skor ${sc.total}`, `Momentum ${sc.mom} · teknikal ${sc.tech} · volume relatif ${r.rvol.toFixed(1)}×`);
          if (r.rvol > 3 && r.ch1 > 0.3) fsig('vol', `Lonjakan volume ${r.rvol.toFixed(1)}× rata-rata`, `Taker membeli ${(r.buy * 100).toFixed(0)}% volume 3 jam`);
          if (r.ch1 > big) fsig('pump', `Breakout +${r.ch1.toFixed(1)}% dalam 1 jam`, `RSI 1j ${r.rsi.toFixed(0)}`);
          if (r.ch1 < -big) fsig('dump', `Turun ${r.ch1.toFixed(1)}% dalam 1 jam`, `RSI 1j ${r.rsi.toFixed(0)}`);
        }
        st.fut[x.s] = { total: sc.total, t: Date.now() };
      }
      console.log(`Binance Futures: ${list.length} kontrak dipindai`);
    } catch (e) { console.error('Binance Futures:', e.message); }
  }
  // 6) send + persist
  out.sort((a, b) => a.pri - b.pri);
  for (const m of out.slice(0, cfg.maxMessagesPerRun)) await tg(m.text);
  const day = Date.now() - 864e5, hr2 = Date.now() - 72e5;
  for (const k in st.rows) if (st.rows[k].t < day) delete st.rows[k];
  for (const k in st.lastSig) if (st.lastSig[k] < day) delete st.lastSig[k];
  for (const k in st.seen) if (st.seen[k] < hr2) delete st.seen[k];
  save(st);
  console.log(`${out.length} sinyal (${Math.min(out.length, cfg.maxMessagesPerRun)} dikirim), ${hot.length} pool dipindai untuk smart money, ${learned} kemenangan baru, ${Object.values(st.smart).filter(SM.isSmart).length} wallet smart${firstRun ? ' · run pertama: hanya merekam data dasar' : ''}`);
}

(async () => {
  do { try { await run(); } catch (e) { console.error(e); } if (LOOP) await new Promise(r => setTimeout(r, LOOP * 1000)); } while (LOOP);
})();
