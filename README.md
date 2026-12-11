# MemeScope: analisis meme coin real-time

Platform web statis (HTML + CSS + JavaScript murni, tanpa build dan tanpa backend). Semua data diambil langsung dari browser lewat API publik gratis:

| Sumber | Dipakai untuk |
|---|---|
| DexScreener | penemuan token (boost, profil), harga, volume, transaksi, likuiditas, pencarian |
| GeckoTerminal | trending & new pools, candle OHLCV 1m–1d, transaksi live |
| RugCheck | keamanan token Solana (mint/freeze authority, holder, LP, insider) |
| Honeypot.is | keamanan token EVM (honeypot, buy/sell tax, verifikasi kontrak) |
| Binance WebSocket | ticker live BTC/ETH/SOL & meme coin besar |

## Fitur
- **Radar**: 100–300 token dari Solana, Base, BSC, Ethereum + chain lain; filter chain, sumber, likuiditas, umur dan sinyal; refresh tiap 8–60 detik; token non-meme (stablecoin, saham tokenisasi, likuiditas palsu) otomatis disaring.
- **Skor 0–100** yang terbuka: momentum, likuiditas, hype, risiko, teknikal, ditambah alasan tertulis.
- **Halaman token**: chart candlestick + EMA/Bollinger/VWAP/Supertrend/proyeksi Monte Carlo, RSI & MACD, 14 indikator voting, order flow, trade live + deteksi paus, keamanan kontrak, distribusi holder, simulasi slippage, statistik (volatilitas, ATR, drawdown, Sharpe/Sortino), Fibonacci & support/resistance.
- **Heatmap**, **feed sinyal otomatis**, **watchlist**, **alert** (notifikasi browser + bunyi).
- Metodologi lengkap ada di tab *Metodologi*.

## Menjalankan
```bash
cd memescope
python3 -m http.server 8080   # buka http://localhost:8080
```

## Deploy (contoh Firebase Hosting, seperti *.web.app)
```bash
npm i -g firebase-tools
firebase login
firebase init hosting   # pilih folder ini sebagai public, jangan timpa index.html
firebase deploy
```
Bisa juga di Netlify, Vercel, Cloudflare Pages atau GitHub Pages: cukup unggah folder ini.

## Struktur
- `index.html`: kerangka & tampilan
- `style.css`: tema gelap
- `js/indicators.js`: EMA, SMA, RSI, MACD, Bollinger, ATR, VWAP, Stochastic, OBV, MFI, ADX, Supertrend, pivot/Fibonacci, statistik, Monte Carlo
- `js/api.js`: klien API + antrean rate-limit GeckoTerminal (~27 panggilan/menit)
- `js/analysis.js`: mesin skor & rating teknikal
- `js/app.js`: radar, sinyal, watchlist, alert, halaman token, routing

Bukan nasihat keuangan. Meme coin sangat berisiko.
