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
- **Smart money**: profil setiap wallet dari transaksi on-chain (bot/sniper, paus, untung ≥2×, akumulasi, distribusi, PnL & ROI), belajar otomatis dari token yang pump, lacak wallet manual, sinyal 🧠 saat wallet pintar membeli.
- **Binance** (halaman utama): **semua** aset Binance Spot (±400 pair USDT, dikelompokkan per kategori resmi Binance: Meme, AI, Layer 1/2, DeFi, Gaming, RWA, Listing baru, dll) + seluruh token **Binance Alpha**, favorit ★; tiap koin (harga per detik via WebSocket, skor, order book, order besar, futures) + label BINANCE/ALPHA di radar DEX dan panduan *Beli di mana?* di tiap token.
- **Alert Telegram**: dari web (selama tab terbuka) dan dari bot 24 jam di GitHub Actions.

## Bot Telegram 24 jam (GitHub Actions, gratis)
1. Di Telegram buka **@BotFather** → `/newbot` → salin token. Kirim `/start` ke bot Anda.
2. Cari chat ID: buka `https://api.telegram.org/bot<TOKEN>/getUpdates` dan lihat `"chat":{"id":...}` (atau pakai tombol *Cari chat ID* di tab Alert web).
3. Di repo GitHub: **Settings → Secrets and variables → Actions → New repository secret**:
   - `TELEGRAM_BOT_TOKEN` = token bot
   - `TELEGRAM_CHAT_ID` = chat ID
4. Buka tab **Actions** → *MemeScope Telegram bot* → **Run workflow** untuk tes. Setelah itu berjalan otomatis ±tiap 5–15 menit.

Bot juga memindai Binance Spot (`binance` di config: `minQuoteVolume`, `maxCoins`, `categories` mis. `["Meme","AI"]`, `favorites` mis. `["PEPE","WIF"]` yang selalu dipantau dan diprioritaskan).

Atur filter di `bot/config.json`: chain, likuiditas minimum, jenis sinyal, `watchTokens` (`[{"chain":"solana","address":"..."}]`), `trackWallets` (`[{"chain":"solana","address":"..."}]`).
Run pertama hanya merekam data dasar; sinyal mulai dikirim dari run berikutnya. GitHub Actions bisa terlambat beberapa menit dan mematikan jadwal jika repo 60 hari tanpa aktivitas.

Untuk alert lebih cepat di server/VPS sendiri: `TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=... node bot/bot.js --loop 60`. Tes tanpa kirim: `node bot/bot.js --dry`.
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
- `js/smart.js`: mesin smart money (profil wallet, pembelajaran, deteksi pembelian)
- `js/telegram.js`: pengirim Telegram dari browser
- `js/app.js`: radar, sinyal, smart money, watchlist, alert, halaman token, routing
- `bot/bot.js`, `bot/config.json`, `.github/workflows/telegram-bot.yml`: bot Telegram headless

Bukan nasihat keuangan. Meme coin sangat berisiko.

## Semua pasar (tab **Pasar**)

| Tab | Isi | Sumber |
|---|---|---|
| Crypto Spot | ±400 koin Binance Spot (USDT) | Binance Spot |
| Crypto Futures | ±520 kontrak perpetual | Binance Futures |
| Saham | Saham AS & Asia (TradFi perp) + token saham Spot | Binance; pembanding Hyperliquid |
| Komoditas | Emas, perak, platinum, paladium, tembaga, minyak, gas + PAXG/XAUT | Binance; pembanding Hyperliquid |
| Forex | USD/BRL (Binance), EUR/JPY/GBP (Hyperliquid), 30 kurs ECB harian termasuk USD/IDR | Binance, Hyperliquid, ECB |
| Indeks & ETF | QQQ, SPY, SOXL, EWY, … + S&P 500, Nikkei, KOSPI | Binance; pembanding Hyperliquid |
| Binance Alpha | Token on-chain di Binance Alpha | Binance |

Bot Telegram juga memindai kontrak TradFi Binance Futures (bagian `futures` di `bot/config.json`; `"crypto": true` untuk ikut memindai perp kripto).
