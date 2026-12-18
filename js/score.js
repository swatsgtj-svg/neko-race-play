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
      look: cleanLook(o.look), // レースのときの見た目（毛の色・服・リストバンド）
      auto: !!o.auto, // AUTO を使ったレース（この端末の記録だけに残す）
      at: new Date().toISOString(),
    };
  }

  // ---------------------------------------------------------------- 見た目
  // { d: 毛の色（美容室で染めた色のキー or null）, w: [頭, 首, 体] の服のid, b: リストバンド }
  // 知らない値は捨てる（みんなのランキングから読んだものも、ここを通してから使う）
  const WEAR_SLOTS = ['head', 'neck', 'body'];
  function cleanLook(x) {
    if (!x || typeof x !== 'object') return null;
    const bal = NR.BAL || {};
    const items = bal.ITEMS || {}, dyes = bal.DYES || {};
    const w = WEAR_SLOTS.map((slot, i) => {
      const id = Array.isArray(x.w) ? x.w[i] : null;
      const it = typeof id === 'string' && Object.prototype.hasOwnProperty.call(items, id) ? items[id] : null;
      return it && it.kind === 'wear' && it.slot === slot ? id : null;
    });
    const d = typeof x.d === 'string' && Object.prototype.hasOwnProperty.call(dyes, x.d) ? x.d : null;
    return { d, w, b: x.b === true || x.b === 1 };
  }
  // ゲームの状態から見た目を作る
  function lookOf(s) {
    const wear = (s && s.wear) || {};
    return cleanLook({ d: s && s.dye, w: WEAR_SLOTS.map((k) => wear[k] || null), b: !!(s && s.gear && s.gear.wristband) });
  }
  // みんなのランキングの look 列（短い文字列）との変換
  function lookToText(l) {
    const c = cleanLook(l);
    return c ? JSON.stringify(c) : null;
  }
  function lookFromText(t) {
    if (typeof t !== 'string' || t.length > 120) return null;
    try { return cleanLook(JSON.parse(t)); } catch (_) { return null; }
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
  // レースのときのステータス。テーブルに列があれば一緒に送る・読む（docs/ranking-stats.sql）
  const STAT_COLS = { hpMax: 'st_hp_max', speed: 'st_speed', power: 'st_power', cute: 'st_cute', clean: 'st_clean', bond: 'st_bond' };
  let statsOnline = true; // 列がないとわかったら false にして、ステータスなしで続ける
  let lookOnline = true; // 見た目の列（look）がないとわかったら false にして、見た目なしで続ける（docs/ranking-look.sql）
  function statsOfRow(x) {
    if (!x || x[STAT_COLS.speed] == null) return null;
    const st = {};
    for (const k in STAT_COLS) st[k] = x[STAT_COLS[k]];
    return st;
  }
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
      const cols = 'player,cat_name,pattern,score,time_ms,place,created_at' + (statsOnline ? ',' + Object.values(STAT_COLS).join(',') : '') + (lookOnline ? ',look' : '');
      const r = await fetch(`${base()}?select=${cols}&order=time_ms.asc,created_at.asc&limit=${n}`, { headers: headers() });
      if (!r.ok && r.status === 400 && lookOnline) { lookOnline = false; return fetchTop(n); } // 見た目の列がまだない
      if (!r.ok && r.status === 400 && statsOnline) { statsOnline = false; return fetchTop(n); } // ステータスの列がまだない
      if (!r.ok) return { ok: false, why: 'http ' + r.status };
      const list = await r.json();
      if (!Array.isArray(list)) return { ok: false, why: 'data' };
      list.forEach((x) => { x.stats = statsOfRow(x); x.look = lookFromText(x.look); });
      return { ok: true, list };
    } catch (e) {
      return { ok: false, why: 'net' };
    }
  }
  async function submit(rec, player) {
    if (!onlineReady()) return { ok: false, why: 'off' };
    const p = cleanPlayer(player);
    if (!p) return { ok: false, why: 'name' };
    const row = { player: p, cat_name: rec.name.slice(0, 10) || 'ねこ', pattern: rec.pattern, score: rec.score, time_ms: Math.round(rec.time * 1000), place: rec.place, version: rec.v };
    const withStats = statsOnline && rec.stats ? Object.assign({}, row) : null;
    if (withStats) for (const k in STAT_COLS) withStats[STAT_COLS[k]] = Math.max(0, Math.min(999, Math.round(Number(rec.stats[k]) || 0))); // 表の決まり（0〜999）に合わせる
    const lookText = lookToText(rec.look);
    const withLook = withStats && lookOnline && lookText ? Object.assign({}, withStats, { look: lookText }) : null;
    const post = (body) => fetch(base(), { method: 'POST', headers: Object.assign(headers(), { Prefer: 'return=minimal' }), body: JSON.stringify(body) });
    try {
      let r = await post(withLook || withStats || row);
      if (!r.ok && r.status === 400 && withLook) { lookOnline = false; r = await post(withStats); } // 見た目の列がまだない
      if (!r.ok && r.status === 400 && withStats) { statsOnline = false; r = await post(row); } // ステータスの列がまだない
      return r.ok ? { ok: true } : { ok: false, why: 'http ' + r.status };
    } catch (e) {
      return { ok: false, why: 'net' };
    }
  }

  NR.Score = { STAT_COLS, statsOfRow, cleanLook, lookOf, lookToText, lookFromText, scoreOf, makeRecord, readLocal, addLocal, topOf, onlineReady, fetchTop, submit, cleanPlayer, PLACE_POINT };
  if (typeof module !== 'undefined') module.exports = NR;
})();
