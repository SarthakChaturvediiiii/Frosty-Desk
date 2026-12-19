(() => {
  const cfg = Object.assign(
    {
      taskbarHeight: 48,      // used only when the host cannot tell where the taskbar is
      rightPad: 40,
      snowDensity: 1.0,
      fps: 60,
      accum: 6,               // how fast falling snow builds up (artistic scale)
      gravity: 1700,
      ballBreakSpeed: 520,    // impact speed (px/s) above which a thrown snowball breaks
      snowmanBreakSpeed: 380, // same for a snowman
      maxBalls: 12,
      maxSnowmen: 4,
      treeScale: 1.0
    },
    window.FROSTY_CONFIG || {}
  );

  const Art = window.FrostyArt;
  const SM = Art.SM;
  const canvas = document.getElementById("fx");
  const ctx = canvas.getContext("2d");
  const countEl = document.getElementById("countdown");
  const params = new URLSearchParams(location.search);

  const state = { snow: true, tree: true, count: true };

  // ------------------------------------------------------------------ helpers
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const easeOutBack = (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  };

  // ------------------------------------------------------------------ host (Electron, Tauri or plain browser)
  function makeHost() {
    if (window.frostyHost) return window.frostyHost;
    const T = window.__TAURI__;
    if (T && T.core && T.event) {
      return {
        geometry: () => T.core.invoke("get_geometry").catch(() => null),
        onCursor: (cb) => T.event.listen("cursor", (e) => cb(e.payload)),
        onToggle: (cb) => T.event.listen("toggle", (e) => cb(e.payload)),
        setInteractive: (on) => T.core.invoke("set_interactive", { on: on }).catch(() => {}),
        openLicense: () => T.core.invoke("open_license").catch(() => {})
      };
    }
    return {
      geometry: () => Promise.resolve(null),
      onCursor: () => {},
      onToggle: () => {},
      setInteractive: () => {},
      openLicense: () => {}
    };
  }
  const host = makeHost();

  // ------------------------------------------------------------------ world state
  let W = 0;
  let H = 0;
  let dpr = 1;
  let taskbarTop = 0;
  let piles = [];
  let flakes = [];
  const balls = [];
  const snowmen = [];
  const parts = [];
  const puffs = [];
  const sparkles = [];

  let tree = null;
  let treeSc = 1;
  let ballImg = null;
  let manImg = null;
  let flakeImg = null;
  const glows = {};

  const cursor = { x: -9999, y: -9999, known: false };
  // the Christmas tree can be dragged left and right along the ground
  const treeObj = { cx: 0, px: 0, angle: 0, state: "rest" };
  let held = null;       // { kind, obj, ox, oy, hist }
  let hoverObj = null;
  let interactive = false;
  let spawnTimer = 0;
  let simTime = 0;

  // ------------------------------------------------------------------ snow piles (height maps)
  class Pile {
    constructor(y, width, max) {
      this.y = y;
      this.step = 4;
      this.n = Math.ceil(width / this.step) + 2;
      this.h = new Float32Array(this.n);
      this.max = max;
      this.active = 0;
      this.maxDiff = this.step * 0.78; // angle of repose of snow
    }
    heightAt(x) {
      const f = x / this.step;
      const i = Math.floor(f);
      if (i < 0) return this.h[0];
      if (i >= this.n - 1) return this.h[this.n - 1];
      const t = f - i;
      return this.h[i] * (1 - t) + this.h[i + 1] * t;
    }
    surfaceY(x) {
      return this.y - this.heightAt(x);
    }
    addMass(x, area, spread) {
      const c = x / this.step;
      const i0 = Math.max(0, Math.floor(c - spread));
      const i1 = Math.min(this.n - 1, Math.ceil(c + spread));
      let sw = 0;
      for (let i = i0; i <= i1; i++) {
        const d = (i - c) / spread;
        sw += Math.max(0, 1 - d * d);
      }
      if (sw <= 0) return;
      const k = area / (sw * this.step);
      for (let i = i0; i <= i1; i++) {
        const d = (i - c) / spread;
        this.h[i] += k * Math.max(0, 1 - d * d);
      }
      this.active = 90;
    }
    carve(x, area, spread) {
      const c = x / this.step;
      const i0 = Math.max(0, Math.floor(c - spread));
      const i1 = Math.min(this.n - 1, Math.ceil(c + spread));
      let sum = 0;
      for (let i = i0; i <= i1; i++) sum += this.h[i];
      const avail = sum * this.step * 0.5;
      const take = Math.min(area, avail);
      if (take <= 0 || sum <= 0) return 0;
      const f = take / (sum * this.step);
      for (let i = i0; i <= i1; i++) this.h[i] -= this.h[i] * f;
      this.active = 90;
      return take;
    }
    relax(dt) {
      if (this.active <= 0) return;
      this.active--;
      const h = this.h;
      const md = this.maxDiff;
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < this.n - 1; i++) {
          const d = h[i] - h[i + 1];
          if (d > md) {
            const m = (d - md) * 0.4;
            h[i] -= m;
            h[i + 1] += m;
            this.active = Math.max(this.active, 30);
          } else if (d < -md) {
            const m = (-d - md) * 0.4;
            h[i] += m;
            h[i + 1] -= m;
            this.active = Math.max(this.active, 30);
          }
        }
      }
      // gentle smoothing so the surface looks like soft snow, not spikes (keeps the total amount)
      let prev = h[0];
      for (let i = 1; i < this.n - 1; i++) {
        const cur = h[i];
        h[i] = cur + 0.12 * (prev + h[i + 1] - 2 * cur);
        prev = cur;
      }
      // very tall heaps slowly compact so they never take over the screen
      const lim = this.max * 2.6;
      for (let i = 0; i < this.n; i++) {
        if (h[i] > lim) h[i] -= (h[i] - lim) * 0.6 * dt;
      }
    }
    draw(below) {
      const n = this.n;
      const st = this.step;
      const y = this.y;
      ctx.beginPath();
      ctx.moveTo(0, y + below);
      for (let i = 0; i < n; i++) ctx.lineTo(i * st, y - this.h[i]);
      ctx.lineTo((n - 1) * st, y + below);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, y - this.max * 1.4, 0, y + below);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.5, "#edf5fc");
      g.addColorStop(1, "#c4d9ee");
      ctx.fillStyle = g;
      ctx.fill();
      // bright rim along the top
      ctx.strokeStyle = "rgba(255,255,255,0.95)";
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i < n; i++) {
        if (this.h[i] > 1.2) {
          if (!pen) {
            ctx.moveTo(i * st, y - this.h[i]);
            pen = true;
          } else ctx.lineTo(i * st, y - this.h[i]);
        } else pen = false;
      }
      ctx.stroke();
    }
  }

  function terrainFor(x, y, r) {
    for (let i = 0; i < piles.length - 1; i++) {
      if (y - r * 0.3 <= piles[i].surfaceY(x) + 2) return piles[i];
    }
    return piles[piles.length - 1];
  }

  function initPiles() {
    piles = [];
    const twoGrounds = H - taskbarTop >= 14;
    if (twoGrounds) piles.push(new Pile(taskbarTop, W, 20));
    piles.push(new Pile(H, W, twoGrounds ? 12 : 18));
    piles.forEach((p, idx) => {
      const base = idx === 0 && twoGrounds ? 5.5 : 4;
      const ph = rand(0, 6);
      for (let i = 0; i < p.n; i++) {
        p.h[i] = base + Math.sin(i * 0.11 + ph) * 1.2 + Math.sin(i * 0.37 + ph * 2) * 0.7;
      }
    });
  }

  // ------------------------------------------------------------------ falling flakes
  function newFlake(initial) {
    const r = rand(0.8, 3.6);
    const depth = r / 3.6;
    return {
      x: rand(0, W),
      y: initial ? rand(0, H) : rand(-30, -4),
      r: r,
      vy: 22 + depth * 46,
      sway: rand(6, 22),
      freq: rand(0.4, 1.1),
      ph: rand(0, 6.28),
      a: 0.55 + (1 - depth) * 0.4,
      g: piles.length === 2 ? (Math.random() < 0.65 ? 0 : 1) : 0
    };
  }

  function initFlakes() {
    const n = clamp(Math.round(((W * H) / 9000) * cfg.snowDensity), 90, 300);
    flakes = [];
    for (let i = 0; i < n; i++) flakes.push(newFlake(true));
  }

  function updateFlakes(dt, t) {
    const wind = Math.sin(t * 0.17) * 12 + Math.sin(t * 0.41) * 6;
    for (const f of flakes) {
      f.y += f.vy * dt;
      f.x += (Math.sin(t * f.freq + f.ph) * f.sway + wind) * dt;
      // the cursor gently pushes flakes aside
      if (cursor.known) {
        const dx = f.x - cursor.x;
        const dy = f.y - cursor.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 3600 && d2 > 1) {
          const d = Math.sqrt(d2);
          const push = (1 - d / 60) * 140 * dt;
          f.x += (dx / d) * push;
          f.y += (dy / d) * push * 0.5;
        }
      }
      if (f.x > W + 8) f.x = -8;
      if (f.x < -8) f.x = W + 8;
      const p = piles[Math.min(f.g, piles.length - 1)];
      if (f.y + f.r * 0.5 >= p.surfaceY(f.x)) {
        if (p.heightAt(f.x) < p.max) p.addMass(f.x, Math.PI * f.r * f.r * cfg.accum, 8);
        Object.assign(f, newFlake(false));
      }
    }
  }

  function drawFlakes() {
    for (const f of flakes) {
      ctx.globalAlpha = f.a;
      const d = f.r * 3.2;
      ctx.drawImage(flakeImg, f.x - d / 2, f.y - d / 2, d, d);
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ snowballs
  function spawnBall(p, x) {
    const rT = rand(15, 23);
    p.carve(x, Math.PI * rT * rT * 0.35, 7);
    balls.push({
      x: x, y: p.surfaceY(x) - 3, r: 2.5, rT: rT, state: "grow", grow: 0,
      vx: 0, vy: 0, armed: false, below: null, onGround: false, restT: 0, idle: 0, meltT: 0
    });
  }

  function burst(x, y, mass, count, spread, vx0, vy0) {
    if (parts.length > 420) return;
    const m = mass / count;
    // every bit of snow is tied to the ground it will land on, so none of it is lost
    const pile = terrainFor(x, y, 0);
    for (let i = 0; i < count; i++) {
      const px = clamp(x + rand(-spread, spread), 0, W);
      parts.push({
        x: px,
        y: Math.min(y + rand(-spread, spread), pile.surfaceY(px) - 1.5),
        vx: rand(-170, 170) + vx0 * 0.3,
        vy: rand(-300, 40) + vy0 * 0.1,
        r: 1.3 + rand(0, 2.4),
        m: m,
        pile: pile
      });
    }
    for (let i = 0; i < 5; i++) {
      puffs.push({ x: x + rand(-spread, spread) * 0.6, y: y + rand(-spread, spread) * 0.6, t: 0, max: rand(0.25, 0.42), s: spread * rand(0.9, 1.6) });
    }
  }

  function breakBall(b) {
    const i = balls.indexOf(b);
    if (i >= 0) balls.splice(i, 1);
    if (held && held.obj === b) held = null;
    burst(b.x, b.y, Math.PI * b.r * b.r * 0.6, 16 + Math.round(b.r), b.r * 0.7, b.vx, b.vy);
  }

  const toBreak = new Set();

  function collidePair(a, b) {
    if (a.state !== "free" || b.state !== "free") return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const minD = a.r + b.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= minD * minD) return;
    const d = Math.sqrt(d2) || 0.001;
    const nx = dx / d;
    const ny = dy / d;
    const pen = minD - d;
    const ma = a.r * a.r;
    const mb = b.r * b.r;
    const tot = ma + mb;
    a.x -= nx * pen * (mb / tot);
    a.y -= ny * pen * (mb / tot);
    b.x += nx * pen * (ma / tot);
    b.y += ny * pen * (ma / tot);
    const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (rel < 0) {
      if (-rel > cfg.ballBreakSpeed) {
        if (a.armed) toBreak.add(a);
        if (b.armed) toBreak.add(b);
      }
      const imp = (-(1 + 0.08) * rel) / (1 / ma + 1 / mb);
      a.vx -= (imp * nx) / ma;
      a.vy -= (imp * ny) / ma;
      b.vx += (imp * nx) / mb;
      b.vy += (imp * ny) / mb;
      const tx = -ny;
      const ty = nx;
      const vt = (b.vx - a.vx) * tx + (b.vy - a.vy) * ty;
      const f = vt * 0.15;
      a.vx += f * tx;
      a.vy += f * ty;
      b.vx -= f * tx;
      b.vy -= f * ty;
    }
    const upper = a.y < b.y ? a : b;
    const lower = upper === a ? b : a;
    if (lower.y - upper.y > 0.3 * minD) {
      upper.below = lower;
      lower.supports = true;
      // stacking assist: a ball resting roughly on top settles onto the centre line
      if (Math.abs(upper.x - lower.x) < 0.85 * minD) upper.x += (lower.x - upper.x) * 0.18;
    }
  }

  function collideTerrain(b) {
    const p = terrainFor(b.x, b.y, b.r);
    const restY = p.surfaceY(b.x) - 0.82 * b.r;
    if (b.y >= restY) {
      const vn = b.vy;
      if (vn > cfg.ballBreakSpeed && b.armed) toBreak.add(b);
      b.y = restY;
      b.vy = vn > 60 ? -vn * 0.08 : 0;
      b.onGround = true;
      b.pile = p;
    }
  }

  function stepBalls(dt) {
    for (const b of balls) {
      b.below = null;
      b.supports = false;
      b.onGround = false;
    }
    const sub = 2;
    const h = dt / sub;
    for (let s = 0; s < sub; s++) {
      for (const b of balls) {
        if (b.state !== "free") continue;
        b.vy += cfg.gravity * h;
        b.x += b.vx * h;
        b.y += b.vy * h;
      }
      for (let it = 0; it < 3; it++) {
        for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) collidePair(balls[i], balls[j]);
        for (const b of balls) {
          if (b.state !== "free") continue;
          collideTerrain(b);
          if (b.x < b.r) {
            b.x = b.r;
            b.vx = Math.abs(b.vx) * 0.3;
          } else if (b.x > W - b.r) {
            b.x = W - b.r;
            b.vx = -Math.abs(b.vx) * 0.3;
          }
        }
      }
      // slope: snowballs roll downhill
      for (const b of balls) {
        if (b.state === "free" && b.onGround && b.pile) {
          const grad = (b.pile.heightAt(b.x + 4) - b.pile.heightAt(b.x - 4)) / 8;
          b.vx += -grad * cfg.gravity * 0.22 * h;
        }
      }
    }
    for (const b of balls) {
      if (b.state !== "free") continue;
      if (b.onGround || b.below) b.vx *= Math.exp(-5 * dt);
      if (b.onGround && Math.abs(b.vx) < 5 && !b.below) b.vx = 0;
      const sp = Math.hypot(b.vx, b.vy);
      b.restT = sp < 45 ? b.restT + dt : 0;
      if (b.armed && b.restT > 0.3) b.armed = false;
      if (sp > 20 || b === hoverObj) b.idle = 0;
      else b.idle += dt;
    }
    if (toBreak.size) {
      toBreak.forEach(breakBall);
      toBreak.clear();
    }
  }

  function updateBallLifecycle(dt) {
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      if (b.state === "grow") {
        b.grow = Math.min(1, b.grow + dt / 0.5);
        b.r = Math.max(2.5, b.rT * easeOutBack(b.grow));
        const p = terrainFor(b.x, b.y, b.r);
        b.y = p.surfaceY(b.x) - 0.82 * b.r;
        if (b.grow >= 1) {
          b.state = "free";
          b.r = b.rT;
        }
      } else if (b.state === "free" && b.idle > 30 && b.onGround && !b.below && !b.supports) {
        b.state = "melt";
        b.meltT = 0;
      } else if (b.state === "melt") {
        b.meltT += dt;
        b.r = b.rT * Math.max(0, 1 - b.meltT / 1.2);
        const p = terrainFor(b.x, b.y, b.r);
        b.y = p.surfaceY(b.x) - 0.82 * b.r;
        if (b.meltT >= 1.2) {
          p.addMass(b.x, Math.PI * b.rT * b.rT * 0.3, 6);
          balls.splice(i, 1);
        }
      }
    }
  }

  // ------------------------------------------------------------------ snowmen
  function makeSnowman(A, B, C) {
    const s = clamp((A.r / SM.R1) * 1.3, 1.0, 1.5);
    [A, B, C].forEach((b) => {
      const i = balls.indexOf(b);
      if (i >= 0) balls.splice(i, 1);
    });
    const p = terrainFor(A.x, A.y, A.r);
    snowmen.push({
      x: A.x, y: p.surfaceY(A.x) - 0.82 * SM.R1 * s, s: s, formT: 0, state: "rest", vx: 0, vy: 0, armed: false
    });
    for (let k = 0; k < 14; k++) {
      puffs.push({ x: A.x + rand(-26, 26), y: A.y - rand(0, 90), t: 0, max: rand(0.3, 0.55), s: rand(10, 24) });
    }
    while (snowmen.length > cfg.maxSnowmen) snowmen.shift();
  }

  function checkSnowmen() {
    for (const A of balls) {
      if (!A.onGround || A.state !== "free" || A.armed || A.restT < 0.25) continue;
      const B = balls.find((b) => b.below === A);
      if (!B || B.state !== "free" || B.armed || B.restT < 0.25) continue;
      const C = balls.find((c) => c.below === B);
      if (!C || C.state !== "free" || C.armed || C.restT < 0.25) continue;
      if (Math.abs(B.x - A.x) < 0.8 * A.r + 3 && Math.abs(C.x - B.x) < 0.8 * B.r + 3) {
        makeSnowman(A, B, C);
        return;
      }
    }
  }

  function snowmanParts(sm) {
    const s = sm.s;
    return [
      { x: sm.x, y: sm.y, r: SM.R1 * s },
      { x: sm.x, y: sm.y + SM.DY2 * s, r: SM.R2 * s },
      { x: sm.x, y: sm.y + SM.DY3 * s, r: SM.R3 * s }
    ];
  }

  function shatterSnowman(sm) {
    const i = snowmen.indexOf(sm);
    if (i >= 0) snowmen.splice(i, 1);
    if (held && held.obj === sm) held = null;
    snowmanParts(sm).forEach((pt) => {
      burst(pt.x, pt.y, Math.PI * pt.r * pt.r * 0.6, 14 + Math.round(pt.r * 0.9), pt.r * 0.8, sm.vx, sm.vy);
    });
  }

  function updateSnowmen(dt) {
    for (const sm of snowmen) {
      if (sm.formT < 3) sm.formT += dt;
      const Rb = SM.R1 * sm.s;
      if (sm.state === "fall") {
        sm.vy += cfg.gravity * dt;
        sm.x += sm.vx * dt;
        sm.y += sm.vy * dt;
        sm.vx *= Math.exp(-0.8 * dt);
        sm.x = clamp(sm.x, 36, W - 36);
        const p = terrainFor(sm.x, sm.y, Rb);
        const restY = p.surfaceY(sm.x) - 0.82 * Rb;
        if (sm.y >= restY) {
          if (sm.armed && sm.vy > cfg.snowmanBreakSpeed) {
            shatterSnowman(sm);
            continue;
          }
          sm.y = restY;
          sm.vy = 0;
          sm.vx = 0;
          sm.state = "rest";
          sm.armed = false;
        }
      } else if (sm.state === "rest") {
        const p = terrainFor(sm.x, sm.y, Rb);
        sm.y = p.surfaceY(sm.x) - 0.82 * Rb;
      }
    }
  }

  function snowmanHit(sm, px, py) {
    const ps = snowmanParts(sm);
    for (const pt of ps) if (Math.hypot(px - pt.x, py - pt.y) <= pt.r + 6) return true;
    const hat = ps[2];
    return Math.abs(px - hat.x) <= 15 * sm.s && py >= hat.y - hat.r - 18 * sm.s && py <= hat.y - hat.r + 4;
  }

  // ------------------------------------------------------------------ pick up / drop
  function hitTest(px, py) {
    if (state.snow) {
      for (let i = snowmen.length - 1; i >= 0; i--) {
        const sm = snowmen[i];
        if (sm.state !== "held" && snowmanHit(sm, px, py)) return sm;
      }
      let best = null;
      let bd = 1e9;
      for (const b of balls) {
        if (b.state !== "free") continue;
        const d = Math.hypot(px - b.x, py - b.y);
        if (d <= b.r + 7 && d < bd) {
          bd = d;
          best = b;
        }
      }
      if (best) return best;
    }
    if (state.tree && tree && piles.length) {
      const g = treeGeom();
      const ux = (px - g.left) / treeSc;
      const uy = (py - g.top) / treeSc;
      if (uy >= 12 && uy <= 336) {
        const u = clamp((uy - 30) / 274, 0, 1);
        if (Math.abs(ux - tree.w / 2) <= 14 + 100 * u) return treeObj;
      }
    }
    return null;
  }

  function grab(obj, px, py) {
    if (obj === treeObj) {
      held = { obj: obj, ox: obj.cx - px, oy: 0, hist: [] };
      obj.state = "held";
      return;
    }
    held = { obj: obj, ox: obj.x - px, oy: obj.y - py, hist: [] };
    obj.prevState = obj.state;
    obj.state = "held";
    obj.vx = 0;
    obj.vy = 0;
    obj.idle = 0;
    obj.armed = false;
  }

  function release() {
    if (!held) return;
    const o = held.obj;
    if (o === treeObj) {
      o.state = "rest";
      held = null;
      return;
    }
    const hst = held.hist;
    let vx = 0;
    let vy = 0;
    if (hst.length >= 2) {
      const a = hst[0];
      const b = hst[hst.length - 1];
      const span = Math.max(0.016, b.t - a.t);
      vx = ((b.x - a.x) / span) * 0.6;
      vy = ((b.y - a.y) / span) * 0.6;
    }
    o.vx = clamp(vx, -450, 450);
    o.vy = clamp(vy, -350, 500);
    o.armed = true;
    o.restT = 0;
    o.state = o.rT !== undefined ? "free" : "fall";
    held = null;
  }

  function updateHeld(dt, now) {
    if (!held) return;
    const o = held.obj;
    if (o === treeObj) {
      // the tree only slides sideways along the ground
      const half = (tree.w * treeSc) / 2 * 0.7;
      const kt = 1 - Math.exp(-40 * dt);
      o.cx = clamp(o.cx + (cursor.x + held.ox - o.cx) * kt, half, W - half);
      return;
    }
    const tx = cursor.x + held.ox;
    const ty = cursor.y + held.oy;
    const k = 1 - Math.exp(-40 * dt);
    o.x += (tx - o.x) * k;
    o.y += (ty - o.y) * k;
    const rr = o.rT !== undefined ? o.r : 30;
    o.x = clamp(o.x, rr, W - rr);
    o.y = clamp(o.y, rr, H - (o.rT !== undefined ? rr * 0.5 : 10));
    held.hist.push({ t: now, x: o.x, y: o.y });
    while (held.hist.length > 2 && now - held.hist[0].t > 0.12) held.hist.shift();
  }

  function updateHover() {
    let hit = null;
    hit = held ? held.obj : cursor.known ? hitTest(cursor.x, cursor.y) : null;
    hoverObj = hit;
    const want = !!hit;
    if (want !== interactive) {
      interactive = want;
      host.setInteractive(want);
    }
    document.documentElement.style.cursor = held ? "grabbing" : want ? "grab" : "default";
  }

  function trySpawnBall(dt) {
    spawnTimer -= dt;
    if (held || !cursor.known || spawnTimer > 0 || balls.length >= cfg.maxBalls) return;
    const x = cursor.x;
    if (x < 24 || x > W - 24) return;
    for (const p of piles) {
      const hh = p.heightAt(x);
      const sy = p.y - hh;
      if (hh > 2.5 && cursor.y > sy - 80 && cursor.y < p.y + 16) {
        const sx = clamp(x + rand(-12, 12), 24, W - 24);
        const tooClose =
          balls.some((b) => Math.hypot(b.x - sx, b.y - sy) < 46) ||
          snowmen.some((m) => Math.abs(m.x - sx) < 40 && Math.abs(m.y - sy) < 40);
        if (!tooClose) {
          spawnBall(p, sx);
          spawnTimer = 0.55;
        }
        return;
      }
    }
  }

  // ------------------------------------------------------------------ particles
  function updateParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      q.vy += cfg.gravity * 0.8 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vx *= Math.exp(-0.6 * dt);
      const p = q.pile;
      const lx = clamp(q.x, 0, W);
      if (q.y >= p.surfaceY(lx)) {
        p.addMass(lx, q.m, clamp(Math.sqrt(q.m) * 0.9, 3, 10));
        parts.splice(i, 1);
      } else if (q.y > H + 40) {
        // safety net: never lose snow, drop it on the ground it was headed for
        p.addMass(lx, q.m, 6);
        parts.splice(i, 1);
      }
    }
    for (let i = puffs.length - 1; i >= 0; i--) {
      puffs[i].t += dt;
      if (puffs[i].t >= puffs[i].max) puffs.splice(i, 1);
    }
  }

  // ------------------------------------------------------------------ drawing
  function treeGeom() {
    const base = piles[0];
    return {
      left: treeObj.cx - (tree.w * treeSc) / 2,
      top: base.y + 2 - (tree.h - 6) * treeSc
    };
  }

  function updateTree(dt) {
    if (!tree) return;
    const vx = (treeObj.cx - treeObj.px) / Math.max(dt, 0.001);
    treeObj.px = treeObj.cx;
    const target = clamp(vx / 1800, -0.06, 0.06);
    treeObj.angle += (target - treeObj.angle) * (1 - Math.exp(-10 * dt));
  }

  function drawTree(t) {
    if (!tree || !piles.length) return;
    const g = treeGeom();
    const left = g.left;
    const top = g.top;
    const bx = treeObj.cx;
    const by = piles[0].y + 2;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(treeObj.angle);
    ctx.translate(-bx, -by);
    ctx.drawImage(tree.canvas, left, top, tree.w * treeSc, tree.h * treeSc);

    ctx.globalCompositeOperation = "lighter";
    for (const l of tree.lights) {
      const a = 0.5 + 0.5 * Math.sin(t * 2.6 + l.phase) * Math.sin(t * 0.9 + l.phase * 1.7);
      const gs = 26 * treeSc;
      ctx.globalAlpha = clamp(a, 0.15, 1);
      ctx.drawImage(glows[l.color], left + l.x * treeSc - gs / 2, top + l.y * treeSc - gs / 2, gs, gs);
    }
    const pulse = 0.65 + 0.35 * Math.sin(t * 1.7);
    const ss = 84 * treeSc;
    ctx.globalAlpha = pulse;
    ctx.drawImage(glows["#ffd24a"], left + tree.star.x * treeSc - ss / 2, top + tree.star.y * treeSc - ss / 2, ss, ss);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    for (const l of tree.lights) {
      const a = 0.5 + 0.5 * Math.sin(t * 2.6 + l.phase) * Math.sin(t * 0.9 + l.phase * 1.7);
      ctx.globalAlpha = clamp(0.55 + a * 0.45, 0.4, 1);
      ctx.fillStyle = l.color;
      ctx.beginPath();
      ctx.arc(left + l.x * treeSc, top + l.y * treeSc, 2.3 * treeSc, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawBall(b) {
    const r = Math.max(0.5, b.r);
    const hot = hoverObj === b;
    if (hot) {
      ctx.fillStyle = "rgba(170,215,255,0.35)";
      ctx.beginPath();
      ctx.arc(b.x, b.y, r + 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.drawImage(ballImg, b.x - r, b.y - r, r * 2, r * 2);
  }

  function drawSnowman(sm) {
    const A = manImg;
    const f = sm.formT === undefined ? 9 : sm.formT;
    const prog = (a, b) => clamp((f - a) / (b - a), 0, 1);
    if (hoverObj === sm) {
      ctx.fillStyle = "rgba(170,215,255,0.28)";
      snowmanParts(sm).forEach((pt) => {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r + 5, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.save();
    ctx.translate(sm.x, sm.y);
    ctx.scale(sm.s, sm.s);
    ctx.translate(-A.ox, -A.oy);
    // each piece pops in one after another: arms, body, eyes, carrot nose, smile, scarf, hat
    const piece = (name, k) => {
      if (k <= 0) return;
      const e = k >= 1 ? 1 : easeOutBack(k);
      const pv = A.pivots[name];
      ctx.save();
      ctx.globalAlpha = Math.min(1, k * 2.2);
      ctx.translate(pv[0], pv[1]);
      ctx.scale(e, e);
      ctx.translate(-pv[0], -pv[1]);
      ctx.drawImage(A.layers[name], 0, 0, A.w, A.h);
      ctx.restore();
    };
    piece("arms", prog(0.25, 0.65));
    piece("body", prog(0, 0.3));
    piece("blush", prog(0.8, 1.05));
    piece("eyes", prog(0.5, 0.8));
    piece("nose", prog(0.65, 1.0));
    piece("mouth", prog(0.85, 1.1));
    piece("scarf", prog(1.0, 1.3));
    const hk = prog(1.15, 1.5);
    if (hk > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, hk * 3);
      ctx.translate(0, -(1 - easeOutBack(hk)) * 45);
      ctx.drawImage(A.layers.hat, 0, 0, A.w, A.h);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawFx() {
    ctx.fillStyle = "#ffffff";
    for (const q of parts) {
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const p of puffs) {
      const u = p.t / p.max;
      ctx.globalAlpha = (1 - u) * 0.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.s * (0.4 + u), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawSparkles(t) {
    ctx.fillStyle = "#ffffff";
    for (const s of sparkles) {
      const p = piles[s.pile];
      if (!p) continue;
      const hh = p.heightAt(s.x);
      if (hh < 3) continue;
      const a = Math.max(0, Math.sin(t * 3 + s.ph));
      if (a < 0.3) continue;
      const y = p.y - hh * s.f;
      ctx.globalAlpha = a;
      const r = 1.2 + a * 1.4;
      ctx.fillRect(s.x - r, y - 0.4, r * 2, 0.8);
      ctx.fillRect(s.x - 0.4, y - r, 0.8, r * 2);
    }
    ctx.globalAlpha = 1;
  }

  function frameDraw(t) {
    ctx.clearRect(0, 0, W, H);
    if (state.tree) drawTree(t);
    if (state.snow) {
      // things standing in the snow are drawn first so the pile covers their feet;
      // whatever the user is holding is drawn on top of everything
      const lifted = [];
      for (const sm of snowmen) {
        if (sm.state === "held") lifted.push(sm);
        else drawSnowman(sm);
      }
      for (const b of balls) {
        if (b.state === "held") lifted.push(b);
        else drawBall(b);
      }
      piles.forEach((p, i) => p.draw(i === 0 && piles.length === 2 ? 6 : 0));
      drawSparkles(t);
      for (const o of lifted) {
        if (o.rT !== undefined) drawBall(o);
        else drawSnowman(o);
      }
      drawFx();
      drawFlakes();
    }
  }

  // ------------------------------------------------------------------ main update
  function frameUpdate(dt, t, now) {
    simTime = t;
    updateTree(dt);
    if (!state.snow) {
      updateHeld(dt, now);
      updateHover();
      return;
    }
    updateFlakes(dt, t);
    updateHeld(dt, now);
    updateBallLifecycle(dt);
    stepBalls(dt);
    updateSnowmen(dt);
    checkSnowmen();
    updateParts(dt);
    trySpawnBall(dt);
    piles.forEach((p) => p.relax(dt));
    updateHover();
    if (Math.random() < dt * 8) {
      sparkles.push({ pile: Math.floor(Math.random() * piles.length), x: rand(0, W), f: rand(0.4, 0.95), ph: rand(0, 6) });
      if (sparkles.length > 24) sparkles.shift();
    }
  }

  // ------------------------------------------------------------------ countdown
  // ------------------------------------------------------------------ license
  const trialEl = document.getElementById("trial");
  let lic = { licensed: true, locked: false, daysLeft: 0 };
  let askedLicense = false;

  function refreshLicense() {
    if (window.FrostyLicense) lic = FrostyLicense.status();
    if (params.has("locked")) lic = { licensed: false, locked: true, daysLeft: 0 };
    if (lic.locked) {
      // trial over: nothing is drawn except a note, and the license window opens once per launch
      ctx.clearRect(0, 0, W, H);
      if (interactive) {
        interactive = false;
        host.setInteractive(false);
      }
      if (!askedLicense) {
        askedLicense = true;
        host.openLicense();
      }
    }
    trialEl.classList.toggle("hidden", lic.licensed && !lic.locked);
    trialEl.textContent = lic.locked
      ? "Trial ended. Tray icon \u2192 Enter license key"
      : "Free trial: " + lic.daysLeft + (lic.daysLeft === 1 ? " day" : " days") + " left";
  }

  function updateCountdown() {
    countEl.classList.toggle("hidden", !state.count || lic.locked);
    if (state.count && !lic.locked) countEl.textContent = formatCountdown(new Date());
  }

  // ------------------------------------------------------------------ setup
  function buildArt() {
    tree = Art.buildTree(dpr);
    manImg = Art.snowmanSprite(dpr);
    ballImg = Art.ballSprite();
    flakeImg = Art.flakeSprite();
    ["#ff5a5a", "#ffd24a", "#5ad1ff", "#ff8bf0", "#8bff8b"].forEach((c) => (glows[c] = Art.glowSprite(c, 48)));
  }

  function resize(geo) {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    taskbarTop = geo && typeof geo.taskbarTop === "number" ? geo.taskbarTop : H - cfg.taskbarHeight;
    taskbarTop = clamp(taskbarTop, H * 0.5, H);
    treeSc = clamp(H / 900, 0.9, 1.5) * cfg.treeScale;
    buildArt();
    treeObj.cx = W - cfg.rightPad - (tree.w * treeSc) / 2;
    treeObj.px = treeObj.cx;
    treeObj.angle = 0;
    balls.length = 0;
    snowmen.length = 0;
    parts.length = 0;
    puffs.length = 0;
    held = null;
    initPiles();
    initFlakes();
  }

  function onCursor(p) {
    if (!p) return;
    cursor.x = p.x;
    cursor.y = p.y;
    cursor.known = true;
  }

  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const busy = balls.length || snowmen.length || parts.length || held;
    const frameMs = 1000 / (busy ? cfg.fps : Math.min(cfg.fps, 30));
    const elapsed = now - last;
    if (elapsed < frameMs - 1) return;
    last = now;
    if (lic.locked) return;
    const dt = Math.min(elapsed / 1000, 0.05);
    frameUpdate(dt, now / 1000, now / 1000);
    frameDraw(now / 1000);
  }

  function start(geo) {
    resize(geo);
    host.onCursor(onCursor);
    host.onToggle((key) => {
      if (key in state) {
        state[key] = !state[key];
        if (!state.snow && interactive) {
          interactive = false;
          host.setInteractive(false);
        }
        updateCountdown();
      }
    });
    window.addEventListener("mousemove", (e) => onCursor({ x: e.clientX, y: e.clientY }));
    window.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      onCursor({ x: e.clientX, y: e.clientY });
      const hit = hitTest(e.clientX, e.clientY);
      if (hit) grab(hit, e.clientX, e.clientY);
    });
    window.addEventListener("mouseup", () => release());
    window.addEventListener("resize", () => host.geometry().then((g) => resize(g)));
    refreshLicense();
    updateCountdown();
    setInterval(updateCountdown, 1000);
    setInterval(() => {
      refreshLicense();
      updateCountdown();
    }, 3000);
    window.addEventListener("storage", () => {
      refreshLicense();
      updateCountdown();
    });
    requestAnimationFrame(loop);

    if (params.has("debug")) {
      window.__frosty = {
        balls, snowmen, parts, get piles() { return piles; }, cursor, state,
        get held() { return held; }, get W() { return W; }, get H() { return H; },
        get taskbarTop() { return taskbarTop; }, cfg,
        treeObj,
        addSnowman(x) {
          const s = 1.2;
          const p = piles[0];
          snowmen.push({ x: x, y: p.surfaceY(x) - 0.82 * SM.R1 * s, s: s, formT: 9, state: "rest", vx: 0, vy: 0, armed: false });
        }
      };
    }
  }

  const timeout = new Promise((res) => setTimeout(() => res(null), 700));
  Promise.race([host.geometry(), timeout]).then(start, () => start(null));
})();
