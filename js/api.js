/* Data layer: DexScreener, GeckoTerminal, RugCheck, Honeypot.is, Binance — all public, CORS-enabled */
const API = (() => {
  const DS = 'https://api.dexscreener.com', GT = 'https://api.geckoterminal.com/api/v2';
  const cache = new Map();
  const stats = { calls: 0, errors: 0, last: null };
  /* GeckoTerminal allows ~30 calls/min: serialize its calls through a priority queue */
  const q = []; let busy = false, lastGT = 0;
  function gtSlot(prio) { return new Promise(res => { q.push({ res, prio }); q.sort((a, b) => b.prio - a.prio); pump(); }); }
  async function pump() {
    if (busy || !q.length) return; busy = true;
    const wait = Math.max(0, lastGT + 2200 - Date.now()); await new Promise(r => setTimeout(r, wait));
    lastGT = Date.now(); busy = false; q.shift().res(); pump();
  }
  async function get(url, ttl = 0, prio = 0, retry = 1) {
    const hit = cache.get(url); if (hit && Date.now() - hit.t < ttl) return hit.d;
    if (url.startsWith(GT)) await gtSlot(prio);
    stats.calls++;
    let r;
    try { r = await fetch(url, { headers: { accept: 'application/json' } }); }
    catch (e) { if (retry) { await new Promise(x => setTimeout(x, 2500)); return get(url + (url.includes('?') ? '&' : '?') + 'cb=' + (Date.now() / 3e4 | 0), ttl, prio, retry - 1); } stats.errors++; throw e; }
    if (r.status === 429 && retry) { await new Promise(x => setTimeout(x, 6000)); return get(url, ttl, prio, retry - 1); }
    if (!r.ok) { stats.errors++; throw new Error(r.status + ' ' + url); }
    const d = await r.json(); cache.set(url, { t: Date.now(), d }); stats.last = Date.now(); return d;
  }
  const GT_NET = { solana: 'solana', ethereum: 'eth', bsc: 'bsc', base: 'base', arbitrum: 'arbitrum', polygon: 'polygon_pos', avalanche: 'avax', sui: 'sui-network', ton: 'ton', tron: 'tron' };
  const DS_NET = Object.fromEntries(Object.entries(GT_NET).map(([a, b]) => [b, a]));
  const HP_CHAIN = { ethereum: 1, bsc: 56, base: 8453, arbitrum: 42161 };
  const chunk = (a, n) => a.reduce((o, x, i) => (i % n ? o[o.length - 1].push(x) : o.push([x]), o), []);

  async function tokensPairs(chain, addrs) {
    const out = [];
    for (const c of chunk([...new Set(addrs)], 30)) {
      try { out.push(...await get(`${DS}/tokens/v1/${chain}/${c.join(',')}`, 8000)); } catch (e) { console.warn(e); }
    }
    return out;
  }
  async function discovery() {
    const [boostTop, boostNew, profiles] = await Promise.allSettled([
      get(`${DS}/token-boosts/top/v1`, 55000), get(`${DS}/token-boosts/latest/v1`, 55000), get(`${DS}/token-profiles/latest/v1`, 55000)]);
    const seeds = [];
    const add = (arr, src) => (arr.status === 'fulfilled' ? arr.value : []).forEach(x => x.tokenAddress && seeds.push({ chain: x.chainId, addr: x.tokenAddress, src, boost: x.totalAmount || x.amount || 0, profile: x }));
    add(boostTop, 'boost'); add(boostNew, 'boost'); add(profiles, 'profile');
    return seeds;
  }
  async function gtPools(chain, kind) {
    const net = GT_NET[chain]; if (!net) return [];
    const d = await get(`${GT}/networks/${net}/${kind}?page=1`, 55000);
    return (d.data || []).map(p => ({ chain, addr: (p.relationships?.base_token?.data?.id || '').split('_').slice(1).join('_'), src: kind === 'new_pools' ? 'new' : 'trending' })).filter(x => x.addr);
  }
  const search = q => get(`${DS}/latest/dex/search?q=${encodeURIComponent(q)}`, 5000).then(d => d.pairs || []);
  const pair = (chain, addr) => get(`${DS}/latest/dex/pairs/${chain}/${addr}`, 4000).then(d => (d.pairs || d.pair && [d.pair] || [])[0]);
  async function ohlcv(chain, pool, tf) {
    const net = GT_NET[chain]; if (!net) throw new Error('Chain tidak didukung untuk chart');
    const map = { '1m': ['minute', 1], '5m': ['minute', 5], '15m': ['minute', 15], '1h': ['hour', 1], '4h': ['hour', 4], '1d': ['day', 1] }[tf];
    const d = await get(`${GT}/networks/${net}/pools/${pool}/ohlcv/${map[0]}?aggregate=${map[1]}&limit=300&currency=usd`, 10000, 2);
    return (d.data?.attributes?.ohlcv_list || []).map(r => ({ t: r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] })).sort((a, b) => a.t - b.t).filter((x, i, a) => !i || x.t !== a[i - 1].t);
  }
  async function trades(chain, pool) {
    const net = GT_NET[chain]; if (!net) return [];
    const d = await get(`${GT}/networks/${net}/pools/${pool}/trades`, 5000, 1);
    return (d.data || []).map(x => x.attributes);
  }
  async function security(chain, token) {
    if (chain === 'solana') {
      const r = await get(`https://api.rugcheck.xyz/v1/tokens/${token}/report`, 60000);
      const top = (r.topHolders || []).filter(h => !(r.knownAccounts?.[h.owner]?.type === 'AMM'));
      const lp = (r.markets || []).reduce((m, x) => Math.max(m, x.lp?.lpLockedPct || 0), 0);
      return {
        src: 'RugCheck', score: r.score_normalised, rugged: r.rugged,
        mintAuth: !!r.token?.mintAuthority, freezeAuth: !!r.token?.freezeAuthority, mutable: !!r.tokenMeta?.mutable,
        holders: r.totalHolders, top10: top.slice(0, 10).reduce((s, h) => s + (h.pct || 0), 0), lpLocked: lp,
        insiders: (r.topHolders || []).filter(h => h.insider).length, creatorPct: r.creatorBalance && r.token?.supply ? r.creatorBalance / r.token.supply * 100 : 0,
        launchpad: r.launchpad?.name || r.deployPlatform || '', transferFee: r.transferFee?.pct || 0,
        risks: (r.risks || []).map(x => ({ name: x.name, level: x.level, desc: x.description })), top: top.slice(0, 10)
      };
    }
    if (HP_CHAIN[chain]) {
      const r = await get(`https://api.honeypot.is/v2/IsHoneypot?address=${token}&chainID=${HP_CHAIN[chain]}`, 60000);
      return {
        src: 'Honeypot.is', honeypot: r.honeypotResult?.isHoneypot, buyTax: r.simulationResult?.buyTax, sellTax: r.simulationResult?.sellTax,
        holders: r.token?.totalHolders, openSource: r.contractCode?.openSource, proxy: r.contractCode?.isProxy, riskLevel: r.summary?.riskLevel, risk: r.summary?.risk,
        risks: (r.summary?.flags || r.flags || []).map(f => ({ name: f.flag || f, level: f.severity || 'warn', desc: f.description || '' }))
      };
    }
    return null;
  }
  /* ── Binance (spot data API is CORS-open; futures may be geo-restricted for some regions) ── */
  const BN = 'https://data-api.binance.vision/api/v3', BW = 'https://www.binance.com/bapi';
  /* every Binance Spot USDT pair, with Binance's own category tags */
  const bnSpot = () => get(`${BW}/asset/v2/public/asset-service/product/get-products?includeEtf=true`, 6e5)
    .then(d => (d.data || []).filter(x => x.q === 'USDT' && x.st === 'TRADING' && x.b !== 'EUR').map(x => ({ s: x.s, b: x.b, name: x.an, tags: (x.tags || []).filter(Boolean), mc: +x.cs * +x.c || 0 })));
  const bnAlpha = (ttl = 6e5) => get(`${BW}/defi/v1/public/wallet-direct/buw/wallet/cex/alpha/all/token/list`, ttl).then(d => d.data || []);
  const bnKlines = (sym, tf, limit = 300) => get(`${BN}/klines?symbol=${sym}&interval=${tf}&limit=${limit}`, 5000)
    .then(a => a.map(r => ({ t: r[0] / 1000, o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[7], tb: +r[10] })));
  const bnDepth = sym => get(`${BN}/depth?symbol=${sym}&limit=500`, 2000);
  const bnTicker = syms => get(`${BN}/ticker/24hr` + (syms ? `?symbols=${encodeURIComponent(JSON.stringify(syms))}` : ''), 5000);
  async function bnFutures(base) {
    const F = 'https://fapi.binance.com', cands = [base + 'USDT', '1000' + base + 'USDT'];
    let only400 = true;
    for (const s of cands) {
      try {
        const pi = await get(`${F}/fapi/v1/premiumIndex?symbol=${s}`, 3e4);
        const [oi, ls] = await Promise.all([get(`${F}/futures/data/openInterestHist?symbol=${s}&period=1h&limit=25`, 6e4).catch(() => []), get(`${F}/futures/data/topLongShortPositionRatio?symbol=${s}&period=1h&limit=2`, 6e4).catch(() => [])]);
        return { sym: s, funding: +pi.lastFundingRate * 100, next: pi.nextFundingTime, mark: +pi.markPrice, oiNow: +(oi.at(-1)?.sumOpenInterestValue || 0), oi24: +(oi[0]?.sumOpenInterestValue || 0), ls: +(ls.at(-1)?.longShortRatio || 0) };
      } catch (e) { if (!/^400 /.test(e.message)) only400 = false; }   // 400 = no such contract; a geo-block (451) reaches the browser as a CORS failure
    }
    return only400 ? null : { blocked: true };
  }
  return { bnSpot, bnAlpha, bnKlines, bnDepth, bnTicker, bnFutures, get, stats, discovery, gtPools, tokensPairs, search, pair, ohlcv, trades, security, GT_NET, DS_NET };
})();
