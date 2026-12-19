// =====================================================================
// main.js — 画面の切り替え・ボタン・アニメーションの流れ
// =====================================================================
(function () {
  const NR = window.NR;
  const G = NR.Game;
  const B = NR.BAL;
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SAVE_KEY = 'neko_race_save_v1';
  const BEST_KEY = 'neko_race_best_v1';

  const world = NR.World($('view'));
  let state = null;
  let cat = null;
  let screen = 'title';
  let titlePattern = 'mike';
  let pose = 'stand';
  let poseOpts = {};
  let busy = false;
  let sound = true;

  // ---------------------------------------------------------------- 保存
  function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (_) {} }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s && s.version === 2 && NR.PATTERNS[s.pattern]) {
        if (s.buff && typeof s.buff.protein === 'boolean') s.buff.protein = s.buff.protein ? 1 : 0; // 前の形式
        if (s.clean > G.maxOf('clean')) s.clean = G.maxOf('clean'); // 清潔感の上限が40だったころの保存
        if (s.basePattern && NR.PATTERNS[s.basePattern]) { s.pattern = s.basePattern; delete s.basePattern; } // 美容室で柄ごと変わっていたころの保存は元の柄に
        if (s.pending) G.finishAction(s); // お店の途中で閉じたときは、買い物を終えたことにして時間を進める
        return s;
      } // 古い形式の保存は使わない
    } catch (_) {}
    return null;
  }
  // 自動保存（localStorage）が使える画面か
  function storageOK() {
    try { localStorage.setItem('neko_race_probe', '1'); const ok = localStorage.getItem('neko_race_probe') === '1'; localStorage.removeItem('neko_race_probe'); return ok; } catch (_) { return false; }
  }

  // ---------------------------------------------------------------- セーブコード
  // 自動保存が使えない環境（共有リンクで開いた人など）でも、文字列をコピーしておけば続きから遊べる。
  // 形式: NEKO2.<JSONをbase64にしたもの>.<チェック用2文字>
  const CODE_HEAD = 'NEKO2';
  function checksum(str) { let h = 7; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 1296; return h.toString(36).padStart(2, '0'); }
  function makeCode(s) {
    const slim = JSON.parse(JSON.stringify(s, (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v)));
    delete slim.history;
    const bytes = new TextEncoder().encode(JSON.stringify(slim));
    let bin = '';
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    const body = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `${CODE_HEAD}.${body}.${checksum(body)}`;
  }
  function readCode(text) {
    const t = String(text || '').replace(/\s+/g, '');
    const m = t.match(/^NEKO2\.([A-Za-z0-9_-]+)\.([0-9a-z]{2})$/);
    if (!m) return { ok: false, why: 'セーブコードの形がちがうようです。最初から最後までまるごと貼り付けてください。' };
    if (checksum(m[1]) !== m[2]) return { ok: false, why: 'セーブコードの一部が欠けているか、まちがっているようです。' };
    try {
      let b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      const bin = atob(b64);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const data = JSON.parse(new TextDecoder().decode(bytes));
      if (!data || data.version !== 2 || !NR.PATTERNS[data.pattern] || !['train', 'race', 'done'].includes(data.phase)) throw new Error('bad');
      // 足りない項目があっても動くように、新しいゲームの形に重ねる
      const base = G.newGame(data.name, data.pattern);
      const st = Object.assign(base, data);
      st.gear = data.gear || {};
      st.wear = Object.assign({ head: null, neck: null, body: null }, data.wear || {});
      st.bag = Object.assign({ protein: 0, drink: 0, karikari: 0 }, data.bag || {});
      st.buff = Object.assign({ protein: 0, karikari: false }, data.buff || {});
      if (st.buff.protein === true) st.buff.protein = 1; // 前の形式（true/false）
      st.history = [];
      if (st.clean > G.maxOf('clean')) st.clean = G.maxOf('clean');
      if (st.basePattern && NR.PATTERNS[st.basePattern]) { st.pattern = st.basePattern; delete st.basePattern; }
      if (st.pending) G.finishAction(st);
      if (st.phase === 'done') st.phase = 'race';
      return { ok: true, state: st };
    } catch (_) {
      return { ok: false, why: 'セーブコードを読み取れませんでした。' };
    }
  }

  function getBest() { try { return Number(localStorage.getItem(BEST_KEY)) || null; } catch (_) { return null; } }
  function setBest(t) { try { localStorage.setItem(BEST_KEY, String(t)); } catch (_) {} }

  // ---------------------------------------------------------------- 音
  let actx = null;
  function ctx() {
    if (!sound) return null;
    if (!actx) { const A = window.AudioContext || window.webkitAudioContext; if (A) { actx = new A(); loadClips(actx); } }
    if (actx && actx.state === 'suspended') actx.resume().catch(() => {});
    return actx;
  }
  // 録音した猫の声（sound フォルダ）。読みこめないときは、作った声（SFX）で代わりに鳴らす
  const CLIPS = { normal: 'sound/cat-normal.mp3', happy: 'sound/cat-happy.mp3', sweet: 'sound/cat-sweet.mp3', hiss: 'sound/cat-hiss.mp3', dog: 'sound/dog.mp3' };
  const clipBuf = {};
  let clipsLoading = false, clipNow = null;
  function loadClips(c) {
    if (clipsLoading || !window.fetch || !c.decodeAudioData) return;
    clipsLoading = true;
    for (const k in CLIPS) {
      fetch(CLIPS[k])
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('load'))))
        .then((ab) => new Promise((res, rej) => c.decodeAudioData(ab, res, rej)))
        .then((b) => { clipBuf[k] = b; })
        .catch(() => {});
    }
  }
  function clip(k, vol = 0.8, fallback) {
    const c = ctx(); if (!c) return;
    const b = clipBuf[k];
    if (!b) { if (fallback) fallback(); return; }
    if (clipNow) { try { clipNow.stop(); } catch (_) {} } // 前の声と重ならないように
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = b; g.gain.value = vol;
    src.connect(g); g.connect(c.destination);
    src.start();
    clipNow = src;
    src.onended = () => { if (clipNow === src) clipNow = null; };
  }
  // 猫の声（録音ではなく、その場で合成するオリジナルの音）
  // 声の高さ f0 を「上がって下がる」ように動かし、口の形（フォルマント）を「イ→ア→オ」と動かすと「ニャーオ」に聞こえる。
  function voice(o) {
    const c = ctx(); if (!c) return;
    const now = c.currentTime + (o.delay || 0);
    const d = o.dur;
    const src = c.createOscillator();
    src.type = o.harsh ? 'sawtooth' : 'triangle';
    src.frequency.setValueAtTime(o.f0, now);
    src.frequency.exponentialRampToValueAtTime(o.peak, now + d * (o.peakAt || 0.35));
    src.frequency.exponentialRampToValueAtTime(o.end, now + d);
    // ゆらぎ（ビブラート）
    const vib = c.createOscillator(), vibG = c.createGain();
    vib.frequency.value = o.vib || 6;
    vibG.gain.value = o.f0 * 0.015;
    vib.connect(vibG); vibG.connect(src.frequency);
    // 口の形: 2つの帯域フィルターを並べる
    const out = c.createGain();
    const F = o.formants || [[380, 900, 500], [2000, 1350, 950]];
    F.forEach(([a, b, e], i) => {
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = i ? 7 : 4;
      f.frequency.setValueAtTime(a, now);
      f.frequency.linearRampToValueAtTime(b, now + d * 0.4);
      f.frequency.linearRampToValueAtTime(e, now + d);
      const g = c.createGain();
      g.gain.value = i ? 0.55 : 1;
      src.connect(f); f.connect(g); g.connect(out);
    });
    // 音量の山
    const env = c.createGain();
    const v = o.vol || 0.5;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(v, now + Math.min(0.05, d * 0.2));
    env.gain.setValueAtTime(v, now + d * 0.6);
    env.gain.exponentialRampToValueAtTime(0.0001, now + d);
    // ころころ（トリル）
    if (o.trill) {
      const am = c.createOscillator(), amG = c.createGain();
      am.frequency.value = o.trill;
      amG.gain.value = 0.35;
      const mid = c.createGain();
      mid.gain.value = 0.65;
      am.connect(amG); amG.connect(mid.gain);
      out.connect(mid); mid.connect(env);
      am.start(now); am.stop(now + d + 0.05);
    } else out.connect(env);
    env.connect(c.destination);
    src.start(now); vib.start(now);
    src.stop(now + d + 0.05); vib.stop(now + d + 0.05);
  }
  let noiseBuf = null;
  function noise(c) {
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, c.sampleRate * 1.5, c.sampleRate);
      const a = noiseBuf.getChannelData(0);
      for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
    }
    const n = c.createBufferSource();
    n.buffer = noiseBuf;
    return n;
  }
  const SFX = {
    // ふつうの「ニャーオ」
    meow: () => voice({ f0: 520, peak: 780, end: 470, dur: 0.58, vol: 0.55 }),
    // やさしい「ニャ〜」
    soft: () => voice({ f0: 600, peak: 720, end: 560, dur: 0.38, vol: 0.32, formants: [[420, 800, 650], [1900, 1500, 1300]] }),
    // 短い「ミャッ」
    mew: () => voice({ f0: 780, peak: 940, end: 820, dur: 0.17, vol: 0.4, peakAt: 0.5, formants: [[420, 850, 800], [2100, 1600, 1500]] }),
    // うれしい「ニャ〜ン♪」（ころころ）
    trill: () => voice({ f0: 430, peak: 720, end: 640, dur: 0.55, vol: 0.45, trill: 26, peakAt: 0.7, formants: [[400, 750, 700], [1800, 1500, 1400]] }),
    // 不満そうな「ニャ゛ー」
    grumble: () => voice({ f0: 400, peak: 430, end: 330, dur: 0.5, vol: 0.4, harsh: true, formants: [[600, 750, 520], [1300, 1200, 900]] }),
    // 「シャーッ」
    hiss: (len = 0.7) => {
      const c = ctx(); if (!c) return;
      const now = c.currentTime, n = noise(c), hp = c.createBiquadFilter(), bp = c.createBiquadFilter(), g = c.createGain();
      hp.type = 'highpass'; hp.frequency.value = 2200;
      bp.type = 'bandpass'; bp.frequency.value = 5200; bp.Q.value = 0.7;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.35, now + 0.04);
      g.gain.setValueAtTime(0.35, now + len * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, now + len);
      n.connect(hp); hp.connect(bp); bp.connect(g); g.connect(c.destination);
      n.start(now); n.stop(now + len + 0.05);
    },
    // パンチをよける「シュッ」
    swish: () => {
      const c = ctx(); if (!c) return;
      const now = c.currentTime, n = noise(c), bp = c.createBiquadFilter(), g = c.createGain();
      bp.type = 'bandpass'; bp.Q.value = 1.2;
      bp.frequency.setValueAtTime(900, now); bp.frequency.exponentialRampToValueAtTime(3200, now + 0.16);
      g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.25, now + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      n.connect(bp); bp.connect(g); g.connect(c.destination);
      n.start(now); n.stop(now + 0.2);
    },
    // 低い「ウ〜」
    growl: () => {
      const c = ctx(); if (!c) return;
      const now = c.currentTime, o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain(), am = c.createOscillator(), amG = c.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(120, now); o.frequency.linearRampToValueAtTime(140, now + 0.6);
      lp.type = 'lowpass'; lp.frequency.value = 700;
      am.frequency.value = 32; amG.gain.value = 0.12;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.18, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
      am.connect(amG); amG.connect(g.gain);
      o.connect(lp); lp.connect(g); g.connect(c.destination);
      o.start(now); am.start(now); o.stop(now + 0.8); am.stop(now + 0.8);
    },
    // のどを鳴らす「ゴロゴロ」
    purr: (len = 1.4) => {
      const c = ctx(); if (!c) return;
      const now = c.currentTime, n = noise(c), lp = c.createBiquadFilter(), g = c.createGain(), pulse = c.createOscillator(), pG = c.createGain(), breath = c.createOscillator(), bG = c.createGain();
      lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 3;
      pulse.type = 'square'; pulse.frequency.value = 26; pG.gain.value = 0.18;
      breath.frequency.value = 1.6; bG.gain.value = 0.1;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.15);
      g.gain.setValueAtTime(0.22, now + len - 0.3);
      g.gain.linearRampToValueAtTime(0.0001, now + len);
      pulse.connect(pG); pG.connect(g.gain);
      breath.connect(bG); bG.connect(g.gain);
      n.loop = true;
      n.connect(lp); lp.connect(g); g.connect(c.destination);
      n.start(now); pulse.start(now); breath.start(now);
      n.stop(now + len + 0.05); pulse.stop(now + len + 0.05); breath.stop(now + len + 0.05);
    },
    // あやしい薬の「ポコポコ」
    bubble: () => {
      const c = ctx(); if (!c) return;
      for (let i = 0; i < 5; i++) {
        const now = c.currentTime + i * 0.08, o = c.createOscillator(), g = c.createGain();
        o.type = 'sine';
        const f = 300 + Math.random() * 500;
        o.frequency.setValueAtTime(f, now); o.frequency.exponentialRampToValueAtTime(f * 2.2, now + 0.07);
        g.gain.setValueAtTime(0.08, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        o.connect(g); g.connect(c.destination); o.start(now); o.stop(now + 0.1);
      }
    },
    // 足音（タップ）
    tick: (hi) => {
      const c = ctx(); if (!c) return;
      const now = c.currentTime, o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(hi ? 900 : 700, now); o.frequency.exponentialRampToValueAtTime(300, now + 0.05);
      g.gain.setValueAtTime(0.06, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      o.connect(g); g.connect(c.destination); o.start(now); o.stop(now + 0.07);
    },
  };
  // meow(true) はやさしい（甘えた）声、meow() はふつうの声。録音した声があればそちらを使う
  function meow(soft) { if (soft) clip('sweet', 0.7, SFX.soft); else clip('normal', 0.8, SFX.meow); }
  function chime(notes = [523.25, 659.25, 783.99]) {
    const c = ctx(); if (!c) return;
    const now = c.currentTime;
    notes.forEach((fr, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = fr;
      g.gain.setValueAtTime(0.001, now + i * 0.07);
      g.gain.linearRampToValueAtTime(0.08, now + i * 0.07 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.25);
      o.connect(g); g.connect(c.destination); o.start(now + i * 0.07); o.stop(now + i * 0.07 + 0.27);
    });
  }
  function thud() {
    const c = ctx(); if (!c) return;
    const now = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(140, now); o.frequency.exponentialRampToValueAtTime(60, now + 0.08);
    g.gain.setValueAtTime(0.05, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    o.connect(g); g.connect(c.destination); o.start(now); o.stop(now + 0.12);
  }

  // ---------------------------------------------------------------- 演出
  function pop(text, x, y, color) {
    const el = document.createElement('div');
    el.className = 'pop';
    el.textContent = text;
    el.style.left = `${Math.max(60, Math.min(innerWidth - 60, x))}px`;
    el.style.top = `${Math.max(80, y)}px`;
    if (color) el.style.color = color;
    $('fx').appendChild(el);
    setTimeout(() => el.remove(), 1600);
  }
  function popAtCat(text, color, dy = 0) {
    if (!cat) return;
    const p = world.toScreen(cat.headGroup, 0.4);
    pop(text, p.x, p.y - 20 + dy, color);
  }

  // ---------------------------------------------------------------- ダイアログ
  function modal(title, bodyHtml, buttons) {
    return new Promise((resolve) => {
      $('m-title').textContent = title;
      $('m-body').onclick = null; // 前の画面のタッチ処理を残さない
      $('m-body').innerHTML = bodyHtml;
      const box = $('m-btns');
      box.innerHTML = '';
      (buttons || [{ label: 'OK', primary: true }]).forEach((b) => {
        const el = document.createElement('button');
        el.className = 'btn' + (b.primary ? ' primary' : '');
        el.textContent = b.label;
        el.onclick = () => {
          if (b.keep) { b.onClick && b.onClick(); return; }
          $('modal').hidden = true;
          resolve(b.value !== undefined ? b.value : b.label);
        };
        box.appendChild(el);
      });
      $('modal').hidden = false;
      const first = box.querySelector('.primary') || box.firstChild;
      if (first) setTimeout(() => first.focus({ preventScroll: true }), 50);
    });
  }

  // ---------------------------------------------------------------- 猫
  function setCat(pattern, dye) {
    if (cat) world.scene.remove(cat.root);
    cat = NR.createCat(pattern, { dye });
    world.scene.add(cat.root);
    if (state) { cat.setBuild(state.power); cat.setGear(state.gear, state.wear); }
  }
  function idlePose() {
    pose = 'stand';
    poseOpts = { bipedal: state && state.power >= 26 };
  }

  // ---------------------------------------------------------------- 画面切り替え
  function show(name) {
    screen = name;
    ['title', 'train', 'race', 'brawl'].forEach((s) => ($(s).hidden = s !== name));
  }

  // ---------------------------------------------------------------- タイトル
  const SWATCH = {
    hachi: 'linear-gradient(#1f1c1b 0 55%, #faf6f0 55%)',
    chatora: 'repeating-linear-gradient(100deg,#e3913f 0 7px,#b45f1c 7px 10px)',
    mike: 'radial-gradient(circle at 30% 35%, #d97724 0 26%, transparent 27%), radial-gradient(circle at 70% 68%, #262322 0 24%, transparent 25%), #faf6f0',
    saba: 'repeating-linear-gradient(100deg,#a19f98 0 7px,#3b3a37 7px 10px)',
  };
  function renderPatterns() {
    $('patterns').innerHTML = NR.PATTERN_ORDER.map((k) => `<button class="pat ${k === titlePattern ? 'on' : ''}" data-k="${k}"><span class="sw" style="background:${SWATCH[k]}"></span>${NR.PATTERNS[k].name}</button>`).join('');
    const bonus = B.PATTERN_BONUS[titlePattern] || {};
    $('pattern-note').textContent = '得意: ' + Object.keys(bonus).map((k) => `${G.STAT_LABEL[k]} +${bonus[k]}`).join('、') + '（はじめから少し高い）';
  }
  $('patterns').addEventListener('click', (e) => {
    const b = e.target.closest('.pat');
    if (!b) return;
    titlePattern = b.dataset.k;
    renderPatterns();
    setCat(titlePattern);
    meow(true);
  });

  // 前に遊んだ名前と柄を覚えておき、もう一回遊ぶときやページを開き直したときに入れておく
  const LAST_KEY = 'neko_race_last_v1';
  function getLast() { try { return JSON.parse(localStorage.getItem(LAST_KEY)) || null; } catch (_) { return null; } }
  function setLast(name, pattern) { try { localStorage.setItem(LAST_KEY, JSON.stringify({ name, pattern })); } catch (_) {} }
  function fillLast() {
    const last = getLast();
    if (!last) return;
    if (typeof last.name === 'string' && last.name.trim()) $('name').value = last.name.slice(0, 10);
    if (last.pattern && NR.PATTERNS[last.pattern]) titlePattern = last.pattern;
  }

  function goTitle() {
    state = null;
    fillLast();
    show('title');
    world.setMode('home');
    world.setTime(1);
    world.showProps(null);
    setCat(titlePattern);
    idlePose();
    renderPatterns();
    const saved = load();
    $('storage-note').hidden = storageOK();
    $('btn-continue').hidden = !saved;
    if (saved) $('btn-continue').textContent = `つづきから（${saved.name}・${saved.phase === 'train' ? G.dayLabel(saved) : 'レース'}）`;
  }

  $('btn-start').onclick = async () => {
    ctx();
    const name = $('name').value.trim() || 'ねこ';
    state = G.newGame(name, titlePattern);
    setLast(state.name, state.basePattern || state.pattern);
    save();
    startTrain();
    await modal(`${state.name}の7日間がはじまる`,
      `<p>あなたは猫の<b>${esc(state.name)}</b>。8日目のねこレースで1位をめざして、7日間きたえよう。</p>
      <ul class="notes">
        <li>1日に8回まで行動できる（21時からは体力${B.NIGHT_MIN_HP}以上のときだけ夜ふかしOK）</li>
        <li>体力が0になると病気で半日寝込む。清潔感が低いと病気になりやすい</li>
        <li>同じ行動を続けるとボーナス。でも続けすぎると飽きることも</li>
        <li>ショッピングに行くとお店でアイテムが買える。服やアクセサリーを身につけると可愛くなる</li>
        <li>どの行動で何が伸びるかは、やってみてのお楽しみ</li>
        <li>散歩に行くと、川や公園や山へ。ときどき、めずらしいお店に出会えることも</li>
        <li>猫をタップするとなでられる。なでる場所で反応がかわる</li>
      </ul>`, [{ label: 'はじめる', primary: true }]);
  };
  $('btn-continue').onclick = () => {
    ctx();
    state = load();
    if (!state) return goTitle();
    titlePattern = state.basePattern || state.pattern;
    setLast(state.name, state.basePattern || state.pattern);
    if (state.phase === 'train') startTrain();
    else resumeRace();
  };

  $('btn-code').onclick = () => {
    ctx();
    $('m-title').textContent = 'セーブコードで再開';
    $('m-body').innerHTML = `<p class="small">前に控えたセーブコードを貼り付けてください。</p><textarea id="code-in" class="code" rows="5" spellcheck="false" autocomplete="off" placeholder="NEKO2.…"></textarea><p id="code-err" class="small err" hidden></p>`;
    const box = $('m-btns');
    box.innerHTML = '';
    const cancel = document.createElement('button');
    cancel.className = 'btn';
    cancel.textContent = 'やめる';
    cancel.onclick = () => ($('modal').hidden = true);
    const go = document.createElement('button');
    go.className = 'btn primary';
    go.textContent = 'この続きから遊ぶ';
    go.onclick = () => {
      const r = readCode($('code-in').value);
      if (!r.ok) { $('code-err').textContent = r.why; $('code-err').hidden = false; return; }
      $('modal').hidden = true;
      state = r.state;
      titlePattern = state.basePattern || state.pattern;
      setLast(state.name, state.basePattern || state.pattern);
      save();
      chime();
      if (state.phase === 'train') startTrain();
      else resumeRace();
    };
    box.append(cancel, go);
    $('modal').hidden = false;
    setTimeout(() => $('code-in').focus(), 50);
  };

  function saveCodeModal() {
    if (!state) return;
    const code = makeCode(state);
    $('m-title').textContent = 'セーブコード';
    $('m-body').innerHTML = `<p class="small">このコードをメモ帳などに控えておくと、別の日や別の端末でも、タイトル画面の「セーブコードで再開」から今の続きを遊べます。</p>
      <textarea id="code-out" class="code" rows="5" readonly spellcheck="false"></textarea>
      <p id="code-msg" class="small muted">${storageOK() ? 'この端末では自動でも保存されています。' : 'この画面では自動保存が使えないようです。やめる前にコードを控えてください。'}</p>`;
    $('code-out').value = code;
    const box = $('m-btns');
    box.innerHTML = '';
    const copy = document.createElement('button');
    copy.className = 'btn primary';
    copy.textContent = 'コピーする';
    copy.onclick = async () => {
      const ta = $('code-out');
      let ok = false;
      try { await navigator.clipboard.writeText(code); ok = true; } catch (_) {
        try { ta.focus(); ta.select(); ok = document.execCommand('copy'); } catch (__) { ok = false; }
      }
      $('code-msg').textContent = ok ? 'コピーしました。メモ帳などに貼り付けて残しておいてください。' : 'コピーできませんでした。上の枠を長押しして全部選び、コピーしてください。';
      if (!ok) { ta.focus(); ta.select(); }
    };
    const close = document.createElement('button');
    close.className = 'btn';
    close.textContent = 'とじる';
    close.onclick = () => ($('modal').hidden = true);
    box.append(close, copy);
    $('modal').hidden = false;
  }
  $('btn-save').onclick = () => { if (!busy) saveCodeModal(); };

  // ---------------------------------------------------------------- 育成
  function startTrain() {
    show('train');
    world.setMode('home');
    world.resetHomeLight();
    setCat(state.pattern, state.dye);
    idlePose();
    renderTrain();
  }

  const KIND = { sleep: 'rest', eat: 'rest', walk: 'train', climb: 'train', fight: 'train', clean: 'life', shop: 'life', job: 'life', salon: 'life' };
  const STAT_COLOR = { hpMax: '#47b36b', speed: '#2f8fd6', power: '#d9534f', cute: '#e86aa6', clean: '#3fb3b0', bond: '#e8772e' };

  function renderTrain() {
    const s = state;
    const slot = G.slotOf(s);
    world.setTime(s.slot);
    $('h-day').textContent = G.dayLabel(s);
    $('h-slot').textContent = `${slot.name} ${slot.label}`;
    $('h-money').textContent = `${s.money.toLocaleString()}円`;
    $('hp-bar').style.width = `${(s.hp / s.hpMax) * 100}%`;
    $('hp-bar').style.background = s.hp < s.hpMax * 0.25 ? '#d9534f' : s.hp < s.hpMax * 0.5 ? '#e0a400' : '';
    $('hp-val').textContent = `${Math.floor(s.hp)} / ${Math.floor(s.hpMax)}`;
    // 体力MAX・速さ・強さ・可愛さは上限なし。バーは STAT_MAX（目安）でいっぱいになり、数字はそのまま伸びる
    // バーの長さの基準: ふだんは STAT_MAX（40）。どれかがそれを越えたら20きざみで広げて、上がった分がバーにも見えるようにする
    const top = Math.max(s.hpMax, s.speed, s.power, G.cuteOf(s));
    const mx4 = top <= B.STAT_MAX ? B.STAT_MAX : Math.ceil(top / 20) * 20;
    const rows = [['hpMax', s.hpMax, mx4], ['speed', s.speed, mx4], ['power', s.power, mx4], ['cute', G.cuteOf(s), mx4], ['clean', s.clean, B.CLEAN_MAX || B.STAT_MAX], ['bond', s.bond, 100]];
    $('stats').innerHTML = rows.map(([k, v, mx]) => `<div class="stat"><span class="n">${G.STAT_LABEL[k]}</span><span class="val">${Math.floor(v)}</span><span class="mini"><i style="width:${Math.min(100, (v / mx) * 100)}%;background:${STAT_COLOR[k]}"></i></span></div>`).join('');
    if (world.props.tower) world.props.tower.visible = !G.isQuiz(s, 'climb'); // こわれたキャットタワーは部屋から消える
    $('actions').innerHTML = B.ACTION_ORDER.map((a) => {
      const c = G.canDo(s, a);
      const name = G.isQuiz(s, a) ? 'クイズ' : a === 'sleep' && slot.sleepOnly ? 'おやすみ' : B.ACTIONS[a].name.replace('猫カフェでバイト', state.manager ? 'バイト（店長）' : 'バイト');
      // どの行動で何が伸びるかは見せない（ボタンには名前だけ）
      return `<button class="act ${KIND[a]}" data-a="${a}" ${c.ok ? '' : 'disabled'}><b>${name}</b>${c.ok ? '' : `<span>${c.why}</span>`}</button>`;
    }).join('');
    const st = s.streak;
    let sk = '';
    if (st && st.act && st.n >= 2) sk = `${B.ACTIONS[st.act].name} ${st.n}回連続中${st.n >= B.STREAK.boredFrom - 1 ? '（そろそろ飽きるかも）' : ''}`;
    const buffs = [];
    if (s.buff.protein > 0) buffs.push(`サプリ効果 あと${s.buff.protein}回`);
    if (s.buff.karikari) buffs.push('カリカリ用意済み');
    if (s.loveUntil != null) buffs.unshift('恋わずらい中（散歩しかできない）');
    $('streak').textContent = [sk, ...buffs].filter(Boolean).join('・');
    cat.setBuild(s.power);
    cat.setGear(s.gear, s.wear);
    if (!busy) idlePose();
  }

  $('actions').addEventListener('click', (e) => {
    const b = e.target.closest('.act');
    if (b && !b.disabled) doAct(b.dataset.a);
  });

  const ACT_POSE = { sleep: 'sleep', eat: 'eat', walk: 'walk', clean: 'clean', climb: 'climb', shop: 'shop', fight: 'fight', job: 'bow', salon: 'shop' };
  const ACT_POP = { sleep: 'Zzz', eat: 'もぐもぐ', walk: 'てくてく', clean: 'ふきふき', climb: 'よいしょ！', shop: 'るんるん', fight: 'えいっ！', job: 'いらっしゃいませ', salon: 'ちょきちょき' };
  const ACT_FLAVOR = {
    sleep: ['ふかふかの寝床でたっぷり休んだ。', 'すやすや…体が軽くなった気がする。'],
    eat: ['お皿をぴかぴかにした。おなかいっぱい！', '飼い主さんのごはんはやっぱりおいしい。'],
    walk: ['近所をぐるっとひとまわり。風が気持ちいい。', 'いつもの道を少し遠回りしてみた。'],
    clean: ['毛づくろいと寝床のおそうじをした。', 'すみずみまできれいにした。すっきり！'],
    climb: ['キャットタワーのてっぺんまで一気に登った！', '高いところから景色をながめた。'],
    shop: ['商店街へお出かけ。何を買おうかな？', 'ショーウィンドウをのぞきながら歩いた。'],
    fight: ['サンドバッグ相手にねこパンチを連打！', 'しっぽをふって気合いを入れ、特訓した。'],
    job: ['猫カフェでお客さんをおもてなしした。', '看板猫としてがんばった。'],
    salon: ['美容室でシャンプーとブラッシングをしてもらった。毛並みがつやつや！', '美容師さんに毛先をととのえてもらった。鏡の中の自分がちょっと誇らしい。'],
  };
  const ACT_DONE = { sleep: 'ぐっすり寝た', eat: 'ごはんを食べた', walk: '散歩した', clean: 'きれいに掃除した', climb: 'タワーを登った', shop: 'ショッピングに出かけた', fight: '格闘のトレーニングをした', job: '猫カフェでバイトした', salon: '美容室に行った' };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // 散歩の行き先ごとの演出
  const WALK_POP = { river: 'ぱしゃぱしゃ', park: 'るんるん', mountain: 'えっさほいさ', recycle: 'おや？', pharmacy: 'ここは…？' };
  const WALK_FLAVOR = {
    river: ['川ぞいをお散歩。魚がぴちゃっと跳ねた！', '川風が気持ちいい。水しぶきでちょっとぬれちゃった。'],
    park: ['公園を走り回った！すべり台もすべった。', 'ベンチのおじいさんに手をふってもらった。'],
    mountain: ['山道をのぼった。ちょっときついけど景色は最高！', '木の根っこをぴょんぴょん飛びこえた。'],
    recycle: ['見たことのないお店を見つけた。「リサイクルショップ」…？ のぞいてみると、いつものお店の品が半額で並んでいる！'],
    pharmacy: ['路地裏の奥に、あやしく光るお店が…。看板には「激やば薬屋」と書いてある。'],
  };

  async function doAct(act) {
    if (busy) return;
    const slotBefore = G.slotOf(state);
    const dayBefore = state.day;
    // サンドバッグ・キャットタワーが壊れているときはクイズ
    let quizOpt = null;
    if (G.isQuiz(state, act)) {
      const chk = G.canDo(state, act);
      if (!chk.ok) { popAtCat(chk.why); return; }
      busy = true;
      const qz = G.pickQuiz(state);
      const item = B.BREAK.items[act];
      chime([659.25, 783.99, 987.77]);
      $('m-btns').classList.add('col');
      const ans = await modal(`クイズ！`, `<p class="small muted">正解すると、飼い主さんが新しい${item}を買ってくれる。</p><p class="quiz-q"><b>${esc(qz.q)}</b></p>`, qz.choices.map((c) => ({ label: c, value: c })));
      $('m-btns').classList.remove('col');
      busy = false;
      quizOpt = { id: qz.id, answer: ans };
    }
    const r = G.doAction(state, act, Math.random, { defer: true, quiz: quizOpt });
    if (!r.ok) { popAtCat(r.why); return; }
    busy = true;
    document.querySelectorAll('.act').forEach((b) => (b.disabled = true));
    save();
    pose = r.quiz ? 'stand' : ACT_POSE[act];
    poseOpts = { speed: 1 };
    const place = act === 'walk' && r.place ? r.place : null;
    if (place) world.showPlace(place.id);
    else if (act === 'salon') world.showPlace('salon'); // 美容室の中
    world.showProps(place || r.quiz ? null : act);
    if (act === 'climb' && !r.quiz) {
      cat.root.position.set(-1.38, 0, -0.9);
      cat.root.rotation.y = Math.atan2(-0.22, -0.3);
    }
    if ((act === 'fight' || act === 'climb') && !r.quiz) thud();
    meow(act === 'sleep' || act === 'eat');
    const t0 = performance.now();
    const dur = place ? 2800 : r.quiz ? 1200 : 1900;
    climbAnim = act === 'climb' && !r.quiz ? { t0, dur } : null;
    // 上がった数値は見せず、ひとことだけ出す
    setTimeout(() => popAtCat(r.quiz ? (r.quiz.correct ? 'やった！' : 'うーん…') : place ? WALK_POP[place.id] : ACT_POP[act]), 500);
    if (place && place.shop) setTimeout(() => { pose = 'shop'; clip('normal', 0.6, SFX.mew); }, 1700);
    await wait(dur);
    climbAnim = null;
    cat.root.position.set(0, 0, 0);
    cat.root.rotation.y = 0;
    world.showProps(null);
    if (place && place.shop) pose = 'shop';
    else if (place) pose = 'stand';

    // 結果
    const notes = r.notes.length ? `<ul class="notes">${r.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '';
    const label = r.nightmare ? '悪夢を見た…' : act === 'sleep' && slotBefore.sleepOnly ? 'おやすみなさい' : place ? `${ACT_DONE[act]}（${place.name}）` : ACT_DONE[act];
    const fl = place ? WALK_FLAVOR[place.id] : ACT_FLAVOR[act];
    const extra = act === 'job' ? `<p>お給料 <b>${r.mid.money - r.before.money}円</b></p>` : act === 'salon' ? `<p>お代 <b>${B.ACTIONS.salon.price}円</b></p>` : '';
    if (r.quiz) {
      const q = r.quiz, nm = B.ACTIONS[act].name;
      if (q.correct) chime([523.25, 659.25, 783.99, 1046.5]);
      else chime([392, 330]);
      await modal(q.correct ? '正解！' : 'ざんねん…', q.correct
        ? `<p>大正解！飼い主さんが新しい<b>${q.item}</b>を買ってきてくれた。</p><p>また「${nm}」ができる！</p>${notes}`
        : `<p>正解は「<b>${esc(q.answer || '')}</b>」でした。</p><p>${q.item}はもらえなかった…。次の「${nm}」もクイズになる。</p>${notes}`, [{ label: q.correct ? 'やった！' : 'つぎこそ', primary: true }]);
      if (q.correct) renderTrain();
    } else {
      await modal(label, `<p>${fl[Math.floor(Math.random() * fl.length)]}</p>${extra}${notes}`, [{ label: 'OK', primary: true }]);
    }
    if (r.broke) {
      renderTrain();
      chime([440, 349.23, 293.66]);
      const nm = B.ACTIONS[act].name;
      await modal(`${r.broke.item}がこわれちゃった！`, `<p>たくさん使ったので、<b>${r.broke.item}</b>がこわれてしまった…。</p><p>次からの「${nm}」は<b>クイズ</b>になる。正解すると、飼い主さんが新しい${r.broke.item}を買ってくれるらしい。</p>`, [{ label: 'がんばる', primary: true }]);
    }
    if (r.recolor) {
      setCat(state.pattern, state.dye);
      idlePose();
      chime([523.25, 783.99, 659.25]);
      const dn = (k) => (B.DYES[k] ? B.DYES[k].name : k);
      const from = r.recolor.from ? `<b>${esc(dn(r.recolor.from))}</b>だった毛が、` : '';
      await modal('毛の色が変わっちゃった！', `<p>美容師さんが「ちょっと冒険してみましょう！」と、気まぐれで毛を染めてしまった…！</p><p>${from}あざやかな<b>${esc(dn(r.recolor.to))}</b>になった。</p><p class="small muted">見た目が変わっただけで、得意なことはそのまま。</p>`, [{ label: 'えっ…でもかわいい', primary: true }]);
    }
    if (act === 'salon') { world.showPlace(null); idlePose(); }
    if (r.perks && r.perks.length) await perkModals(r.perks);
    if (r.love) {
      renderTrain();
      chime([659.25, 830.61, 987.77, 1318.5]);
      pose = 'stand';
      await modal('イケメン猫に出会った…！', `<p>${act === 'shop' ? 'お店に向かう道で' : act === 'salon' ? '美容室に向かう道で' : '散歩の途中で'}、つやつやの毛並みのイケメン猫とばったり目が合った。</p><p>…胸がどきどきして止まらない。<b>恋に落ちてしまった！</b></p><p>しばらくはイケメン猫のことで頭がいっぱいで、散歩のことしか考えられない…夜もなかなか眠れなそう。</p>`, [{ label: 'どきどき…', primary: true }]);
    }

    // お店に寄るときは、その時間帯の出来事（お金を拾う など）を先に見せてからお店へ
    const showEvent = async (ev) => {
      if (!ev) return;
      renderTrain();
      chime([659.25, 783.99]);
      await modal('できごと', `<p>${esc(ev.text)}</p>`);
    };
    let fin = r;
    if (r.shopTrip) {
      await showEvent(r.event);
      if (r.openShop) await shopModal('shop');
      if (place && place.shop === 'recycle') await shopModal('recycle');
      if (place && place.shop === 'pharmacy') await pharmacyModal();
      fin = G.finishAction(state);
      save();
    } else if (r.brawl) {
      fin = await brawlFlow(r.brawl.foe);
    }
    if (place) { world.showPlace(null); idlePose(); }
    if (fin.sick) {
      pose = 'sick';
      chime([392, 330, 262]);
      const why = fin.sick === 'tired' ? `体力が足りなくて（${Math.floor(r.before.hp)} → 0）、倒れてしまった…` : '体がよごれていたせいか、病気になってしまった…';
      const resume = state.phase === 'train' ? `${G.dayLabel(state)} ${G.slotOf(state).label}` : 'レースの日';
      await modal('病気で寝込んだ', `<p>${why}</p><p>半日ゆっくり休みます。<b>${esc(resume)}</b> から再開、体力は半分まで回復。</p>`, [{ label: 'お大事に', primary: true }]);
    }
    if (fin.claim) {
      pose = 'sick';
      chime([392, 349.23, 293.66]);
      const resume = state.phase === 'train' ? `${G.dayLabel(state)} ${G.slotOf(state).label}` : 'レースの日';
      await modal('クレーマーに当たった…', `<p>店長として、お客さんのきびしいクレームに長いあいだ対応した…。心がくたくたになってしまった。</p><p>半日ゆっくり休みます。<b>${esc(resume)}</b> から再開。</p>`, [{ label: 'つかれた…', primary: true }]);
    }
    for (const ev of fin.events) {
      if (ev.type === 'loveEnd') {
        renderTrain();
        chime([523.25, 440, 392]);
        await modal('恋の熱がさめた', '<p>イケメン猫のことで頭がいっぱいだったけど、やっと落ち着いてきた。</p><p>今日からまた、いろんなことができそう！</p>', [{ label: 'よし', primary: true }]);
      }
      if (ev.type === 'morning') {
        renderTrain();
        await modal(`${G.dayLabel({ day: ev.day })}の朝`, `<p>おはよう！今日もがんばろう。</p>${ev.pocket ? `<p>飼い主さんからおこづかい <b>${ev.pocket}円</b></p>` : ''}${ev.goods ? `<p>グッズの売り上げ <b>${ev.goods}円</b></p>` : ''}${ev.day === B.DAYS ? '<p><b>明日はいよいよレース本番！</b></p>' : ''}`);
      }
    }
    if (fin.injured) {
      pose = 'sick';
      const resume = state.phase === 'train' ? `${G.dayLabel(state)} ${G.slotOf(state).label}` : 'レースの日';
      await modal('けがで休んだ', `<p>ケンカで足をくじいてしまった…。手当てをして休みます。</p><p><b>${esc(resume)}</b> から再開。</p>`, [{ label: 'いたた…', primary: true }]);
    }
    if (!r.shopTrip) await showEvent(r.event);
    busy = false;
    save();
    if (state.phase !== 'train') return goRace();
    renderTrain();
    if (state.day !== dayBefore) chime();
  }
  let climbAnim = null;

  // バイトを続けたごほうび（アイドル衣装・店長・グッズ販売）
  async function perkModals(perks) {
    const jp = B.JOB_PERKS || {};
    for (const k of perks) {
      renderTrain();
      cat.setGear(state.gear, state.wear);
      chime([523.25, 659.25, 783.99, 1046.5]);
      if (k === 'idol') {
        pose = 'stand';
        const on = state.wear.body === 'idol';
        await modal('アイドル衣装をもらった！', `<p>いつも来てくれるお客さんから「ファンです！これ着てください！」と、きらっきらの<b>アイドル衣装</b>をプレゼントされた！</p><p>${on ? 'さっそく着てみた。とっても派手でかわいい！' : '持ち物から着がえられます。'}</p><p class="small muted">お店では売っていない、特別な衣装です。</p>`, [{ label: 'ありがとう！', primary: true }]);
      } else if (k === 'manager') {
        await modal('店長に昇格！', `<p>猫カフェのオーナーから「きみに店長をまかせたい！」とお願いされた。</p><p><b>店長に昇格！</b> これからはバイト代が<b>${jp.managerMult || 4}倍</b>になる。そのぶん、おしごとはかなり疲れるようになる。</p>`, [{ label: 'がんばる！', primary: true }]);
      } else if (k === 'goods') {
        await modal('グッズ販売スタート！', `<p>人気が出すぎて、自分のグッズ（キーホルダーやぬいぐるみ）が売られることになった！</p><p>これから<b>毎朝 ${jp.goodsDaily || 500}円</b>のグッズ収入が入る。</p>`, [{ label: 'すごい！', primary: true }]);
      }
    }
  }

  // ---------------------------------------------------------------- ケンカ（猫パンチをよける）
  const FOE_PATTERNS = ['chatora', 'saba', 'hachi', 'mike'];
  let foe = null;
  let brawlDodge = null;
  document.querySelectorAll('#brawl .dir').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit');
    if (brawlDodge) brawlDodge(Number(b.dataset.dir));
  }));
  const G_BRAWL_MONEY = () => (NR.BAL.BRAWL.win && NR.BAL.BRAWL.win.money) || 0;
  async function brawlFlow(foeName) {
    SFX.growl();
    await modal('ケンカを売られた！', `<p>のら猫の<b>${esc(foeName)}</b>が「ここはオレのなわばりだ！」と、とびかかってきた！</p><ul class="notes"><li>上下左右から猫パンチが来る</li><li>パンチと<b>反対の方向</b>のボタンでよける（左から来たら ▶）</li><li>${B.BRAWL.punches}発よけきれば勝ち。${B.BRAWL.lives}発当たると負けて、けがで休むことに</li></ul>`, [{ label: 'かかってこい！', primary: true }]);
    const win = await brawlGame(foeName);
    const res = G.resolveBrawl(state, win);
    save();
    if (win) {
      chime();
      SFX.trill();
      await modal('ケンカに勝った！', `<p>${esc(foeName)}は「おぼえてろよ〜」と逃げていった。ちょっと強くなった気がする！</p>${G_BRAWL_MONEY() ? `<p>ごほうびに <b>${G_BRAWL_MONEY()}円</b> もらった！</p>` : ''}`, [{ label: 'やった！', primary: true }]);
    } else {
      clip('hiss', 0.8, () => SFX.hiss(0.5));
      await modal('ケンカに負けた…', `<p>${esc(foeName)}のパンチをよけきれなかった…。</p>`, [{ label: 'くやしい', primary: true }]);
    }
    const fin = G.finishAction(state);
    save();
    return fin;
  }
  function brawlGame(foeName) {
    return new Promise((resolve) => {
      const plan = G.brawlPlan(state);
      let lives = plan.lives, i = 0, dodged = 0, cur = null, timer = null, done = false;
      show('brawl');
      // 3Dの相手猫
      foe = NR.createCat(FOE_PATTERNS[Math.floor(Math.random() * FOE_PATTERNS.length)], { shadows: false });
      foe.root.position.set(1.15, 0, 0.2);
      foe.root.rotation.y = -Math.PI / 2;
      world.scene.add(foe.root);
      pose = 'fight';
      $('b-title').textContent = `VS ${foeName}`;
      const paw = $('b-paw'), me = $('b-me'), msg = $('b-msg');
      const dirs = [...document.querySelectorAll('#brawl .dir')];
      const hud = () => { $('b-lives').textContent = '♥'.repeat(lives) + '♡'.repeat(plan.lives - lives); $('b-count').textContent = `よけた ${dodged} / ${plan.punches.length}`; };
      const OFF = [[0, -46], [46, 0], [0, 46], [-46, 0]];
      function finish(win) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        dirs.forEach((b) => (b.disabled = true));
        removeEventListener('keydown', onKey);
        brawlDodge = null;
        msg.textContent = win ? '勝った！' : '負けた…';
        setTimeout(() => {
          world.scene.remove(foe.root);
          foe = null;
          me.style.transform = '';
          paw.hidden = true;
          msg.textContent = '';
          dirs.forEach((b) => (b.disabled = false));
          show('train');
          resolve(win);
        }, 900);
      }
      function next() {
        if (done) return;
        if (lives <= 0) return finish(false);
        if (i >= plan.punches.length) return finish(true);
        cur = plan.punches[i++];
        cur.t0 = performance.now();
        paw.className = `paw d${cur.dir}`;
        paw.style.setProperty('--win', cur.window + 's');
        const ring = $('b-ring');
        ring.style.animation = 'none'; void ring.offsetWidth; ring.style.animation = '';
        paw.hidden = false;
        paw.dataset.dir = cur.dir;
        me.style.transform = '';
        me.classList.remove('hit');
        timer = setTimeout(() => hit('よけそこねた！'), cur.window * 1000);
      }
      function settle(after) {
        cur = null;
        clearTimeout(timer);
        paw.hidden = true;
        hud();
        timer = setTimeout(next, after);
      }
      function hit(text) {
        if (!cur || done) return;
        lives--;
        thud();
        SFX.grumble();
        me.classList.add('hit');
        msg.textContent = text;
        if (cat) cat.react && cat.react('tired', 0.5);
        settle(plan.gap * 1000 + 250);
      }
      function dodge(d) {
        if (!cur || done) return;
        if (d !== G.dodgeOf(cur.dir)) return hit('そっちじゃない！');
        dodged++;
        SFX.swish();
        const o = OFF[d];
        me.style.transform = `translate(${o[0]}px, ${o[1]}px)`;
        msg.textContent = '';
        settle(plan.gap * 1000);
      }
      function onKey(e) {
        const k = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 }[e.code];
        if (k === undefined) return;
        e.preventDefault();
        dodge(k);
      }
      brawlDodge = dodge;
      addEventListener('keydown', onKey);
      hud();
      msg.textContent = 'よーい…';
      timer = setTimeout(() => { msg.textContent = ''; next(); }, 1200);
    });
  }

  // お店
  // 服の可愛さを ♥ の数で（数字は出さない）
  const cuteLevel = (it) => (it.cute >= 7 ? 3 : it.cute >= 5 ? 2 : 1);
  // where: 'shop' ふつうのお店 / 'recycle' リサイクルショップ（半額）
  function shopModal(where = 'shop') {
    return new Promise((resolve) => {
      const recycle = where === 'recycle';
      const draw = () => {
        const row = (id) => {
          const it = B.ITEMS[id];
          const price = G.priceOf(id, where);
          const owned = it.kind === 'use' ? state.bag[id] || 0 : state.gear[id];
          const sold = G.soldOut(state, id);
          const left = it.limit ? it.limit - ((state.bought || {})[id] || 0) : null;
          const can = it.kind === 'use' ? !sold && state.money >= price : !owned && state.money >= price;
          const tag = (it.kind === 'use' ? `<span class="tag">×${owned}</span>` : owned ? '<span class="tag">持っている</span>' : '') + (sold ? '<span class="tag">売り切れ</span>' : left != null ? `<span class="tag">のこり${left}個</span>` : '');
          const d = it.kind === 'wear' ? `${B.WEAR_SLOTS[it.slot]}につける　かわいさ ${'♥'.repeat(cuteLevel(it))}` : it.desc;
          const old = recycle ? `<s class="old">${it.price}円</s>` : '';
          return `<div class="item"><b>${it.name}${tag}</b><span class="d">${d}</span><button class="btn ${can ? 'primary' : ''}" data-buy="${id}" ${can ? '' : 'disabled'}>${old}${price}円</button></div>`;
        };
        const stock = G.stockOf(state, where);
        const group = (title, kind) => {
          const ids = stock.filter((id) => B.ITEMS[id].kind === kind);
          return `<h4 class="shop-h">${title}</h4><div class="items">${ids.length ? ids.map(row).join('') : '<p class="small muted">今日は並んでいません</p>'}</div>`;
        };
        $('m-body').innerHTML = `<p class="small muted">${recycle ? 'ぜんぶ<b>半額</b>！ ' : ''}所持金 <b>${state.money}円</b>。品ぞろえは来るたびに変わります。服は買うとすぐ身につけます（持ち物から着がえられます）。</p>`
          + group('トレーニング道具（ずっと効く・レースでも役立つ）', 'gear') + group('おしゃれ（身につけると可愛くなる）', 'wear') + group('消耗品', 'use');
      };
      $('m-title').textContent = recycle ? 'リサイクルショップ' : 'ねこ用品のお店';
      draw();
      $('m-body').onclick = (e) => {
        const b = e.target.closest('[data-buy]');
        if (!b) return;
        const res = G.buy(state, b.dataset.buy, where);
        if (res.ok) { chime([659.25, 880]); save(); renderTrain(); cat.setGear(state.gear, state.wear); }
        draw();
      };
      const box = $('m-btns');
      box.innerHTML = '';
      const done = document.createElement('button');
      done.className = 'btn primary';
      done.textContent = 'お店を出る';
      done.onclick = () => { $('m-body').onclick = null; $('modal').hidden = true; resolve(); };
      box.appendChild(done);
      $('modal').hidden = false;
    });
  }

  // 激やば薬屋（1回の来店で、それぞれ1つずつ買える。その場で飲む）
  function pharmacyModal() {
    return new Promise((resolve) => {
      const sold = new Set();
      const draw = () => {
        $('m-body').innerHTML = `<p>あやしい店主「ヒッヒッヒ…よく来たね。ここのサプリは<b>効き目バツグン</b>だよ。そのかわり、ちょいと副作用があるけどね…」</p>
          <p class="small muted">所持金 <b>${state.money}円</b>。買うとその場で飲みます。</p>
          <div class="items">${B.PHARMACY_ORDER.map((id) => {
            const it = B.PHARMACY[id];
            const out = sold.has(id) || G.soldOut(state, id);
            const left = it.limit ? it.limit - ((state.bought || {})[id] || 0) : null;
            const can = !out && state.money >= it.price;
            return `<div class="item yaba"><b>${it.name}${out ? '<span class="tag">売り切れ</span>' : left != null ? `<span class="tag">のこり${left}個</span>` : ''}</b><span class="d">${it.desc}</span><button class="btn ${can ? 'primary' : ''}" data-ph="${id}" ${can ? '' : 'disabled'}>${it.price}円</button></div>`;
          }).join('')}</div>`;
      };
      $('m-title').textContent = '激やば薬屋';
      draw();
      $('m-body').onclick = async (e) => {
        const b = e.target.closest('[data-ph]');
        if (!b) return;
        const id = b.dataset.ph;
        const res = G.buy(state, id, 'pharmacy');
        if (!res.ok) return;
        sold.add(id);
        SFX.bubble();
        save(); renderTrain();
        pose = 'shop';
        setTimeout(() => { SFX.meow(); popAtCat({ mukimuki: 'ムキムキッ！', hayaashi: 'シュバババッ！', tafu: 'みなぎる〜！' }[id] || 'ゴクッ'); popAtCat('（変な汗…）', '#a3ff3c', 40); }, 350);
        draw();
      };
      const box = $('m-btns');
      box.innerHTML = '';
      const done = document.createElement('button');
      done.className = 'btn primary';
      done.textContent = 'そっと店を出る';
      done.onclick = () => { $('m-body').onclick = null; $('modal').hidden = true; resolve(); };
      box.appendChild(done);
      $('modal').hidden = false;
    });
  }

  // 服の付け替えの行（持ち物と、レース前の確認で使う）
  function wearRowsHtml() {
    return Object.keys(B.WEAR_SLOTS).map((slot) => {
      const mine = B.ITEM_ORDER.filter((id) => B.ITEMS[id].kind === 'wear' && B.ITEMS[id].slot === slot && state.gear[id]);
      const opts = mine.map((id) => `<button class="chip ${state.wear[slot] === id ? 'on' : ''}" data-wear="${id}">${B.ITEMS[id].name}</button>`).join('');
      return `<div class="wear-row"><span class="slot">${B.WEAR_SLOTS[slot]}</span>${opts || '<span class="muted small">まだない</span>'}${state.wear[slot] ? `<button class="chip off" data-off="${slot}">はずす</button>` : ''}</div>`;
    }).join('');
  }

  // レースの前に「このアイテムでいい？」と聞く。その場で服を付け替えられる（1回のレースにつき1度だけ）
  function itemCheckModal() {
    return new Promise((resolve) => {
      if (screen !== 'train') show('train');
      pose = 'stand';
      poseOpts = { bipedal: false };
      const draw = () => {
        const tools = B.ITEM_ORDER.filter((k) => state.gear[k] && B.ITEMS[k].kind === 'gear');
        const worn = Object.keys(B.WEAR_SLOTS).map((slot) => state.wear[slot] && B.ITEMS[state.wear[slot]] ? B.ITEMS[state.wear[slot]].name : null).filter(Boolean);
        $('m-body').innerHTML = `<p>いよいよレース！ <b>${esc(state.name)}</b>は今、${worn.length ? `<b>${worn.map(esc).join('・')}</b>を身につけています。` : '何も身につけていません。'}</p>`
          + `<h4 class="shop-h">おしゃれ（タッチで付け替え）</h4>${wearRowsHtml()}`
          + `<h4 class="shop-h">トレーニング道具</h4><p class="small">${tools.length ? tools.map((g) => esc(B.ITEMS[g].name)).join('、') : 'なし'}</p>`
          + '<p class="small muted">道具は持っているだけでレースに効きます。</p>';
      };
      $('m-title').textContent = 'このアイテムでいい？';
      draw();
      $('m-body').onclick = (e) => {
        const w = e.target.closest('[data-wear]');
        const off = e.target.closest('[data-off]');
        if (!w && !off) return;
        if (w) G.equip(state, w.dataset.wear); else G.unequip(state, off.dataset.off);
        cat.setGear(state.gear, state.wear);
        meow(true); save(); draw();
      };
      const box = $('m-btns');
      box.innerHTML = '';
      const go = document.createElement('button');
      go.className = 'btn primary';
      go.textContent = 'これでレースへ！';
      go.onclick = () => { $('m-body').onclick = null; $('modal').hidden = true; state.itemsChecked = true; save(); resolve(); };
      box.appendChild(go);
      $('modal').hidden = false;
      setTimeout(() => go.focus({ preventScroll: true }), 50);
    });
  }
  // 途中から再開したとき：まだアイテムの確認をしていなければ、お部屋で確認してからレースへ
  function resumeRace() {
    if (state.itemsChecked) return raceIntro();
    show('train');
    world.setMode('home');
    world.resetHomeLight();
    setCat(state.pattern, state.dye);
    goRace();
  }
  // レースへ進む（まだならアイテムの確認をはさむ）
  async function goRace() {
    if (!state.itemsChecked) await itemCheckModal();
    raceIntro();
  }

  // アイテム（持ち物）
  $('btn-bag').onclick = () => {
    if (busy || !state) return;
    const draw = () => {
      const uses = ['drink', 'protein', 'karikari'];
      const tools = Object.keys(state.gear).filter((k) => state.gear[k] && B.ITEMS[k].kind === 'gear');
      const wearRows = wearRowsHtml();
      $('m-body').innerHTML = `<h4 class="shop-h">おしゃれ</h4>${wearRows}<h4 class="shop-h">消耗品</h4><div class="items">${uses.map((id) => {
        const it = B.ITEMS[id];
        const n = state.bag[id] || 0;
        return `<div class="item"><b>${it.name}<span class="tag">×${n}</span></b><span class="d">${it.desc}</span><button class="btn ${n ? 'primary' : ''}" data-use="${id}" ${n ? '' : 'disabled'}>使う</button></div>`;
      }).join('')}</div><p class="small muted">トレーニング道具: ${tools.length ? tools.map((g) => B.ITEMS[g].name).join('、') : 'まだない（ショッピングで買える）'}</p>`;
    };
    $('m-title').textContent = '持ち物';
    draw();
    $('m-body').onclick = (e) => {
      const w = e.target.closest('[data-wear]');
      const off = e.target.closest('[data-off]');
      if (w || off) {
        if (w) G.equip(state, w.dataset.wear); else G.unequip(state, off.dataset.off);
        meow(true); save(); renderTrain(); draw();
        return;
      }
      const b = e.target.closest('[data-use]');
      if (!b) return;
      const res = G.useItem(state, b.dataset.use);
      if (res.ok) { chime([523.25, 783.99]); save(); renderTrain(); popAtCat(B.ITEMS[b.dataset.use].name + '！'); }
      else popAtCat(res.why);
      draw();
    };
    const box = $('m-btns');
    box.innerHTML = '';
    const close = document.createElement('button');
    close.className = 'btn primary';
    close.textContent = 'とじる';
    close.onclick = () => { $('m-body').onclick = null; $('modal').hidden = true; };
    box.appendChild(close);
    $('modal').hidden = false;
  };

  $('btn-sound').onclick = () => {
    sound = !sound;
    $('btn-sound').textContent = sound ? '音 ON' : '音 OFF';
  };

  // 猫をなでる。なでる場所で反応がかわる（好きな場所はなつき度が少し上がる）
  const PET = {
    head: { like: true, react: 'head', words: ['ゴロゴロ…', 'もっとなでて', 'すりすり'], sound: () => { SFX.purr(); clip('sweet', 0.7, SFX.soft); } },
    chin: { like: true, react: 'chin', words: ['うっとり…', 'ゴロゴロゴロ…', 'そこそこ〜'], sound: () => SFX.purr(1.8) },
    back: { like: true, react: 'back', words: ['ぐい〜ん', 'ニャ〜ン♪', 'のび〜'], sound: () => clip('happy', 0.7, SFX.trill) },
    ears: { like: false, react: 'ears', words: ['ぴくぴくっ', 'ミャッ？', 'くすぐったい'], sound: () => clip('normal', 0.7, SFX.mew) },
    paw: { like: false, react: 'paw', words: ['ぷにぷに', 'ミャ？', 'なあに？'], sound: () => clip('normal', 0.7, SFX.mew) },
    belly: { like: false, react: 'belly', words: ['シャーッ！', 'お腹はダメ！', 'ねこパンチ！'], sound: () => clip('hiss', 0.8, () => SFX.hiss(0.55)) },
    tail: { like: false, react: 'tail', words: ['フーッ！', 'しっぽはやめて！', 'イヤッ！'], sound: () => { clip('hiss', 0.85, () => SFX.hiss(0.8)); SFX.growl(); } },
    tailTip: { like: false, react: 'tail', words: ['ワン！？', 'ワンワン！', '…ワン？'], sound: () => clip('dog', 0.85, SFX.mew) },
  };
  let petLog = [];
  world.setTap((x, y) => {
    if (screen === 'race' || !cat || busy) return;
    const hit = world.pick(x, y, cat.root);
    if (!hit) return;
    ctx();
    let zone = cat.zoneOf(hit) || 'back';
    let info = PET[zone];
    const now = performance.now();
    petLog = petLog.filter((t) => now - t < 6000);
    petLog.push(now);
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    if (zone === 'belly' && state && state.bond >= 70) {
      // なついていると、お腹もなでさせてくれる
      info = { like: true, react: 'bellyOk', words: ['へそ天でゴロゴロ…', 'お腹もいいよ'], sound: () => SFX.purr(1.8) };
    }
    if (petLog.length >= 7 && info.like) {
      // なですぎ
      cat.react('tired', 1.8);
      SFX.grumble();
      pop(pick(['もういいニャ…', 'しつこいニャ', 'ぷいっ']), x, y - 40, '#9ca3af');
      petLog = [];
      return;
    }
    cat.react(info.react, info.like ? 1.8 : 1.3);
    info.sound();
    pop(pick(info.words), x, y - 40, info.like ? null : '#ef6f6c');
    if (state && G.pet(state, info.like)) {
      setTimeout(() => pop('♥', x + 26, y - 70, '#e86aa6'), 250);
      save();
      if (screen === 'train') renderTrain();
    }
  });

  // ---------------------------------------------------------------- レース
  let race = null;
  const PLAYER_LANE = 3;
  const RIVAL_LANES = [0, 1, 2, 4, 5, 6, 7];

  function typeOf(st) {
    const best = ['hpMax', 'speed', 'power', 'cute'].sort((a, b) => st[b] - st[a])[0];
    return { hpMax: 'スタミナ', speed: '速さ', power: '強さ', cute: '可愛さ' }[best];
  }

  async function raceIntro() {
    show('race');
    $('r-msg').textContent = '';
    setPadsEnabled(false);
    setupRace();
    const st = state;
    const rivals = B.RACE.rivals.map((r) => `<div><span>${esc(r.name)}（${NR.PATTERNS[r.pattern].name}）</span><span class="muted">得意: ${typeOf(r.stats)}</span></div>`).join('');
    await modal('ねこレース本番！',
      `<p><b>${esc(st.name)}</b>の最終ステータス：体力MAX ${Math.floor(st.hpMax)}・速さ ${Math.floor(st.speed)}・強さ ${Math.floor(st.power)}・可愛さ ${Math.floor(G.cuteOf(st))}・なつき度 ${Math.floor(st.bond)}</p>
      <p class="small">コース：スタート直線 → <b>穴掘り</b>（連打。強さが高いほど1回でたくさん掘れる）→ <b>塀のぼり</b>（速さ・強さ）→ <b>人間エリア</b>（可愛いほど抱っこで運んでもらえる）→ <b>岩おし</b>（強さ）→ ゴール前の直線（飼い主さんの応援で、なつき度が高いほど速くなる）</p>
      <p class="small"><b>左右のボタンを交互にタップ！</b> 穴掘りでは1回ごとに掘れる。走る・登る・岩おしでは、交互にタップしている間ダッシュする（同じ側を続けて押しても効かない）。ダッシュはスタミナ（体力MAXで決まる）を多く使い、使い切ると遅くなる。</p>
      <p class="small"><b>AUTO</b> ボタンをオンにすると、タップしなくても自動で走ります（手で上手に連打するより少しおそくなります）。レースの途中でも切りかえられます。</p>
      <div class="rival-list">${rivals}</div>`,
      [{ label: 'スタート！', primary: true }]);
    await countdown();
    race.running = true;
    race.start = performance.now();
    if (race.auto) race.usedAuto = true;
    setPadsEnabled(true);
  }

  function setupRace() {
    world.setMode('race');
    const st = state;
    const sim = new G.RaceSim(G.raceStats(st));
    sim.autoDashAt = G.RaceSim.bestAutoDashAt(G.raceStats(st)); // AUTO 用（途中で切りかえても止まらないよう先に決めておく）
    const rivals = G.makeRivals();
    const r3 = world.buildRace(sim.segs, sim.finishZ, 8);
    setCat(st.pattern, st.dye);
    world.scene.remove(cat.root);
    r3.g.add(cat.root);
    cat.root.position.set(world.laneX(PLAYER_LANE), 0, 0);
    rivals.forEach((rv, i) => {
      rv.lane = RIVAL_LANES[i];
      rv.cat = NR.createCat(rv.pattern, { shadows: false });
      rv.cat.setBuild(rv.stats.power);
      rv.cat.root.position.set(world.laneX(rv.lane), 0, 0);
      r3.g.add(rv.cat.root);
    });
    race = { sim, rivals, r3, running: false, done: false, tiredShown: false, segShown: -1, finishedAt: null, resultShown: false, auto: getAuto(), usedAuto: false };
    showAuto();
    world.snapRaceCamera(cat.root.position);
    // 進み具合のバー
    $('r-track').innerHTML = '<span class="goal">GOAL</span>' + rivals.map((rv, i) => `<span class="dot" id="dot-${i}" style="background:${dotColor(rv.pattern)}"></span>`).join('') + `<span class="dot me" id="dot-me" style="background:${dotColor(st.pattern)}"></span>`;
    updateRaceHud();
  }
  function dotColor(p) { return { hachi: '#2b2725', chatora: '#e3913f', mike: '#f3ede2', saba: '#8f8d86' }[p]; }

  async function countdown() {
    const el = $('countdown');
    el.hidden = false;
    for (const n of ['3', '2', '1']) { el.textContent = n; chime([440]); await wait(700); }
    el.textContent = 'GO!';
    chime([880, 1046.5]);
    setTimeout(() => (el.hidden = true), 600);
  }

  function updateRaceHud() {
    const { sim } = race;
    $('r-seg').textContent = sim.done ? 'ゴール！' : sim.segment.name;
    $('r-time').textContent = sim.t.toFixed(2);
    $('st-bar').style.width = `${(sim.stamina / sim.staminaMax) * 100}%`;
    $('st-bar').style.background = sim.tired ? '#d9534f' : '';
    $('dot-me').style.left = `${Math.min(100, (sim.z / sim.finishZ) * 100)}%`;
    race.rivals.forEach((rv, i) => ($(`dot-${i}`).style.left = `${Math.min(100, (rv.sim.z / rv.sim.finishZ) * 100)}%`));
    const dig = !sim.done && sim.segment.type === 'dig';
    const carried = !sim.done && !!sim.carry;
    const hint = sim.done ? 'ゴール！' : race.auto ? (carried ? '抱っこで運ばれ中…' : 'AUTOで走っています（ボタンでオフ）') : dig ? '左右交互に連打で掘る！' : carried ? '抱っこで運ばれ中…' : sim.dashT > 0 && !sim.tired ? 'ダッシュ中！ 交互にタップ' : '左右交互にタップでダッシュ';
    if ($('r-hint').textContent !== hint) $('r-hint').textContent = hint;
    const want = sim.done || carried || race.auto ? null : sim.lastSide === 'L' ? 'R' : sim.lastSide === 'R' ? 'L' : 'both';
    $('pad-l').classList.toggle('next', want === 'L' || want === 'both');
    $('pad-r').classList.toggle('next', want === 'R' || want === 'both');
    $('race').classList.toggle('dashing', sim.dashT > 0 && !sim.tired && !dig);
    $('race').classList.toggle('digging', dig);
  }

  function raceMsg(t) { $('r-msg').textContent = t; }

  // 左右交互のタップ
  let padsOn = false;
  function setPadsEnabled(on) { padsOn = on; ['pad-l', 'pad-r'].forEach((id) => ($(id).disabled = !on || !!(race && race.auto))); }
  // AUTO（左右のタップを自動でする）。オンにしている間は手のタップは使えない。前回の設定を覚えておく
  const AUTO_KEY = 'neko_race_auto_v1';
  function getAuto() { try { return localStorage.getItem(AUTO_KEY) === '1'; } catch (_) { return false; } }
  function showAuto() {
    const on = !!(race && race.auto);
    const b = $('btn-auto');
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.textContent = on ? 'AUTO オン' : 'AUTO オフ';
    $('race').classList.toggle('auto-on', on);
    setPadsEnabled(padsOn);
  }
  $('btn-auto').addEventListener('click', (e) => {
    e.preventDefault();
    if (!race || race.sim.done) return;
    race.auto = !race.auto;
    if (race.auto && race.running === true) race.usedAuto = true;
    try { localStorage.setItem(AUTO_KEY, race.auto ? '1' : '0'); } catch (_) {}
    SFX.tick(race.auto);
    showAuto();
  });
  function tapFx(side, res) {
    const el = $(side === 'L' ? 'pad-l' : 'pad-r');
    el.classList.remove('hit', 'miss');
    void el.offsetWidth;
    el.classList.add('hit');
    if (res.dig) {
      thud();
      const p = world.toScreen(cat.headGroup, 0.2);
      pop('ザクッ', p.x + (Math.random() - 0.5) * 60, p.y - 10, '#ffe2b8');
    } else SFX.tick(side === 'R');
  }
  function padTap(side, e) {
    if (e) e.preventDefault();
    if (!race || race.running !== true || race.sim.done || race.auto) return;
    const res = race.sim.tap(side);
    const el = $(side === 'L' ? 'pad-l' : 'pad-r');
    el.classList.remove('hit', 'miss');
    void el.offsetWidth;
    if (res.miss) {
      el.classList.add('miss');
      thud();
      return;
    }
    if (res.ignored) return;
    el.classList.add('hit');
    if (res.dig !== undefined) {
      thud();
      const p = world.toScreen(cat.headGroup, 0.2);
      pop('ザクッ', p.x + (Math.random() - 0.5) * 60, p.y - 10, '#ffe2b8');
    } else SFX.tick(side === 'R');
  }
  $('pad-l').addEventListener('pointerdown', (e) => padTap('L', e));
  $('pad-r').addEventListener('pointerdown', (e) => padTap('R', e));
  addEventListener('keydown', (e) => {
    if (screen !== 'race' || e.repeat) return;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') padTap('L', e);
    if (e.code === 'ArrowRight' || e.code === 'KeyD') padTap('R', e);
  });

  function placeCat(c, sim, lane, t, dt, isMe, perLane) {
    const x = world.laneX(lane);
    const sg = sim.segment;
    let z = sim.z, y = 0;
    let p = 'run', o = { speed: Math.max(0.6, sim.lastSpeed / 4.5) };
    if (sim.done) { p = isMe ? 'cheer' : 'sit'; o = {}; }
    else if (sim.mode === 'dig') {
      p = 'dig';
      const m = perLane.mounds[sim.seg];
      if (m) { const k = Math.max(0.05, 1 - sim.prog / sg.need); m.scale.set(0.9 * k, 1.1 * k, 0.8 * k); }
    } else if (sim.mode === 'climb') { p = 'climb'; z = sim.z - 0.35; y = sim.y; }
    else if (sim.mode === 'carried') {
      p = 'carried';
      y = 1.0 + sim.y * 0.3;
      const h = perLane.humans[sim.seg];
      if (h) {
        h.position.z = sim.z - 0.25;
        h.position.x = x + 0.2;
        h.rotation.y = 0;
        h.userData.arms.forEach((a) => (a.rotation.x = -1.3));
        h.userData.legs.forEach((l, i) => (l.rotation.x = Math.sin(t * 12 + i * Math.PI) * 0.6));
      }
    } else if (sim.mode === 'push') {
      p = 'push';
      const r = perLane.rocks[sim.seg];
      if (r) { r.position.z = sim.z + 0.95; r.rotation.x += sim.lastSpeed * dt / 0.55; }
    }
    // 終わった障害物をかたづける
    Object.keys(perLane.mounds).forEach((si) => { if (sim.seg > si) perLane.mounds[si].visible = false; });
    Object.keys(perLane.rocks).forEach((si) => { if (sim.seg > si || sim.done) { const r = perLane.rocks[si]; r.scale.multiplyScalar(Math.max(0, 1 - dt * 4)); } });
    Object.keys(perLane.humans).forEach((si) => {
      if (sim.seg > si || sim.done) { const h = perLane.humans[si]; h.userData.arms.forEach((a) => (a.rotation.x *= 0.9)); h.userData.legs.forEach((l) => (l.rotation.x *= 0.9)); }
    });
    c.root.position.set(x, y, z);
    c.animate(t, dt, p, o);
  }

  function tickRace(t, dt) {
    const { sim, rivals, r3 } = race;
    if (race.running) {
      if (race.running === true && race.auto) sim.autoTap(dt).forEach((a) => tapFx(a.side, a));
      sim.step(dt, {});
      rivals.forEach((rv) => { if (!rv.sim.done) G.stepRival(rv, dt); });
      // メッセージ
      if (sim.seg !== race.segShown && !sim.done) {
        race.segShown = sim.seg;
        const sg = sim.segment;
        raceMsg({ dig: '連打で穴を掘れ！', climb: '塀をよじのぼれ！', push: '岩を押して進め！', human: '人間がいる…！', run: sg.cheer ? '飼い主さん「がんばれー！」' : '' }[sg.type] || '');
      }
      while (sim.msgs.length) {
        const m = sim.msgs.shift();
        if (m.type === 'human') {
          raceMsg(`人間「かわいい〜！」${m.dist.toFixed(0)}m 抱っこで運んでくれた`);
          meow(true);
        }
      }
      if (sim.tired && !race.tiredShown) { race.tiredShown = true; raceMsg('スタミナ切れ… 足がおそくなった'); }
      if (sim.done && race.finishedAt === null) {
        race.finishedAt = t;
        race.running = sim.done ? 'after' : true;
        chime([523.25, 659.25, 783.99, 1046.5]);
        raceMsg(`ゴール！ ${sim.t.toFixed(2)}秒`);
      }
    }
    if (race.running === 'after') {
      rivals.forEach((rv) => { if (!rv.sim.done) G.stepRival(rv, dt); });
      if (t - race.finishedAt > 2.5 && !race.resultShown) { race.resultShown = true; showResult(); }
    }
    const lanes = r3.perLane;
    placeCat(cat, sim, PLAYER_LANE, t, dt, true, lanes[PLAYER_LANE]);
    rivals.forEach((rv) => placeCat(rv.cat, rv.sim, rv.lane, t + rv.lane, dt, false, lanes[rv.lane]));
    if (r3.ownerR) {
      r3.ownerR.userData.arms.forEach((a, i) => (a.rotation.z = (i ? -1 : 1) * (2.3 + Math.sin(t * 8 + i) * 0.3)));
    }
    world.updateRaceCamera(dt, cat.root.position, sim.mode === 'climb');
    updateRaceHud();
  }

  // ---------------------------------------------------------------- スコア
  const S = NR.Score;
  const PLAYER_KEY = 'neko_race_player_v1';
  function getPlayer() { try { return localStorage.getItem(PLAYER_KEY) || ''; } catch (_) { return ''; } }
  function setPlayer(v) { try { localStorage.setItem(PLAYER_KEY, v); } catch (_) {} }
  async function sendScore(rec, isSent, setSent) {
    const msg = $('send-msg');
    if (isSent()) { msg.textContent = 'このタイムはもう送りました'; return; }
    const name = S.cleanPlayer($('player-in').value);
    if (!name) { msg.textContent = '名前を入れてください'; return; }
    msg.textContent = '送っています…';
    const r = await S.submit(rec, name);
    if (r.ok) { setSent(true); setPlayer(name); msg.textContent = 'ランキングに送りました！タイトルの「きろく」で見られます'; chime(); }
    else msg.textContent = r.why === 'net' ? 'つながりませんでした。少ししてからもう一度どうぞ' : '送れませんでした（' + r.why + '）';
  }
  function fmtDate(iso) { const d = new Date(iso); return isNaN(d) ? '' : `${d.getMonth() + 1}/${d.getDate()}`; }
  // 記録の行をタッチすると、そのときのステータスを行の下に出す
  const REC_STATS = [['hpMax', '体力MAX'], ['speed', '速さ'], ['power', '強さ'], ['cute', '可愛さ'], ['clean', '清潔感'], ['bond', 'なつき度']];
  function recDetailHtml(o) {
    const pat = NR.PATTERNS[o.pattern] ? NR.PATTERNS[o.pattern].name : '';
    const head = `<div class="rec-head">${esc(o.name)}${pat ? `（${esc(pat)}）` : ''}${o.place ? `・レース${o.place}位` : ''}${o.auto ? ' <span class="tag auto">AUTO</span>' : ''}</div>`;
    const lookBox = `<div class="rec-look-box"></div>${o.look ? '' : '<p class="small muted center">この記録には服や毛の色が残っていません（柄だけ）。</p>'}`;
    if (!o.stats) return `${head}${lookBox}<p class="small muted">この記録にはステータスが残っていません。</p>`;
    return `${head}${lookBox}<div class="rec-stats">${REC_STATS.map(([k, l]) => `<span><i>${l}</i><b>${o.stats[k] == null ? '−' : Math.floor(o.stats[k])}</b></span>`).join('')}</div>`;
  }
  function toggleRecRow(tr, html, o) {
    const next = tr.nextElementSibling;
    tr.parentNode.querySelectorAll('tr.rec-detail').forEach((d) => d.remove());
    tr.parentNode.querySelectorAll('tr.open').forEach((d) => d.classList.remove('open'));
    if (next && next.classList.contains('rec-detail')) return; // 開いていたものを閉じただけ
    const d = document.createElement('tr');
    d.className = 'rec-detail';
    d.innerHTML = `<td colspan="${tr.children.length}">${html}</td>`;
    tr.after(d);
    tr.classList.add('open');
    const box = d.querySelector('.rec-look-box');
    if (box && o) showLook(box, o);
  }

  // 記録の猫の見た目（小さな3Dでくるくる回す）。描く道具は1つだけ作って使い回す
  const lookView = { r: null, scene: null, cam: null, cat: null, opts: null, failed: false };
  function lookViewInit() {
    if (lookView.r) return true;
    if (lookView.failed) return false;
    try {
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      r.setSize(200, 170);
      r.outputEncoding = THREE.sRGBEncoding;
      r.setClearColor(0x000000, 0);
      r.domElement.className = 'rec-look';
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xfffbeb, 0xc7bfb5, 0.85));
      const dir = new THREE.DirectionalLight(0xfff7ed, 0.9);
      dir.position.set(3, 6, 5);
      scene.add(dir);
      const rim = new THREE.DirectionalLight(0xfde68a, 0.35);
      rim.position.set(-4, 3, -4);
      scene.add(rim);
      Object.assign(lookView, { r, scene, cam: new THREE.PerspectiveCamera(30, 200 / 170, 0.05, 50) });
      return true;
    } catch (e) {
      lookView.failed = true; // 3Dが使えないときは見た目なしで、ステータスだけ出す
      return false;
    }
  }
  function dropLookCat() {
    const c = lookView.cat;
    if (!c) return;
    lookView.scene.remove(c.root);
    c.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      ms.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
    });
    lookView.cat = null;
  }
  function showLook(box, o) {
    if (!lookViewInit()) { box.remove(); return; }
    dropLookCat();
    const look = S.cleanLook(o.look) || { d: null, w: [null, null, null], b: false };
    const power = o.stats && Number.isFinite(Number(o.stats.power)) ? Number(o.stats.power) : 0;
    const c = NR.createCat(NR.PATTERNS[o.pattern] ? o.pattern : 'mike', { dye: look.d, shadows: false });
    c.setBuild(power);
    c.setGear({ wristband: look.b }, { head: look.w[0], neck: look.w[1], body: look.w[2] });
    lookView.opts = { bipedal: power >= 26 };
    lookView.cat = c;
    lookView.scene.add(c.root);
    // 一度ポーズを決めてから、猫がちょうど入るようにカメラを置く
    c.animate(0, 1, 'stand', lookView.opts);
    c.root.updateMatrixWorld(true);
    const sphere = new THREE.Box3().setFromObject(c.root).getBoundingSphere(new THREE.Sphere());
    const dist = (sphere.radius * 1.12) / Math.sin(THREE.MathUtils.degToRad(lookView.cam.fov / 2));
    lookView.cam.position.set(sphere.center.x, sphere.center.y + sphere.radius * 0.35, sphere.center.z + dist);
    lookView.cam.lookAt(sphere.center);
    box.appendChild(lookView.r.domElement);
  }
  function tickLook(t, dt) {
    if (!lookView.cat) return;
    if (!lookView.r.domElement.isConnected) { dropLookCat(); return; } // 記録をとじた
    lookView.cat.root.rotation.y = t * 0.7;
    lookView.cat.animate(t, dt, 'stand', lookView.opts);
    lookView.r.render(lookView.scene, lookView.cam);
  }
  function recordsModal() {
    const list = S.readLocal();
    const top = S.topOf(list, 10);
    let onlineList = [];
    const localHtml = list.length
      ? `<table class="ranking scores"><tr><th></th><th>タイム</th><th>ねこ</th><th>日付</th></tr>${top.map((r, i) => `<tr class="tap" data-rec="l${i}"><td>${i + 1}</td><td><b>${r.time.toFixed(2)}秒</b>${r.auto ? ' <span class="tag auto">AUTO</span>' : ''}</td><td>${esc(r.name)}</td><td>${fmtDate(r.at)}</td></tr>`).join('')}</table><p class="small muted">これまでのレース ${list.length}回</p>`
      : '<p class="small muted">まだ記録がありません。レースを走ると、ここに残ります。</p>';
    const online = S.onlineReady();
    modal('きろく', `<h3 class="sec">この端末の記録</h3>${localHtml}${online ? '<h3 class="sec">みんなのランキング</h3><div id="online-rank"><p class="small muted">読みこみ中…</p></div>' : ''}<p class="small muted">レースのタイムが速い順にならびます。行をタッチすると、そのときの猫の姿とステータスが見られます</p>`, [{ label: 'とじる', primary: true }]);
    const body = $('m-body');
    body.onclick = (e) => {
      const tr = e.target.closest('tr.tap');
      if (!tr || !body.contains(tr)) return;
      const key = tr.dataset.rec, i = Number(key.slice(1));
      if (key[0] === 'l' && top[i]) toggleRecRow(tr, recDetailHtml(top[i]), top[i]);
      else if (key[0] === 'o' && onlineList[i]) { const x = onlineList[i]; const o = { name: x.cat_name, pattern: x.pattern, place: x.place, stats: x.stats, look: x.look }; toggleRecRow(tr, recDetailHtml(o), o); }
    };
    if (online) {
      S.fetchTop(20).then((r) => {
        const box = $('online-rank');
        if (!box) return;
        if (!r.ok) { box.innerHTML = '<p class="small muted">ランキングを読みこめませんでした。</p>'; return; }
        onlineList = r.list;
        box.innerHTML = r.list.length
          ? `<table class="ranking scores"><tr><th></th><th>タイム</th><th>名前</th><th>ねこ</th></tr>${r.list.map((x, i) => `<tr class="tap" data-rec="o${i}"><td>${i + 1}</td><td><b>${(x.time_ms / 1000).toFixed(2)}秒</b></td><td>${esc(x.player)}</td><td>${esc(x.cat_name)}</td></tr>`).join('')}</table>`
          : '<p class="small muted">まだだれも送っていません。一番乗りをめざそう！</p>';
      });
    }
  }
  $('btn-records').onclick = () => { ctx(); recordsModal(); };

  async function showResult() {
    const { sim, rivals } = race;
    // まだ走っているライバルは最後まで計算
    rivals.forEach((rv) => { let g = 0; while (!rv.sim.done && g++ < 60000) G.stepRival(rv, 1 / 60); });
    const rows = [{ name: state.name, time: sim.t, me: true }, ...rivals.map((rv) => ({ name: rv.name, time: rv.sim.t }))].sort((a, b) => a.time - b.time);
    const place = rows.findIndex((r) => r.me) + 1;
    const best = getBest();
    const newBest = !best || sim.t < best;
    if (newBest) setBest(sim.t);
    state.raceTries = (state.raceTries || 0) + 1;
    const rec = S.makeRecord({
      name: state.name, pattern: state.pattern, time: sim.t, place, of: rows.length, tryNo: state.raceTries, auto: race.usedAuto,
      stats: { hpMax: Math.round(state.hpMax), speed: Math.round(state.speed), power: Math.round(state.power), cute: Math.round(G.cuteOf(state)), clean: Math.round(state.clean), bond: Math.round(state.bond) },
      look: S.lookOf(state),
    });
    const loc = S.addLocal(rec);
    state.phase = 'done';
    state.lastRace = { time: sim.t, place, score: rec.score };
    save();
    const head = place === 1 ? '優勝！ねこレースチャンピオン！' : place <= 3 ? `${place}位！表彰台に立った！` : `${place}位。次はもっと鍛えよう`;
    const table = `<table class="ranking">${rows.map((r, i) => `<tr class="${r.me ? 'me' : ''}"><td>${i + 1}位</td><td>${esc(r.name)}</td><td>${r.time.toFixed(2)}秒</td></tr>`).join('')}</table>`;
    const scoreLine = `<p class="score-line">この端末の記録で <b>${loc.rank}位</b>（${loc.list.length}回中）${loc.best ? ' <span class="tag">自己ベスト！</span>' : ''}</p>`;
    const sendBox = S.onlineReady()
      ? `<div class="send-box"><label class="lbl" for="player-in">みんなのランキングにのせる名前</label><div class="send-row"><input id="player-in" maxlength="12" autocomplete="off" value="${esc(getPlayer())}" /></div><p id="send-msg" class="small muted"></p></div>`
      : '';
    let sent = false;
    const btns = [{ label: 'もう一度走る', value: 'again' }, { label: '新しく育てる', primary: true, value: 'new' }];
    if (S.onlineReady()) btns.unshift({ label: 'ランキングに送る', keep: true, onClick: () => sendScore(rec, () => sent, (v) => (sent = v)) });
    if (place <= 3) clip('happy', 0.8); // 表彰台ではうれしい声
    const res = await modal(head,
      `<div class="big-result">${sim.t.toFixed(2)}秒</div>${race.usedAuto ? '<p class="small muted"><span class="tag auto">AUTO</span> を使ったレース</p>' : ''}${scoreLine}<p class="small muted">${newBest ? 'じぶん新記録！' : `じぶんの最高記録 ${best.toFixed(2)}秒`}</p>${table}${sendBox}`,
      btns);
    if (res === 'again') { state.phase = 'race'; save(); raceIntro(); }
    else { try { localStorage.removeItem(SAVE_KEY); } catch (_) {} goTitle(); }
  }

  // ---------------------------------------------------------------- ループ
  const clock = new THREE.Clock();
  function loop() {
    requestAnimationFrame(loop);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    if (screen === 'race' && race) {
      tickRace(t, dt);
    } else if (cat) {
      if (climbAnim) {
        const k = Math.min(1, (performance.now() - climbAnim.t0) / climbAnim.dur);
        cat.root.position.y = Math.sin(k * Math.PI) * 0.9;
      }
      cat.animate(t, dt, pose, poseOpts);
      if (foe) foe.animate(t + 1.3, dt, 'fight', {});
      world.updateWalk(t, dt, pose === 'walk');
      world.tickHome(t, dt);
      if (pose === 'walk') world.props.steps.children.forEach((d) => { d.position.z -= dt * 1.45; if (d.position.z < -2.6) d.position.z += 5.2; });
      if (pose === 'fight') world.props.bag.rotation.x = Math.sin(t * 9) * 0.15;
      const lookY = pose === 'sleep' || pose === 'sick' ? 0.35 : pose === 'climb' ? 1.0 : 0.6;
      world.updateHomeCamera(dt, lookY, screen === 'title');
      if ((pose === 'sleep' || pose === 'sick') && Math.floor(t * 0.7) !== loop.z) { loop.z = Math.floor(t * 0.7); popAtCat(pose === 'sick' ? 'うーん…' : 'Zzz', '#c7d2fe'); }
    }
    world.render();
    tickLook(t, dt);
  }

  goTitle();
  loop();
})();
