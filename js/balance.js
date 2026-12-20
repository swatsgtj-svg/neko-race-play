// =====================================================================
// balance.js — ゲームの数値（バランス）をすべてここにまとめています。
// =====================================================================
(function () {
  const NR = (window.NR = window.NR || {});

  NR.BAL = {
    // 体力MAX・速さ・強さ・可愛さには上限なし（12/18〜）。STAT_MAX は「よく育った」の目安で、
    // 画面のバーの長さ・猫の筋肉の見た目・人間エリアで運んでもらう距離の基準に使う（越えても上がり続ける）
    STAT_MAX: 40,
    STAT_CAP: null, // 上限（null で上限なし）
    CLEAN_MAX: 20, // 清潔感の上限
    // 能力が高いほど伸びにくい: 実際の上がり幅 = 上がり幅 × max(growthMin, 1 - 今の値 / growthDiv)
    growthDiv: 52,
    growthMin: 0.25,
    DAYS: 7, // 育成する日数

    // ゲーム開始時の値（柄ボーナスはこのあと足す）
    START: { hpMax: 12, speed: 3, power: 3, cute: 3, clean: 15, money: 100, bond: 20 },

    // 1日の行動枠（start / end は 0時からの時間。24 = 夜中0時）
    SLOTS: [
      { label: '8:00〜9:00', name: '朝', start: 8, end: 9 },
      { label: '9:00〜12:00', name: '午前', start: 9, end: 12 },
      { label: '12:00〜13:00', name: 'お昼', start: 12, end: 13 },
      { label: '14:00〜17:00', name: '午後', start: 14, end: 17 },
      { label: '17:00〜18:00', name: '夕方', start: 17, end: 18 },
      { label: '19:00〜21:00', name: '夜', start: 19, end: 21 },
      { label: '21:00〜24:00', name: '夜ふかし', start: 21, end: 24, night: true },
      { label: '24:00〜', name: '深夜', start: 24, end: 32, sleepOnly: true },
    ],
    NIGHT_MIN_HP: 10, // 21時以降に「寝る」以外ができる体力

    // 毎朝おこること
    MORNING: {
      cleanLoss: 1, // 清潔感が毎朝これだけ下がる
      pocketPerBond: 0.5, // おこづかい = なつき度 × これ（円、切り捨て）
    },

    // 病気
    SICK: {
      hours: 12, // 寝込む時間（半日）
      recoverRate: 0.5, // 治ったあとの体力（MAXに対する割合）
      // 清潔感が safeClean 未満: 行動するたびに病気になる確率 = base × ((20 - 清潔感) / 20) ^ curve（4で約4.3%、0で6%）
      base: 0.06,
      curve: 1.5,
      // 清潔感が safeClean 以上なら病気にならない（12/18 修正: 前は5以上でも少しだけなった）。
      // 判定は行動する前の清潔感（画面に出ている整数）で行う
      safeClean: 5,
      safeBase: 0,
    },

    // 行動。hp はマイナスが消費。rate は体力MAXに対する回復割合。
    ACTIONS: {
      sleep: { name: '寝る', desc: '体力回復', hpRate: 0.5, hpRateNight: 1.0, hpRateLate: 0.8 },
      eat: { name: '食べる', desc: '体力回復・なつき度', hpRate: 0.35, hpMin: 4, bond: 5 },
      walk: { name: '散歩', desc: '体力MAX・速さ', hp: -5, gain: { hpMax: 2, speed: 1, clean: -1 } },
      clean: { name: '掃除', desc: '清潔感', hp: -2, gain: { clean: 4 } },
      climb: { name: '登る', desc: '速さ大', hp: -8, gain: { speed: 3, clean: -1 } },
      shop: { name: 'ショッピング', desc: 'お買い物', hp: -2 }, // お店が開く。能力は上がらない
      fight: { name: '格闘', desc: '強さ大', hp: -8, gain: { power: 3, clean: -1 } },
      job: { name: '猫カフェでバイト', desc: 'お金', hp: -4, gain: { clean: -2 }, moneyBase: 60, moneyPerCute: 3, streakMoney: 15, tipChance: 0.15, tip: 40 },
      // 美容室（12/18 ユーザー企画）: price 円で可愛さ +cute（伸びにくさに関係なくそのまま上がる）。
      // 夜ふかし・深夜は閉まっている。recolorChance で美容師の気まぐれにより毛の色（柄）が変わる
      // （見た目だけ。はじめの柄の得意はそのまま）。外に出る行動なので恋の出会いもある
      salon: { name: '美容室', desc: 'おしゃれ', hp: -1, price: 250, cute: 2, recolorChance: 0.15 }, // recolorChance: 美容師の気まぐれで毛を DYES のどれかに染める
    },
    ACTION_ORDER: ['sleep', 'eat', 'walk', 'clean', 'climb', 'shop', 'fight', 'job', 'salon'],

    // お店のアイテム（ショッピングをした時だけ買える）
    // kind: 'gear' は一度買えばずっと効く道具。'wear' は身につけると可愛さが上がる服・アクセサリー
    //       （頭・首・体に1つずつ。持ち物から着がえられる）。'use' は使うとなくなる消耗品。
    // desc は画面に出す説明。どの行動で何がどれだけ上がるかは見せないように、数字は書かない。
    ITEMS: {
      // race: レース本番での効果（倍率）。run 走る速さ / dig 1回で掘る量 / climb 登る速さ / push 岩を押す速さ / stamina スタミナ
      wristband: { name: '筋トレリストバンド', kind: 'gear', price: 300, desc: '格闘のトレーニングがはかどる。レースでも穴掘りと岩おしが力強くなる', fx: { fight: { power: 2 }, walk: { power: 1 } }, race: { dig: 1.35, push: 1.25 } },
      shoes: { name: '肉球スパイク', kind: 'gear', price: 300, desc: '登るトレーニングがはかどる。レースでも走りと塀のぼりが速くなる', fx: { climb: { speed: 2 }, walk: { speed: 1 } }, race: { run: 1.07, climb: 1.2 } },
      jersey: { name: 'ねこジャージ', kind: 'gear', price: 250, desc: '散歩がらくになり体力もつきやすい。レースでもバテにくくなる', fx: { walk: { hpMax: 1 } }, walkHp: 1, race: { stamina: 1.25 } },
      roller: { name: 'コロコロ', kind: 'gear', price: 150, desc: '掃除がはかどり、毎朝よごれにくくなる', fx: { clean: { clean: 3 } }, noMorningDirt: true },
      ribbon: { name: 'おしゃれリボン', kind: 'wear', slot: 'head', cute: 3, price: 80 },
      knit: { name: 'ぽんぽんニット帽', kind: 'wear', slot: 'head', cute: 5, price: 180 },
      crown: { name: '小さな王冠', kind: 'wear', slot: 'head', cute: 8, price: 350 },
      bell: { name: '鈴の首輪', kind: 'wear', slot: 'neck', cute: 3, price: 80 },
      bowtie: { name: 'ちょうネクタイ', kind: 'wear', slot: 'neck', cute: 5, price: 180 },
      pearl: { name: 'パールの首飾り', kind: 'wear', slot: 'neck', cute: 7, price: 320 },
      tshirt: { name: 'しましまシャツ', kind: 'wear', slot: 'body', cute: 3, price: 100 },
      sweater: { name: 'ふわふわセーター', kind: 'wear', slot: 'body', cute: 5, price: 200 },
      cape: { name: 'きらきらケープ', kind: 'wear', slot: 'body', cute: 8, price: 380 },
      // バイトを続けるとお客さんからもらえる（お店では売っていない）
      idol: { name: 'アイドル衣装', kind: 'wear', slot: 'body', cute: 0, cuteMult: 1.5, cuteMin: 10, price: 0, noShop: true }, // 着ている間、可愛さ（ほかの服こみ）が1.5倍。ただし最低でも+10（店売りの一番かわいい服+8より上）
      protein: { name: '筋肉サプリ', kind: 'use', price: 120, desc: 'このあと3回の散歩・登る・格闘の効き目が2倍', limit: 3 },
      drink: { name: 'またたびドリンク', kind: 'use', price: 80, desc: 'すぐに元気が出る（行動を使わない）', limit: 3 }, // limit: 1回のゲームで買える数（売り切れたら補充なし。消耗品はぜんぶ3個まで）
      karikari: { name: '高級カリカリ', kind: 'use', price: 100, desc: '次の「食べる」で元気満タン、体もじょうぶに', limit: 3 },
    },
    ITEM_ORDER: ['wristband', 'shoes', 'jersey', 'roller', 'ribbon', 'knit', 'crown', 'bell', 'bowtie', 'pearl', 'tshirt', 'sweater', 'cape', 'idol', 'protein', 'drink', 'karikari'],

    // バイトを続けたごほうび（バイトをした回数で）
    // idolAt 回: お客さんからアイドル衣装 / managerAt 回: 店長に昇格（バイト代が managerMult 倍、体力の減りは managerHp）/ goodsAt 回: グッズ販売（毎朝 goodsDaily 円）
    // イケメン猫に恋をする（隠れ要素。説明は書かず、起きたときのお知らせだけ）
    // 可愛さ（服こみ）が minCute 以上で外に出る（acts: 散歩・ショッピング・美容室）と chance で出会い、恋に落ちる。1回のゲームで maxTimes 回まで。
    // 恋をしている hours 時間は「散歩」しか選べない（深夜と、体力が足りなくて夜ふかしできないときは寝られる）
    // 恋をしている間は眠れず、寝ても体力の回復がいつもの sleepMult 倍
    LOVE: { minCute: 20, acts: ['walk', 'shop', 'salon'], chance: 0.1, maxTimes: 1, hours: 36, sleepMult: 0.5 },
    // claimChance: 店長のときバイトでクレーマーに当たる確率。当たると心がつかれて claimHours 時間休む
    JOB_PERKS: { idolAt: 4, managerAt: 6, managerMult: 4, managerHp: -8, goodsAt: 8, goodsDaily: 500, claimChance: 0.15, claimHours: 12 },
    WEAR_SLOTS: { head: '頭', neck: '首', body: '体' },
    PROTEIN_USES: 3, // 筋肉サプリが効く回数

    // 散歩の行き先。ふつうの行き先から1つ、たまにレアな行き先に着く。
    // gain は散歩の効果に足す分、hp は体力の増減（散歩の消費に足す）。
    WALK: {
      places: [
        { id: 'river', name: '川', w: 1, gain: { clean: -1 }, hp: 1 },
        { id: 'park', name: '公園', w: 1, gain: { speed: 1 } },
        { id: 'mountain', name: '山', w: 1, gain: { hpMax: 1, power: 2 }, hp: -2 }, // 体力を多く使うぶん、上がる量も多い
      ],
      rare: [
        { id: 'recycle', name: 'リサイクルショップ', chance: 0.08, shop: 'recycle' }, // お店の品が半額
        { id: 'pharmacy', name: '激やば薬屋', chance: 0.06, shop: 'pharmacy', fromDay: 2 }, // 能力が大きく上がるサプリ
      ],
    },
    // お店の品ぞろえ（ふつうのお店もリサイクルショップも、行くたびにランダムで並べ直す）
    // 種類ごとに並ぶ数。もう持っている道具・服と、売り切れの消耗品は並ばない
    SHOP_STOCK: { gear: 2, wear: 3, use: 2 },
    RECYCLE_RATE: 0.5, // リサイクルショップの値段（ふつうの値段に対する割合）
    // 激やば薬屋のサプリ。その場で飲み、伸びにくさに関係なく大きく上がる。副作用で清潔感が下がる。
    // limit: 1回のゲームで買える数（消耗品はぜんぶ3個まで。12/18 ユーザー指示）
    PHARMACY: {
      mukimuki: { name: 'ムキムキZ', price: 450, desc: '強さがものすごく上がる…らしい。変な汗が出る', eff: { power: 7.5, clean: -3 }, limit: 3 },
      hayaashi: { name: 'ハヤアシX', price: 450, desc: '足がものすごく速くなる…らしい。変な汗が出る', eff: { speed: 7.5, clean: -3 }, limit: 3 },
      tafu: { name: 'タフネスDX', price: 400, desc: 'ものすごくタフになる…らしい。変な汗が出る', eff: { hpMax: 7.5, clean: -3 }, limit: 3 },
      seikei: { name: '整形薬キュートZ', price: 450, desc: '顔立ちがものすごく可愛くなる…らしい。変な汗が出る', eff: { cute: 7.5, clean: -3 }, limit: 3 }, // 12/20 ユーザー指示「可愛さが同じように大きく上がる整形薬」
    },
    PHARMACY_ORDER: ['mukimuki', 'hayaashi', 'tafu', 'seikei'],

    // なでる場所ごとの反応。like: 好きな場所（その時間帯に1回だけ、なつき度が少し上がる）
    PET: { bondLike: 1 },

    // 時間帯ごとのランダムな出来事（新しい時間帯になったときに起きるかも）
    // 悪夢: 夜（21時〜）や深夜に寝たとき、この確率でうなされて体力があまり回復しない
    NIGHTMARE: { chance: 0.05, fromDay: 2, hpMult: 0.35 },

    // ケンカ: 散歩中（お店以外の行き先）に、この確率で野良猫にケンカを売られる。猫パンチをよけるミニゲームになる
    BRAWL: {
      chance: 0.08,
      fromDay: 2,
      punches: 14, // よけきれば勝ち
      lives: 3, // この回数当たると負け
      windowStart: 0.85, // パンチが来るまでの秒数（最初）
      windowEnd: 0.45, // パンチが来るまでの秒数（最後）
      speedBonus: 0.004, // 速さ1につき、見切りやすさ +0.4%
      gap: 0.35, // パンチとパンチのあいだ（秒）
      win: { power: 1, bond: 0, money: 500 }, // 勝つと強さが少し上がり、お金ももらえる
      lose: { hp: -6, hours: 6 }, // 負けると怪我をして6時間休む
      autoWinRate: 0.25, // 画面なしの自動プレイで勝つ確率
      foes: ['ドラ', 'ブチ', 'ギン', 'キズ丸', 'ノラ吉'],
    },

    EVENT_CHANCE: 0.22,
    EVENTS: [
      { id: 'banana', w: 3, text: 'バナナが落ちていた！食べたら元気が出た', eff: { hp: 5 } },
      { id: 'coin', w: 3, text: '道で50円を拾った！', eff: { money: 50 } },
      { id: 'bigcoin', w: 0.7, text: 'ピカピカの500円玉…ではなく150円を拾った！', eff: { money: 150 } },
      { id: 'snack', w: 2, text: '飼い主さんがこっそりおやつをくれた', eff: { hp: 2, bond: 5 } },
      { id: 'sun', w: 2, text: 'ひなたぼっこでぽかぽか', eff: { hp: 3 }, day: true },
      { id: 'puddle', w: 2, text: '水たまりにはまってどろんこ…', eff: { clean: -2 } },
      { id: 'crow', w: 1.5, text: 'カラスに追いかけられた！にげ足がきたえられた', eff: { hp: -3, speed: 1 } },
      { id: 'brush', w: 1.2, text: '飼い主さんがブラッシングしてくれた', eff: { clean: 2, bond: 2 } },
    ],

    // 同じ行動を続けたときのボーナスと「飽き」
    // 美容室で染まる毛の色（柄の形はそのまま、色合いだけ変わる）。hue は色相（0〜360）
    DYES: { pink: { name: 'ピンク', hue: 325 }, green: { name: 'みどり', hue: 125 }, blue: { name: '青', hue: 210 }, purple: { name: 'むらさき', hue: 275 }, yellow: { name: 'レモン色', hue: 55 } },
    // 格闘・登るを合計 after 回やると道具が壊れ、その行動はクイズになる。正解すると新しい道具がもらえて元にもどる（また after 回で壊れる）
    // クイズは1回で時間枠を1つ使い、体力が quizHp 変わる。能力は上がらない
    BREAK: { items: { fight: 'サンドバッグ', climb: 'キャットタワー' }, after: 8, quizHp: -1 },
    STREAK: {
      acts: ['walk', 'clean', 'climb', 'fight', 'job'], // 対象の行動
      bonus2: 1, // 2回連続: いちばん上がる能力に +1
      bonus3: 2, // 3回以上連続: +2
      boredFrom: 3, // 3回目から飽きることがある
      boredChance: 0.3, // 3回目で30%、4回目以降は +20% ずつ
      boredStep: 0.2,
      boredMult: 0.5, // 飽きたときは上がり幅が半分（切り捨て）
    },

    // 柄ごとのちょっとした得意（はじめの値に足す）
    PATTERN_BONUS: {
      mike: { cute: 2 },
      hachi: { hpMax: 2 },
      chatora: { power: 2 },
      saba: { speed: 2 },
    },

    // レース
    RACE: {
      // コース。上から順番に進みます（len はメートル）。
      course: [
        { type: 'run', len: 25, name: 'スタート直線' },
        { type: 'dig', need: 70, name: '穴掘りゾーン（連打！）' },
        { type: 'run', len: 25, name: 'まっすぐ道' },
        { type: 'climb', h: 2.4, name: '塀のぼり' },
        { type: 'human', len: 50, name: '人間エリア' },
        { type: 'push', len: 12, name: '岩おしゾーン' },
        { type: 'run', len: 40, name: 'ゴール前の直線', cheer: true },
      ],
      digBase: 1.0, // 1回の連打で掘る量 = digBase + 強さ × digPerPower
      digPerPower: 0.2,
      climbBase: 0.3, // 登る速さ(m/秒) = climbBase + 速さ × climbPerSpeed + 強さ × climbPerPower
      climbPerSpeed: 0.025,
      climbPerPower: 0.025,
      humanCarryMax: 40, // 可愛さ40のとき人間が運んでくれる距離（可愛さに比例、最低1m。40を越えても伸び、人間エリアの長さまで）
      pushBase: 0.6, // 岩を押す速さ(m/秒) = pushBase + 強さ × pushPerPower
      pushPerPower: 0.07,
      runBase: 3.0, // 走る速さ(m/秒) = runBase + 速さ × runPerSpeed
      runPerSpeed: 0.10,
      staminaBase: 15, // レースのスタミナ = staminaBase + 体力MAX × staminaPerHpMax
      staminaPerHpMax: 2.0,
      // 能力は上がった分だけレースに効く（どこにも頭打ちなし。12/18 ユーザー指示）
      // 体力MAX: スタミナに加えて、走る・登る・岩おしの速さが 1につき hpMaxSpeedPer 上がる
      // （スタミナが足りてずっとダッシュできるようになると、スタミナだけでは体力MAXが効かなくなるため）
      hpMaxSpeedFrom: 0,
      hpMaxSpeedPer: 0.002,
      // 人間に運ばれる時間（秒）。人間エリアを全部運んでもらえる可愛さ（約51）を越えた分だけ短くなる:
      // carryDur ÷ (1 + carryFastPer × 越えた分)（0にはならないが、可愛いほどどこまでも短くなる）
      carryDur: 1.4,
      carryFastPer: 0.03,
      staminaDrain: 1.0, // 1秒あたりの消費（走る・登る）
      dashMult: 1.35, // ダッシュ中の速さ倍率（走る・登る・岩おし）
      tapDash: 0.3, // 左右交互に1回タップするとダッシュが続く秒数
      tapDashMax: 0.6, // ためられるダッシュの秒数
      // AUTO: 完璧に手で押す人（1秒に8回、スタミナの使い方も最適）と同じように走り、
      // 穴掘りゾーンに入ったときだけ autoDigDelay 秒おくれて掘りはじめる
      autoRate: 8, // AUTO の1秒あたりのタップ回数
      autoDigDelay: 0.1, // 穴掘りの始まりを少しおくらせて、完璧な人よりだいたい0.2秒おそくなるように合わせた
      autoDashAt: Array.from({ length: 21 }, (_, i) => i * 0.05), // スタミナがこの割合より多いときだけダッシュ（0〜1を0.05きざみ）。ねこごとに一番速いものを選ぶ
      dashDrain: 3.0, // ダッシュ中の1秒あたりの消費
      digDrain: 0.3, // 1回掘るごとの消費
      tiredMult: 0.55, // スタミナ切れのときの速さ倍率
      cheerMax: 0.2, // 最後の直線で、なつき度100なら速さ +20%（飼い主の応援）
      // ライバル猫7匹（どれも1週間しっかり鍛えた強敵。gear はレースに持ってくる道具）
      rivals: [
        { name: 'ボス猫ゴン', pattern: 'chatora', gear: ['wristband', 'jersey'], stats: { hpMax: 33, speed: 21, power: 36, cute: 8, bond: 40 } },
        { name: '韋駄天シロ', pattern: 'hachi', gear: ['shoes', 'jersey'], stats: { hpMax: 26, speed: 38, power: 19, cute: 16, bond: 50 } },
        { name: 'アイドルモモ', pattern: 'mike', gear: ['shoes'], stats: { hpMax: 23, speed: 24, power: 21, cute: 38, bond: 80 } },
        { name: 'タフなクロ', pattern: 'hachi', gear: ['wristband', 'shoes'], stats: { hpMax: 39, speed: 24, power: 24, cute: 13, bond: 60 } },
        { name: '万能トラ吉', pattern: 'chatora', gear: ['wristband', 'shoes', 'jersey'], stats: { hpMax: 30, speed: 27, power: 24, cute: 22, bond: 60 } },
        { name: 'クールなサバ', pattern: 'saba', gear: ['shoes', 'wristband'], stats: { hpMax: 28, speed: 32, power: 21, cute: 18, bond: 40 } },
        { name: 'のんびりタマ', pattern: 'mike', gear: ['jersey'], stats: { hpMax: 33, speed: 18, power: 18, cute: 28, bond: 90 } },
      ],
    },
  };
})();
