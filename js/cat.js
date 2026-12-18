// =====================================================================
// cat.js — 3Dの猫（Gemini版の三毛猫モデルを柄違い・ポーズ追加できるように整理）
// 使い方: const cat = NR.createCat('mike'); scene.add(cat.root);
//         毎フレーム cat.animate(t, dt, 'walk', { speed: 1.5 });
// =====================================================================
(function () {
  const NR = (window.NR = window.NR || {});
  const WHITE = '#faf6f0';

  // 柄の定義。legs は [付け根, 先] の色。a/b/base/w は colors のキー（w は白）。
  NR.PATTERNS = {
    hachi: {
      name: 'ハチワレ',
      colors: { base: WHITE, a: '#1f1c1b', b: '#1f1c1b' },
      legs: [['a', 'w'], ['a', 'w'], ['a', 'w'], ['a', 'w']],
      ears: ['a', 'a'],
      tail: ['a', 'a', 'a'],
      eye: 0x6a9a1f,
    },
    chatora: {
      name: '茶トラ',
      colors: { base: '#e3913f', a: '#b45f1c', b: '#f7e4c8' },
      legs: [['base', 'b'], ['base', 'b'], ['base', 'base'], ['base', 'base']],
      ears: ['base', 'base'],
      tail: ['base', 'a', 'base'],
      eye: 0xc79a1a,
    },
    mike: {
      name: '三毛',
      colors: { base: WHITE, a: '#d97724', b: '#262322' },
      legs: [['a', 'w'], ['w', 'w'], ['b', 'b'], ['a', 'w']],
      ears: ['a', 'b'],
      tail: ['b', 'a', 'w'],
      eye: 0x4d7c0f,
    },
    saba: {
      name: 'サバトラ',
      colors: { base: '#9c9a93', a: '#3b3a37', b: '#ecebe5' },
      legs: [['base', 'b'], ['base', 'b'], ['base', 'base'], ['base', 'base']],
      ears: ['base', 'base'],
      tail: ['a', 'base', 'a'],
      eye: 0x6b9a3a,
    },
  };
  NR.PATTERN_ORDER = ['hachi', 'chatora', 'mike', 'saba'];

  // 美容室で染めた毛の色。柄（もようの形）はそのままで、色だけを dye の色合いに変える。
  // 白いところは淡い色、濃いところは濃い色になる
  function hexToHsl(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    return (mx + mn) / 2;
  }
  function dyeColor(hex, hue) {
    const l = hexToHsl(hex);
    const c = new THREE.Color();
    c.setHSL(hue / 360, l > 0.9 ? 0.62 : 0.78, 0.26 + 0.58 * l);
    return '#' + c.getHexString();
  }
  function palette(P, dye) {
    const d = dye && NR.BAL && NR.BAL.DYES && NR.BAL.DYES[dye];
    if (!d) return { colors: P.colors, white: WHITE };
    const colors = {};
    for (const k in P.colors) colors[k] = dyeColor(P.colors[k], d.hue);
    return { colors, white: dyeColor(WHITE, d.hue) };
  }

  function canvas512() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    return [c, c.getContext('2d')];
  }
  function toTex(c) {
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }
  function blob(ctx, x, y, rx, ry, rot, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  function fur(ctx) {
    for (let i = 0; i < 2200; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(90,70,50,0.07)';
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 4);
    }
  }
  function stripes(ctx, color, top, bottom, count, width) {
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const x0 = (i + 0.5) * (512 / count) + (Math.random() - 0.5) * 10;
      ctx.beginPath();
      ctx.moveTo(x0 - width / 2, top);
      for (let y = top; y <= bottom; y += 16) ctx.lineTo(x0 - width / 2 + Math.sin(y / 30 + i) * 7, y);
      for (let y = bottom; y >= top; y -= 16) ctx.lineTo(x0 + width / 2 * (1 - (y - top) / (bottom - top) * 0.6) + Math.sin(y / 30 + i) * 7, y);
      ctx.closePath();
      ctx.fill();
    }
  }

  function bodyTexture(key, pal) {
    const [c, ctx] = canvas512();
    const col = pal.colors;
    const WH = pal.white;
    if (key === 'mike') {
      ctx.fillStyle = WH;
      ctx.fillRect(0, 0, 512, 512);
      [[140, 150, 95, 70, 0.3, col.a], [370, 260, 85, 65, -0.4, col.a], [240, 390, 75, 55, 0.2, col.a],
        [340, 120, 80, 60, -0.2, col.b], [130, 310, 78, 62, 0.5, col.b], [420, 380, 60, 48, -0.5, col.b]]
        .forEach((p) => blob(ctx, ...p));
    } else if (key === 'hachi') {
      ctx.fillStyle = WH;
      ctx.fillRect(0, 0, 512, 512);
      ctx.fillStyle = col.a;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(512, 0);
      for (let x = 512; x >= 0; x -= 16) ctx.lineTo(x, 300 + Math.sin(x / 40) * 18);
      ctx.closePath();
      ctx.fill();
      // 胸側（u=0.25付近）は白くする
      ctx.fillStyle = WH;
      ctx.beginPath();
      ctx.ellipse(128, 300, 70, 140, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = col.base;
      ctx.fillRect(0, 0, 512, 512);
      stripes(ctx, col.a, 20, 360, 14, 18);
      const g = ctx.createLinearGradient(0, 330, 0, 512);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, col.b);
      ctx.fillStyle = g;
      ctx.fillRect(0, 330, 512, 182);
    }
    fur(ctx);
    return toTex(c);
  }

  function headTexture(key, pal) {
    const [c, ctx] = canvas512();
    const col = pal.colors;
    const WH = pal.white;
    if (key === 'mike') {
      ctx.fillStyle = WH;
      ctx.fillRect(0, 0, 512, 512);
      blob(ctx, 175, 145, 115, 95, -0.35, col.a);
      blob(ctx, 340, 140, 110, 90, 0.35, col.b);
      blob(ctx, 45, 190, 65, 80, 0.2, col.b);
      blob(ctx, 470, 200, 65, 80, -0.2, col.a);
      ctx.fillStyle = WH;
      ctx.beginPath();
      ctx.moveTo(256, 175);
      ctx.quadraticCurveTo(220, 260, 175, 310);
      ctx.lineTo(337, 310);
      ctx.quadraticCurveTo(292, 260, 256, 175);
      ctx.fill();
    } else if (key === 'hachi') {
      ctx.fillStyle = WH;
      ctx.fillRect(0, 0, 512, 512);
      ctx.fillStyle = col.a;
      ctx.fillRect(0, 0, 512, 262);
      ctx.fillStyle = WH;
      ctx.beginPath();
      ctx.moveTo(256, 150);
      ctx.quadraticCurveTo(222, 220, 160, 270);
      ctx.lineTo(352, 270);
      ctx.quadraticCurveTo(290, 220, 256, 150);
      ctx.fill();
    } else {
      ctx.fillStyle = col.base;
      ctx.fillRect(0, 0, 512, 512);
      // おでこのMもよう
      ctx.strokeStyle = col.a;
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      [[226, 70, 214, 160], [256, 60, 256, 170], [286, 70, 298, 160], [196, 100, 180, 170], [316, 100, 332, 170]].forEach(([x1, y1, x2, y2]) => {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      });
      // ほっぺの線
      ctx.lineWidth = 9;
      [[120, 230, 60, 240], [120, 260, 70, 280], [392, 230, 452, 240], [392, 260, 442, 280]].forEach(([x1, y1, x2, y2]) => {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      });
      ctx.fillStyle = col.b;
      ctx.beginPath();
      ctx.ellipse(256, 330, 120, 80, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    fur(ctx);
    return toTex(c);
  }

  // ---------------------------------------------------------------------
  // モデル作成
  // ---------------------------------------------------------------------
  NR.createCat = function createCat(patternKey, opts = {}) {
    const P = NR.PATTERNS[patternKey] || NR.PATTERNS.mike;
    const shadows = opts.shadows !== false;
    const mats = {};
    const pal = palette(P, opts.dye);
    const mat = (key) => {
      const hex = key === 'w' ? pal.white : pal.colors[key];
      if (!mats[hex]) mats[hex] = new THREE.MeshStandardMaterial({ color: new THREE.Color(hex).convertSRGBToLinear(), roughness: 0.84 });
      return mats[hex];
    };
    const matWhite = mat('w');
    const matBody = new THREE.MeshStandardMaterial({ map: bodyTexture(patternKey in NR.PATTERNS ? patternKey : 'mike', pal), roughness: 0.84 });
    const matHead = new THREE.MeshStandardMaterial({ map: headTexture(patternKey in NR.PATTERNS ? patternKey : 'mike', pal), roughness: 0.82 });
    const matPink = new THREE.MeshStandardMaterial({ color: 0xf4a2a8, roughness: 0.65 });
    const matEye = new THREE.MeshStandardMaterial({ color: P.eye, roughness: 0.2, metalness: 0.1 });
    const matPupil = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const matShine = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const matWhisker = new THREE.MeshBasicMaterial({ color: 0xd6d3d1 });

    const mesh = (geo, m) => {
      const x = new THREE.Mesh(geo, m);
      x.castShadow = shadows;
      return x;
    };

    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    bodyGroup.position.set(0, 0.66, 0);
    root.add(bodyGroup);

    const torso = mesh(new THREE.SphereGeometry(0.36, 28, 20), matBody);
    torso.scale.set(0.86, 0.88, 1.48);
    bodyGroup.add(torso);

    const chest = mesh(new THREE.SphereGeometry(0.25, 20, 16), patternKey === 'chatora' || patternKey === 'saba' ? mat('b') : matWhite);
    chest.position.set(0, -0.04, 0.36);
    chest.scale.set(0.95, 1.05, 0.85);
    bodyGroup.add(chest);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.22, 0.48);
    bodyGroup.add(headGroup);

    const headMesh = mesh(new THREE.SphereGeometry(0.31, 28, 20), matHead);
    headMesh.rotation.y = -Math.PI / 2;
    headMesh.scale.set(1.06, 0.96, 1.02);
    headGroup.add(headMesh);

    const muzzleMat = patternKey === 'chatora' || patternKey === 'saba' ? mat('b') : matWhite;
    const muzzleGeo = new THREE.SphereGeometry(0.11, 16, 12);
    [0.065, -0.065].forEach((x) => {
      const ch = new THREE.Mesh(muzzleGeo, muzzleMat);
      ch.position.set(x, -0.06, 0.25);
      ch.scale.set(1.0, 0.85, 0.9);
      headGroup.add(ch);
    });

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.035, 3), matPink);
    nose.position.set(0, -0.02, 0.325);
    nose.rotation.x = Math.PI / 2;
    nose.rotation.z = Math.PI;
    headGroup.add(nose);

    function createEye(side) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.125, 0.04, 0.265);
      pivot.rotation.y = side * 0.24;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 12), matEye);
      ball.scale.set(1, 1.05, 0.65);
      pivot.add(ball);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), matPupil);
      pupil.scale.set(0.55, 1.15, 0.5);
      pupil.position.z = 0.024;
      pivot.add(pupil);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), matShine);
      shine.position.set(0.014, 0.018, 0.034);
      pivot.add(shine);
      headGroup.add(pivot);
      return pivot;
    }
    const eyeL = createEye(1);
    const eyeR = createEye(-1);

    function createEar(side, outerMat) {
      const g = new THREE.Group();
      g.position.set(side * 0.18, 0.22, -0.02);
      g.rotation.z = -side * 0.28;
      g.rotation.x = 0.14;
      g.rotation.y = side * 0.2;
      const outer = mesh(new THREE.ConeGeometry(0.11, 0.23, 14), outerMat);
      outer.position.y = 0.08;
      outer.scale.set(1, 1, 0.65);
      g.add(outer);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.16, 10), matPink);
      inner.position.set(0, 0.07, 0.028);
      inner.scale.set(1, 1, 0.4);
      g.add(inner);
      headGroup.add(g);
      return g;
    }
    const earL = createEar(1, mat(P.ears[0]));
    const earR = createEar(-1, mat(P.ears[1]));

    [1, -1].forEach((side) => {
      [-0.15, 0, 0.15].forEach((ang, idx) => {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.001, 0.22, 5), matWhisker);
        w.position.set(side * 0.16, -0.045 - idx * 0.012, 0.26);
        w.rotation.z = Math.PI / 2 - side * (0.12 + ang);
        w.rotation.y = -side * 0.25;
        headGroup.add(w);
      });
    });

    const upperMeshes = [];
    function createLeg(isFront, side, upperMat, lowerMat) {
      const hip = new THREE.Group();
      hip.position.set(side * (isFront ? 0.165 : 0.18), isFront ? -0.14 : -0.11, isFront ? 0.3 : -0.31);
      bodyGroup.add(hip);
      const hipSphere = mesh(new THREE.SphereGeometry(0.082, 14, 12), upperMat);
      hipSphere.scale.set(0.95, 1.05, 1.05);
      hip.add(hipSphere);
      const upperLen = isFront ? 0.24 : 0.26;
      const upper = mesh(new THREE.CylinderGeometry(0.076, 0.062, upperLen, 14), upperMat);
      upper.position.y = -upperLen / 2;
      hip.add(upper);
      upperMeshes.push({ hipSphere, upper, isFront });
      const knee = new THREE.Group();
      knee.position.set(0, -upperLen, 0);
      hip.add(knee);
      knee.add(new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), lowerMat));
      const lowerLen = isFront ? 0.23 : 0.24;
      const lower = mesh(new THREE.CylinderGeometry(0.058, 0.048, lowerLen, 14), lowerMat);
      lower.position.y = -lowerLen / 2;
      knee.add(lower);
      const paw = mesh(new THREE.SphereGeometry(0.062, 14, 10), lowerMat);
      paw.scale.set(1.0, 0.65, 1.32);
      paw.position.set(0, -lowerLen, 0.03);
      knee.add(paw);
      // リストバンド（アイテム）
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.02, 8, 18), new THREE.MeshStandardMaterial({ color: 0xe53935, roughness: 0.6 }));
      band.rotation.x = Math.PI / 2;
      band.position.y = -lowerLen * 0.62;
      band.visible = false;
      knee.add(band);
      return { hip, knee, band };
    }
    const L = P.legs;
    const legFL = createLeg(true, 1, mat(L[0][0]), mat(L[0][1]));
    const legFR = createLeg(true, -1, mat(L[1][0]), mat(L[1][1]));
    const legBL = createLeg(false, 1, mat(L[2][0]), mat(L[2][1]));
    const legBR = createLeg(false, -1, mat(L[3][0]), mat(L[3][1]));

    const tailBase = new THREE.Group();
    tailBase.position.set(0, 0.14, -0.46);
    bodyGroup.add(tailBase);
    function tailSeg(m, rt, rb, len) {
      const g = new THREE.Group();
      const s = mesh(new THREE.CylinderGeometry(rt, rb, len, 12), m);
      s.position.y = len / 2;
      g.add(s);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(rt, 10, 8), m);
      cap.position.y = len;
      g.add(cap);
      return g;
    }
    const tail1 = tailSeg(mat(P.tail[0]), 0.048, 0.055, 0.24);
    tailBase.add(tail1);
    const tail2 = tailSeg(mat(P.tail[1]), 0.042, 0.048, 0.23);
    tail2.position.y = 0.23;
    tail1.add(tail2);
    const tail3 = tailSeg(mat(P.tail[2]), 0.034, 0.042, 0.2);
    tail3.position.y = 0.22;
    tail2.add(tail3);

    // ---- 身につける服・アクセサリー（頭・首・体） ----
    const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...extra });
    const wearMeshes = {};
    // 頭: おしゃれリボン
    {
      const g = new THREE.Group();
      const m = std(0xff6fa8);
      [1, -1].forEach((sd) => {
        const wing = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.13, 10), m);
        wing.rotation.z = (sd * Math.PI) / 2;
        wing.position.x = sd * 0.07;
        g.add(wing);
      });
      g.add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), m));
      g.position.set(-0.13, 0.25, 0.05);
      g.rotation.set(0.2, 0, 0.4);
      wearMeshes.ribbon = g;
      headGroup.add(g);
    }
    // 頭: ぽんぽんニット帽（耳のあいだにちょこんと乗る）
    {
      const g = new THREE.Group();
      const knitTex = (() => {
        const c = document.createElement('canvas');
        c.width = 64; c.height = 64;
        const x = c.getContext('2d');
        x.fillStyle = '#5b8fd9'; x.fillRect(0, 0, 64, 64);
        x.fillStyle = '#f4f1ea';
        for (let y = 0; y < 64; y += 16) x.fillRect(0, y, 64, 6);
        const t = new THREE.CanvasTexture(c);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(3, 1);
        return t;
      })();
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), std(0xffffff, { map: knitTex }));
      cap.scale.set(1, 0.9, 1);
      g.add(cap);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.148, 0.028, 8, 20), std(0xf4f1ea));
      rim.rotation.x = Math.PI / 2;
      g.add(rim);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), std(0xf4f1ea, { roughness: 0.9 }));
      pom.position.y = 0.15;
      g.add(pom);
      g.position.set(0, 0.25, -0.02);
      g.rotation.x = -0.15;
      wearMeshes.knit = g;
      headGroup.add(g);
    }
    // 頭: 小さな王冠
    {
      const g = new THREE.Group();
      const gold = std(0xf2c335, { metalness: 0.6, roughness: 0.3 });
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.07, 18, 1, true), gold);
      band.material.side = THREE.DoubleSide;
      g.add(band);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.07, 6), gold);
        sp.position.set(Math.sin(a) * 0.075, 0.065, Math.cos(a) * 0.075);
        g.add(sp);
        const gem = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), std(i % 2 ? 0x3aa0ff : 0xff4f6d, { roughness: 0.2 }));
        gem.position.set(Math.sin(a) * 0.08, 0, Math.cos(a) * 0.08);
        g.add(gem);
      }
      g.position.set(0, 0.31, -0.02);
      g.rotation.x = -0.12;
      wearMeshes.crown = g;
      headGroup.add(g);
    }
    // 首まわり（頭の下に付ける）
    const neckRing = (tube, color) => {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.2, tube, 8, 28), std(color));
      r.rotation.x = Math.PI / 2 + 0.35;
      r.position.set(0, -0.26, -0.04);
      return r;
    };
    // 首: 鈴の首輪
    {
      const g = new THREE.Group();
      g.add(neckRing(0.025, 0xd94040));
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), std(0xf2c335, { metalness: 0.7, roughness: 0.25 }));
      bell.position.set(0, -0.37, 0.16);
      g.add(bell);
      wearMeshes.bell = g;
      headGroup.add(g);
    }
    // 首: ちょうネクタイ
    {
      const g = new THREE.Group();
      g.add(neckRing(0.018, 0x2b2b3a));
      const m = std(0x2f5fd0);
      [1, -1].forEach((sd) => {
        const w = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.12, 4), m);
        w.rotation.z = (sd * Math.PI) / 2;
        w.position.x = sd * 0.055;
        w.scale.set(1, 1, 0.5);
        const holder = new THREE.Group();
        holder.add(w);
        holder.position.set(0, -0.34, 0.17);
        g.add(holder);
      });
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), m);
      knot.position.set(0, -0.34, 0.18);
      g.add(knot);
      wearMeshes.bowtie = g;
      headGroup.add(g);
    }
    // 首: パールの首飾り
    {
      const g = new THREE.Group();
      const pearlMat = std(0xfbf7ee, { roughness: 0.15, metalness: 0.1 });
      const pg = new THREE.SphereGeometry(0.026, 10, 8);
      const ring = new THREE.Group();
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2;
        const p = new THREE.Mesh(pg, pearlMat);
        p.position.set(Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2);
        ring.add(p);
      }
      ring.rotation.x = 0.35;
      ring.position.set(0, -0.26, -0.04);
      g.add(ring);
      wearMeshes.pearl = g;
      headGroup.add(g);
    }
    // 体の服は胴体の子にして、ムキムキになったときも一緒にふくらむようにする
    const bodyWear = (thetaStart, thetaLen, scale, material) => {
      const geo = new THREE.SphereGeometry(0.36, 28, 16, 0, Math.PI * 2, thetaStart, thetaLen);
      geo.rotateX(Math.PI / 2); // 前後方向の筒にする
      const m = new THREE.Mesh(geo, material);
      m.scale.setScalar(scale);
      m.castShadow = shadows;
      return m;
    };
    const stripeTex = (a, b, n) => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      const x = c.getContext('2d');
      x.fillStyle = a; x.fillRect(0, 0, 64, 64);
      x.fillStyle = b;
      for (let i = 0; i < n; i++) x.fillRect(0, (i * 64) / n, 64, 32 / n);
      return new THREE.CanvasTexture(c);
    };
    // 体: しましまシャツ
    {
      const m = bodyWear(Math.PI * 0.3, Math.PI * 0.42, 1.04, std(0xffffff, { map: stripeTex('#f4f1ea', '#e0533d', 6), side: THREE.DoubleSide }));
      wearMeshes.tshirt = m;
      torso.add(m);
    }
    // 体: ふわふわセーター
    {
      const m = bodyWear(Math.PI * 0.22, Math.PI * 0.52, 1.07, std(0xffffff, { map: stripeTex('#9ed39a', '#7fbf7a', 10), roughness: 0.95, side: THREE.DoubleSide }));
      wearMeshes.sweater = m;
      torso.add(m);
    }
    // 体: きらきらケープ（背中にかける）
    {
      const g = new THREE.Group();
      const geo = new THREE.SphereGeometry(0.36, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.4);
      const cape = new THREE.Mesh(geo, std(0x8a3fc7, { roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide }));
      cape.scale.setScalar(1.06);
      cape.castShadow = shadows;
      g.add(cape);
      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.36 * Math.sin(Math.PI * 0.4) * 1.06, 0.012, 6, 40), std(0xf2c335, { metalness: 0.6, roughness: 0.3 }));
      trim.rotation.x = Math.PI / 2;
      trim.position.y = 0.36 * Math.cos(Math.PI * 0.4) * 1.06;
      g.add(trim);
      wearMeshes.cape = g;
      torso.add(g);
    }
    // 体: アイドル衣装（バイトのごほうび。お店では売っていない。とびきり派手）
    let idolSpark = null;
    {
      const g = new THREE.Group();
      // ラメ入りのピンクのドレス
      const sparkleTex = (() => {
        const c = document.createElement('canvas');
        c.width = 128; c.height = 128;
        const x = c.getContext('2d');
        const grd = x.createLinearGradient(0, 0, 0, 128);
        grd.addColorStop(0, '#ff5fa8'); grd.addColorStop(0.5, '#ff86c1'); grd.addColorStop(1, '#e83e8c');
        x.fillStyle = grd; x.fillRect(0, 0, 128, 128);
        let seed = 7;
        const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
        for (let i = 0; i < 140; i++) {
          x.fillStyle = ['#ffffff', '#ffe27a', '#ffd1ea'][i % 3];
          x.beginPath(); x.arc(rnd() * 128, rnd() * 128, 0.8 + rnd() * 1.8, 0, Math.PI * 2); x.fill();
        }
        return new THREE.CanvasTexture(c);
      })();
      const dress = bodyWear(Math.PI * 0.16, Math.PI * 0.66, 1.08, std(0xffffff, { map: sparkleTex, roughness: 0.25, metalness: 0.35, emissive: 0x5a0f35, emissiveIntensity: 0.35, side: THREE.DoubleSide }));
      g.add(dress);
      // 金のふち（首元）
      const gold = std(0xf6c945, { metalness: 0.75, roughness: 0.25, emissive: 0x4a3300, emissiveIntensity: 0.4 });
      const edge = (theta, r, tube, material) => {
        const tr = new THREE.Mesh(new THREE.TorusGeometry(0.36 * Math.sin(theta) * r, tube, 8, 48), material);
        tr.position.z = 0.36 * Math.cos(theta) * r;
        return tr;
      };
      g.add(edge(Math.PI * 0.16, 1.09, 0.014, gold));
      // おしりのフリル（ピンクと白の重ね）
      const frillMat = (c) => std(c, { roughness: 0.6, side: THREE.DoubleSide });
      [[0.82, 1.12, 0xff6fb5], [0.85, 1.17, 0xffffff], [0.88, 1.2, 0xff9fd0]].forEach(([th, r, c], i) => {
        const ring = new THREE.Group();
        const n = 18;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + i * 0.17;
          const f = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.09, 6, 1, true), frillMat(c));
          const rad = 0.36 * Math.sin(Math.PI * th) * r;
          f.position.set(Math.cos(a) * rad, Math.sin(a) * rad, 0);
          f.rotation.x = -Math.PI / 2; // 後ろ向きにひらひら
          ring.add(f);
        }
        ring.position.z = 0.36 * Math.cos(Math.PI * th) * r;
        g.add(ring);
      });
      g.add(edge(Math.PI * 0.8, 1.1, 0.016, gold));
      // 星のかざり（背中と両わき）。胴体ののびを打ち消して形をくずさない
      const starShape = (() => {
        const sh = new THREE.Shape();
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
          const rr = k % 2 ? 0.035 : 0.08;
          if (k) sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        return sh;
      })();
      const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.015, bevelEnabled: false });
      const starAt = (pos, rotY, rotX, s) => {
        const holder = new THREE.Group(); // 胴体ののびを打ち消す入れもの
        holder.position.set(...pos);
        holder.scale.set(1 / 0.86, 1 / 0.88, 1 / 1.48);
        const st = new THREE.Mesh(starGeo, gold);
        st.rotation.set(rotX, rotY, 0);
        st.scale.setScalar(s);
        holder.add(st);
        g.add(holder);
      };
      starAt([0.4, 0.05, 0.02], Math.PI / 2, 0, 1);
      starAt([-0.4, 0.05, 0.02], -Math.PI / 2, 0, 1);
      starAt([0, 0.41, -0.05], 0, -Math.PI / 2, 1.3);
      // 背中の大きなリボン
      const bowMat = std(0xff3f93, { roughness: 0.35, metalness: 0.2 });
      const bow = new THREE.Group();
      [-1, 1].forEach((sd) => {
        const w = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.15, 12), bowMat);
        w.rotation.z = sd * Math.PI / 2;
        w.position.x = sd * 0.075;
        bow.add(w);
      });
      bow.add(new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), gold));
      bow.position.set(0, 0.35, -0.22);
      bow.scale.set(1 / 0.86, 1 / 0.88, 1 / 1.48);
      g.add(bow);
      // まわりできらきら光るつぶ
      idolSpark = new THREE.Group();
      const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfff3a0 });
      const sg = new THREE.OctahedronGeometry(0.022, 0);
      for (let k = 0; k < 9; k++) {
        const sp = new THREE.Mesh(sg, sparkMat);
        const a = (k / 9) * Math.PI * 2;
        sp.position.set(Math.cos(a) * 0.5, 0.12 + Math.sin(a * 3) * 0.1, Math.sin(a) * 0.78);
        sp.userData.ph = a;
        idolSpark.add(sp);
      }
      idolSpark.scale.set(1 / 0.86, 1 / 0.88, 1 / 1.48);
      g.add(idolSpark);
      g.traverse((o) => { if (o.isMesh && o !== dress) o.castShadow = false; });
      wearMeshes.idol = g;
      torso.add(g);
    }
    Object.values(wearMeshes).forEach((m) => (m.visible = false));

    const cat = {
      root, bodyGroup, headGroup, torso, chest, eyeL, eyeR, earL, earR,
      legs: { legFL, legFR, legBL, legBR }, tailBase, tail1, tail2, tail3,
      blinkTimer: 2.5, isBlinking: false, petTimer: 0,
      reaction: null, // なでられたときの反応 { type, t, dur }
      build: 0,
    };

    // 強さに合わせてムキムキにする（0〜30）
    cat.setBuild = function (power) {
      // 強さ40（STAT_MAX）でいちばんの体つき。それより強いと、ゆっくりさらにたくましくなる（最大で1.5倍ぶん）
      const ref = (NR.BAL && NR.BAL.STAT_MAX) || 40;
      const raw = Math.max(0, power / ref);
      const k = raw <= 1 ? raw : 1 + 0.5 * (1 - Math.exp(-(raw - 1)));
      cat.build = k;
      torso.scale.x = 0.86 * (1 + k * 0.22);
      chest.scale.x = 0.95 * (1 + k * 0.35);
      chest.scale.y = 1.05 * (1 + k * 0.15);
      upperMeshes.forEach(({ hipSphere, upper, isFront }) => {
        const m = 1 + k * (isFront ? 0.55 : 0.35);
        upper.scale.x = upper.scale.z = m;
        hipSphere.scale.x = 0.95 * m;
        hipSphere.scale.z = 1.05 * m;
      });
    };
    // gear: 持っている道具（リストバンドだけ見た目あり）、wear: 身につけている服 { head, neck, body }
    cat.setGear = function (gear = {}, wear = {}) {
      legFL.band.visible = legFR.band.visible = !!gear.wristband;
      const on = new Set(Object.values(wear || {}).filter(Boolean));
      for (const id in wearMeshes) wearMeshes[id].visible = on.has(id);
    };

    // なでられた反応を始める（type: head chin ears back belly bellyOk tail paw tired）
    cat.react = function (type, dur = 1.6) {
      cat.reaction = { type, t: dur, dur };
      cat.petTimer = 0;
    };
    // タップした場所が猫のどこか（head chin ears back belly tail paw）
    cat.zoneOf = function (hit) {
      if (!hit) return null;
      const has = (grp) => { for (let o = hit.object; o; o = o.parent) if (o === grp) return true; return false; };
      if (has(earL) || has(earR)) return 'ears';
      if (has(headGroup)) {
        const p = headGroup.worldToLocal(hit.point.clone());
        return p.y < -0.06 && p.z > 0.08 ? 'chin' : 'head';
      }
      if (has(tail3)) return 'tailTip';
      if (has(tailBase)) return 'tail';
      for (const k in cat.legs) if (has(cat.legs[k].hip)) return 'paw';
      if (has(chest)) {
        const p = chest.worldToLocal(hit.point.clone());
        return p.y > -0.02 ? 'chin' : 'belly';
      }
      if (has(torso)) {
        const p = torso.worldToLocal(hit.point.clone());
        return p.y < -0.12 ? 'belly' : 'back';
      }
      return 'back';
    };

    cat.animate = function (t, dt, pose, o = {}) {
      animateCat(cat, t, dt, pose, o);
      // アイドル衣装のきらきら
      if (idolSpark && wearMeshes.idol.visible) {
        idolSpark.rotation.y = t * 0.9;
        idolSpark.children.forEach((sp) => {
          const k = 0.6 + 0.6 * Math.abs(Math.sin(t * 3 + sp.userData.ph * 2));
          sp.scale.setScalar(k);
          sp.rotation.y = t * 2;
        });
      }
    };
    return cat;
  };

  const lerp = (a, b, t) => a + (b - a) * t;

  // ---------------------------------------------------------------------
  // ポーズ（Gemini版の動きを元に、レース用・育成用を追加）
  // pose: stand walk run sit sleep sick eat bow play fight clean climb dig push carried cheer shop
  // ---------------------------------------------------------------------
  function animateCat(cat, t, dt, pose, o) {
    const blend = Math.min(1, dt * (o.snappy ? 12 : 6.5));
    const fastBlend = Math.min(1, dt * 11);
    let bodyY = 0.66, bodyZ = 0, bodyRotX = 0, bodyRotY = 0, bodyRotZ = 0, bodyScaleY = 1.0;
    let headY = 0.22, headZ = 0.48, headRotX = 0, headRotY = 0, headRotZ = 0;
    let flHipX = 0, flKneeX = 0, frHipX = 0, frKneeX = 0, blHipX = 0, blKneeX = 0, brHipX = 0, brKneeX = 0;
    let flHipZ = 0, frHipZ = 0, blHipZ = 0, brHipZ = 0;
    let tailBaseX = -0.55, tailBaseZ = 0, tail1X = 0.3, tail2X = 0.3, tail3X = 0.2, tail1Z = 0, tail2Z = 0, tail3Z = 0;
    let eyesClosed = false;
    let earBack = 0;

    // 2本足で立つ（強さが高い・レースの応援など）
    const bipedal = (breathe, armL, armR) => {
      bodyY = 0.8 + breathe * 0.012;
      bodyRotX = -1.16;
      headY = 0.24;
      headZ = 0.45;
      headRotX = 1.05;
      blHipX = 1.16;
      brHipX = 1.16;
      flHipX = armL[0];
      flKneeX = armL[1];
      frHipX = armR[0];
      frKneeX = armR[1];
      tailBaseX = 0.45;
    };

    if (pose === 'stand' || pose === 'shop') {
      const breathe = Math.sin(t * 2.2);
      if (o.bipedal) {
        bipedal(breathe, [0.72 + Math.sin(t * 3) * 0.07, -1.18], [0.72 - Math.sin(t * 3) * 0.07, -1.18]);
        headRotY = Math.sin(t * 0.6) * 0.12;
        tailBaseZ = Math.sin(t * 2.6) * 0.22;
      } else {
        bodyY = 0.66 + breathe * 0.008;
        bodyScaleY = 1 + breathe * 0.012;
        headRotX = Math.sin(t * 1.1) * 0.04;
        headRotY = Math.sin(t * 0.6) * 0.1;
        tailBaseZ = Math.sin(t * 2.2) * 0.2;
        tail1Z = Math.sin(t * 2.2 - 0.6) * 0.15;
        tail2Z = Math.sin(t * 2.2 - 1.2) * 0.18;
        tail3Z = Math.sin(t * 2.2 - 1.8) * 0.2;
      }
      if (pose === 'shop') {
        headRotZ = 0.35 + Math.sin(t * 2) * 0.05; // 首をかしげる
        tailBaseX = 0.2;
      }
    } else if (pose === 'walk' || pose === 'run') {
      const run = pose === 'run';
      const sp = o.speed || 1;
      const phase = t * (run ? 9 : 5.5) * sp;
      const sA = Math.sin(phase), cA = Math.cos(phase);
      const sB = Math.sin(phase + Math.PI), cB = Math.cos(phase + Math.PI);
      const amp = run ? 0.75 : 0.48;
      bodyY = (run ? 0.6 : 0.65) + Math.abs(Math.sin(phase)) * (run ? 0.06 : 0.028);
      bodyRotZ = Math.sin(phase) * 0.035;
      bodyRotX = run ? 0.06 + Math.cos(phase * 2) * 0.06 : Math.cos(phase * 2) * 0.02;
      headRotX = (run ? -0.05 : 0.08) + Math.sin(phase * 2) * 0.03;
      headRotY = Math.sin(phase) * 0.04;
      if (run) {
        // ギャロップ: 前足・後ろ足をそろえて動かす
        flHipX = sA * amp; frHipX = Math.sin(phase + 0.4) * amp;
        blHipX = -sA * amp * 0.9; brHipX = -Math.sin(phase + 0.4) * amp * 0.9;
        flKneeX = Math.max(0, -cA) * 0.9; frKneeX = Math.max(0, -Math.cos(phase + 0.4)) * 0.9;
        blKneeX = Math.max(0, cA) * 0.8; brKneeX = Math.max(0, Math.cos(phase + 0.4)) * 0.8;
        earBack = 0.25;
      } else {
        flHipX = sA * amp; flKneeX = Math.max(0, -cA) * 0.65;
        brHipX = sA * 0.45; brKneeX = Math.max(0, cA) * 0.55;
        frHipX = sB * amp; frKneeX = Math.max(0, -cB) * 0.65;
        blHipX = sB * 0.45; blKneeX = Math.max(0, cB) * 0.55;
      }
      tailBaseX = run ? -1.1 : -0.85;
      tailBaseZ = Math.sin(phase) * 0.18;
      tail1X = 0.25; tail2X = 0.2; tail3X = 0.15;
      tail2Z = Math.sin(phase - 0.8) * 0.2;
      tail3Z = Math.sin(phase - 1.4) * 0.22;
    } else if (pose === 'sit' || pose === 'clean') {
      bodyY = 0.48 + Math.sin(t * 2.0) * 0.006;
      bodyRotX = -0.62;
      headY = 0.25; headZ = 0.44;
      headRotX = 0.55 + Math.sin(t * 1.2) * 0.04;
      headRotY = Math.sin(t * 0.7) * 0.12;
      headRotZ = Math.sin(t * 0.5) * 0.06;
      flHipX = 0.62; flKneeX = -0.05; frHipX = 0.62; frKneeX = -0.05;
      blHipX = -0.55; blKneeX = 1.65; blHipZ = 0.18;
      brHipX = -0.55; brKneeX = 1.65; brHipZ = -0.18;
      tailBaseX = -0.35; tailBaseZ = 0.55 + Math.sin(t * 1.8) * 0.12;
      tail1X = 0.6; tail2X = 0.45; tail3X = 0.3; tail1Z = 0.35;
      tail2Z = 0.35 + Math.sin(t * 1.8 - 0.7) * 0.16;
      tail3Z = 0.25 + Math.sin(t * 1.8 - 1.3) * 0.2;
      if (pose === 'clean') {
        // 毛づくろい: 前足をなめて顔をこする
        const g = Math.sin(t * 7);
        flHipX = 1.6 + g * 0.15; flKneeX = -1.9;
        headRotX = 0.9 + g * 0.12;
        headRotY = 0.35;
        eyesClosed = true;
      }
    } else if (pose === 'sleep' || pose === 'sick') {
      const breathe = Math.sin(t * (pose === 'sick' ? 2.4 : 1.4));
      bodyY = 0.26 + breathe * 0.008;
      bodyScaleY = 0.92 + breathe * 0.025;
      bodyRotX = 0.06; bodyRotZ = 0.08;
      headY = 0.07; headZ = 0.46;
      headRotX = 0.28 + breathe * 0.02; headRotY = 0.36; headRotZ = -0.22;
      flHipX = 1.25; flKneeX = -1.6; flHipZ = -0.1;
      frHipX = 1.25; frKneeX = -1.6; frHipZ = 0.1;
      blHipX = -1.15; blKneeX = 1.75; blHipZ = 0.15;
      brHipX = -1.15; brKneeX = 1.75; brHipZ = -0.15;
      tailBaseX = -1.25; tailBaseZ = 0.75;
      tail1X = 0.45; tail2X = 0.4; tail3X = 0.35; tail1Z = 0.45; tail2Z = 0.45;
      tail3Z = 0.3 + Math.sin(t * 1.2) * 0.06;
      eyesClosed = true;
      earBack = pose === 'sick' ? 0.6 : 0.35;
    } else if (pose === 'eat') {
      const chew = Math.sin(t * 14);
      bodyY = 0.6; bodyZ = 0.14; bodyRotX = 0.28;
      headY = 0.08; headZ = 0.48; headRotX = 0.55 + chew * 0.12;
      flHipX = -0.22; frHipX = -0.22; blHipX = -0.28; brHipX = -0.28;
      tailBaseX = -0.4; tailBaseZ = Math.sin(t * 4) * 0.25;
    } else if (pose === 'bow') {
      // 猫カフェのおじぎ（いらっしゃいませ）
      const curve = Math.max(0, Math.sin(t * 2.2));
      bipedal(0, [1.55, 0], [1.55, 0]);
      bodyY = 0.8 - curve * 0.04;
      bodyRotX = -1.16 + curve * 0.72;
      headRotX = 1.05 + curve * 0.45;
      blHipX = -bodyRotX; brHipX = -bodyRotX;
      flHipZ = -0.08; frHipZ = 0.08;
    } else if (pose === 'play' || pose === 'dig') {
      const p = t * (pose === 'dig' ? 13 : 6.5);
      bodyY = pose === 'dig' ? 0.5 : 0.64 + Math.abs(Math.sin(p)) * 0.06;
      bodyZ = 0.08;
      bodyRotX = pose === 'dig' ? 0.45 : 0.16;
      bodyRotY = pose === 'dig' ? 0 : Math.sin(p * 0.5) * 0.22;
      headRotX = pose === 'dig' ? 0.5 : 0.22;
      headRotY = pose === 'dig' ? 0 : Math.sin(p * 0.5) * 0.35;
      flHipX = -0.85 + Math.sin(p * 1.8) * 0.6; flKneeX = -0.35;
      frHipX = pose === 'dig' ? -0.85 + Math.sin(p * 1.8 + Math.PI) * 0.6 : 0.15;
      frKneeX = pose === 'dig' ? -0.35 : 0;
      blHipX = -0.25; brHipX = -0.25;
      tailBaseX = pose === 'dig' ? 0.2 : -0.35;
      tailBaseZ = Math.sin(p) * 0.35;
    } else if (pose === 'fight') {
      // 2本足でシャドーボクシング
      const p = t * 9;
      const jab = (ph) => Math.max(0, Math.sin(ph));
      bipedal(Math.sin(t * 6), [0.9 - jab(p) * 0.9, -1.4 + jab(p) * 1.3], [0.9 - jab(p + Math.PI) * 0.9, -1.4 + jab(p + Math.PI) * 1.3]);
      bodyY = 0.8 + Math.abs(Math.sin(t * 6)) * 0.03;
      bodyRotY = Math.sin(p) * 0.2;
      headRotX = 1.0;
      earBack = 0.3;
    } else if (pose === 'climb') {
      const p = t * 8 * (o.speed || 1);
      bodyY = 0.62;
      bodyRotX = -1.35;
      headY = 0.24; headZ = 0.45;
      headRotX = 1.15;
      flHipX = 2.3 + Math.sin(p) * 0.45; flKneeX = -0.4;
      frHipX = 2.3 + Math.sin(p + Math.PI) * 0.45; frKneeX = -0.4;
      blHipX = 1.0 + Math.sin(p + Math.PI) * 0.4; blKneeX = 0.4;
      brHipX = 1.0 + Math.sin(p) * 0.4; brKneeX = 0.4;
      tailBaseX = 0.6;
      tailBaseZ = Math.sin(p * 0.5) * 0.3;
    } else if (pose === 'push') {
      const p = t * 6;
      bodyY = 0.56; bodyRotX = 0.22; bodyZ = 0.05;
      headRotX = 0.35; headY = 0.18;
      flHipX = -1.2; flKneeX = 0.2; frHipX = -1.2; frKneeX = 0.2;
      blHipX = 0.6 + Math.sin(p) * 0.35; blKneeX = 0.2;
      brHipX = 0.6 + Math.sin(p + Math.PI) * 0.35; brKneeX = 0.2;
      tailBaseX = -0.2;
      earBack = 0.4;
    } else if (pose === 'carried') {
      // 人間に抱っこされている（足ぶらーん）
      bodyY = 0.66; bodyRotX = -0.25;
      headRotX = -0.15; headRotZ = Math.sin(t * 2) * 0.1;
      flHipX = 0.25 + Math.sin(t * 3) * 0.1; frHipX = 0.25 - Math.sin(t * 3) * 0.1;
      blHipX = 0.35; brHipX = 0.35;
      tailBaseX = 0.9; tailBaseZ = Math.sin(t * 3) * 0.3;
      eyesClosed = true;
    } else if (pose === 'cheer') {
      const w = Math.sin(t * 8);
      bipedal(Math.sin(t * 4), [2.6 + w * 0.3, -0.3], [2.6 - w * 0.3, -0.3]);
      bodyY = 0.82 + Math.abs(Math.sin(t * 4)) * 0.12;
      tailBaseZ = Math.sin(t * 5) * 0.3;
    }

    // なでられた反応
    if (cat.petTimer > 0) {
      cat.petTimer = Math.max(0, cat.petTimer - dt);
      headRotZ += 0.15 + Math.sin(t * 12) * 0.06;
      headRotX -= 0.1;
      eyesClosed = true;
    }
    let tailPuff = 1;
    const R = cat.reaction;
    if (R) {
      R.t -= dt;
      const k = Math.min(1, (R.dur - R.t) / 0.2, R.t / 0.3); // 出だしと終わりをなめらかに
      const w = Math.max(0, k);
      if (R.type === 'head') {
        // 頭: 目を細めてゴロゴロ、頭をすりよせる
        headRotZ += (0.22 + Math.sin(t * 10) * 0.08) * w;
        headRotX -= 0.12 * w;
        tailBaseX = lerp(tailBaseX, 0.5, w); tailBaseZ = Math.sin(t * 1.5) * 0.15;
        eyesClosed = true;
      } else if (R.type === 'chin' || R.type === 'bellyOk') {
        // あごの下・胸: 顔を上げてうっとり
        headRotX -= 0.45 * w;
        headRotZ += Math.sin(t * 3) * 0.06 * w;
        bodyY -= 0.03 * w;
        tailBaseX = lerp(tailBaseX, 0.4, w); tailBaseZ = Math.sin(t * 1.2) * 0.2;
        eyesClosed = true;
        if (R.type === 'bellyOk') { bodyRotZ += 0.35 * w; headRotZ -= 0.3 * w; }
      } else if (R.type === 'ears') {
        // 耳: ぴくぴくっと動かして頭をぷるぷる
        earBack = (0.35 + Math.sin(t * 28) * 0.3) * w;
        headRotY += Math.sin(t * 22) * 0.18 * w;
      } else if (R.type === 'back') {
        // 背中: 伸びをしてしっぽをピンと立てる
        bodyY += 0.05 * w; bodyScaleY += 0.07 * w;
        bodyRotX -= 0.08 * w;
        tailBaseX = lerp(tailBaseX, 0.85, w); tail1X = lerp(tail1X, 0.05, w); tail2X = lerp(tail2X, 0.05, w); tail3X = lerp(tail3X, 0.35, w);
        headRotX += 0.1 * w;
        eyesClosed = Math.sin(t * 2) > -0.3;
      } else if (R.type === 'belly') {
        // お腹: いやがってねこパンチ
        earBack = 0.9 * w;
        headRotY += 0.45 * w; headRotX += 0.15 * w;
        flHipX = lerp(flHipX, -1.1 + Math.sin(t * 18) * 0.45, w); flKneeX = lerp(flKneeX, 0.3, w);
        bodyZ -= 0.06 * w;
        tailBaseZ = Math.sin(t * 9) * 0.5 * w;
      } else if (R.type === 'tail') {
        // しっぽ: 毛を逆立ててフーッ
        earBack = 1.0 * w;
        bodyY += 0.07 * w; bodyScaleY += 0.08 * w;
        headRotY += 0.9 * w; headRotX += 0.1 * w;
        tailBaseX = lerp(tailBaseX, 0.95, w); tail1X = lerp(tail1X, 0, w); tail2X = lerp(tail2X, 0, w); tail3X = lerp(tail3X, 0.1, w);
        tailPuff = 1 + 0.8 * w;
      } else if (R.type === 'paw') {
        // 足: 前足をひょいっと上げて首をかしげる
        flHipX = lerp(flHipX, -0.9, w); flKneeX = lerp(flKneeX, 0.9 + Math.sin(t * 6) * 0.15, w);
        headRotZ -= 0.35 * w;
      } else if (R.type === 'tired') {
        // なですぎ: ぷいっとそっぽを向いて、しっぽをバシバシ
        bodyRotY -= 0.7 * w; headRotY -= 0.5 * w;
        earBack = 0.5 * w;
        tailBaseZ = Math.sin(t * 7) * 0.7 * w;
      }
      if (R.t <= 0) cat.reaction = null;
    }
    [cat.tail1, cat.tail2, cat.tail3].forEach((tl) => { const v = lerp(tl.scale.x, tailPuff, fastBlend); tl.scale.x = tl.scale.z = v; });
    const twitch = Math.sin(t * 3.1) > 0.96 ? 0.12 : 0;
    cat.earL.rotation.z = lerp(cat.earL.rotation.z, -0.28 - twitch - earBack, fastBlend);
    cat.earR.rotation.z = lerp(cat.earR.rotation.z, 0.28 + earBack, fastBlend);
    cat.earL.rotation.x = lerp(cat.earL.rotation.x, 0.14 - earBack * 0.8, fastBlend);
    cat.earR.rotation.x = lerp(cat.earR.rotation.x, 0.14 - earBack * 0.8, fastBlend);

    const bg = cat.bodyGroup, hg = cat.headGroup, Lg = cat.legs;
    bg.position.y = lerp(bg.position.y, bodyY, blend);
    bg.position.z = lerp(bg.position.z, bodyZ, blend);
    bg.rotation.x = lerp(bg.rotation.x, bodyRotX, blend);
    bg.rotation.y = lerp(bg.rotation.y, bodyRotY, blend);
    bg.rotation.z = lerp(bg.rotation.z, bodyRotZ, blend);
    cat.torso.scale.y = lerp(cat.torso.scale.y, 0.88 * bodyScaleY, blend);
    hg.position.y = lerp(hg.position.y, headY, blend);
    hg.position.z = lerp(hg.position.z, headZ, blend);
    hg.rotation.x = lerp(hg.rotation.x, headRotX, blend);
    hg.rotation.y = lerp(hg.rotation.y, headRotY, blend);
    hg.rotation.z = lerp(hg.rotation.z, headRotZ, blend);
    const setLeg = (leg, hx, kx, hz) => {
      leg.hip.rotation.x = lerp(leg.hip.rotation.x, hx, blend);
      leg.knee.rotation.x = lerp(leg.knee.rotation.x, kx, blend);
      leg.hip.rotation.z = lerp(leg.hip.rotation.z, hz, blend);
    };
    setLeg(Lg.legFL, flHipX, flKneeX, flHipZ);
    setLeg(Lg.legFR, frHipX, frKneeX, frHipZ);
    setLeg(Lg.legBL, blHipX, blKneeX, blHipZ);
    setLeg(Lg.legBR, brHipX, brKneeX, brHipZ);
    cat.tailBase.rotation.x = lerp(cat.tailBase.rotation.x, tailBaseX, blend);
    cat.tailBase.rotation.z = lerp(cat.tailBase.rotation.z, tailBaseZ, blend);
    cat.tail1.rotation.x = lerp(cat.tail1.rotation.x, tail1X, blend);
    cat.tail1.rotation.z = lerp(cat.tail1.rotation.z, tail1Z, blend);
    cat.tail2.rotation.x = lerp(cat.tail2.rotation.x, tail2X, blend);
    cat.tail2.rotation.z = lerp(cat.tail2.rotation.z, tail2Z, blend);
    cat.tail3.rotation.x = lerp(cat.tail3.rotation.x, tail3X, blend);
    cat.tail3.rotation.z = lerp(cat.tail3.rotation.z, tail3Z, blend);

    let eyeY = 1;
    if (eyesClosed) eyeY = 0.1;
    else {
      cat.blinkTimer -= dt;
      if (cat.blinkTimer <= 0) {
        cat.isBlinking = !cat.isBlinking;
        cat.blinkTimer = cat.isBlinking ? 0.12 : 2.2 + Math.random() * 2.8;
      }
      if (cat.isBlinking) eyeY = 0.1;
    }
    cat.eyeL.scale.y = lerp(cat.eyeL.scale.y, eyeY, Math.min(1, dt * 18));
    cat.eyeR.scale.y = lerp(cat.eyeR.scale.y, eyeY, Math.min(1, dt * 18));
  }
})();
