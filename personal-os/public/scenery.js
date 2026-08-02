// ---------------------------------------------------------------------------
// Ambient canvas scenery — "Golden Hour" sunset scene.
//
// Continuously alive: sky gradient, a softly-glowing sun with a slow multi-
// minute drift, an animated water/horizon band (sine ripples + a moving
// specular glint), and layered drifting clouds.
//
// Occasional (not constant): a bird or a surfer sprite, one at a time,
// spawned roughly every 30-90s, each with genuine multi-frame motion
// (wing flap / paddle-catch-ride) rather than a single glyph fading across
// the screen.
//
// Zero dependencies — native canvas 2D API only, consistent with the rest
// of this codebase. Strictly decorative: fixed position, low z-index
// (behind all tile content, see style.css), pointer-events: none.
//
// Performance: throttled to ~24fps via a frame-time accumulator, DPR
// capped, and the whole loop pauses via the Page Visibility API when the
// tab isn't visible.
// ---------------------------------------------------------------------------

(function () {
  const canvas = document.getElementById("scenery-canvas");
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");

  const DPR_CAP = 1.5;
  const FRAME_INTERVAL_MS = 1000 / 24; // throttle target ~24fps

  let width = 0;
  let height = 0;
  let dpr = 1;

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resize);
  resize();

  // -------------------------------------------------------------------
  // Sky + sun
  // -------------------------------------------------------------------

  const SUN_DRIFT_PERIOD_MS = 220000; // ~3.7 minutes for a full slow cycle
  let sceneStart = performance.now();

  function drawSky(t) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, "#ffc57e");
    grad.addColorStop(0.32, "#ff9f5f");
    grad.addColorStop(0.6, "#ff7a5c");
    grad.addColorStop(0.82, "#dd5b6c");
    grad.addColorStop(1, "#a9456c");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  function sunPosition(t) {
    const cx = width * 0.52 + Math.sin(t / SUN_DRIFT_PERIOD_MS) * width * 0.02;
    const cy = height * 0.32 + Math.cos(t / (SUN_DRIFT_PERIOD_MS * 1.4)) * height * 0.015;
    return { cx, cy };
  }

  function drawSun(t) {
    const { cx, cy } = sunPosition(t);
    const r = Math.min(width, height) * 0.11;

    // Outer glow halo
    const haloR = r * 3.2;
    const halo = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, haloR);
    halo.addColorStop(0, "rgba(255, 244, 214, 0.55)");
    halo.addColorStop(0.35, "rgba(255, 205, 140, 0.22)");
    halo.addColorStop(1, "rgba(255, 205, 140, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Core disc with soft inner gradient
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    core.addColorStop(0, "#fff8e8");
    core.addColorStop(0.55, "#ffe2a0");
    core.addColorStop(1, "#ffc061");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    return { cx, cy, r };
  }

  // -------------------------------------------------------------------
  // Water / horizon band — sine ripples + moving specular glint
  // -------------------------------------------------------------------

  function drawWater(t, sun) {
    const waterTop = height * 0.76;
    const waterH = height - waterTop;

    const grad = ctx.createLinearGradient(0, waterTop, 0, height);
    grad.addColorStop(0, "#c8506b");
    grad.addColorStop(1, "#6f2c4c");
    ctx.fillStyle = grad;
    ctx.fillRect(0, waterTop, width, waterH);

    // Specular glint — a soft column of light beneath the sun, broken into
    // shimmering horizontal dashes whose width/opacity flicker slightly.
    if (sun) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, waterTop, width, waterH);
      ctx.clip();
      const glintCx = sun.cx;
      const rows = 14;
      for (let i = 0; i < rows; i++) {
        const rowY = waterTop + (i / rows) * waterH * 1.05;
        const spread = 16 + (i / rows) * width * 0.09;
        const wobble = Math.sin(t / 700 + i * 1.7) * spread * 0.35;
        const dashW = spread * (0.5 + 0.5 * Math.sin(t / 500 + i));
        const alpha = 0.16 * (1 - i / rows) + 0.03;
        ctx.fillStyle = `rgba(255, 226, 170, ${alpha.toFixed(3)})`;
        ctx.fillRect(glintCx - dashW / 2 + wobble, rowY, dashW, 2.4);
      }
      ctx.restore();
    }

    // Ripple lines — a handful of sine waves, amplitude growing toward the
    // bottom of the band, phase-animated over time for real motion.
    const lineCount = 6;
    for (let i = 0; i < lineCount; i++) {
      const frac = i / (lineCount - 1);
      const y = waterTop + frac * waterH;
      const amp = 1.5 + frac * 5.5;
      const freq = 0.012 - frac * 0.003;
      const phase = t / 900 + i * 1.3;
      ctx.beginPath();
      const step = 8;
      for (let x = 0; x <= width; x += step) {
        const yy = y + Math.sin(x * freq + phase) * amp;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.strokeStyle = `rgba(255, 214, 180, ${0.14 - frac * 0.06})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // -------------------------------------------------------------------
  // Clouds — layered, independently-drifting, soft & semi-transparent
  // -------------------------------------------------------------------

  const CLOUD_COUNT = 5;
  let clouds = [];

  function makeCloud(i, seedX) {
    const layer = i % 2; // 0 = far/slow/small, 1 = near/faster/bigger
    const puffCount = 3 + Math.floor(Math.random() * 2);
    const puffs = [];
    for (let p = 0; p < puffCount; p++) {
      puffs.push({
        dx: (p - puffCount / 2) * (18 + Math.random() * 10),
        dy: Math.random() * 6 - 3,
        r: 20 + Math.random() * 18,
      });
    }
    return {
      layer,
      x: seedX,
      y: height * (0.08 + Math.random() * 0.24),
      scale: layer === 0 ? 0.7 + Math.random() * 0.3 : 1.0 + Math.random() * 0.5,
      speedPxPerSec: (layer === 0 ? 2.2 : 4.4) + Math.random() * 2,
      opacity: layer === 0 ? 0.24 + Math.random() * 0.1 : 0.36 + Math.random() * 0.12,
      puffs,
    };
  }

  function initClouds() {
    clouds = [];
    for (let i = 0; i < CLOUD_COUNT; i++) {
      clouds.push(makeCloud(i, Math.random() * width));
    }
  }
  initClouds();

  function drawClouds(dtSec) {
    for (const c of clouds) {
      c.x += c.speedPxPerSec * dtSec;
      const wrapMargin = 140 * c.scale;
      if (c.x - wrapMargin > width) c.x = -wrapMargin;

      ctx.save();
      ctx.globalAlpha = c.opacity;
      ctx.filter = "blur(9px)";
      ctx.fillStyle = "#fff6e6";
      for (const p of c.puffs) {
        ctx.beginPath();
        ctx.ellipse(
          c.x + p.dx * c.scale,
          c.y + p.dy * c.scale,
          p.r * c.scale,
          p.r * 0.62 * c.scale,
          0, 0, Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // -------------------------------------------------------------------
  // Occasional sprites — bird (wing-flap cycle) & surfer (paddle -> catch
  // -> ride sequence). One active at a time, spawned every 30-90s.
  // -------------------------------------------------------------------

  const SPRITE_MIN_INTERVAL_MS = 30000;
  const SPRITE_MAX_INTERVAL_MS = 90000;
  let activeSprite = null;
  let spriteTimer = null;

  function randomBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function spawnBird() {
    const pairOffset = Math.random() < 0.5 ? 26 : 0; // occasionally a pair
    const direction = Math.random() < 0.5 ? 1 : -1;
    // The tile grid is dense (near one-screen, per layout constraints) —
    // the only reliably unobstructed band is the header strip above the
    // grid, which has no opaque background of its own. Keep birds there
    // so the sprite is actually seen rather than passing behind tiles.
    const startY = randomBetween(10, Math.min(40, height * 0.045));
    const startX = direction === 1 ? -40 : width + 40;
    const endX = direction === 1 ? width + 40 : -40;
    const bobAmp = randomBetween(10, 24);
    const duration = randomBetween(9000, 14000);
    activeSprite = {
      kind: "bird",
      direction,
      startX, endX, startY, bobAmp,
      pairOffset,
      duration,
      elapsed: 0,
    };
  }

  function spawnSurfer() {
    const direction = Math.random() < 0.5 ? 1 : -1;
    const startX = direction === 1 ? width * 0.06 : width * 0.94;
    const endX = direction === 1 ? width * 0.94 : width * 0.06;
    // Same reasoning as spawnBird: the tile grid covers nearly the whole
    // water band, so keep the surfer inside the bottom padding gutter
    // (see .dashboard-grid's 38px bottom padding in style.css) where the
    // water scenery is actually left visible beneath the tiles.
    activeSprite = {
      kind: "surfer",
      direction,
      startX, endX,
      baseY: height - 24,
      duration: randomBetween(9000, 12000),
      elapsed: 0,
    };
  }

  function scheduleNextSprite() {
    const delay = randomBetween(SPRITE_MIN_INTERVAL_MS, SPRITE_MAX_INTERVAL_MS);
    spriteTimer = setTimeout(() => {
      if (Math.random() < 0.55) spawnBird();
      else spawnSurfer();
      scheduleNextSprite();
    }, delay);
  }

  function drawBirdShape(x, y, wingPhase, scale, facing) {
    // Two curved wing strokes forming a simple chevron whose angle
    // oscillates — a genuine flap cycle, not a static glyph.
    const spread = (0.45 + 0.55 * Math.abs(Math.sin(wingPhase))) * 10 * scale;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing, 1);
    ctx.strokeStyle = "rgba(61, 28, 13, 0.75)";
    ctx.lineWidth = 1.6 * scale;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-9 * scale, spread);
    ctx.quadraticCurveTo(-3 * scale, -spread * 0.3, 0, 0);
    ctx.quadraticCurveTo(3 * scale, -spread * 0.3, 9 * scale, spread);
    ctx.stroke();
    ctx.restore();
  }

  function drawBird(sp, dtMs) {
    sp.elapsed += dtMs;
    const p = Math.min(sp.elapsed / sp.duration, 1);
    const x = sp.startX + (sp.endX - sp.startX) * p;
    const y = sp.startY + Math.sin(p * Math.PI * 3) * sp.bobAmp * 0.4 + Math.sin(sp.elapsed / 260) * 3;
    const fade = p < 0.08 ? p / 0.08 : p > 0.92 ? (1 - p) / 0.08 : 1;
    const wingPhase = sp.elapsed / 90;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, fade));
    drawBirdShape(x, y, wingPhase, 1, sp.direction);
    if (sp.pairOffset) {
      drawBirdShape(x - sp.pairOffset * sp.direction, y + 10, wingPhase + 0.8, 0.85, sp.direction);
    }
    ctx.restore();

    if (p >= 1) activeSprite = null;
  }

  function drawSurfer(sp, dtMs) {
    sp.elapsed += dtMs;
    const p = Math.min(sp.elapsed / sp.duration, 1);
    const x = sp.startX + (sp.endX - sp.startX) * p;
    const waveBob = Math.sin(sceneNowMs() / 900 + x * 0.01) * 3;

    // phase thresholds: 0-0.22 paddle, 0.22-0.34 catch, 0.34-1 ride
    let state = "ride";
    if (p < 0.22) state = "paddle";
    else if (p < 0.34) state = "catch";

    const fade = p < 0.06 ? p / 0.06 : p > 0.94 ? (1 - p) / 0.06 : 1;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, fade));
    ctx.translate(x, sp.baseY + waveBob);
    ctx.scale(sp.direction, 1);

    ctx.strokeStyle = "rgba(61, 28, 13, 0.8)";
    ctx.fillStyle = "rgba(61, 28, 13, 0.8)";
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";

    if (state === "paddle") {
      // Prone on the board, arms alternating a stroke motion.
      const strokePhase = sp.elapsed / 140;
      ctx.beginPath();
      ctx.ellipse(0, 4, 15, 3, 0, 0, Math.PI * 2);
      ctx.fill(); // board
      ctx.beginPath();
      ctx.arc(-9, 0, 2.6, 0, Math.PI * 2);
      ctx.fill(); // head
      ctx.beginPath();
      ctx.moveTo(-6, 0.5);
      ctx.lineTo(6, 1.5); // body
      ctx.stroke();
      const armY = Math.sin(strokePhase) * 5;
      ctx.beginPath();
      ctx.moveTo(-2, 1);
      ctx.lineTo(2, 1 + armY);
      ctx.stroke();
    } else if (state === "catch") {
      // Popping up from prone to standing.
      const catchP = (p - 0.22) / 0.12;
      ctx.beginPath();
      ctx.ellipse(0, 6, 15, 3, 0, 0, Math.PI * 2);
      ctx.fill(); // board
      const crouch = 12 * catchP;
      ctx.beginPath();
      ctx.arc(0, 6 - crouch - 4, 2.6, 0, Math.PI * 2);
      ctx.fill(); // head
      ctx.beginPath();
      ctx.moveTo(0, 6 - crouch);
      ctx.lineTo(0, 6);
      ctx.stroke(); // body
    } else {
      // Standing crouch riding the wave, small continuous bob for balance.
      const ridePhase = sp.elapsed / 260;
      const crouch = 12 + Math.sin(ridePhase) * 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 6, 15, 3, -0.05, 0, Math.PI * 2);
      ctx.fill(); // board, slight tilt
      ctx.beginPath();
      ctx.arc(0, 6 - crouch - 4, 2.6, 0, Math.PI * 2);
      ctx.fill(); // head
      ctx.beginPath();
      ctx.moveTo(0, 6 - crouch);
      ctx.lineTo(-2, 6 - 2); // back leg
      ctx.moveTo(0, 6 - crouch);
      ctx.lineTo(4, 6 - 1); // front leg
      ctx.moveTo(0, 6 - crouch);
      ctx.lineTo(0, 6 - crouch + 5); // torso
      ctx.stroke();
      // arms out for balance
      const armSwing = Math.sin(ridePhase) * 2;
      ctx.beginPath();
      ctx.moveTo(0, 6 - crouch + 1);
      ctx.lineTo(-6, 6 - crouch - 1 + armSwing);
      ctx.moveTo(0, 6 - crouch + 1);
      ctx.lineTo(6, 6 - crouch - 1 - armSwing);
      ctx.stroke();
      // small spray at the board's trailing edge
      ctx.save();
      ctx.globalAlpha *= 0.5;
      ctx.fillStyle = "rgba(255, 244, 224, 0.8)";
      ctx.beginPath();
      ctx.ellipse(-14, 7, 4, 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
    if (p >= 1) activeSprite = null;
  }

  function drawActiveSprite(dtMs) {
    if (!activeSprite) return;
    if (activeSprite.kind === "bird") drawBird(activeSprite, dtMs);
    else if (activeSprite.kind === "surfer") drawSurfer(activeSprite, dtMs);
  }

  // -------------------------------------------------------------------
  // Main loop — throttled rAF with a Page Visibility pause.
  // -------------------------------------------------------------------

  let lastFrameTime = 0;
  let rafId = null;

  function sceneNowMs() {
    return performance.now() - sceneStart;
  }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const elapsedSinceLast = now - lastFrameTime;
    if (elapsedSinceLast < FRAME_INTERVAL_MS) return;
    const dtMs = lastFrameTime ? elapsedSinceLast : FRAME_INTERVAL_MS;
    lastFrameTime = now;

    const t = sceneNowMs();
    ctx.clearRect(0, 0, width, height);
    drawSky(t);
    const sun = drawSun(t);
    drawWater(t, sun);
    drawClouds(dtMs / 1000);
    drawActiveSprite(dtMs);
  }

  function start() {
    if (rafId != null) return;
    lastFrameTime = 0;
    rafId = requestAnimationFrame(frame);
  }

  function stop() {
    if (rafId != null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else start();
  });

  start();
  scheduleNextSprite();
})();
