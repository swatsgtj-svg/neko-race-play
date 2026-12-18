// =====================================================================
// game.js — 育成とレースのルール（画面や3Dには触らない純粋なロジック）
// Node.js からも読み込めるので、バランスの自動テストに使えます。
// =====================================================================
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const NR = (root.NR = root.NR || {});
  const B = () => NR.BAL;

  const STATS = ['hpMax', 'speed', 'power', 'cute', 'clean'];
  const STAT_LABEL = { hpMax: '体力MAX', speed: '速さ', power: '強さ', cute: '可愛さ', clean: '清潔感', hp: '体力', money: 'お金', bond: 'なつき度' };
  const DOW = ['月', '火', '水', '木', '金', '土', '日'];

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function newGame(name, pattern) {
    const b = B();
    const s = {
      version: 2,
      name: (name || 'ねこ').slice(0, 10),
      pattern,
      day: 1,
      slot: 0,
      ...JSON.parse(JSON.stringify(b.START)),
      streak: { act: null, n: 0 },
      gear: {}, // 持っている道具・服（id: true）
      wear: { head: null, neck: null, body: null }, // 身につけている服
      bag: { protein: 0, drink: 0, karikari: 0 },
      bought: {}, // 数に限りのある品を買った数（id: 個数）
      stock: null, // いま寄っているお店の品ぞろえ { where, ids }
      buff: { protein: 0, karikari: false }, // protein はあと何回効くか
      petAt: null, // 最後に好きな場所をなでてもらった時間帯
      pending: null, // お店に寄っている途中の行動（買い物が終わったら時間を進める）
      injuryCount: 0,
      sickUntil: null,
      phase: 'train',
      sickCount: 0,
      jobCount: 0, // バイトをした回数（ごほうびに使う）
      loveUntil: null, // イケメン猫に恋をしている間（この時刻まで。ゲーム開始からの通し時間）
      loveCount: 0,
      manager: false, // 店長になった
      goods: false, // グッズが売られている
      uses: {}, // サンドバッグ・キャットタワーを使った回数
      broken: {}, // 壊れている道具（その行動はクイズになる）
      quizSeen: [], // このゲームで出たクイズ
      dye: null, // 美容室で染まった毛の色（null は元の色）
      history: [],
    };
    const bonus = b.PATTERN_BONUS[pattern] || {};
    for (const k in bonus) s[k] += bonus[k];
    s.hp = s.hpMax;
    return s;
  }

  // 身につけている服の可愛さを足した値（レースやバイト代にはこちらを使う）
  function wearCute(s) {
    let c = 0;
    for (const k in s.wear || {}) { const it = s.wear[k] && B().ITEMS[s.wear[k]]; if (it) c += it.cute; }
    return c;
  }
  // 倍率つきの服（アイドル衣装）が足す可愛さ = (素の可愛さ＋ほかの服) × (倍率−1)、ただし最低 cuteMin
  function wearBoost(s, sum) {
    let add = 0;
    for (const k in s.wear || {}) {
      const it = s.wear[k] && B().ITEMS[s.wear[k]];
      if (it && it.cuteMult) add += Math.max(sum * (it.cuteMult - 1), it.cuteMin || 0);
    }
    return add;
  }
  // その場所に id を着たときの可愛さ（自動で着がえるかの判断用）
  function cuteIfWorn(s, slot, id) {
    const w = Object.assign({}, s.wear, { [slot]: id });
    return cuteOf(Object.assign({}, s, { wear: w }));
  }
  // 上限。清潔感は0〜20、ほかの能力（体力MAX・速さ・強さ・可愛さ）は上限なし
  const maxOf = (k) => (k === 'clean' ? B().CLEAN_MAX || 20 : B().STAT_CAP || Infinity);
  // 素の可愛さ＋服の可愛さ、にアイドル衣装のぶん（1.5倍、最低+10）を足す
  const cuteOf = (s) => { const sum = s.cute + wearCute(s); return clamp(sum + wearBoost(s, sum), 0, maxOf('cute')); };
  // レースに出す能力（服の可愛さこみ）
  // 道具のレース本番での効果（倍率をかけ合わせる）
  function raceMods(s) {
    const m = { run: 1, dig: 1, climb: 1, push: 1, stamina: 1 };
    for (const id in s.gear || {}) {
      const it = s.gear[id] && B().ITEMS[id];
      if (it && it.race) for (const k in it.race) m[k] *= it.race[k];
    }
    return m;
  }
  const raceStats = (s) => ({ hpMax: s.hpMax, speed: s.speed, power: s.power, cute: cuteOf(s), bond: s.bond, mods: raceMods(s) });

  const slotOf = (s) => B().SLOTS[s.slot];
  const absHour = (day, slotIdx) => (day - 1) * 24 + B().SLOTS[slotIdx].start;
  const dayLabel = (s) => `${s.day}日目（${DOW[(s.day - 1) % 7]}）`;

  // その時間帯にできる行動か
  // 道具（サンドバッグ・キャットタワー）が壊れていて、この行動がクイズになっているか
  const isQuiz = (s, act) => !!(s.broken && s.broken[act] && B().BREAK && B().BREAK.items[act]);
  // クイズを1問えらぶ（このゲームでまだ出ていない問題から。全部出たら最初から）。答えは毎回まぜる
  function pickQuiz(s, rng = Math.random) {
    const Q = NR.QUIZ || [];
    const seen = new Set(s.quizSeen || []);
    let pool = Q.map((_, i) => i).filter((i) => !seen.has(i));
    if (!pool.length) { s.quizSeen = []; pool = Q.map((_, i) => i); }
    const id = pool[Math.floor(rng() * pool.length)];
    const choices = Q[id].a.slice();
    for (let i = choices.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [choices[i], choices[j]] = [choices[j], choices[i]]; }
    return { id, q: Q[id].q, choices };
  }
  const quizAnswer = (id) => (NR.QUIZ && NR.QUIZ[id] ? NR.QUIZ[id].a[0] : null);

  function canDo(s, act) {
    const slot = slotOf(s);
    if (s.phase !== 'train') return { ok: false, why: '' };
    if (slot.sleepOnly && act !== 'sleep') return { ok: false, why: 'もう寝る時間' };
    if (slot.night && act !== 'sleep' && s.hp < B().NIGHT_MIN_HP)
      return { ok: false, why: `体力${B().NIGHT_MIN_HP}以上で夜ふかしOK` };
    // 恋をしている間は散歩だけ。散歩ができない時間（深夜・体力が足りない夜ふかし）は寝られる
    if (s.loveUntil != null && act !== 'walk') {
      const walkOk = !slot.sleepOnly && !(slot.night && s.hp < B().NIGHT_MIN_HP);
      if (!(act === 'sleep' && !walkOk)) return { ok: false, why: '恋わずらい中' };
    }
    if (act === 'salon') {
      const a = B().ACTIONS.salon;
      if (slot.night) return { ok: false, why: '夜は閉まっている' };
      if (s.money < a.price) return { ok: false, why: `${a.price}円かかる` };
    }
    return { ok: true, why: '' };
  }

  // 行動の結果（まだ反映しない）
  function preview(s, act) {
    const b = B();
    const a = b.ACTIONS[act];
    const g = s.gear;
    const out = { hp: 0, gain: {}, money: 0, bond: 0 };
    const add = (k, v) => (out.gain[k] = (out.gain[k] || 0) + v);
    if (act === 'sleep') {
      const slot = slotOf(s);
      const rate = slot.night ? a.hpRateNight : slot.sleepOnly ? a.hpRateLate : a.hpRate;
      out.hp = Math.round(s.hpMax * rate);
      if (s.loveUntil != null && b.LOVE) out.hp = Math.round(out.hp * b.LOVE.sleepMult); // 恋をしていると眠れない
    } else if (act === 'eat') {
      out.hp = Math.max(a.hpMin, Math.round(s.hpMax * a.hpRate));
      out.bond = a.bond;
      if (s.buff.karikari) {
        add('hpMax', 1);
        out.hp = s.hpMax + 1; // 全回復
      }
    } else if (isQuiz(s, act)) {
      out.hp = b.BREAK.quizHp || 0; // クイズ：能力は上がらない
    } else {
      out.hp = a.hp;
      for (const k in a.gain || {}) add(k, a.gain[k]);
      // 道具の効果
      for (const id in g) {
        const it = b.ITEMS[id];
        if (!g[id] || !it || !it.fx || !it.fx[act]) continue;
        for (const k in it.fx[act]) add(k, it.fx[act][k]);
        if (act === 'walk' && it.walkHp) out.hp += it.walkHp;
      }
      if (act === 'job') out.money = a.moneyBase + Math.floor(cuteOf(s)) * a.moneyPerCute;
      if (act === 'salon') out.money = -a.price;
      if (s.buff.protein > 0 && ['walk', 'climb', 'fight'].includes(act)) {
        for (const k of ['hpMax', 'speed', 'power']) if (out.gain[k] > 0) out.gain[k] *= 2;
      }
      // 連続ボーナス
      const n = streakNext(s, act);
      const st = b.STREAK;
      const bonus = n >= 3 ? st.bonus3 : n === 2 ? st.bonus2 : 0;
      if (bonus) {
        // いちばん上がる能力だけにボーナス
        let main = null;
        for (const k in out.gain) if (out.gain[k] > 0 && (!main || out.gain[k] > out.gain[main])) main = k;
        if (main) out.gain[main] += bonus;
        if (act === 'job') out.money += bonus * (a.streakMoney || 15);
        out.streak = n;
        out.streakBonus = bonus;
      }
      if (act === 'job' && s.manager && b.JOB_PERKS) {
        out.money *= b.JOB_PERKS.managerMult || 1;
        if (b.JOB_PERKS.managerHp != null) out.hp = b.JOB_PERKS.managerHp; // 店長は大変
      }
    }
    return out;
  }

  function growthMult(cur) {
    const b = B();
    return Math.max(b.growthMin, 1 - cur / b.growthDiv);
  }

  function streakNext(s, act) {
    if (!B().STREAK.acts.includes(act)) return 0;
    return s.streak && s.streak.act === act ? s.streak.n + 1 : 1;
  }

  function boredChance(s, act) {
    const st = B().STREAK;
    const n = streakNext(s, act);
    if (n < st.boredFrom) return 0;
    return Math.min(0.9, st.boredChance + (n - st.boredFrom) * st.boredStep);
  }

  function rollEvent(s, rng) {
    const b = B();
    const slot = slotOf(s);
    if (s.phase !== 'train' || slot.sleepOnly) return null;
    if (rng() >= b.EVENT_CHANCE) return null;
    const list = b.EVENTS.filter((e) => !e.day || slot.start < 19);
    let total = list.reduce((a, e) => a + e.w, 0);
    let x = rng() * total;
    let ev = list[list.length - 1];
    for (const e of list) { x -= e.w; if (x <= 0) { ev = e; break; } }
    const before = snapshot(s);
    for (const k in ev.eff) {
      const v = ev.eff[k];
      if (k === 'hp') s.hp = clamp(s.hp + v, 1, s.hpMax);
      else if (k === 'money') s.money += v;
      else if (k === 'bond') s.bond = clamp(s.bond + v, 0, 100);
      else s[k] = clamp(s[k] + v, 0, maxOf(k));
    }
    return { id: ev.id, text: ev.text, before, after: snapshot(s) };
  }

  // clean: 判定に使う清潔感（ふつうは行動する前の、画面に出ている数字）
  function sickChance(s, clean = Math.floor(s.clean)) {
    const c = B().SICK;
    const max = maxOf('clean');
    if (c.safeClean != null && clean >= c.safeClean) {
      return (c.safeBase || 0) * clamp((max - clean) / (max - c.safeClean), 0, 1);
    }
    const dirt = (max - clean) / max;
    return c.base * Math.pow(clamp(dirt, 0, 1), c.curve);
  }

  // 行動を実行する。rng は 0〜1 を返す関数。
  function doAction(s, act, rng = Math.random, opts = {}) {
    const b = B();
    const chk = canDo(s, act);
    if (!chk.ok) return { ok: false, why: chk.why };
    const p = preview(s, act);
    // 行動そのものの体力の減り（行き先・すべる などの運しだいの分は入れない）でも体力が残るなら、
    // 運しだいの分で倒れることはない（画面の体力より多く減って倒れる不具合の修正 12/18）
    const safeHp = Math.floor(s.hp) + p.hp >= 1;
    // 病気になるかは、行動する前の清潔感（画面に出ている数字）で決める
    const cleanSeen = Math.floor(s.clean);
    const before = snapshot(s);
    const notes = [];

    // 散歩の行き先
    let place = null;
    if (act === 'walk') {
      const W = b.WALK;
      for (const r of W.rare) if (!place && (!r.fromDay || s.day >= r.fromDay) && rng() < r.chance) place = r;
      if (!place) {
        const total = W.places.reduce((a, x) => a + x.w, 0);
        let x = rng() * total;
        place = W.places[W.places.length - 1];
        for (const pl of W.places) { x -= pl.w; if (x <= 0) { place = pl; break; } }
      }
      for (const k in place.gain || {}) p.gain[k] = (p.gain[k] || 0) + place.gain[k];
      if (place.hp) p.hp += place.hp;
      if (s.buff.protein > 0) for (const k of ['hpMax', 'power', 'speed']) if (place.gain && place.gain[k] > 0) p.gain[k] += place.gain[k];
    }

    const quiz = isQuiz(s, act);
    // 飽き（同じ行動を続けすぎたとき）
    let bored = false;
    if (quiz) {
      s.streak = { act: null, n: 0 };
    } else if (rng() < boredChance(s, act)) {
      bored = true;
      for (const k in p.gain) if (p.gain[k] > 0) p.gain[k] = Math.floor(p.gain[k] * b.STREAK.boredMult);
      if (p.money) p.money = Math.floor(p.money * b.STREAK.boredMult);
      notes.push('同じことばかりで飽きちゃった…あまり身につかなかった');
      s.streak = { act: null, n: 0 };
    } else if (b.STREAK.acts.includes(act)) {
      s.streak = { act, n: streakNext(s, act) };
      if (p.streakBonus) notes.push(`${s.streak.n}回連続でノッてきた！いつもより身についた`);
    } else {
      s.streak = { act: null, n: 0 };
    }

    // 悪夢（夜・深夜に寝たとき）
    let nightmare = false;
    if (act === 'sleep') {
      const nm = b.NIGHTMARE, sl = slotOf(s);
      if ((sl.night || sl.sleepOnly) && s.day >= nm.fromDay && rng() < nm.chance) {
        nightmare = true;
        p.hp = Math.round(p.hp * nm.hpMult);
        notes.push('こわい夢を見て、何度も目がさめてしまった…あまり休めなかった');
      }
    }

    // ケンカを売られる（散歩でお店以外の行き先のとき）
    let brawl = null;
    if (act === 'walk' && place && !place.shop && s.day >= b.BRAWL.fromDay && rng() < b.BRAWL.chance) {
      const f = b.BRAWL.foes;
      brawl = { foe: f[Math.floor(rng() * f.length)] };
    }

    const grown = {};
    for (const k in p.gain) {
      const g = p.gain[k] > 0 ? p.gain[k] * growthMult(s[k]) : p.gain[k];
      const nv = clamp(s[k] + g, 0, maxOf(k));
      grown[k] = nv - s[k];
      s[k] = nv;
    }
    // 美容室: 可愛さは伸びにくさに関係なくそのまま上がる。たまに美容師の気まぐれで毛の色が変わる
    let recolor = null;
    if (act === 'salon') {
      const a = b.ACTIONS.salon;
      const nv = clamp(s.cute + a.cute, 0, maxOf('cute'));
      grown.cute = nv - s.cute;
      s.cute = nv;
      if (rng() < (a.recolorChance || 0)) {
        // 柄はそのままで、毛の色だけ奇抜な色に染まる（今と同じ色にはならない）
        const others = Object.keys(b.DYES || {}).filter((k) => k !== s.dye);
        if (others.length) {
          recolor = { from: s.dye || null, to: others[Math.floor(rng() * others.length)] };
          s.dye = recolor.to;
        }
      }
    }
    s.hp = clamp(s.hp + p.hp, -99, s.hpMax);
    s.money += p.money;
    s.bond = clamp(s.bond + p.bond, 0, 100);

    if (act === 'eat' && s.buff.karikari) { s.buff.karikari = false; s.hp = s.hpMax; notes.push('高級カリカリで元気いっぱい！'); }
    if (!quiz && ['walk', 'climb', 'fight'].includes(act) && s.buff.protein > 0) { s.buff.protein = Math.max(0, s.buff.protein - 1); notes.push('筋肉サプリが効いた！'); }

    // ちょっとしたハプニング
    if (!quiz && act === 'climb' && rng() < 0.1) { s.hp -= 2; notes.push('足をすべらせて、ちょっと痛かった…'); }
    if (act === 'job' && rng() < (b.ACTIONS.job.tipChance || 0.15)) { s.money += b.ACTIONS.job.tip || 20; s.bond = clamp(s.bond + 2, 0, 100); notes.push('常連さんからチップをもらった！'); }

    // 恋をしている間は眠れない
    if (act === 'sleep' && s.loveUntil != null) notes.push('イケメン猫のことを考えて、なかなか眠れなかった…あまり休めなかった');
    // 恋をしている間の散歩
    if (act === 'walk' && s.loveUntil != null) notes.push('イケメン猫に会えないかと、ついふらふら歩いてしまった');
    // イケメン猫に出会って恋に落ちる（散歩・ショッピングで外に出たとき）
    const lv = b.LOVE;
    let love = false;
    if (lv && lv.acts.includes(act) && s.loveUntil == null && (s.loveCount || 0) < lv.maxTimes && cuteOf(s) >= lv.minCute && rng() < lv.chance) {
      love = true;
      s.loveCount = (s.loveCount || 0) + 1;
      s.loveUntil = (s.day - 1) * 24 + b.SLOTS[s.slot].end + lv.hours;
    }

    // サンドバッグ・キャットタワー：使った回数を数えて、after 回で壊れる。壊れている間はクイズ
    let broke = null, quizRes = null;
    const BR = b.BREAK;
    if (quiz) {
      const qz = opts.quiz || {};
      const correct = qz.correct != null ? !!qz.correct : qz.answer != null && qz.answer === quizAnswer(qz.id);
      if (qz.id != null) { s.quizSeen = s.quizSeen || []; if (!s.quizSeen.includes(qz.id)) s.quizSeen.push(qz.id); }
      quizRes = { act, correct, answer: qz.id != null ? quizAnswer(qz.id) : null, item: BR.items[act] };
      if (correct) { s.broken[act] = false; s.uses = s.uses || {}; s.uses[act] = 0; }
    } else if (BR && BR.items[act]) {
      s.uses = s.uses || {};
      s.uses[act] = (s.uses[act] || 0) + 1;
      if (s.uses[act] >= BR.after) { s.broken = s.broken || {}; s.broken[act] = true; broke = { act, item: BR.items[act] }; }
    }

    // バイトを続けたごほうび（店長になる前のバイトかどうかを先に覚えておく）
    const wasManager = !!s.manager;
    const perks = act === 'job' ? jobPerks(s) : [];

    let sick = null;
    if (s.hp < 1 && safeHp) s.hp = 1; // へとへとだけど倒れない
    const mid = snapshot(s); // 行動そのものの結果（時間を進める前）
    mid.hp = Math.max(0, mid.hp);
    if (s.hp < 1) {
      s.hp = 0;
      sick = 'tired';
    } else if (act !== 'sleep' && rng() < sickChance(s, cleanSeen)) {
      sick = 'dirty';
    }
    // 店長のバイトで、たまにクレーマーに当たる（心がつかれて半日休む）。病気のときは病気のほうを優先
    const jp = b.JOB_PERKS || {};
    const claim = !sick && act === 'job' && wasManager && rng() < (jp.claimChance || 0);

    // お店に寄る行動（ショッピング、散歩でリサイクルショップ・激やば薬屋に着いたとき）は、
    // お店の前にその時間帯の出来事（お金を拾う など）を起こし、買い物が終わってから時間を進める。
    // こうすると、お店で見える所持金が「拾ったあと・朝のおこづかいの前」の正しい金額になる。
    // ケンカのときも、勝ち負けが決まるまで時間を進めない
    const shopTrip = act === 'shop' || !!(place && place.shop);
    const stop = shopTrip || !!brawl;
    s.pending = { act: quiz ? 'quiz' : act, sick, slot: s.slot, day: s.day, bored, brawl: brawl ? brawl.foe : null, claim };
    const shopKind = act === 'shop' ? 'shop' : place && place.shop === 'recycle' ? 'recycle' : null;
    if (shopKind) rollStock(s, shopKind, rng);
    const event = shopTrip ? rollEvent(s, rng) : null;
    const res = { ok: true, act, before, mid, grown, notes, sick, bored, nightmare, brawl, perks, claim, love, recolor, quiz: quizRes, broke, events: [], event, openShop: act === 'shop', shopTrip, place: place && { id: place.id, name: place.name, shop: place.shop || null } };
    if (stop && opts.defer) { res.pending = true; res.after = snapshot(s); return res; }
    if (brawl) res.brawlResult = resolveBrawl(s, rng() < b.BRAWL.autoWinRate);
    const fin = finishAction(s, rng, !shopTrip);
    res.events = fin.events;
    res.after = fin.after;
    if (!shopTrip) res.event = fin.event;
    return res;
  }

  // 行動のあとの時間を進める（病気・朝のおこづかい）。rollAfter のときは新しい時間帯の出来事も起こす。
  // お店に寄った行動では、買い物のあとに画面側から呼ぶ。
  function finishAction(s, rng = Math.random, rollAfter = false) {
    const b = B();
    const pd = s.pending;
    if (!pd) return { events: [], event: null, after: snapshot(s), sick: null };
    if (pd.brawl) resolveBrawl(s, false); // ケンカの途中でやめたときは負け
    s.pending = null;
    const sick = pd.sick;
    const slotBefore = pd.slot;
    const dayBefore = pd.day;
    const events = [];
    const claim = !sick && !pd.injured && !!pd.claim;
    if (sick || pd.injured || claim) {
      if (sick) s.sickCount += 1;
      if (claim) s.claimCount = (s.claimCount || 0) + 1;
      const endAbs = (s.day - 1) * 24 + b.SLOTS[s.slot].end;
      s.sickUntil = endAbs + (sick ? b.SICK.hours : pd.injured ? b.BRAWL.lose.hours : (b.JOB_PERKS.claimHours || 12));
      advanceTo(s, (d, i) => absHour(d, i) >= s.sickUntil, events);
      if (sick) s.hp = Math.max(s.hp, Math.round(s.hpMax * b.SICK.recoverRate));
      else s.hp = Math.max(s.hp, 1);
      s.sickUntil = null;
    } else if (pd.act === 'sleep' && b.SLOTS[s.slot].night) {
      // 21時に寝たら朝までぐっすり
      advanceTo(s, (d, i) => d > dayBefore && i === 0, events);
    } else {
      advanceTo(s, (d, i) => d > dayBefore || i > slotBefore, events);
    }
    const after = snapshot(s);
    s.history.push({ day: dayBefore, slot: slotBefore, act: pd.act, sick: !!sick, bored: pd.bored, claim });
    // 新しい時間帯のランダムな出来事
    const event = rollAfter ? rollEvent(s, rng) : null;
    return { events, event, after, sick, injured: !!pd.injured, claim };
  }

  // ケンカの結果を反映する（勝ち: 強さが少し上がる / 負け: 怪我をして休む）
  function resolveBrawl(s, win) {
    const b = B(), br = b.BRAWL;
    const pd = s.pending;
    if (!pd || !pd.brawl) return null;
    const before = snapshot(s);
    if (win) {
      for (const k in br.win) {
        if (k === 'bond') s.bond = clamp(s.bond + br.win[k], 0, 100);
        else if (k === 'money') s.money += br.win[k];
        else s[k] = clamp(s[k] + br.win[k], 0, maxOf(k));
      }
    } else {
      s.hp = clamp(s.hp + br.lose.hp, 0, s.hpMax);
      if (!pd.sick) pd.injured = true;
      s.injuryCount = (s.injuryCount || 0) + 1;
    }
    const foe = pd.brawl;
    pd.brawl = null;
    return { win, foe, before, after: snapshot(s) };
  }

  // ケンカの猫パンチ（ミニゲームの中身）。dirs: 0上 1右 2下 3左。よけるのはパンチと反対の方向
  function brawlPlan(s, rng = Math.random) {
    const br = B().BRAWL;
    const bonus = 1 + (s.speed || 0) * br.speedBonus;
    const list = [];
    let last = -1;
    for (let i = 0; i < br.punches; i++) {
      let d = Math.floor(rng() * 4);
      if (d === last && rng() < 0.5) d = (d + 1 + Math.floor(rng() * 3)) % 4; // 同じ方向が続きすぎないように
      last = d;
      const k = br.punches > 1 ? i / (br.punches - 1) : 1;
      list.push({ dir: d, window: (br.windowStart + (br.windowEnd - br.windowStart) * k) * bonus });
    }
    return { punches: list, lives: br.lives, gap: br.gap };
  }
  const dodgeOf = (dir) => (dir + 2) % 4;

  // 条件を満たす枠まで時間を進める（朝のイベントも処理）
  function advanceTo(s, done, events) {
    const b = B();
    for (let guard = 0; guard < 200; guard++) {
      s.slot += 1;
      if (s.slot >= b.SLOTS.length) {
        s.slot = 0;
        s.day += 1;
        if (s.day > b.DAYS) { s.phase = 'race'; events.push({ type: 'raceDay' }); return; }
        events.push(morning(s));
      }
      // 恋がさめる
      if (s.loveUntil != null && absHour(s.day, s.slot) >= s.loveUntil) { s.loveUntil = null; events.push({ type: 'loveEnd' }); }
      if (done(s.day, s.slot)) return;
    }
  }

  function morning(s) {
    const b = B();
    const loss = s.gear.roller ? 0 : b.MORNING.cleanLoss; // コロコロがあれば下がらない
    s.clean = clamp(s.clean - loss, 0, maxOf('clean'));
    const pocket = Math.floor(s.bond * b.MORNING.pocketPerBond);
    s.money += pocket;
    const goods = s.goods ? (b.JOB_PERKS && b.JOB_PERKS.goodsDaily) || 0 : 0;
    s.money += goods;
    return { type: 'morning', day: s.day, cleanLoss: loss, pocket, goods };
  }

  // バイトの回数を数えて、ちょうど届いたごほうびを返す（'idol' / 'manager' / 'goods'）
  function jobPerks(s) {
    const jp = B().JOB_PERKS;
    s.jobCount = (s.jobCount || 0) + 1;
    const got = [];
    if (!jp) return got;
    if (s.jobCount >= jp.idolAt && !s.gear.idol) {
      s.gear.idol = true;
      if (!s.wear.body || cuteIfWorn(s, 'body', 'idol') >= cuteOf(s)) s.wear.body = 'idol'; // 着たほうがかわいくなる（同じも含む）ならすぐ着る
      got.push('idol');
    }
    if (s.jobCount >= jp.managerAt && !s.manager) { s.manager = true; got.push('manager'); }
    if (s.jobCount >= jp.goodsAt && !s.goods) { s.goods = true; got.push('goods'); }
    return got;
  }

  function snapshot(s) {
    return { hp: s.hp, hpMax: s.hpMax, speed: s.speed, power: s.power, cute: s.cute, clean: s.clean, money: s.money, bond: s.bond };
  }

  // 値段（where: 'shop' ふつうのお店 / 'recycle' リサイクルショップ / 'pharmacy' 激やば薬屋）
  function priceOf(id, where) {
    const b = B();
    if (where === 'pharmacy') return b.PHARMACY[id] ? b.PHARMACY[id].price : Infinity;
    const it = b.ITEMS[id];
    if (!it) return Infinity;
    return where === 'recycle' ? Math.floor(it.price * b.RECYCLE_RATE) : it.price;
  }

  // 数に限りのある品（消耗品と激やば薬屋のサプリ）が売り切れか。ふつうのお店とリサイクルショップで合わせて数える
  function soldOut(s, id) {
    const it = B().ITEMS[id] || B().PHARMACY[id];
    return !!(it && it.limit && ((s.bought || {})[id] || 0) >= it.limit);
  }

  // お店の品ぞろえを決める（行くたびにランダム）。持っている道具・服、売り切れの消耗品は並ばない
  function rollStock(s, where, rng = Math.random) {
    const b = B();
    const per = b.SHOP_STOCK || { gear: 2, wear: 3, use: 2 };
    const ids = [];
    for (const kind of ['gear', 'wear', 'use']) {
      const pool = b.ITEM_ORDER.filter((id) => {
        const it = b.ITEMS[id];
        return it.kind === kind && !it.noShop && (kind === 'use' ? !soldOut(s, id) : !s.gear[id]);
      });
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      const pick = new Set(pool.slice(0, per[kind] || 0));
      ids.push(...b.ITEM_ORDER.filter((id) => pick.has(id))); // 並びはいつもの順
    }
    s.stock = { where, ids };
    return s.stock;
  }
  // いまのお店に並んでいる品（品ぞろえが決まっていない古いセーブでは、ぜんぶ並べる）
  function stockOf(s, where) {
    const b = B();
    if (s.stock && s.stock.where === where && Array.isArray(s.stock.ids)) return s.stock.ids.filter((id) => b.ITEMS[id]);
    return b.ITEM_ORDER.filter((id) => !b.ITEMS[id].noShop);
  }

  function buy(s, id, where = 'shop') {
    if (where === 'pharmacy') return buyPharmacy(s, id);
    const it = B().ITEMS[id];
    if (!it || it.noShop) return { ok: false, why: '?' };
    if (!stockOf(s, where).includes(id)) return { ok: false, why: '今日は売っていない' };
    if (it.kind !== 'use' && s.gear[id]) return { ok: false, why: 'もう持っている' };
    if (soldOut(s, id)) return { ok: false, why: '売り切れ' };
    const price = priceOf(id, where);
    if (s.money < price) return { ok: false, why: 'お金が足りない' };
    s.money -= price;
    if (it.kind === 'use') s.bag[id] = (s.bag[id] || 0) + 1;
    else s.gear[id] = true;
    if (it.limit) { s.bought = s.bought || {}; s.bought[id] = (s.bought[id] || 0) + 1; }
    // 服は、その場所が空いているか今よりかわいければすぐ着る
    if (it.kind === 'wear') {
      if (!s.wear[it.slot] || cuteIfWorn(s, it.slot, id) > cuteOf(s)) s.wear[it.slot] = id;
    }
    return { ok: true };
  }

  // 激やば薬屋のサプリ（その場で飲む。伸びにくさに関係なく上がる）
  function buyPharmacy(s, id) {
    const b = B();
    const it = b.PHARMACY[id];
    if (!it) return { ok: false, why: '?' };
    if (soldOut(s, id)) return { ok: false, why: '売り切れ' };
    if (s.money < it.price) return { ok: false, why: 'お金が足りない' };
    s.money -= it.price;
    if (it.limit) { s.bought = s.bought || {}; s.bought[id] = (s.bought[id] || 0) + 1; }
    const before = snapshot(s);
    for (const k in it.eff) {
      s[k] = clamp(s[k] + it.eff[k], 0, maxOf(k));
      if (k === 'hpMax') s.hp = Math.min(s.hp + it.eff[k], s.hpMax);
    }
    return { ok: true, before, after: snapshot(s) };
  }

  // なでる。好きな場所なら、その時間帯に1回だけなつき度が少し上がる
  function pet(s, like) {
    if (!s || s.phase !== 'train' || !like) return 0;
    const key = `${s.day}-${s.slot}`;
    if (s.petAt === key) return 0;
    s.petAt = key;
    s.bond = clamp(s.bond + B().PET.bondLike, 0, 100);
    return B().PET.bondLike;
  }

  // 服を着る・ぬぐ
  function equip(s, id) {
    const it = B().ITEMS[id];
    if (!it || it.kind !== 'wear' || !s.gear[id]) return { ok: false, why: '持っていない' };
    s.wear[it.slot] = id;
    return { ok: true };
  }
  function unequip(s, slot) {
    if (!s.wear[slot]) return { ok: false, why: '何も着ていない' };
    s.wear[slot] = null;
    return { ok: true };
  }

  function useItem(s, id) {
    if (!s.bag[id]) return { ok: false, why: '持っていない' };
    if (id === 'drink') {
      if (s.hp >= s.hpMax) return { ok: false, why: '体力はまんタン' };
      s.hp = Math.min(s.hpMax, s.hp + 8);
    } else if (id === 'protein') {
      if (s.buff.protein > 0) return { ok: false, why: 'もう効いている' };
      s.buff.protein = B().PROTEIN_USES;
    } else if (id === 'karikari') {
      if (s.buff.karikari) return { ok: false, why: 'もう用意してある' };
      s.buff.karikari = true;
    }
    s.bag[id] -= 1;
    return { ok: true };
  }

  // -------------------------------------------------------------------
  // レース（時間を進める計算だけ。描画は race.js）
  // -------------------------------------------------------------------
  class RaceSim {
    constructor(stats) {
      const r = B().RACE;
      this.r = r;
      this.st = stats;
      // コースの各区間に、ワールド上の開始位置 z0 を付ける
      let z = 0;
      this.segs = r.course.map((c) => {
        const sg = { ...c, z0: z };
        if (c.type === 'run' || c.type === 'human' || c.type === 'push') z += c.len;
        if (c.type === 'climb') z += 0.6;
        return sg;
      });
      this.finishZ = z;
      this.seg = 0;
      this.prog = 0;
      this.z = 0;
      this.y = 0;
      this.t = 0;
      this.staminaMax = r.staminaBase + stats.hpMax * r.staminaPerHpMax;
      this.stamina = this.staminaMax;
      this.carry = null; // 人間に運ばれている途中
      const humanLen = (r.course.find((c) => c.type === 'human') || {}).len || Infinity;
      this.carryDist = Math.min(humanLen, 1 + (r.humanCarryMax - 1) * (stats.cute / B().STAT_MAX));
      // 人間エリアを全部運んでもらえる可愛さを越えた分は、運んでもらう時間が短くなる
      const cuteFull = (B().STAT_MAX * (humanLen - 1)) / (r.humanCarryMax - 1);
      this.carryDur = (r.carryDur || 1.4) / (1 + (r.carryFastPer || 0) * Math.max(0, stats.cute - cuteFull));
      // 体力MAXが高いほど、走る・登る・岩おしが少し速い（上限なし）
      this.fit = 1 + (r.hpMaxSpeedPer || 0) * Math.max(0, stats.hpMax - (r.hpMaxSpeedFrom != null ? r.hpMaxSpeedFrom : 30));
      this.mods = Object.assign({ run: 1, dig: 1, climb: 1, push: 1, stamina: 1 }, stats.mods || {});
      this.staminaMax *= this.mods.stamina;
      this.stamina = this.staminaMax;
      this.lastSide = null; // 左右交互タップ: 最後に押した側
      this.dashT = 0; // タップでためたダッシュの残り秒数
      this.done = false;
      this.mode = 'run'; // 描画用: run / dig / climb / carried / push / done
      this.lastSpeed = 0;
      this.msgs = [];
    }
    get segment() { return this.segs[this.seg]; }
    get tired() { return this.stamina <= 0; }
    runSpeed(dash) {
      const r = this.r;
      let v = (r.runBase + this.st.speed * r.runPerSpeed) * this.mods.run * this.fit;
      if (dash && !this.tired) v *= r.dashMult;
      if (this.tired) v *= r.tiredMult;
      if (this.segment && this.segment.cheer) v *= 1 + r.cheerMax * (this.st.bond / 100);
      return v;
    }
    drain(x) { this.stamina = Math.max(0, this.stamina - x); }
    next() {
      this.seg += 1;
      this.prog = 0;
      if (this.seg >= this.segs.length) { this.done = true; this.mode = 'done'; return; }
      const sg = this.segment;
      if (sg.type === 'human') {
        this.carry = { t: 0, dur: this.carryDur, from: this.z, dist: this.carryDist };
        this.msgs.push({ type: 'human', dist: this.carryDist });
      }
    }
    dig() {
      const sg = this.segment;
      if (this.done || !sg || sg.type !== 'dig') return 0;
      const amt = (this.r.digBase + this.st.power * this.r.digPerPower) * this.mods.dig;
      this.prog += amt;
      this.drain(this.r.digDrain);
      if (this.prog >= sg.need) this.next();
      return amt;
    }
    // 左右交互のタップ。同じ側を続けて押しても効かない。
    // 穴掘りでは1回掘る。走る・登る・岩おしではダッシュが少し続く。
    tap(side) {
      if (this.done || this.carry) return { ignored: true };
      if (side === this.lastSide) return { miss: true };
      this.lastSide = side;
      const sg = this.segment;
      if (sg.type === 'dig') return { dig: this.dig() };
      this.dashT = Math.min(this.r.tapDashMax, this.dashT + this.r.tapDash);
      return { dash: true };
    }
    // AUTO: 左右交互のタップを自動でする。穴掘りでは掘り続け、それ以外はスタミナに余裕があるときだけダッシュ。
    // 返り値はこのフレームで押した側の配列（画面の演出用）
    autoTap(dt) {
      const out = [];
      if (this.done || this.carry) { this._autoAcc = 0; return out; }
      const r = this.r;
      if (this.autoDashAt == null) this.autoDashAt = RaceSim.bestAutoDashAt(this.st);
      // 穴掘りゾーンに入ったら少しだけ待ってから掘りはじめる
      if (this.segment.type === 'dig' && this._autoSeg !== this.seg) { this._autoSeg = this.seg; this._autoWait = r.autoDigDelay || 0; }
      if (this._autoWait > 0) { this._autoWait -= dt; this._autoAcc = 0; return out; }
      this._autoAcc = (this._autoAcc || 0) + dt * (r.autoRate || 8);
      while (this._autoAcc >= 1 && !this.done && !this.carry) {
        this._autoAcc -= 1;
        const sg = this.segment;
        if (sg.type !== 'dig' && this.stamina <= this.staminaMax * this.autoDashAt) continue;
        const side = this.lastSide === 'L' ? 'R' : 'L';
        const res = this.tap(side);
        if (!res.ignored && !res.miss) out.push({ side, dig: res.dig !== undefined });
      }
      return out;
    }
    step(dt, input = {}) {
      if (this.done) return;
      this.t += dt;
      const sg = this.segment;
      const r = this.r;
      const dash = !!input.dash || this.dashT > 0;
      this.dashT = Math.max(0, this.dashT - dt);
      const dashing = dash && !this.tired;
      if (sg.type === 'run' || (sg.type === 'human' && !this.carry)) {
        const v = this.runSpeed(dash);
        this.lastSpeed = v;
        const move = Math.min(v * dt, sg.len - this.prog);
        this.prog += move;
        this.z += move;
        this.y = 0;
        this.drain((dashing ? r.dashDrain : r.staminaDrain) * dt);
        this.mode = 'run';
        if (this.prog >= sg.len - 1e-6) this.next();
      } else if (sg.type === 'human' && this.carry) {
        const c = this.carry;
        c.t += dt;
        const k = Math.min(1, c.t / c.dur);
        const target = Math.min(c.dist, sg.len);
        this.prog = target * k;
        this.z = c.from + this.prog;
        this.y = Math.sin(k * Math.PI) * 1.0 + 0.0;
        this.mode = 'carried';
        this.lastSpeed = target / c.dur;
        if (k >= 1) { this.carry = null; this.y = 0; if (this.prog >= sg.len) this.next(); }
      } else if (sg.type === 'dig') {
        this.mode = 'dig';
        this.lastSpeed = 0;
        if (input.autoDig) {
          input._acc = (input._acc || 0) + dt * input.autoDig;
          while (input._acc >= 1 && this.segment && this.segment.type === 'dig') { input._acc -= 1; this.dig(); }
        }
      } else if (sg.type === 'push') {
        let v = (r.pushBase + this.st.power * r.pushPerPower) * this.mods.push * this.fit;
        if (dashing) v *= r.dashMult;
        if (this.tired) v *= r.tiredMult;
        const move = Math.min(v * dt, sg.len - this.prog);
        this.prog += move;
        this.z += move;
        this.drain((dashing ? r.dashDrain : r.staminaDrain) * dt);
        this.mode = 'push';
        this.lastSpeed = v;
        if (this.prog >= sg.len - 1e-6) this.next();
      } else if (sg.type === 'climb') {
        let rate = (r.climbBase + this.st.speed * r.climbPerSpeed + this.st.power * r.climbPerPower) * this.mods.climb * this.fit;
        if (dashing) rate *= r.dashMult;
        if (this.tired) rate *= r.tiredMult;
        this.prog += rate * dt;
        this.y = Math.min(sg.h, this.prog);
        this.drain((dashing ? r.dashDrain : r.staminaDrain) * dt);
        this.mode = 'climb';
        this.lastSpeed = rate;
        if (this.prog >= sg.h) { this.z += 0.6; this.y = 0; this.next(); }
      }
    }
    // AUTO のダッシュのしかた: このねこで一番速くゴールできるスタミナの残し方を選ぶ
    static bestAutoDashAt(stats) {
      const list = [].concat(B().RACE.autoDashAt != null ? B().RACE.autoDashAt : 0.35);
      if (list.length === 1) return list[0];
      let best = list[0], bt = Infinity;
      for (const d of list) {
        const t = RaceSim.simulate(stats, { auto: true, autoDashAt: d });
        if (t < bt - 1e-9) { bt = t; best = d; }
      }
      return best;
    }
    // 自動で最後まで走らせたときのタイム（テスト・目安用）
    static simulate(stats, opts = {}) {
      const sim = new RaceSim(stats);
      if (opts.auto) sim.autoDashAt = opts.autoDashAt != null ? opts.autoDashAt : RaceSim.bestAutoDashAt(stats);
      const input = { dash: false, autoDig: opts.tapRate || 6 };
      const dt = 1 / 60;
      while (!sim.done && sim.t < 600) {
        if (opts.auto) { sim.autoTap(dt); sim.step(dt, {}); continue; }
        input.dash = !!opts.dash && sim.stamina > sim.staminaMax * (opts.dashAt || 0.35);
        sim.step(dt, input);
      }
      return sim.t;
    }
  }

  // ライバルの走り。ダッシュの使い方と連打の速さを少しだけばらつかせる。
  // ライバルのレース用の能力（持ってきた道具の効果こみ）
  function rivalStats(r) {
    const gear = {};
    (r.gear || []).forEach((id) => (gear[id] = true));
    return Object.assign({}, r.stats, { mods: raceMods({ gear }) });
  }
  function makeRivals(rng = Math.random) {
    return B().RACE.rivals.map((r, i) => ({
      ...r,
      sim: new RaceSim(rivalStats(r)),
      input: { dash: false, autoDig: 6.5 + rng() * 2.5 },
      dashAt: 0.3 + rng() * 0.15,
      lane: i,
    }));
  }
  function stepRival(rv, dt) {
    rv.input.dash = rv.sim.stamina > rv.sim.staminaMax * rv.dashAt;
    rv.sim.step(dt, rv.input);
  }

  function rank(time, rivalTimes) {
    const beaten = rivalTimes.filter((t) => time < t).length;
    return { place: rivalTimes.length + 1 - beaten, of: rivalTimes.length + 1 };
  }

  NR.Game = { rollStock, stockOf, maxOf, wearBoost, cuteIfWorn, isQuiz, pickQuiz, quizAnswer, soldOut, STATS, STAT_LABEL, newGame, cuteOf, wearCute, raceStats, raceMods, rivalStats, priceOf, pet, equip, unequip, slotOf, dayLabel, canDo, preview, doAction, finishAction, resolveBrawl, brawlPlan, dodgeOf, buy, useItem, sickChance, boredChance, growthMult, streakNext, RaceSim, makeRivals, stepRival, rank, clamp };
  if (typeof module !== 'undefined') module.exports = NR;
})();
