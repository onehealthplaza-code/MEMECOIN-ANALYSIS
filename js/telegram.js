/* Telegram Bot API from the browser. Uses form-encoded POST (a "simple" CORS request,
   so no preflight), with a small queue to respect Telegram's rate limits. */
const TG = (() => {
  const KEY = 'ms_tg';
  let cfg; try { cfg = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { cfg = {}; }
  cfg = Object.assign({ token: '', chat: '', on: false, types: { score: true, vol: true, new: true, buy: false, pump: true, dump: true, risk: false, smart: true, alert: true }, watchOnly: false, minScore: 60 }, cfg);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { } };
  const q = []; let busy = false, sent = 0;
  async function call(method, params) {
    const body = new URLSearchParams(); Object.entries(params).forEach(([k, v]) => body.append(k, v));
    const r = await fetch(`https://api.telegram.org/bot${cfg.token}/${method}`, { method: 'POST', body });
    const d = await r.json().catch(() => ({ ok: false, description: 'HTTP ' + r.status }));
    if (!d.ok) throw new Error(d.description || 'Gagal');
    return d.result;
  }
  async function pump() {
    if (busy || !q.length) return; busy = true;
    const m = q.shift();
    try { await call('sendMessage', { chat_id: cfg.chat, text: m, parse_mode: 'HTML', disable_web_page_preview: 'true' }); sent++; }
    catch (e) { if (/retry after (\d+)/i.test(e.message)) { q.unshift(m); await new Promise(r => setTimeout(r, +RegExp.$1 * 1000)); } else console.warn('Telegram', e.message); }
    await new Promise(r => setTimeout(r, 1200)); busy = false; pump();
  }
  const ready = () => cfg.on && cfg.token && cfg.chat;
  function send(text) { if (!ready()) return false; if (q.length > 30) q.shift(); q.push(text); pump(); return true; }
  const test = () => call('sendMessage', { chat_id: cfg.chat, text: '✅ <b>MemeScope</b> tersambung. Alert akan dikirim ke chat ini.', parse_mode: 'HTML' });
  const me = () => call('getMe', {});
  async function chats() {
    const u = await call('getUpdates', {}); const m = new Map();
    u.forEach(x => { const c = (x.message || x.channel_post || x.my_chat_member || {}).chat; if (c) m.set(c.id, c.title || [c.first_name, c.last_name].filter(Boolean).join(' ') || c.username || c.id); });
    return [...m];
  }
  return { cfg, save, send, test, me, chats, ready, get sent() { return sent; } };
})();
