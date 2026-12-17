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
    function showProps(act) {
      bowl.visible = act === 'eat';
      broom.visible = act === 'clean';
      bag.visible = act === 'fight';
      steps.visible = act === 'walk';
      owner.visible = act === 'shop' || act === 'job';
    }

    function setTime(slotIdx) {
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
      raycaster.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
      return raycaster.intersectObject(obj, true).length > 0;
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
      setTap: (f) => (onTap = f), hits, toScreen, buildRace, clearRace, laneX, updateRaceCamera, snapRaceCamera,
      get race() { return race; },
      resetHomeLight() { dir.position.set(4, 7, 5); dir.target.position.set(0, 0, 0); },
      render: () => renderer.render(scene, camera),
    };
  };
})();
