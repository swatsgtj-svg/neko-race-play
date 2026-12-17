// スコアの計算と記録
// - この端末の記録: localStorage（neko_race_scores_v1）
// - みんなのランキング: Supabase（js/config.js が空なら使わない）
(function () {
  const NR = (window.NR = window.NR || {});
  const LOCAL_KEY = 'neko_race_scores_v1';
  const KEEP = 50; // この端末に残す記録の数
  const PLACE_POINT = [3000, 2000, 1500, 1000, 700, 500, 300, 0];

  // ランキングはタイムだけで競う（速いほど上）。
  // score は以前の形式との互換のために計算して保存だけしておく（画面には出さない）。
  function scoreOf(time, place) {
    const p = PLACE_POINT[Math.max(0, Math.min(PLACE_POINT.length - 1, place - 1))];
    const t = Math.max(0, Math.round((60 - time) * 100));
    return p + t;
  }

  // 1回分の記録。みんなのランキングに送るときもこの形のまま使う。
  function makeRecord(o) {
    return {
      v: 1,
      name: String(o.name || '').slice(0, 10), // ねこの名前
      pattern: o.pattern,
      score: scoreOf(o.time, o.place),
      time: Math.round(o.time * 100) / 100,
      place: o.place,
      of: o.of || 8,
      tryNo: o.tryNo || 1, // 同じねこで何回目のレースか
      stats: o.stats || null,
      at: new Date().toISOString(),
    };
  }

  function readLocal() {
    try {
      const d = JSON.parse(localStorage.getItem(LOCAL_KEY));
      if (d && d.v === 1 && Array.isArray(d.list)) return d.list;
    } catch (_) {}
    return [];
  }
  // 記録を足して、{ list, rank（タイム順で何番目か）, best（自己ベスト更新か）} を返す
  function addLocal(rec) {
    const list = readLocal();
    const prevBest = list.reduce((m, r) => Math.min(m, r.time), Infinity);
    list.push(rec);
    // 古いものから消す。ただし上位10件は残す
    while (list.length > KEEP) {
      const top = topOf(list, 10);
      const i = list.findIndex((r) => !top.includes(r));
      list.splice(i < 0 ? 0 : i, 1);
    }
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify({ v: 1, list })); } catch (_) {}
    const rank = topOf(list, list.length).indexOf(rec) + 1;
    return { list, rank, best: rec.time < prevBest };
  }
  function topOf(list, n) {
    return list.slice().sort((a, b) => a.time - b.time || String(a.at).localeCompare(String(b.at))).slice(0, n);
  }

  // ---------------------------------------------------------------- みんなのランキング（Supabase）
  const cfg = () => NR.CONFIG || {};
  function onlineReady() {
    const c = cfg();
    return /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(c.supabaseUrl || '') && !!c.supabaseKey;
  }
  function headers() {
    const k = cfg().supabaseKey;
    const h = { apikey: k, 'Content-Type': 'application/json' };
    if (/^eyJ/.test(k)) h.Authorization = 'Bearer ' + k; // 古い形式の anon key
    return h;
  }
  const base = () => cfg().supabaseUrl.replace(/\/$/, '') + '/rest/v1/scores';
  function cleanPlayer(s) {
    return String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12);
  }
  async function fetchTop(n = 20) {
    if (!onlineReady()) return { ok: false, why: 'off' };
    try {
      const r = await fetch(`${base()}?select=player,cat_name,pattern,score,time_ms,place,created_at&order=time_ms.asc,created_at.asc&limit=${n}`, { headers: headers() });
      if (!r.ok) return { ok: false, why: 'http ' + r.status };
      return { ok: true, list: await r.json() };
    } catch (e) {
      return { ok: false, why: 'net' };
    }
  }
  async function submit(rec, player) {
    if (!onlineReady()) return { ok: false, why: 'off' };
    const p = cleanPlayer(player);
    if (!p) return { ok: false, why: 'name' };
    const row = { player: p, cat_name: rec.name.slice(0, 10) || 'ねこ', pattern: rec.pattern, score: rec.score, time_ms: Math.round(rec.time * 1000), place: rec.place, version: rec.v };
    try {
      const r = await fetch(base(), { method: 'POST', headers: Object.assign(headers(), { Prefer: 'return=minimal' }), body: JSON.stringify(row) });
      return r.ok ? { ok: true } : { ok: false, why: 'http ' + r.status };
    } catch (e) {
      return { ok: false, why: 'net' };
    }
  }

  NR.Score = { scoreOf, makeRecord, readLocal, addLocal, topOf, onlineReady, fetchTop, submit, cleanPlayer, PLACE_POINT };
  if (typeof module !== 'undefined') module.exports = NR;
})();
