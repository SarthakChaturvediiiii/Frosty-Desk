// Pre-rendered artwork: Christmas tree, snowman, snowball and soft sprites.
// Everything is drawn once onto offscreen canvases so the animation loop stays cheap.
(function () {
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function makeCanvas(w, h, dpr) {
    const c = document.createElement("canvas");
    c.width = Math.ceil(w * dpr);
    c.height = Math.ceil(h * dpr);
    const x = c.getContext("2d");
    x.scale(dpr, dpr);
    return { c: c, x: x };
  }

  // ---------------------------------------------------------------- glow sprites
  function glowSprite(color, size) {
    const m = makeCanvas(size, size, 1);
    const g = m.x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, color);
    g.addColorStop(0.25, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    m.x.fillStyle = g;
    m.x.fillRect(0, 0, size, size);
    return m.c;
  }

  function flakeSprite() {
    const size = 32;
    const m = makeCanvas(size, size, 1);
    const g = m.x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.9)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    m.x.fillStyle = g;
    m.x.fillRect(0, 0, size, size);
    return m.c;
  }

  // ---------------------------------------------------------------- snowball
  function ballSprite() {
    const S = 96;
    const m = makeCanvas(S, S, 1);
    const x = m.x;
    const c = S / 2;
    const r = S / 2 - 3;
    // soft contact shadow ring
    const g = x.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.1, c, c, r);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.55, "#eef6fd");
    g.addColorStop(0.85, "#cfe2f3");
    g.addColorStop(1, "#aac4de");
    x.fillStyle = g;
    x.beginPath();
    x.arc(c, c, r, 0, Math.PI * 2);
    x.fill();
    // a few packed-snow speckles
    const R = rng(11);
    x.fillStyle = "rgba(150,185,215,0.35)";
    for (let i = 0; i < 14; i++) {
      const a = R() * Math.PI * 2;
      const d = Math.sqrt(R()) * r * 0.8;
      x.beginPath();
      x.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, 1.2 + R() * 2.2, 0, Math.PI * 2);
      x.fill();
    }
    // glint
    x.fillStyle = "rgba(255,255,255,0.9)";
    x.beginPath();
    x.ellipse(c - r * 0.38, c - r * 0.42, r * 0.2, r * 0.12, -0.6, 0, Math.PI * 2);
    x.fill();
    return m.c;
  }

  // ---------------------------------------------------------------- snowman
  // Built from separate layers so the snowman can "come to life" piece by piece
  // (arms sprout, eyes pop, carrot nose grows, scarf, hat drops on).
  // Geometry is for base radius 22. Anchor (OX, OY) is the centre of the bottom ball.
  const SM = { R1: 22, R2: 17.6, R3: 13.2, DY2: -33.6, DY3: -59.4, W: 130, H: 130, OX: 65, OY: 104 };

  function snowmanSprite(dpr) {
    const k = Math.min(3, dpr * 1.5);
    const cx = SM.OX;
    const y1 = SM.OY;
    const y2 = SM.OY + SM.DY2;
    const y3 = SM.OY + SM.DY3;
    const mk = function () {
      return makeCanvas(SM.W, SM.H, k);
    };
    const L = {};

    // ---- arms (behind the body): brown twigs with little forks
    let m = mk();
    let x = m.x;
    x.lineCap = "round";
    for (let side = -1; side <= 1; side += 2) {
      const g = x.createLinearGradient(cx, y2, cx + side * 44, y2 - 22);
      g.addColorStop(0, "#4a2d16");
      g.addColorStop(1, "#7a4c27");
      x.strokeStyle = g;
      x.lineWidth = 3.4;
      x.beginPath();
      x.moveTo(cx + side * 10, y2 - 1);
      x.quadraticCurveTo(cx + side * 28, y2 - 6, cx + side * 44, y2 - 24);
      x.stroke();
      x.lineWidth = 2.4;
      x.beginPath();
      x.moveTo(cx + side * 31, y2 - 10);
      x.lineTo(cx + side * 40, y2 - 5);
      x.moveTo(cx + side * 37, y2 - 17.5);
      x.lineTo(cx + side * 47, y2 - 14);
      x.moveTo(cx + side * 42, y2 - 22);
      x.lineTo(cx + side * 44, y2 - 33);
      x.stroke();
    }
    L.arms = m.c;

    // ---- body: three shaded snow balls, belly buttons
    m = mk();
    x = m.x;
    function ball(cy, r) {
      const g = x.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.55, "#f0f7fd");
      g.addColorStop(0.88, "#d2e3f3");
      g.addColorStop(1, "#a9c3dd");
      x.fillStyle = g;
      x.beginPath();
      x.arc(cx, cy, r, 0, Math.PI * 2);
      x.fill();
      x.strokeStyle = "rgba(120,160,200,0.35)";
      x.lineWidth = 1;
      x.stroke();
    }
    ball(y1, SM.R1);
    ball(y2, SM.R2);
    ball(y3, SM.R3);
    [y2 - 6, y2 + 3.5, y2 + 13].forEach(function (yy) {
      x.fillStyle = "#1d2025";
      x.beginPath();
      x.arc(cx, yy, 2.5, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "rgba(255,255,255,0.7)";
      x.beginPath();
      x.arc(cx - 0.8, yy - 0.9, 0.8, 0, Math.PI * 2);
      x.fill();
    });
    L.body = m.c;

    // ---- cheeks
    m = mk();
    x = m.x;
    x.fillStyle = "rgba(255,110,135,0.45)";
    x.beginPath();
    x.arc(cx - 8.6, y3 + 5.4, 3.3, 0, Math.PI * 2);
    x.arc(cx + 8.6, y3 + 5.4, 3.3, 0, Math.PI * 2);
    x.fill();
    L.blush = m.c;

    // ---- eyes: big glossy coal eyes
    m = mk();
    x = m.x;
    [-5.4, 5.4].forEach(function (dx) {
      x.fillStyle = "#16181c";
      x.beginPath();
      x.ellipse(cx + dx, y3 - 3.2, 2.9, 3.3, 0, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "#ffffff";
      x.beginPath();
      x.arc(cx + dx - 0.9, y3 - 4.4, 1.05, 0, Math.PI * 2);
      x.fill();
    });
    L.eyes = m.c;

    // ---- carrot nose
    m = mk();
    x = m.x;
    const ng = x.createLinearGradient(cx, y3, cx + 18, y3 + 4);
    ng.addColorStop(0, "#ffa63a");
    ng.addColorStop(1, "#e8590c");
    x.fillStyle = ng;
    x.beginPath();
    x.moveTo(cx - 1, y3 - 1.2);
    x.quadraticCurveTo(cx + 9, y3 - 0.5, cx + 19, y3 + 4.8);
    x.quadraticCurveTo(cx + 9, y3 + 6.2, cx - 1, y3 + 4.6);
    x.closePath();
    x.fill();
    x.strokeStyle = "rgba(150,50,0,0.45)";
    x.lineWidth = 0.9;
    x.beginPath();
    x.moveTo(cx + 5, y3 + 0.6);
    x.lineTo(cx + 8, y3 + 1.2);
    x.moveTo(cx + 9, y3 + 2.2);
    x.lineTo(cx + 12, y3 + 3);
    x.stroke();
    L.nose = m.c;

    // ---- smile of coal dots
    m = mk();
    x = m.x;
    x.fillStyle = "#16181c";
    for (let i = 0; i < 5; i++) {
      const t = (i - 2) / 2;
      x.beginPath();
      x.arc(cx + 1 + t * 7.4, y3 + 8.6 + (1 - t * t) * 2.2, 1.2, 0, Math.PI * 2);
      x.fill();
    }
    L.mouth = m.c;

    // ---- scarf
    m = mk();
    x = m.x;
    const sy = y3 + SM.R3 - 2;
    const sg = x.createLinearGradient(0, sy - 4, 0, sy + 8);
    sg.addColorStop(0, "#ee4040");
    sg.addColorStop(1, "#b32121");
    x.fillStyle = sg;
    x.beginPath();
    x.moveTo(cx - 15, sy - 3);
    x.quadraticCurveTo(cx, sy + 7, cx + 15, sy - 3);
    x.lineTo(cx + 15, sy + 4.5);
    x.quadraticCurveTo(cx, sy + 14, cx - 15, sy + 4.5);
    x.closePath();
    x.fill();
    x.fillStyle = "#c62828";
    x.beginPath();
    x.moveTo(cx + 7, sy + 7);
    x.lineTo(cx + 16, sy + 6);
    x.lineTo(cx + 17, sy + 26);
    x.lineTo(cx + 12, sy + 22);
    x.lineTo(cx + 8, sy + 26);
    x.closePath();
    x.fill();
    x.fillStyle = "rgba(255,255,255,0.55)";
    x.fillRect(cx + 8, sy + 12, 8.5, 2.2);
    x.fillRect(cx + 8, sy + 18, 8.5, 2.2);
    x.beginPath();
    x.moveTo(cx - 10, sy);
    x.quadraticCurveTo(cx - 6, sy + 7.5, cx - 2, sy + 8.2);
    x.lineWidth = 2;
    x.strokeStyle = "rgba(255,255,255,0.5)";
    x.stroke();
    L.scarf = m.c;

    // ---- top hat
    m = mk();
    x = m.x;
    const hy = y3 - SM.R3 + 3.5;
    x.fillStyle = "#1c1e22";
    x.beginPath();
    x.ellipse(cx, hy, 15, 3.8, 0, 0, Math.PI * 2);
    x.fill();
    x.fillRect(cx - 9, hy - 18, 18, 18);
    x.fillStyle = "#2c2f36";
    x.beginPath();
    x.ellipse(cx, hy - 18, 9, 2.8, 0, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#c62828";
    x.fillRect(cx - 9, hy - 7, 18, 3.6);
    x.fillStyle = "#ffd24a";
    x.fillRect(cx - 2, hy - 7, 4, 3.6);
    L.hat = m.c;

    return {
      layers: L,
      w: SM.W,
      h: SM.H,
      ox: SM.OX,
      oy: SM.OY,
      pivots: {
        body: [cx, y1 + SM.R1],
        arms: [cx, y2],
        blush: [cx, y3],
        eyes: [cx, y3 - 3],
        nose: [cx, y3 + 2],
        mouth: [cx, y3 + 9],
        scarf: [cx, sy]
      },
      hatY: hy
    };
  }

  // ---------------------------------------------------------------- Christmas tree
  function buildTree(dpr) {
    const W = 240;
    const H = 340;
    const cx = 120;
    const m = makeCanvas(W, H, dpr);
    const x = m.x;
    const R = rng(7);
    const lights = [];
    const colors = ["#ff5a5a", "#ffd24a", "#5ad1ff", "#ff8bf0", "#8bff8b"];

    // ground shadow
    x.fillStyle = "rgba(10,20,40,0.28)";
    x.beginPath();
    x.ellipse(cx, H - 6, 92, 9, 0, 0, Math.PI * 2);
    x.fill();

    // trunk
    const tg = x.createLinearGradient(cx - 14, 0, cx + 14, 0);
    tg.addColorStop(0, "#4a2b14");
    tg.addColorStop(0.5, "#86532a");
    tg.addColorStop(1, "#3b200f");
    x.fillStyle = tg;
    x.fillRect(cx - 13, H - 52, 26, 46);

    const tiers = [
      { top: 34, bot: 128, hw: 52, n: 4 },
      { top: 84, bot: 186, hw: 74, n: 5 },
      { top: 138, bot: 246, hw: 96, n: 6 },
      { top: 194, bot: 304, hw: 112, n: 7 }
    ];
    const tips = [];

    for (let i = tiers.length - 1; i >= 0; i--) {
      const t = tiers[i];
      const path = function () {
        x.beginPath();
        x.moveTo(cx, t.top);
        x.quadraticCurveTo(cx + t.hw * 0.42, t.top + (t.bot - t.top) * 0.55, cx + t.hw, t.bot - 4);
        const seg = (2 * t.hw) / t.n;
        for (let k = 0; k < t.n; k++) {
          const x0 = cx + t.hw - k * seg;
          const x1 = x0 - seg;
          x.quadraticCurveTo((x0 + x1) / 2, t.bot + 16, x1, t.bot - 4);
          if (i > 0) tips.push({ x: (x0 + x1) / 2, y: t.bot + 5, tier: i });
        }
        x.quadraticCurveTo(cx - t.hw * 0.42, t.top + (t.bot - t.top) * 0.55, cx, t.top);
        x.closePath();
      };

      // body with a soft shadow cast on the tier below
      x.save();
      x.shadowColor = "rgba(0,25,10,0.55)";
      x.shadowBlur = 10;
      x.shadowOffsetY = 5;
      const g = x.createLinearGradient(cx - t.hw, 0, cx + t.hw, 0);
      g.addColorStop(0, "#33b366");
      g.addColorStop(0.45, "#188c46");
      g.addColorStop(1, "#0a4e2b");
      path();
      x.fillStyle = g;
      x.fill();
      x.restore();

      x.save();
      path();
      x.clip();
      const vg = x.createLinearGradient(0, t.top, 0, t.bot + 16);
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(1, "rgba(0,25,10,0.40)");
      x.fillStyle = vg;
      x.fillRect(cx - t.hw - 4, t.top, t.hw * 2 + 8, t.bot - t.top + 20);

      // needles
      for (let n = 0; n < 150; n++) {
        const yy = t.top + R() * (t.bot - t.top + 10);
        const frac = Math.max(0.05, Math.min(1, (yy - t.top) / (t.bot - t.top)));
        const half = t.hw * frac;
        const xx = cx + (R() * 2 - 1) * half;
        const len = 5 + R() * 6;
        const ang = Math.PI / 2 + (R() < 0.5 ? 1 : -1) * (0.5 + R() * 0.7);
        x.strokeStyle = R() < 0.5 ? "rgba(130,230,160,0.32)" : "rgba(0,40,20,0.32)";
        x.lineWidth = 1.2;
        x.beginPath();
        x.moveTo(xx, yy);
        x.lineTo(xx + Math.cos(ang) * len, yy + Math.sin(ang) * len);
        x.stroke();
      }

      // snow resting on the upper slopes of this tier
      const sh = (t.bot - t.top) * 0.36;
      const sg = x.createLinearGradient(0, t.top, 0, t.top + sh + 12);
      sg.addColorStop(0, "#ffffff");
      sg.addColorStop(1, "#d3e6f6");
      x.fillStyle = sg;
      x.beginPath();
      x.moveTo(cx, t.top - 3);
      x.lineTo(cx + t.hw * 0.72, t.top + sh);
      const waves = 5;
      for (let k = 0; k < waves; k++) {
        const px0 = cx + t.hw * 0.72 - (k / waves) * t.hw * 1.44;
        const px1 = cx + t.hw * 0.72 - ((k + 1) / waves) * t.hw * 1.44;
        x.quadraticCurveTo((px0 + px1) / 2, t.top + sh + 13 + R() * 4, px1, t.top + sh - 1 + R() * 3);
      }
      x.closePath();
      x.fill();
      x.restore();

      // snow dollops hanging on the branch tips
      for (let k = 0; k < t.n; k++) {
        if (R() < 0.35) continue;
        const seg = (2 * t.hw) / t.n;
        const tx = cx + t.hw - k * seg - seg / 2;
        const ty = t.bot + 4 + R() * 2;
        x.fillStyle = "rgba(255,255,255,0.96)";
        x.beginPath();
        x.ellipse(tx, ty, 6 + R() * 4, 3.2 + R() * 1.6, 0, 0, Math.PI * 2);
        x.fill();
      }

      // garland with beads, lights sit along it
      if (i >= 0) {
        const ya = t.top + (t.bot - t.top) * 0.62;
        const half = t.hw * 0.62;
        const x0 = cx - half;
        const x1 = cx + half;
        const cyc = ya + 24;
        x.save();
        x.lineCap = "round";
        x.strokeStyle = "rgba(255,214,102,0.95)";
        x.lineWidth = 3.4;
        x.setLineDash([0.1, 5.5]);
        x.beginPath();
        x.moveTo(x0, ya);
        x.quadraticCurveTo(cx, cyc, x1, ya);
        x.stroke();
        x.setLineDash([]);
        x.strokeStyle = "rgba(196,150,40,0.8)";
        x.lineWidth = 1;
        x.beginPath();
        x.moveTo(x0, ya);
        x.quadraticCurveTo(cx, cyc, x1, ya);
        x.stroke();
        x.restore();
        const count = 3 + i;
        for (let k = 0; k < count; k++) {
          const u = (k + 0.5) / count;
          const bx = (1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * cx + u * u * x1;
          const by = (1 - u) * (1 - u) * ya + 2 * (1 - u) * u * cyc + u * u * ya;
          lights.push({ x: bx, y: by, color: colors[(lights.length) % colors.length], phase: R() * 6.28 });
        }
      }
    }

    // baubles on branch tips
    const bauColors = [
      ["#ff6b6b", "#b71c1c"],
      ["#ffe082", "#c79100"],
      ["#7fc4ff", "#1565c0"],
      ["#e1a8ff", "#7b1fa2"]
    ];
    let bi = 0;
    tips.forEach(function (p, idx) {
      if (idx % 3 !== 0) return;
      const col = bauColors[bi++ % bauColors.length];
      const r = 4.6 + R() * 1.6;
      const by = p.y - 1;
      x.strokeStyle = "rgba(255,230,150,0.9)";
      x.lineWidth = 1;
      x.beginPath();
      x.moveTo(p.x, by - r - 5);
      x.lineTo(p.x, by - r);
      x.stroke();
      const g = x.createRadialGradient(p.x - r * 0.35, by - r * 0.4, 0.5, p.x, by, r);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.25, col[0]);
      g.addColorStop(1, col[1]);
      x.fillStyle = g;
      x.beginPath();
      x.arc(p.x, by, r, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "#f2c94c";
      x.fillRect(p.x - 1.6, by - r - 2.4, 3.2, 2.4);
    });

    // star
    const sx = cx;
    const sy = tiers[0].top - 5;
    const outer = 17;
    const inner = 7.4;
    x.beginPath();
    for (let k = 0; k < 10; k++) {
      const rr = k % 2 === 0 ? outer : inner;
      const a = (Math.PI / 5) * k - Math.PI / 2;
      const px = sx + Math.cos(a) * rr;
      const py = sy + Math.sin(a) * rr;
      if (k === 0) x.moveTo(px, py);
      else x.lineTo(px, py);
    }
    x.closePath();
    const stg = x.createLinearGradient(sx - outer, sy - outer, sx + outer, sy + outer);
    stg.addColorStop(0, "#fff3b0");
    stg.addColorStop(0.5, "#ffd23f");
    stg.addColorStop(1, "#e69b00");
    x.fillStyle = stg;
    x.fill();
    x.strokeStyle = "rgba(160,100,0,0.55)";
    x.lineWidth = 1;
    x.stroke();

    // gifts at the foot of the tree
    function gift(gx, gy, w, h, body, ribbon) {
      const g = x.createLinearGradient(gx, gy - h, gx + w, gy);
      g.addColorStop(0, body[0]);
      g.addColorStop(1, body[1]);
      x.fillStyle = g;
      x.fillRect(gx, gy - h, w, h);
      x.fillStyle = "rgba(255,255,255,0.18)";
      x.fillRect(gx, gy - h, w, 3);
      x.fillStyle = ribbon;
      x.fillRect(gx + w / 2 - 2.5, gy - h, 5, h);
      x.fillRect(gx, gy - h / 2 - 2.5, w, 5);
      x.beginPath();
      x.ellipse(gx + w / 2 - 5, gy - h - 2, 5, 3.4, -0.5, 0, Math.PI * 2);
      x.ellipse(gx + w / 2 + 5, gy - h - 2, 5, 3.4, 0.5, 0, Math.PI * 2);
      x.fill();
    }
    gift(cx - 104, H - 6, 34, 28, ["#ef5350", "#b71c1c"], "#ffe082");
    gift(cx + 62, H - 6, 30, 22, ["#42a5f5", "#1565c0"], "#ffffff");
    gift(cx + 88, H - 6, 22, 17, ["#66bb6a", "#2e7d32"], "#ffcdd2");

    return { canvas: m.c, w: W, h: H, lights: lights, star: { x: sx, y: sy } };
  }

  window.FrostyArt = {
    buildTree: buildTree,
    snowmanSprite: snowmanSprite,
    ballSprite: ballSprite,
    flakeSprite: flakeSprite,
    glowSprite: glowSprite,
    SM: SM
  };
})();
