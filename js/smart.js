/* Smart money engine: profiles wallets from on-chain trades, learns which wallets
   repeatedly bought early into tokens that later pumped, then flags their new buys. */
const SM = (() => {
  const n = x => +x || 0;
  /* Per-wallet profile from GeckoTerminal trades of one pool */
  function wallets(trades, priceNow, liq) {
    const W = {};
    trades.forEach(t => {
      const a = t.tx_from_address; if (!a) return;
      const w = W[a] ||= { addr: a, buyUsd: 0, sellUsd: 0, bought: 0, sold: 0, n: 0, ts: [], buys: [] };
      const ts = new Date(t.block_timestamp).getTime(), usd = n(t.volume_in_usd);
      w.n++; w.ts.push(ts);
      if (t.kind === 'buy') { w.buyUsd += usd; w.bought += n(t.to_token_amount); w.buys.push({ ts, usd, price: n(t.price_to_in_usd), hash: t.tx_hash }); }
      else { w.sellUsd += usd; w.sold += n(t.from_token_amount); }
    });
    const whale = Math.max(1000, n(liq) * 0.01);
    return Object.values(W).map(w => {
      w.ts.sort((a, b) => a - b);
      const gaps = w.ts.slice(1).map((t, i) => t - w.ts[i]);
      const avgGap = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : Infinity;
      w.first = w.ts[0]; w.last = w.ts.at(-1);
      w.avgCost = w.bought ? w.buyUsd / w.bought : null;
      w.hold = Math.max(0, w.bought - w.sold);
      if (w.bought) {
        const soldFromSeen = Math.min(w.sold, w.bought);
        w.realized = w.sellUsd * (soldFromSeen / (w.sold || 1)) - soldFromSeen * w.avgCost;
        w.unreal = w.hold * (priceNow - w.avgCost);
        w.pnl = w.realized + w.unreal; w.roi = w.buyUsd ? w.pnl / w.buyUsd : 0;
      } else { w.pnl = null; w.roi = null; }
      const L = [];
      if (w.n >= 8 && avgGap < 20000 || (w.buyUsd && w.sellUsd && w.last - w.first < 60000 && w.n >= 4)) L.push('bot');
      if (w.buyUsd + w.sellUsd >= whale) L.push('whale');
      if (w.roi != null && w.roi >= 1 && w.buyUsd >= 100 && !L.includes('bot')) L.push('winner');
      if (!w.sellUsd && w.buyUsd >= 500) L.push('accum');
      if (w.bought && w.sold > w.bought * 0.7 && w.sellUsd >= 500) L.push('dist');
      w.labels = L; delete w.ts; return w;
    }).sort((a, b) => (b.buyUsd + b.sellUsd) - (a.buyUsd + a.sellUsd));
  }
  /* Learning: in a pool that pumped inside the trade window, profitable early buyers become "smart" */
  function learn(db, ctx, ws, minPrice, priceNow) {
    if (!minPrice || priceNow / minPrice < 1.8) return 0;   // only learn from real pumps
    let added = 0;
    ws.filter(w => w.labels.includes('winner')).forEach(w => {
      const s = db[w.addr] ||= { addr: w.addr, chain: ctx.chain, wins: [], first: Date.now() };
      if (s.wins.some(x => x.pair === ctx.pair)) { const x = s.wins.find(x => x.pair === ctx.pair); x.roi = Math.max(x.roi, w.roi); return; }
      s.wins.push({ pair: ctx.pair, sym: ctx.sym, roi: +w.roi.toFixed(2), usd: Math.round(w.buyUsd), t: Date.now() }); added++;
      s.wins = s.wins.slice(-30);
    });
    return added;
  }
  const score = s => s.manual && !s.wins.length ? 50 : Math.round(Math.min(100, 22 * s.wins.length + 12 * Math.log2(1 + s.wins.reduce((a, x) => a + x.roi, 0) / (s.wins.length || 1))) + (s.manual ? 10 : 0));
  const isSmart = s => s && (s.manual || s.wins.length >= 2 || s.wins.some(w => w.roi >= 4));
  function prune(db, max = 600) {
    const e = Object.values(db); if (e.length <= max) return;
    e.filter(s => !s.manual).sort((a, b) => score(a) - score(b) || a.first - b.first).slice(0, e.length - max).forEach(s => delete db[s.addr]);
  }
  /* Buys by smart wallets in the last `win` ms that were not reported yet */
  function smartBuys(db, trades, seen, win = 15 * 60e3) {
    const out = [];
    trades.forEach(t => {
      if (t.kind !== 'buy') return; const s = db[t.tx_from_address]; if (!isSmart(s)) return;
      const ts = new Date(t.block_timestamp).getTime(); if (Date.now() - ts > win) return;
      const id = t.tx_hash + t.tx_from_address; if (seen[id]) return; seen[id] = Date.now();
      out.push({ wallet: s, usd: n(t.volume_in_usd), ts, hash: t.tx_hash });
    });
    return out;
  }
  return { wallets, learn, score, isSmart, prune, smartBuys };
})();
if (typeof module !== 'undefined') module.exports = SM;
