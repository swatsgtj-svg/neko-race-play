// =====================================================================
// world.js — 3Dの部屋とレース場（Three.js）
// =====================================================================
(function () {
  const NR = (window.NR = window.NR || {});

  // 時間帯ごとの空気の色（SLOTS と同じ順番）
  const TIME_LOOK = [
    { bg: 0xfbe9c6, floor: 0xeeddbe, hemi: 0.75, dir: 0.85 },
    { bg: 0xf6e6c2, floor: 0xeeddbe, hemi: 0.78, dir: 0.9 },
    { bg: 0xf8efd2, floor: 0xf0e2c4, hemi: 0.82, dir: 0.95 },
    { bg: 0xf4dcb2, floor: 0xead6b4, hemi: 0.75, dir: 0.85 },
    { bg: 0xf5be8c, floor: 0xe2c19d, hemi: 0.65, dir: 0.75 },
    { bg: 0x45557a, floor: 0x7d7f93, hemi: 0.5, dir: 0.45 },
    { bg: 0x2c3657, floor: 0x5f6378, hemi: 0.42, dir: 0.35 },
    { bg: 0x1d2440, floor: 0x4c5066, hemi: 0.35, dir: 0.25 },
  ];

  function textTexture(text, opts = {}) {
    const c = document.createElement('canvas');
    c.width = opts.w || 512;
    c.height = opts.h || 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = opts.bg || '#e8772e';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = opts.fg || '#fff';
    ctx.font = `800 ${opts.size || 80}px "M PLUS Rounded 1c", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, c.width / 2, c.height / 2 + 4);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function std(color, rough = 0.85) {
    return new THREE.MeshStandardMaterial({ color, roughness: rough });
  }

  // 人間（シンプルな形）
  function createHuman(shirt = 0x5b8def, pants = 0x3d3d55, skin = 0xf1c7a5, hair = 0x3b2a20) {
    const g = new THREE.Group();
    const legs = [];
    [-0.16, 0.16].forEach((x) => {
      const leg = new THREE.Group();
      leg.position.set(x, 0.9, 0);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.9, 10), std(pants));
      m.position.y = -0.45;
      leg.add(m);
      g.add(leg);
      legs.push(leg);
    });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.27, 0.8, 14), std(shirt));
    body.position.y = 1.3;
    body.castShadow = true;
    g.add(body);
    const arms = [];
    [-0.38, 0.38].forEach((x) => {
      const arm = new THREE.Group();
      arm.position.set(x, 1.62, 0);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.7, 8), std(shirt));
      m.position.y = -0.35;
      arm.add(m);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), std(skin));
      hand.position.y = -0.72;
      arm.add(hand);
      g.add(arm);
      arms.push(arm);
    });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), std(skin));
    head.position.y = 1.95;
    g.add(head);
    const hairM = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), std(hair));
    hairM.position.y = 1.98;
    g.add(hairM);
    g.userData = { legs, arms };
    return g;
  }
  NR.createHuman = createHuman;

  NR.World = function World(container) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf6e6c2);
    scene.fog = new THREE.Fog(0xf6e6c2, 12, 34);
    const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 300);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(innerWidth, innerHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    container.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xfffbeb, 0xc7bfb5, 0.75);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xfff7ed, 0.85);
    dir.position.set(4, 7, 5);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    const d = 4;
    Object.assign(dir.shadow.camera, { near: 1, far: 30, left: -d, right: d, top: d, bottom: -d });
    dir.shadow.bias = -0.001;
    scene.add(dir);
    scene.add(dir.target);
    const rim = new THREE.DirectionalLight(0xfde68a, 0.35);
    rim.position.set(-4, 3, -4);
    scene.add(rim);

    // ------------------------------------------------------------- 部屋
    const home = new THREE.Group();
    scene.add(home);
    const floorMat = std(0xeeddbe, 0.92);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 64), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    home.add(floor);
    const rugC = document.createElement('canvas');
    rugC.width = rugC.height = 256;
    {
      const c = rugC.getContext('2d');
      c.fillStyle = '#f8d58c';
      c.fillRect(0, 0, 256, 256);
      c.strokeStyle = '#d97706';
      c.lineWidth = 8;
      c.beginPath();
      c.arc(128, 128, 112, 0, Math.PI * 2);
      c.stroke();
      c.strokeStyle = '#fef3c7';
      c.lineWidth = 5;
      c.beginPath();
      c.arc(128, 128, 96, 0, Math.PI * 2);
      c.stroke();
    }
    const rugTex = new THREE.CanvasTexture(rugC);
    rugTex.encoding = THREE.sRGBEncoding;
    const rug = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.78, 0.025, 48), new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 }));
    rug.position.y = 0.012;
    rug.receiveShadow = true;
    home.add(rug);

    // ごはん皿
    const bowl = new THREE.Group();
    bowl.position.set(0, 0.025, 0.85);
    const bowlM = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.07, 24), std(0xf87171, 0.4));
    bowlM.position.y = 0.035;
    bowl.add(bowlM);
    const food = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0xc2771e, 0.7));
    food.scale.y = 0.4;
    food.position.y = 0.06;
    bowl.add(food);
    bowl.visible = false;
    home.add(bowl);

    // キャットタワー（登る）
    const tower = new THREE.Group();
    tower.position.set(-1.6, 0, -1.2);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 14), std(0xd9b98c));
    post.position.y = 1.1;
    post.castShadow = true;
    tower.add(post);
    [0.7, 1.45, 2.2].forEach((y, i) => {
      const plat = new THREE.Mesh(new THREE.CylinderGeometry(0.42 - i * 0.04, 0.42 - i * 0.04, 0.08, 24), std(0x9c6b3f));
      plat.position.set(i % 2 ? 0.15 : -0.1, y, 0);
      plat.castShadow = true;
      tower.add(plat);
    });
    home.add(tower);

    // 掃除用のほうき（掃除のとき出す）
    const broom = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.1, 8), std(0xb07a42));
    stick.position.y = 0.6;
    broom.add(stick);
    const brush = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.25, 12), std(0xe8c35a));
    brush.position.y = 0.1;
    broom.add(brush);
    broom.position.set(0.75, 0, 0.35);
    broom.rotation.z = -0.25;
    broom.visible = false;
    home.add(broom);

    // サンドバッグ（格闘）
    const bag = new THREE.Group();
    const bagM = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.7, 16), std(0xb0413e));
    bagM.position.y = 0.45;
    bagM.castShadow = true;
    bag.add(bagM);
    bag.position.set(0, 0, 0.95);
    bag.visible = false;
    home.add(bag);

    // 散歩の足あと
    const steps = new THREE.Group();
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xb45309, transparent: true, opacity: 0.28 });
    const dotGeo = new THREE.CircleGeometry(0.06, 12);
    const stepDots = [];
    for (let i = -3; i <= 3; i++) for (let j = -1; j <= 1; j += 2) {
      const dot = new THREE.Mesh(dotGeo, dotMat);
      dot.rotation.x = -Math.PI / 2;
      dot.position.set(j * 0.9, 0.028, i * 0.75);
      steps.add(dot);
      stepDots.push(dot);
    }
    steps.visible = false;
    home.add(steps);

    // 飼い主さん（ショッピングとバイトで出てくる）
    const owner = createHuman(0xf29e4c, 0x4a4a60);
    owner.position.set(1.5, 0, -0.6);
    owner.rotation.y = -0.9;
    owner.visible = false;
    home.add(owner);

    const props = { bowl, broom, bag, steps, owner, tower };

    // ------------------------------------------------------------- クリスマスの飾り（日本時間で12月1日〜25日だけ）
    // 26日になったら自動で元の部屋にもどる（遊んでいる途中でも1分ごとに日付を見直す）
    let xmas = null, xmasCheckAt = -1;
    function buildXmas() {
      const g = new THREE.Group();
      const lights = []; // チカチカさせる電球
      const bulb = (r, color) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, roughness: 0.4 }));
        m.userData.ph = Math.random() * Math.PI * 2;
        lights.push(m);
        return m;
      };
      const BULB = [0xef4444, 0xfacc15, 0x60a5fa, 0x4ade80, 0xf472b6];
      // ツリー（部屋の奥の右。キャットタワーの反対側）
      const tree = new THREE.Group();
      tree.position.set(1.75, 0, -1.65);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.28, 10), std(0x7a4b25));
      trunk.position.y = 0.2;
      tree.add(trunk);
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.18, 16), std(0xb91c1c, 0.6));
      pot.position.y = 0.09;
      pot.castShadow = true;
      tree.add(pot);
      const leafM = std(0x2f7d4a, 0.8);
      [[0.62, 0.55, 0.42], [0.5, 0.5, 0.78], [0.36, 0.45, 1.1]].forEach(([r, h, y]) => {
        const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 18), leafM);
        c.position.y = y;
        c.castShadow = true;
        tree.add(c);
      });
      // オーナメントと電球を、ツリーのまわりにらせん状に
      for (let i = 0; i < 26; i++) {
        const k = i / 26;
        const y = 0.28 + k * 1.0;
        const rr = 0.58 * (1 - k * 0.78) + 0.02;
        const a = i * 2.4;
        const b = bulb(i % 3 ? 0.032 : 0.05, BULB[i % BULB.length]);
        b.position.set(Math.cos(a) * rr, y, Math.sin(a) * rr);
        tree.add(b);
      }
      // てっぺんの星
      const starShape = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.06 : 0.14, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
        if (i) starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r); else starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const star = new THREE.Mesh(new THREE.ExtrudeGeometry(starShape, { depth: 0.04, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.7, roughness: 0.3, metalness: 0.3 }));
      star.position.set(0, 1.42, -0.02);
      tree.add(star);
      g.add(tree);
      // プレゼントの箱
      [[1.35, -1.25, 0.22, 0xdc2626, 0xfde047], [1.62, -1.12, 0.16, 0x16a34a, 0xffffff], [2.05, -1.3, 0.2, 0x2563eb, 0xfca5a5], [1.95, -1.95, 0.18, 0xf9a8d4, 0x16a34a]].forEach(([x, z, sz, c1, c2], i) => {
        const box = new THREE.Group();
        const b = new THREE.Mesh(new THREE.BoxGeometry(sz, sz * 0.85, sz), std(c1, 0.6));
        b.position.y = sz * 0.425;
        b.castShadow = true;
        box.add(b);
        const rib1 = new THREE.Mesh(new THREE.BoxGeometry(sz * 1.02, sz * 0.87, sz * 0.18), std(c2, 0.5));
        rib1.position.y = sz * 0.425;
        const rib2 = rib1.clone();
        rib2.rotation.y = Math.PI / 2;
        box.add(rib1, rib2);
        const bow = new THREE.Mesh(new THREE.TorusGeometry(sz * 0.16, sz * 0.05, 6, 14), std(c2, 0.5));
        bow.position.y = sz * 0.9;
        box.add(bow);
        box.position.set(x, 0, z);
        box.rotation.y = i * 0.7;
        g.add(box);
      });
      // 雪だるま（左手前）
      const snowman = new THREE.Group();
      snowman.position.set(-1.95, 0, 0.95);
      snowman.rotation.y = 0.9;
      const snowM = std(0xffffff, 0.9);
      [[0.24, 0.22], [0.17, 0.56], [0.12, 0.82]].forEach(([r, y]) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), snowM);
        m.position.y = y;
        m.castShadow = true;
        snowman.add(m);
      });
      const coal = std(0x222222, 0.6);
      [-0.04, 0.04].forEach((x) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), coal); e.position.set(x, 0.86, 0.11); snowman.add(e); });
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.1, 8), std(0xf97316, 0.6));
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 0.82, 0.15);
      snowman.add(nose);
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.035, 8, 18), std(0xdc2626, 0.7));
      scarf.rotation.x = Math.PI / 2;
      scarf.position.y = 0.7;
      snowman.add(scarf);
      const hat = new THREE.Group();
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.02, 16), std(0xdc2626, 0.7));
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 16), std(0xdc2626, 0.7));
      cone.position.y = 0.11;
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), snowM);
      pom.position.y = 0.22;
      hat.add(brim, cone, pom);
      hat.position.y = 0.93;
      snowman.add(hat);
      g.add(snowman);
      // じゅうたんのまわりの電飾
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const b = bulb(0.03, BULB[i % BULB.length]);
        b.position.set(Math.cos(a) * 1.9, 0.035, Math.sin(a) * 1.9);
        g.add(b);
      }
      // 部屋にふる雪
      const flakes = [];
      const flakeGeo = new THREE.SphereGeometry(0.018, 6, 4);
      const flakeM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
      for (let i = 0; i < 70; i++) {
        const f = new THREE.Mesh(flakeGeo, flakeM);
        const a = Math.random() * Math.PI * 2, r = 0.6 + Math.random() * 3.2;
        f.position.set(Math.cos(a) * r, Math.random() * 3.2, Math.sin(a) * r);
        f.userData.v = 0.18 + Math.random() * 0.22;
        f.userData.ph = Math.random() * 6;
        flakes.push(f);
        g.add(f);
      }
      home.add(g);
      return { g, lights, flakes, star };
    }
    function xmasOn(now = new Date()) {
      if (typeof NR.XMAS === 'boolean') return NR.XMAS; // テスト用の上書き
      const j = new Date(now.getTime() + 9 * 3600 * 1000); // 日本時間
      return j.getUTCMonth() === 11 && j.getUTCDate() <= 25;
    }
    // 部屋の飾りを動かす（毎フレーム）
    function tickHome(t, dt) {
      if (xmasCheckAt < 0 || t - xmasCheckAt > 60) {
        xmasCheckAt = t;
        const on = xmasOn();
        if (on && !xmas) xmas = buildXmas();
        if (xmas) xmas.g.visible = on;
      }
      if (!xmas || !xmas.g.visible || !home.visible) return;
      xmas.lights.forEach((m) => { m.material.emissiveIntensity = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 2.2 + m.userData.ph)); });
      xmas.star.rotation.y = Math.sin(t * 0.8) * 0.5;
      xmas.flakes.forEach((f) => {
        f.position.y -= f.userData.v * dt;
        f.position.x += Math.sin(t * 0.9 + f.userData.ph) * dt * 0.05;
        if (f.position.y < 0) f.position.y += 3.2;
      });
    }

    // ------------------------------------------------------------- 散歩の行き先
    // 行き先ごとに小さな景色を作る（はじめて行ったときに作る）。猫は +z を向いて歩くので、景色を -z へ流す。
    const walkRoot = new THREE.Group();
    walkRoot.visible = false;
    scene.add(walkRoot);
    const places = {};
    let curPlace = null;
    const PLACE_LOOK = {
      river: { bg: 0xcfe9f7, ground: 0x9cc97a },
      park: { bg: 0xd8efff, ground: 0xa6d27d },
      mountain: { bg: 0xc7dff0, ground: 0xb8a47e },
      recycle: { bg: 0xf3e3c3, ground: 0xd9d2c5 },
      pharmacy: { bg: 0x2a2342, ground: 0x3e3654 },
      salon: { bg: 0xfbe4ee, ground: 0xf6eef2 },
    };
    function ground(g, color, r = 16) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48), std(color, 0.95));
      m.rotation.x = -Math.PI / 2;
      m.receiveShadow = true;
      g.add(m);
    }
    function path(g, color, w = 1.1) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 34), std(color, 0.95));
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.006;
      m.receiveShadow = true;
      g.add(m);
    }
    function roundTree(x, z, s = 1) {
      const t = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * s, 0.14 * s, 0.9 * s, 7), std(0x8b5a2b));
      trunk.position.y = 0.45 * s;
      trunk.castShadow = true;
      t.add(trunk);
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.65 * s, 0), std(0x5d9c4a));
      leaf.position.y = 1.25 * s;
      leaf.castShadow = true;
      t.add(leaf);
      t.position.set(x, 0, z);
      return t;
    }
    function pineTree(x, z, s = 1) {
      const t = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * s, 0.1 * s, 0.5 * s, 6), std(0x7a4b25));
      trunk.position.y = 0.25 * s;
      t.add(trunk);
      [0, 1, 2].forEach((i) => {
        const c = new THREE.Mesh(new THREE.ConeGeometry((0.6 - i * 0.15) * s, 0.8 * s, 8), std(0x3f7d4a));
        c.position.y = (0.75 + i * 0.42) * s;
        c.castShadow = true;
        t.add(c);
      });
      t.position.set(x, 0, z);
      return t;
    }
    // 流れる景色に入れる（z を -L〜L でくり返す）
    const SCROLL_L = 9;
    function scroller(pl, obj) { pl.scroll.push(obj); pl.g.add(obj); return obj; }
    function shopFront(g, text, wall, signBg, signFg, roof) {
      const b = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 1.6), std(wall, 0.9));
      body.position.y = 1.3;
      body.castShadow = true;
      body.receiveShadow = true;
      b.add(body);
      const r = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.18, 2.0), std(roof, 0.8));
      r.position.y = 2.68;
      b.add(r);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.62), new THREE.MeshBasicMaterial({ map: textTexture(text, { w: 768, h: 140, size: 84, bg: signBg, fg: signFg }) }));
      sign.position.set(0, 2.15, 0.81);
      b.add(sign);
      const door = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.5), std(0x6b4b2e, 0.7));
      door.position.set(0, 0.75, 0.81);
      b.add(door);
      [-1.4, 1.4].forEach((x) => {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.8), new THREE.MeshStandardMaterial({ color: 0xbfe4ff, roughness: 0.2, emissive: 0x334455, emissiveIntensity: 0.3 }));
        win.position.set(x, 1.15, 0.81);
        b.add(win);
      });
      b.position.set(0, 0, -2.2);
      g.add(b);
      return b;
    }
    const BUILD = {
      river(pl) {
        const g = pl.g;
        ground(g, PLACE_LOOK.river.ground);
        path(g, 0xd9c49a);
        const water = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 34), new THREE.MeshStandardMaterial({ color: 0x5aa9d6, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.92 }));
        water.rotation.x = -Math.PI / 2;
        water.position.set(-2.1, 0.01, 0);
        g.add(water);
        const rip = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
        for (let i = 0; i < 14; i++) {
          const m = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.11, 16), rip);
          m.rotation.x = -Math.PI / 2;
          m.position.set(-2.1 + (Math.random() - 0.5) * 2.0, 0.02, -SCROLL_L + (i / 14) * SCROLL_L * 2);
          m.userData.flow = 0.6;
          scroller(pl, m);
        }
        for (let i = 0; i < 16; i++) {
          const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.5 + Math.random() * 0.3, 5), std(0x6d8f3a));
          reed.position.set(-0.75 - Math.random() * 0.15, 0.3, -SCROLL_L + (i / 16) * SCROLL_L * 2);
          reed.rotation.z = (Math.random() - 0.5) * 0.3;
          scroller(pl, reed);
        }
        for (let i = 0; i < 6; i++) scroller(pl, roundTree(2.2 + Math.random() * 2, -SCROLL_L + (i / 6) * SCROLL_L * 2, 0.9 + Math.random() * 0.4));
        // ときどき跳ねる魚
        const fish = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), std(0x9fb4c7, 0.4));
        fish.scale.set(0.6, 0.6, 1.6);
        fish.position.set(-2.0, -1, 1.2);
        g.add(fish);
        pl.tick = (t) => {
          const k = (t * 0.45) % 1;
          fish.visible = k < 0.35;
          const u = k / 0.35;
          fish.position.y = Math.sin(u * Math.PI) * 0.55;
          fish.position.z = 1.6 - u * 1.2;
          fish.rotation.x = (u - 0.5) * 2.2;
        };
      },
      park(pl) {
        const g = pl.g;
        ground(g, PLACE_LOOK.park.ground);
        path(g, 0xe2cfa6, 1.3);
        const flowerC = [0xf472b6, 0xfde047, 0xffffff, 0xf87171];
        for (let i = 0; i < 40; i++) {
          const f = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), new THREE.MeshBasicMaterial({ color: flowerC[i % 4] }));
          const sd = i % 2 ? 1 : -1;
          f.position.set(sd * (0.9 + Math.random() * 3), 0.04, -SCROLL_L + Math.random() * SCROLL_L * 2);
          scroller(pl, f);
        }
        for (let i = 0; i < 8; i++) scroller(pl, roundTree((i % 2 ? 1 : -1) * (2 + Math.random() * 2.5), -SCROLL_L + (i / 8) * SCROLL_L * 2, 0.9 + Math.random() * 0.5));
        // ベンチ
        const bench = new THREE.Group();
        const seat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 0.35), std(0xb7793f));
        seat.position.y = 0.42;
        bench.add(seat);
        const back = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.3, 0.05), std(0xb7793f));
        back.position.set(0, 0.65, -0.16);
        bench.add(back);
        [-0.5, 0.5].forEach((x) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.3), std(0x444444)); l.position.set(x, 0.21, 0); bench.add(l); });
        bench.position.set(1.4, 0, 2);
        bench.rotation.y = -Math.PI / 2;
        scroller(pl, bench);
        // すべり台
        const slide = new THREE.Group();
        const ramp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 2.0), std(0xef4444, 0.5));
        ramp.position.set(0, 0.6, 0.6);
        ramp.rotation.x = 0.6;
        slide.add(ramp);
        const tw = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 0.6), std(0xfacc15, 0.6));
        tw.position.set(0, 0.6, -0.6);
        slide.add(tw);
        slide.position.set(-2.4, 0, -4);
        scroller(pl, slide);
      },
      mountain(pl) {
        const g = pl.g;
        ground(g, PLACE_LOOK.mountain.ground);
        path(g, 0x9c8463, 1.0);
        [[-7, -6, 5], [6, -8, 6], [-3, -11, 7], [9, -3, 4]].forEach(([x, z, h]) => {
          const m = new THREE.Mesh(new THREE.ConeGeometry(h * 0.8, h, 7), std(0x7f9a6a, 0.95));
          m.position.set(x, h / 2 - 0.1, z);
          g.add(m);
          const cap = new THREE.Mesh(new THREE.ConeGeometry(h * 0.26, h * 0.33, 7), std(0xf8fafc, 0.8));
          cap.position.set(x, h - h * 0.165 - 0.1, z);
          g.add(cap);
        });
        for (let i = 0; i < 12; i++) scroller(pl, pineTree((i % 2 ? 1 : -1) * (1.4 + Math.random() * 3), -SCROLL_L + (i / 12) * SCROLL_L * 2, 0.9 + Math.random() * 0.6));
        for (let i = 0; i < 10; i++) {
          const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12 + Math.random() * 0.18, 0), std(0x8d8a86, 0.95));
          r.position.set((i % 2 ? 1 : -1) * (0.7 + Math.random() * 1.2), 0.08, -SCROLL_L + Math.random() * SCROLL_L * 2);
          r.castShadow = true;
          scroller(pl, r);
        }
      },
      recycle(pl) {
        const g = pl.g;
        ground(g, PLACE_LOOK.recycle.ground);
        shopFront(g, 'リサイクルショップ', 0xf5f0e6, '#2f8f83', '#ffffff', 0x8a6f55);
        // 店先の品物（箱・いす・ランプ）
        const boxM = std(0xc9a26b);
        [[-1.6, 0.25, -1.0], [-1.25, 0.2, -0.7], [-1.5, 0.62, -0.95]].forEach(([x, y, z], i) => {
          const b = new THREE.Mesh(new THREE.BoxGeometry(0.5 - i * 0.05, 0.4, 0.4), boxM);
          b.position.set(x, y, z);
          b.castShadow = true;
          g.add(b);
        });
        const chair = new THREE.Group();
        const st2 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 0.45), std(0x2f8f83));
        st2.position.y = 0.45;
        chair.add(st2);
        const bk = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.05), std(0x2f8f83));
        bk.position.set(0, 0.7, -0.2);
        chair.add(bk);
        [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]].forEach(([x, z]) => { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 5), std(0x333333)); l.position.set(x, 0.22, z); chair.add(l); });
        chair.position.set(1.5, 0, -0.9);
        chair.rotation.y = -0.4;
        g.add(chair);
        const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.4), new THREE.MeshBasicMaterial({ map: textTexture('半額！', { w: 256, h: 112, size: 70, bg: '#ef4444' }), side: THREE.DoubleSide }));
        tag.position.set(1.5, 1.2, -0.85);
        tag.rotation.y = -0.4;
        g.add(tag);
        pl.tick = (t) => { tag.rotation.z = Math.sin(t * 3) * 0.06; };
      },
      pharmacy(pl) {
        const g = pl.g;
        ground(g, PLACE_LOOK.pharmacy.ground);
        const b = shopFront(g, '激やば薬屋', 0x4c1d95, '#1a1027', '#a3ff3c', 0x1f1033);
        // あやしく光るビン
        const glows = [0xa3ff3c, 0xff3cac, 0x3cd2ff, 0xffe23c];
        const bottles = [];
        for (let i = 0; i < 7; i++) {
          const bt = new THREE.Group();
          const body = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.28, 10), new THREE.MeshBasicMaterial({ color: glows[i % 4], transparent: true, opacity: 0.9 }));
          body.position.y = 0.14;
          bt.add(body);
          const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.1, 8), std(0x222222));
          neck.position.y = 0.33;
          bt.add(neck);
          bt.position.set(-1.8 + i * 0.6, i % 2 ? 0 : 0.45, -1.2);
          if (i % 2 === 0) {
            const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.35), std(0x2a1a3a));
            shelf.position.set(bt.position.x, 0.22, -1.2);
            g.add(shelf);
          }
          g.add(bt);
          bottles.push(bt);
        }
        const neon = new THREE.PointLight(0xa3ff3c, 0.9, 6);
        neon.position.set(0, 2.2, -1.0);
        g.add(neon);
        const neon2 = new THREE.PointLight(0xff3cac, 0.6, 5);
        neon2.position.set(-1.5, 0.8, -0.6);
        g.add(neon2);
        pl.tick = (t) => {
          neon.intensity = 0.7 + Math.sin(t * 9) * 0.25 + (Math.sin(t * 23) > 0.9 ? -0.5 : 0);
          bottles.forEach((bt, i) => (bt.position.y = (i % 2 ? 0 : 0.45) + Math.abs(Math.sin(t * 2 + i)) * 0.04));
        };
      },
      // 美容室（中のようす）：鏡・いす・ドライヤー・シャンプーのたな
      salon(pl) {
        const g = pl.g;
        // 白とピンクのタイルの床
        const fc = document.createElement('canvas');
        fc.width = fc.height = 256;
        const fx = fc.getContext('2d');
        for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { fx.fillStyle = (i + j) % 2 ? '#f7d6e3' : '#fffafc'; fx.fillRect(i * 32, j * 32, 32, 32); }
        const ft = new THREE.CanvasTexture(fc);
        ft.encoding = THREE.sRGBEncoding;
        ft.wrapS = ft.wrapT = THREE.RepeatWrapping;
        ft.repeat.set(4, 4);
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshStandardMaterial({ map: ft, roughness: 0.6 }));
        floor.rotation.x = -Math.PI / 2;
        floor.receiveShadow = true;
        g.add(floor);
        // かべ
        const wall = new THREE.Mesh(new THREE.BoxGeometry(9, 3.6, 0.2), std(0xfbd3e2, 0.9));
        wall.position.set(0, 1.8, -2.6);
        wall.receiveShadow = true;
        g.add(wall);
        [-4.4, 4.4].forEach((x) => {
          const side = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.6, 6), std(0xf9e1ea, 0.9));
          side.position.set(x, 1.8, 0.4);
          g.add(side);
        });
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.5), new THREE.MeshBasicMaterial({ map: textTexture('美容室', { w: 512, h: 116, size: 76, bg: '#e85d9a', fg: '#ffffff' }) }));
        sign.position.set(0, 3.05, -2.48);
        g.add(sign);
        // 鏡（金のふち）といす
        const gold = std(0xd4a63a, 0.35);
        const glass = new THREE.MeshStandardMaterial({ color: 0xd9f0ff, roughness: 0.08, metalness: 0.35, emissive: 0x8fb8d8, emissiveIntensity: 0.25 });
        const chrome = new THREE.MeshStandardMaterial({ color: 0xcfd6dc, roughness: 0.25, metalness: 0.8 });
        const pinkSeat = std(0xe85d9a, 0.5);
        [-1.5, 1.5].forEach((x) => {
          const frame = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.7, 0.06), gold);
          frame.position.set(x, 1.65, -2.47);
          g.add(frame);
          const mirror = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 1.54), glass);
          mirror.position.set(x, 1.65, -2.43);
          g.add(mirror);
          const counter = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.45), std(0xffffff, 0.5));
          counter.position.set(x, 0.85, -2.25);
          g.add(counter);
          const chair = new THREE.Group();
          const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.06, 20), chrome);
          base.position.y = 0.03;
          chair.add(base);
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 10), chrome);
          pole.position.y = 0.27;
          chair.add(pole);
          const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.58), pinkSeat);
          seat.position.y = 0.53;
          seat.castShadow = true;
          chair.add(seat);
          const back = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.7, 0.12), pinkSeat);
          back.position.set(0, 0.92, -0.25);
          back.castShadow = true;
          chair.add(back);
          [-1, 1].forEach((s) => {
            const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.5), chrome);
            arm.position.set(s * 0.33, 0.72, 0);
            chair.add(arm);
          });
          chair.position.set(x, 0, -1.55);
          g.add(chair);
        });
        // フード型のドライヤー
        const dryer = new THREE.Group();
        const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 8), chrome);
        stand.position.y = 0.7;
        dryer.add(stand);
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 16), chrome);
        dryer.add(foot);
        const hood = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xb79be8, roughness: 0.35, side: THREE.DoubleSide }));
        hood.rotation.x = -0.35;
        hood.position.set(0, 1.5, 0.12);
        hood.castShadow = true;
        dryer.add(hood);
        dryer.position.set(3.1, 0, -1.6);
        g.add(dryer);
        // シャンプー・カラー剤のたな（あざやかなビン）
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.3), std(0xffffff, 0.5));
        shelf.position.set(-3.2, 1.5, -2.35);
        g.add(shelf);
        const bottleColors = [0xff5fa2, 0x4cc96b, 0x3d8bff, 0xa35cff, 0xffd93d];
        bottleColors.forEach((c, i) => {
          const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.26, 10), std(c, 0.3));
          bt.position.set(-3.6 + i * 0.2, 1.66, -2.35);
          g.add(bt);
        });
        // はさみ・くしを置いたワゴン
        const wagon = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.4), std(0xffffff, 0.6));
        wagon.position.set(0, 0.3, -2.0);
        g.add(wagon);
        // 観葉植物
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.35, 12), std(0xf1f1f1));
        pot.position.set(-3.4, 0.17, -1.6);
        g.add(pot);
        const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 0), std(0x5aa86a));
        leaf.position.set(-3.4, 0.62, -1.6);
        g.add(leaf);
        // きらきら
        const sparks = [];
        for (let i = 0; i < 6; i++) {
          const sp = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), new THREE.MeshBasicMaterial({ color: [0xff8cc6, 0xffe066, 0x9fd8ff][i % 3] }));
          sp.position.set(-2.4 + i * 0.95, 2.4 + (i % 2) * 0.3, -2.2);
          g.add(sp);
          sparks.push(sp);
        }
        const light = new THREE.PointLight(0xffe4f0, 0.5, 8);
        light.position.set(0, 2.6, 0);
        g.add(light);
        pl.tick = (t) => {
          hood.position.y = 1.5 + Math.sin(t * 1.5) * 0.01;
          sparks.forEach((sp, i) => { sp.rotation.y = t * 2 + i; sp.scale.setScalar(0.7 + Math.abs(Math.sin(t * 3 + i)) * 0.6); });
        };
      },
    };
    function placeGroup(id) {
      if (!places[id]) {
        const pl = { g: new THREE.Group(), scroll: [], tick: null };
        BUILD[id](pl);
        walkRoot.add(pl.g);
        places[id] = pl;
      }
      return places[id];
    }
    let walkTime = 1;
    // 散歩の景色を出す（null で部屋にもどる）
    function showPlace(id) {
      curPlace = id && BUILD[id] ? id : null;
      home.visible = !curPlace && mode === 'home';
      walkRoot.visible = !!curPlace;
      for (const k in places) places[k].g.visible = k === curPlace;
      if (curPlace) {
        placeGroup(curPlace).g.visible = true;
        const L = TIME_LOOK[Math.max(0, Math.min(TIME_LOOK.length - 1, walkTime))];
        const c = new THREE.Color(PLACE_LOOK[curPlace].bg).lerp(new THREE.Color(L.bg), walkTime >= 5 ? 0.6 : 0.12);
        scene.background.copy(c);
        scene.fog.color.copy(c);
        document.body.style.background = '#' + c.getHexString();
      } else setTime(walkTime);
    }
    // 歩いている間、景色を流す
    function updateWalk(t, dt, moving) {
      if (!curPlace) return;
      const pl = places[curPlace];
      if (moving) pl.scroll.forEach((o) => { o.position.z -= dt * 1.45; if (o.position.z < -SCROLL_L) o.position.z += SCROLL_L * 2; });
      else pl.scroll.forEach((o) => { if (o.userData.flow) { o.position.z -= dt * o.userData.flow; if (o.position.z < -SCROLL_L) o.position.z += SCROLL_L * 2; } });
      if (pl.tick) pl.tick(t);
    }
    function showProps(act) {
      bowl.visible = act === 'eat';
      broom.visible = act === 'clean';
      bag.visible = act === 'fight';
      steps.visible = act === 'walk';
      owner.visible = act === 'shop' || act === 'job';
    }

    function setTime(slotIdx) {
      walkTime = slotIdx;
      const L = TIME_LOOK[Math.max(0, Math.min(TIME_LOOK.length - 1, slotIdx))];
      scene.background.setHex(L.bg);
      scene.fog.color.setHex(L.bg);
      floorMat.color.setHex(L.floor);
      hemi.intensity = L.hemi;
      dir.intensity = L.dir;
      document.body.style.background = '#' + L.bg.toString(16).padStart(6, '0');
    }

    // ------------------------------------------------------------- カメラ（部屋）
    const cam = { theta: 0.65, phi: 1.2, radius: 3.4, tTheta: 0.65, tPhi: 1.2, tRadius: 3.4, y: 0.6, drag: false, moved: false, lx: 0, ly: 0 };
    let onTap = null;
    let mode = 'home';
    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', (e) => {
      cam.drag = true;
      cam.moved = false;
      cam.lx = e.clientX;
      cam.ly = e.clientY;
    });
    addEventListener('pointermove', (e) => {
      if (!cam.drag || mode !== 'home') return;
      const dx = e.clientX - cam.lx, dy = e.clientY - cam.ly;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) cam.moved = true;
      cam.lx = e.clientX;
      cam.ly = e.clientY;
      cam.tTheta -= dx * 0.008;
      cam.tPhi = Math.max(0.45, Math.min(1.5, cam.tPhi - dy * 0.008));
    });
    addEventListener('pointerup', (e) => {
      if (cam.drag && !cam.moved && onTap) onTap(e.clientX, e.clientY);
      cam.drag = false;
    });
    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      cam.tRadius = Math.max(2, Math.min(6, cam.tRadius + e.deltaY * 0.002));
    }, { passive: false });

    function updateHomeCamera(dt, lookY, autoSpin) {
      if (autoSpin && !cam.drag) cam.tTheta += dt * 0.25;
      const k = Math.min(1, dt * 8);
      cam.theta += (cam.tTheta - cam.theta) * k;
      cam.phi += (cam.tPhi - cam.phi) * k;
      cam.radius += (cam.tRadius - cam.radius) * k;
      cam.y += (lookY - cam.y) * k;
      // 縦長の画面では少し引く
      const aspectPull = camera.aspect < 0.8 ? 1.25 : 1;
      const r = cam.radius * aspectPull;
      camera.position.set(r * Math.sin(cam.phi) * Math.sin(cam.theta), cam.y + r * Math.cos(cam.phi), r * Math.sin(cam.phi) * Math.cos(cam.theta));
      camera.lookAt(0, cam.y - (aspectPull > 1 ? 0.15 : 0), 0);
    }

    const raycaster = new THREE.Raycaster();
    function hits(x, y, obj) {
      return !!pick(x, y, obj);
    }
    // タップした所にある obj の部品（いちばん手前）。見えない部品は数えない
    function pick(x, y, obj) {
      raycaster.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
      const list = raycaster.intersectObject(obj, true);
      for (const h of list) {
        let vis = true;
        for (let o = h.object; o; o = o.parent) if (!o.visible) { vis = false; break; }
        if (vis) return h;
      }
      return null;
    }
    function toScreen(obj, yOff = 0) {
      const v = new THREE.Vector3();
      obj.getWorldPosition(v);
      v.y += yOff;
      v.project(camera);
      return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
    }

    addEventListener('resize', () => {
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight);
    });

    // ------------------------------------------------------------- レース場
    let race = null;
    const LANE_W = 1.4;
    function laneX(i) { return (i - 3.5) * LANE_W; }

    function buildRace(segs, finishZ, lanes) {
      clearRace();
      const g = new THREE.Group();
      scene.add(g);
      const len = finishZ + 30;
      const width = LANE_W * lanes;
      const grass = new THREE.Mesh(new THREE.PlaneGeometry(80, len + 60), std(0x8cc46a, 0.95));
      grass.rotation.x = -Math.PI / 2;
      grass.position.set(0, -0.01, len / 2 - 20);
      grass.receiveShadow = true;
      g.add(grass);
      const track = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.4, len + 10), std(0xe7c895, 0.95));
      track.rotation.x = -Math.PI / 2;
      track.position.set(0, 0, len / 2 - 8);
      track.receiveShadow = true;
      g.add(track);
      const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 });
      for (let i = 0; i <= lanes; i++) {
        const l = new THREE.Mesh(new THREE.PlaneGeometry(0.05, len + 10), lineMat);
        l.rotation.x = -Math.PI / 2;
        l.position.set(laneX(i) - LANE_W / 2, 0.01, len / 2 - 8);
        g.add(l);
      }
      // スタートライン
      const startLine = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.25), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      startLine.rotation.x = -Math.PI / 2;
      startLine.position.set(0, 0.012, 0.6);
      g.add(startLine);
      // 10mごとの旗
      for (let z = 10; z < finishZ; z += 10) {
        [-1, 1].forEach((s) => {
          const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 6), std(0xffffff));
          p.position.set(s * (width / 2 + 0.6), 0.6, z);
          g.add(p);
          const f = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), new THREE.MeshBasicMaterial({ color: z % 20 ? 0xe8772e : 0x2f8f83, side: THREE.DoubleSide }));
          f.position.set(s * (width / 2 + 0.6) + 0.25 * s, 1.05, z);
          f.rotation.y = Math.PI / 2;
          g.add(f);
        });
      }
      // 木
      for (let i = 0; i < 40; i++) {
        const tr = new THREE.Group();
        const side = i % 2 ? 1 : -1;
        tr.position.set(side * (width / 2 + 3 + Math.random() * 10), 0, -10 + (i / 40) * (len + 20));
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.2, 6), std(0x8b5a2b));
        trunk.position.y = 0.6;
        tr.add(trunk);
        const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9 + Math.random() * 0.5, 0), std(0x5d9c4a));
        leaf.position.y = 1.7;
        tr.add(leaf);
        g.add(tr);
      }

      const perLane = [];
      for (let lane = 0; lane < lanes; lane++) perLane.push({ mounds: {}, humans: {}, rocks: {} });

      segs.forEach((sg, si) => {
        if (sg.type === 'dig') {
          for (let lane = 0; lane < lanes; lane++) {
            const m = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0x7a4e2a, 0.98));
            m.position.set(laneX(lane), 0, sg.z0 + 0.95);
            m.scale.set(0.9, 1.1, 0.8);
            m.castShadow = true;
            g.add(m);
            perLane[lane].mounds[si] = m;
          }
          addSign(g, sg.z0 - 3, '穴掘り', width);
        }
        if (sg.type === 'climb') {
          const wall = new THREE.Mesh(new THREE.BoxGeometry(width + 0.4, sg.h, 0.6), std(0xc9b9a6, 0.9));
          wall.position.set(0, sg.h / 2, sg.z0 + 0.3);
          wall.castShadow = true;
          wall.receiveShadow = true;
          g.add(wall);
          const cap = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 0.1, 0.7), std(0x8f7f6c));
          cap.position.set(0, sg.h + 0.05, sg.z0 + 0.3);
          g.add(cap);
          addSign(g, sg.z0 - 3, '塀', width);
        }
        if (sg.type === 'human') {
          const shirts = [0x5b8def, 0xef6f6c, 0x6cc18f, 0xf2b84b, 0xa77bd8, 0x4cb7c5, 0xf28fb0, 0x8f9aa8];
          for (let lane = 0; lane < lanes; lane++) {
            const h = createHuman(shirts[lane % shirts.length]);
            h.position.set(laneX(lane) + 0.45, 0, sg.z0 + 1.0);
            h.rotation.y = Math.PI;
            g.add(h);
            perLane[lane].humans[si] = h;
          }
          addSign(g, sg.z0 - 3, '人間エリア', width);
        }
        if (sg.type === 'push') {
          for (let lane = 0; lane < lanes; lane++) {
            const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), std(0x8d8a86, 0.95));
            r.position.set(laneX(lane), 0.5, sg.z0 + 0.9);
            r.castShadow = true;
            g.add(r);
            perLane[lane].rocks[si] = r;
          }
          addSign(g, sg.z0 - 3, '岩おし', width);
        }
      });
      // ゴール
      const gate = new THREE.Group();
      [-1, 1].forEach((s) => {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.2, 10), std(0xffffff));
        p.position.set(s * (width / 2 + 0.3), 1.6, 0);
        gate.add(p);
      });
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.6, 0.8), new THREE.MeshBasicMaterial({ map: textTexture('GOAL', { w: 512, h: 96, size: 70 }), side: THREE.DoubleSide }));
      banner.position.y = 2.9;
      banner.rotation.y = Math.PI;
      gate.add(banner);
      gate.position.z = finishZ;
      g.add(gate);
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.3), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      gl.rotation.x = -Math.PI / 2;
      gl.position.set(0, 0.012, finishZ);
      g.add(gl);
      const ownerR = createHuman(0xf29e4c, 0x4a4a60);
      ownerR.position.set(laneX(3) + 0.7, 0, finishZ + 3);
      ownerR.rotation.y = Math.PI;
      g.add(ownerR);

      race = { g, perLane, ownerR };
      return race;
    }
    function addSign(g, z, text, width) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), new THREE.MeshBasicMaterial({ map: textTexture(text, { w: 384, h: 120, size: 64, bg: '#2f8f83' }), side: THREE.DoubleSide }));
      s.position.set(width / 2 + 1.4, 1.5, z);
      s.rotation.y = Math.PI + 0.5;
      g.add(s);
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.3, 6), std(0x8b5a2b));
      p.position.set(width / 2 + 1.4, 0.65, z);
      g.add(p);
    }
    function clearRace() {
      if (race) {
        scene.remove(race.g);
        race = null;
      }
    }

    function setMode(m) {
      mode = m;
      curPlace = null;
      walkRoot.visible = false;
      home.visible = m === 'home';
      if (m === 'home') {
        scene.fog.near = 12;
        scene.fog.far = 34;
        clearRace();
      } else {
        scene.background.setHex(0xbfe3f5);
        scene.fog.color.setHex(0xbfe3f5);
        scene.fog.near = 25;
        scene.fog.far = 90;
        hemi.intensity = 0.85;
        dir.intensity = 0.9;
        document.body.style.background = '#bfe3f5';
      }
    }

    // レース中のカメラ（自分の猫を斜め後ろから追う）
    const raceCam = new THREE.Vector3(3, 3, -5);
    const raceLook = new THREE.Vector3();
    function updateRaceCamera(dt, target, climbing) {
      const k = Math.min(1, dt * 4);
      const want = new THREE.Vector3(target.x + 2.4, 2.1 + target.y * 0.8, target.z - 4.6);
      if (camera.aspect < 0.8) want.set(target.x + 2.6, 2.6 + target.y * 0.8, target.z - 5.8);
      raceCam.lerp(want, k);
      raceLook.lerp(new THREE.Vector3(target.x - 0.3, 0.6 + target.y + (climbing ? 0.8 : 0), target.z + 3.5), k);
      camera.position.copy(raceCam);
      camera.lookAt(raceLook);
      dir.position.set(target.x + 4, 8, target.z + 4);
      dir.target.position.set(target.x, 0, target.z);
    }
    function snapRaceCamera(target) {
      raceCam.set(target.x + 2.4, 2.1, target.z - 4.6);
      raceLook.set(target.x, 0.6, target.z + 3.5);
    }

    return {
      scene, camera, renderer, home, props, showProps, setTime, setMode, updateHomeCamera,
      tickHome, isXmas: () => xmasOn(), get xmasDeco() { return xmas; },
      setTap: (f) => (onTap = f), hits, pick, toScreen, showPlace, updateWalk, buildRace, clearRace, laneX, updateRaceCamera, snapRaceCamera,
      get race() { return race; },
      resetHomeLight() { dir.position.set(4, 7, 5); dir.target.position.set(0, 0, 0); },
      render: () => renderer.render(scene, camera),
    };
  };
})();
