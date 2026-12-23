(() => {
  "use strict";

  const config = globalThis.BALLOON_SHOT_CONFIG;
  const physics = globalThis.createBalloonPhysics(config);
  const $ = (id) => document.getElementById(id);
  const canvas = $("gameCanvas");
  const ctx = canvas.getContext("2d");
  const game = $("game");
  const resultDialog = $("resultDialog");
  const helpDialog = $("helpDialog");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const numberFormat = new Intl.NumberFormat("zh-CN");
  const compactFormat = new Intl.NumberFormat("zh-CN", { notation: "compact", maximumFractionDigits: 1 });
  let width = 0;
  let height = 0;
  let scale = 1;
  let originY = 0;
  let previousTime = null;
  let aim = { phase: -Math.PI / 2, hold: 0 };
  let mode = "aiming";
  let angle = -90;
  let shot = null;
  let elapsed = 0;
  let distance = config.needleLength;
  let cameraY = 0;
  let score = 0;
  let comboTime = 0;
  let finishDelay = 0;
  let celebrationTime = 0;
  let celebrationPlayed = false;
  let celebrationStage = -1;
  let particles = [];
  let trails = [];
  let soundEnabled = false;
  let audioContext = null;
  let record = readRecord();

  function readRecord() {
    try {
      const saved = JSON.parse(localStorage.getItem(config.storageKey));
      if (saved && typeof saved.perfect === "boolean" && Number.isSafeInteger(saved.score) && saved.score >= 0) {
        return { score: saved.perfect ? config.scoreLimit : Math.min(config.scoreLimit, saved.score), perfect: saved.perfect };
      }
    } catch { /* 存储被禁用时仍然可以正常游玩。 */ }
    return { score: 0, perfect: false };
  }

  function formatScore(value, compact = false) {
    if (value === Infinity) return "∞";
    return (compact && value >= 100000 ? compactFormat : numberFormat).format(value);
  }

  function formatAngle(value) {
    const absolute = Math.abs(value);
    if (absolute < 1e-9) return "0.00";
    if (absolute < 1e-6) return absolute.toExponential(2);
    let digits = absolute < .01 ? Math.min(8, Math.ceil(-Math.log10(absolute)) + 2) : 2;
    // 避免合格的 0.999…° 被四舍五入成 1.00°。
    while (absolute < config.perfectAngle && Number(absolute.toFixed(digits)) >= config.perfectAngle) {
      if (digits >= 8) return String(absolute);
      digits++;
    }
    return absolute.toFixed(digits);
  }

  function direction(value) {
    return Math.abs(value) < 1e-9 ? "正中" : value < 0 ? "向左" : "向右";
  }

  function updateAngle() {
    $("angleValue").textContent = formatAngle(angle);
    $("angleDirection").textContent = direction(angle) + (mode === "aiming" ? " · 自动摆动" : " · 发射角已锁定");
    $("meterNeedle").style.left = `${50 + angle / 1.8}%`;
  }

  function updateScore() {
    $("scoreValue").textContent = celebrationPlayed ? "∞" : formatScore(score, true);
    $("scoreValue").title = celebrationPlayed ? "终极目标达成 · 无限贯穿" : formatScore(score);
    $("scoreUnit").textContent = celebrationPlayed ? "无限贯穿" : "个";
    $("scoreLabel").innerHTML = celebrationPlayed ? '终极成就 <span>ULTIMATE</span>' : '本局连破 <span>POPPED</span>';
  }

  function resize() {
    const rect = game.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    scale = Math.max(.38, Math.min(1.1, (height - 190) / 650, width / 520));
    originY = height - (height <= 650 ? 152 : 187);
  }

  function playTone(frequency, duration, volume, type = "sine", endFrequency = frequency) {
    if (!soundEnabled || !audioContext || audioContext.state !== "running") return;
    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(.001, now + duration);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  function launch() {
    if (mode !== "aiming" || helpDialog.open || resultDialog.open) return;
    shot = physics.createShot(angle);
    mode = "flying";
    elapsed = 0;
    finishDelay = 0;
    distance = config.needleLength;
    $("fireButton").disabled = true;
    $("fireText").textContent = "飞行中";
    $("angleLabel").innerHTML = '发射角度 <span>ANGLE</span>';
    $("statusText").textContent = shot.perfect ? "偏角小于 1°，无限贯穿已启动" : "针已发射，等待结果";
    $("centerHint").style.opacity = "0";
    $("columnNote").style.opacity = "0";
    $("announcement").textContent = `已发射，${direction(angle)} ${formatAngle(angle)} 度。`;
    if (audioContext?.state === "suspended") audioContext.resume().catch(() => {});
    playTone(560, .14, .06, "triangle", 1200);
    updateAngle();
  }

  function popBalloon(index) {
    const y = config.firstBalloonHeight + index * config.balloonSpacing;
    const color = config.colors[index % config.colors.length];
    const count = reducedMotion ? 3 : 13;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 60 + Math.random() * 140;
      particles.push({ x: Math.cos(a) * 9, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: .6, color, rotation: a });
    }
    particles = particles.slice(-130);
  }

  function finish() {
    if (mode !== "flying" && mode !== "celebrating") return;
    mode = "result";
    score = shot.total;
    updateScore();
    const newRecord = score > record.score || (shot.perfect && !record.perfect && score === record.score);
    if (newRecord) {
      record = { score, perfect: shot.perfect };
      try { localStorage.setItem(config.storageKey, JSON.stringify(record)); } catch { /* 仅保存到当前会话。 */ }
    }
    const best = record.perfect ? Infinity : record.score;
    $("bestValue").textContent = formatScore(best, true);
    $("bestValue").title = formatScore(best);
    $("resultScore").textContent = celebrationPlayed ? "∞" : formatScore(score);
    $("resultScoreUnit").textContent = celebrationPlayed ? "无限贯穿" : "个气球";
    $("resultScore").style.fontSize = score > 999999 ? "48px" : "";
    $("resultBest").textContent = formatScore(best, true);
    $("resultBest").title = formatScore(best);
    $("resultBestUnit").textContent = record.perfect ? "无限贯穿" : "个气球";
    $("resultAngleLabel").textContent = celebrationPlayed ? "中线误差" : "发射角度";
    $("resultAngle").textContent = `${formatAngle(shot.angle)}°`;
    $("resultDirection").textContent = celebrationPlayed ? `小于 1° · ${direction(shot.angle)}` : direction(shot.angle);
    $("recordBadge").hidden = !newRecord;
    $("recordBadge").textContent = celebrationPlayed ? "最高成就已解锁" : "新的个人纪录";
    $("resultKicker").textContent = celebrationPlayed ? "ULTIMATE PRECISION / INFINITY" : newRecord ? "NEW PERSONAL BEST" : "SHOT COMPLETE";
    $("resultTitle").textContent = celebrationPlayed ? "终极目标达成" : score === 0 ? "差一点，再瞄准些。" : score < 5 ? "扎破了，继续挑战！" : score < 20 ? "这一针，漂亮！" : "一针到底，势不可挡！";
    $("resultCopy").textContent = celebrationPlayed ? `发射误差仅 ${formatAngle(shot.angle)}°，已控制在 1° 以内。这一针，突破计数的极限，贯穿无尽。` : score === 0 ? "这次没有碰到气球。等针更靠近中线时发射试试。" : "越接近 0°，越能一针到底。";
    if (celebrationPlayed) resultDialog.classList.add("legendary");
    $("warpOverlay").hidden = true;
    $("statusText").textContent = celebrationPlayed ? "终极目标达成 · 无限贯穿" : "本局结束";
    $("combo").classList.remove("visible");
    $("announcement").textContent = celebrationPlayed ? `终极目标达成，无限贯穿！中线误差 ${formatAngle(shot.angle)} 度，小于 1 度。` : `本局结束，扎破 ${formatScore(score)} 个气球，发射角度${direction(shot.angle)} ${formatAngle(shot.angle)} 度。`;
    resultDialog.showModal();
    $("retryButton").focus({ preventScroll: true });
    if (newRecord) playTone(880, .45, .055, "sine", 1320);
  }

  function restart() {
    if (resultDialog.open) resultDialog.close();
    mode = "aiming";
    aim = { phase: -Math.PI / 2, hold: 0 };
    angle = -90;
    score = 0;
    shot = null;
    cameraY = 0;
    particles = [];
    trails = [];
    celebrationTime = 0;
    celebrationPlayed = false;
    celebrationStage = -1;
    game.classList.remove("celebrating");
    resultDialog.classList.remove("legendary");
    $("warpOverlay").hidden = true;
    distance = config.needleLength;
    previousTime = null;
    $("fireButton").disabled = false;
    $("fireText").textContent = "发射";
    $("angleLabel").innerHTML = '当前角度 <span>ANGLE</span>';
    $("statusText").textContent = "等待发射";
    $("centerHint").style.opacity = "1";
    $("columnNote").style.opacity = "1";
    $("announcement").textContent = "新的一局，等待发射。";
    $("fireButton").focus({ preventScroll: true });
    updateScore();
    updateAngle();
  }

  function update(dt) {
    if (mode === "aiming") {
      aim = physics.advanceAim(aim, dt);
      angle = aim.angle;
      updateAngle();
    }
    if (mode === "flying") {
      elapsed += dt;
      distance = physics.travelAtTime(elapsed);
      const nextScore = Math.min(config.scoreLimit, physics.countHits(shot, distance));
      if (nextScore > score) {
        const from = Math.max(score, nextScore - 4);
        for (let i = from; i < nextScore; i++) popBalloon(i);
        score = nextScore;
        updateScore();
        comboTime = .65;
        $("combo").innerHTML = `${formatScore(score, true)}<small>连破 COMBO</small>`;
        $("combo").classList.add("visible");
        playTone(360 + Math.min(score, 25) * 38, .1, .045, "sine", 200);
      }
      const needleHeight = distance * shot.dy;
      const followLine = Math.max(100, (originY - height * .52) / scale);
      cameraY = Math.max(0, needleHeight - followLine);
      if (!reducedMotion) {
        trails.push({ x: shot.dx * distance, y: needleHeight });
        trails = trails.slice(-9);
      }
      const endDistance = shot.total > 0
        ? physics.hitDistance(shot, shot.total - 1) + config.balloonRadiusY * 2.8
        : 580;
      if (score >= config.scoreLimit) {
        startCelebration();
      } else if (distance >= endDistance) {
        finishDelay += dt;
        if (finishDelay >= .38) finish();
      }
      if (mode === "flying") $("statusText").textContent = shot.perfect ? "完美航线锁定 · 正在突破极限" : elapsed > 2.5 && score > 10 ? "长连击演出加速中" : "针已发射，等待结果";
    } else if (mode === "celebrating") {
      celebrationTime += dt;
      updateCelebration();
    }
    comboTime -= dt;
    if (comboTime <= 0) $("combo").classList.remove("visible");
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 200 * dt; p.life -= dt; p.rotation += dt * 4; }
    particles = particles.filter((p) => p.life > 0);
  }

  function screenY(y) { return originY - (y - cameraY) * scale; }

  function celebrationDuration() {
    return reducedMotion ? config.reducedCelebrationDuration : config.celebrationDuration;
  }

  function startCelebration() {
    mode = "celebrating";
    score = config.scoreLimit;
    celebrationTime = 0;
    celebrationPlayed = true;
    celebrationStage = -1;
    particles = [];
    trails = [];
    updateScore();
    $("warpOverlay").hidden = false;
    $("skipCelebrationButton").disabled = true;
    game.classList.add("celebrating");
    $("announcement").textContent = `中线误差 ${formatAngle(shot.angle)} 度，小于 1 度。终极目标达成！开启无限贯穿庆典。`;
    playTone(120, 1.1, .07, "triangle", 1200);
    updateCelebration();
  }

  function updateCelebration() {
    const progress = Math.min(1, celebrationTime / celebrationDuration());
    $("warpProgress").style.width = `${progress * 100}%`;
    const skipButton = $("skipCelebrationButton");
    const wasDisabled = skipButton.disabled;
    skipButton.disabled = celebrationTime < .8;
    if (wasDisabled && !skipButton.disabled) skipButton.focus({ preventScroll: true });
    const stage = progress < .14 ? 0 : progress < .74 ? 1 : 2;
    if (stage !== celebrationStage) {
      celebrationStage = stage;
      const copy = [
        ["ULTIMATE PRECISION", "终极目标达成", `中线误差 ${formatAngle(shot.angle)}°，已控制在 1° 以内。`],
        ["LIGHTSPEED / INFINITY", "无限贯穿", "这一针，已超越终点。"],
        ["PERFECT SHOT / LEGENDARY", "一针封神", "以毫厘之准，贯穿无尽。"],
      ][stage];
      $("warpKicker").textContent = copy[0];
      $("warpTitle").textContent = copy[1];
      $("warpCopy").textContent = copy[2];
      if (stage > 0) playTone(stage === 1 ? 260 : 880, .65, .055, "sine", stage === 1 ? 1600 : 1320);
    }
    if (progress >= 1) finish();
  }

  function smooth(value) {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  }

  function drawWarpBurst(x, y, radius, progress, color, count = 22) {
    if (progress <= 0 || progress >= 1) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = (1 - progress) * .7;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(x, y, radius * progress, radius * progress * .55, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const a = i * 2.399963;
      const r = radius * (.15 + progress * .85) * (.5 + (i % 7) / 12);
      ctx.save(); ctx.translate(x + Math.cos(a) * r, y + Math.sin(a) * r * .8); ctx.rotate(a);
      ctx.fillRect(-2, -1, 5 + progress * 10, 1.5 + (i % 3)); ctx.restore();
    }
    ctx.restore();
  }

  function drawCelebration() {
    const t = celebrationTime;
    const progress = Math.min(1, t / celebrationDuration());
    const charge = smooth(progress / .17);
    const speed = smooth((progress - .1) / .3);
    const finale = smooth((progress - .73) / .27);
    const cx = width / 2;
    const cy = height * .43;
    const reach = Math.hypot(width, height) * .7;
    const tip = cy + height * .065;
    const tail = height * .78;

    ctx.fillStyle = "#07111e"; ctx.fillRect(0, 0, width, height);
    const atmosphere = ctx.createRadialGradient(cx, cy, 5, cx, cy, reach);
    atmosphere.addColorStop(0, `rgba(95, 244, 198, ${.13 + charge * .16})`);
    atmosphere.addColorStop(.3, "rgba(30, 94, 103, .15)");
    atmosphere.addColorStop(.65, "rgba(43, 34, 83, .12)");
    atmosphere.addColorStop(1, "rgba(7, 17, 30, 0)");
    ctx.fillStyle = atmosphere; ctx.fillRect(0, 0, width, height);

    // 从消失点向四周拉伸星光，形成高速穿越的纵深。
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < (reducedMotion ? 18 : 112); i++) {
      const a = i * 2.399963;
      const seed = Math.sin(i * 12.9898 + .4) * 43758.5453;
      const moving = seed - Math.floor(seed) + (reducedMotion ? 0 : t * (.09 + speed * .47));
      const depth = moving - Math.floor(moving);
      const r = 20 + depth * depth * reach;
      const length = reducedMotion ? 3 : (6 + depth * depth * 190) * (.15 + speed) * (1 - finale * .5);
      const ax = Math.cos(a);
      const ay = Math.sin(a);
      ctx.globalAlpha = (.13 + depth * .6) * (.3 + charge * .7);
      ctx.strokeStyle = config.colors[i % config.colors.length];
      ctx.lineWidth = .6 + depth * 1.7;
      ctx.beginPath(); ctx.moveTo(cx + ax * r, cy + ay * r * .85); ctx.lineTo(cx + ax * (r + length), cy + ay * (r + length) * .85); ctx.stroke();
    }
    ctx.restore();

    ctx.save(); ctx.globalCompositeOperation = "lighter";
    const beam = ctx.createLinearGradient(0, tip, 0, height);
    beam.addColorStop(0, `rgba(218,255,238,${.2 + charge * .55})`);
    beam.addColorStop(.45, "rgba(124,255,202,.16)");
    beam.addColorStop(1, "rgba(124,255,202,0)");
    ctx.fillStyle = beam;
    const beamWidth = (width <= 700 ? 60 : 105) * (.3 + speed * .7);
    ctx.beginPath(); ctx.moveTo(cx, tip - 25); ctx.lineTo(cx + beamWidth, height); ctx.lineTo(cx - beamWidth, height); ctx.closePath(); ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = i === 0 ? "#d9ffea" : "#aaf0cc";
      ctx.globalAlpha = (.22 - i * .06) * charge;
      ctx.lineWidth = 2 + i * 4;
      ctx.beginPath(); ctx.moveTo(cx, tip); ctx.lineTo(cx, height + 60); ctx.stroke();
    }
    ctx.restore();

    // 气球沿中线冲向针尖，触碰后变成多色爆裂与冲击环。
    const burstCount = reducedMotion ? 3 : 11;
    for (let i = 0; i < burstCount; i++) {
      const moving = i / burstCount + (reducedMotion ? .12 : t * (.28 + speed * 1.9));
      const cycle = moving - Math.floor(moving);
      const color = config.colors[i % config.colors.length];
      if (cycle < .7) {
        const approach = cycle / .7;
        const y = cy - height * .16 + approach * height * .225;
        const r = (5 + approach * approach * 24) * (width <= 700 ? .8 : 1);
        ctx.save(); ctx.globalAlpha = (.18 + approach * .65) * charge;
        ctx.fillStyle = color; ctx.shadowBlur = 15; ctx.shadowColor = color;
        ctx.beginPath(); ctx.ellipse(cx, y, r * .85, r, 0, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0; ctx.fillStyle = "#ffffff66";
        ctx.beginPath(); ctx.ellipse(cx - r * .3, y - r * .3, r * .13, r * .25, .4, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      } else {
        drawWarpBurst(cx, tip, Math.min(width * .4, 200), (cycle - .7) / .3, color, reducedMotion ? 5 : 22);
      }
    }

    // 光束中的金属针，头部始终向前，尾部留下一条长长的光轨。
    ctx.save();
    const metal = ctx.createLinearGradient(cx - 6, 0, cx + 6, 0);
    metal.addColorStop(0, "#5f9c99"); metal.addColorStop(.42, "#f4fff9"); metal.addColorStop(.58, "#ffffff"); metal.addColorStop(1, "#77c5b6");
    ctx.fillStyle = metal; ctx.shadowBlur = 25 + charge * 20; ctx.shadowColor = "#aaf0cc";
    ctx.beginPath(); ctx.moveTo(cx, tip - 26); ctx.lineTo(cx + 4, tip + 20); ctx.lineTo(cx + 5, tail - 12); ctx.quadraticCurveTo(cx, tail + 10, cx - 5, tail - 12); ctx.lineTo(cx - 4, tip + 20); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = "#245d5c"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(cx, tail - 23, 1.7, 10, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    if (progress > .73) {
      drawWarpBurst(cx, tip, reach * .8, Math.min(.98, finale), "#f0dca3", reducedMotion ? 12 : 64);
      ctx.save(); ctx.globalAlpha = finale * .3; ctx.strokeStyle = "#e8d799"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(cx, tip, 55 + finale * width * .22, 55 + finale * width * .22, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
  }

  function drawBackground() {
    ctx.fillStyle = "#c6e7e014";
    const grid = 32;
    const offset = (cameraY * scale * .12) % grid;
    for (let x = width / 2 % grid; x < width; x += grid) {
      for (let y = 105 + offset; y < height - 130; y += grid) {
        ctx.beginPath(); ctx.arc(x, y, .7, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.save();
    const gradient = ctx.createLinearGradient(0, 105, 0, originY);
    gradient.addColorStop(0, "#b1f3ce00"); gradient.addColorStop(.4, "#b1f3ce12"); gradient.addColorStop(1, "#b1f3ce30");
    ctx.strokeStyle = gradient;
    ctx.setLineDash([3, 9]);
    ctx.beginPath(); ctx.moveTo(width / 2, 110); ctx.lineTo(width / 2, Math.min(height - 150, screenY(0))); ctx.stroke();
    ctx.restore();
  }

  function drawBalloon(index) {
    const y = config.firstBalloonHeight + index * config.balloonSpacing;
    const py = screenY(y);
    const rx = config.balloonRadiusX;
    const ry = config.balloonRadiusY;
    if (py < 80 - (ry + 30) * scale || py > height - 100) return;
    ctx.save();
    ctx.translate(width / 2, py);
    ctx.scale(scale, scale);
    const color = config.colors[index % config.colors.length];
    ctx.strokeStyle = `${color}45`;
    ctx.lineWidth = 1;
    const stringLength = Math.max(10, Math.min(32, config.balloonSpacing - ry * 2 - 6));
    ctx.beginPath(); ctx.moveTo(0, ry + 5); ctx.bezierCurveTo(10, ry + stringLength * .5, -10, ry + stringLength * .8, -3, ry + stringLength); ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(0, ry - 2); ctx.lineTo(-5, ry + 7); ctx.quadraticCurveTo(0, ry + 5, 5, ry + 7); ctx.closePath(); ctx.fill();
    const body = ctx.createRadialGradient(-rx * .42, -ry * .49, 0, rx * .14, ry * .18, Math.max(rx, ry) * 1.45);
    body.addColorStop(0, color); body.addColorStop(.5, color); body.addColorStop(1, `${color}85`);
    ctx.fillStyle = body;
    ctx.shadowBlur = 22; ctx.shadowColor = `${color}18`;
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#ffffff23"; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = "#ffffff62";
    ctx.beginPath(); ctx.ellipse(-rx * .36, -ry * .44, rx / 6, ry * .27, .5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffffff18";
    ctx.beginPath(); ctx.ellipse(rx * .31, ry * .29, rx * .47, ry * .49, .4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#9db1c155"; ctx.font = '11px "Segoe UI", sans-serif';
    ctx.textAlign = "left"; ctx.fillText(String(index + 1).padStart(2, "0"), rx + 20, 4);
    ctx.restore();
  }

  function drawLauncher() {
    const y = screenY(0);
    if (y > height + 140) return;
    ctx.save(); ctx.translate(width / 2, y); ctx.scale(scale, scale);
    ctx.strokeStyle = "#a9c7c62d"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, 110, -Math.PI, 0); ctx.stroke();
    for (let a = -90; a <= 90; a += 10) {
      const r = a * Math.PI / 180;
      const inner = a % 30 === 0 ? 100 : 105;
      ctx.strokeStyle = a === 0 ? "#b1f3ce99" : "#a9c7c637";
      ctx.beginPath(); ctx.moveTo(Math.sin(r) * inner, -Math.cos(r) * inner); ctx.lineTo(Math.sin(r) * 114, -Math.cos(r) * 114); ctx.stroke();
    }
    ctx.fillStyle = "#78909c"; ctx.font = '11px "Segoe UI", sans-serif'; ctx.textAlign = "center";
    ctx.fillText("90°", -131, 5); ctx.fillText("90°", 131, 5); ctx.fillStyle = "#b1f3ceaa"; ctx.fillText("0°", 0, -126);
    if (mode === "aiming") {
      const a = angle * Math.PI / 180;
      ctx.setLineDash([3, 6]); ctx.strokeStyle = "#b1f3ce35";
      ctx.beginPath(); ctx.moveTo(Math.sin(a) * 96, -Math.cos(a) * 96); ctx.lineTo(Math.sin(a) * 160, -Math.cos(a) * 160); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.fillStyle = "#142a34"; ctx.strokeStyle = "#b1f3ce44";
    ctx.beginPath(); ctx.ellipse(0, 11, 24, 7, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#7da69c"; ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawNeedle() {
    const flying = mode !== "aiming" && shot;
    const a = (flying ? shot.perfect ? 0 : shot.angle : angle) * Math.PI / 180;
    const tipDistance = flying ? distance : config.needleLength;
    const x = Math.sin(a) * tipDistance;
    const y = Math.cos(a) * tipDistance;
    if (flying && trails.length > 1) {
      ctx.save(); ctx.strokeStyle = "#b1f3ce25"; ctx.lineWidth = 2 * scale; ctx.beginPath();
      trails.forEach((p, i) => { const args = [width / 2 + p.x * scale, screenY(p.y)]; if (i === 0) ctx.moveTo(...args); else ctx.lineTo(...args); });
      ctx.stroke(); ctx.restore();
    }
    ctx.save(); ctx.translate(width / 2 + x * scale, screenY(y)); ctx.rotate(a); ctx.scale(scale, scale);
    const gradient = ctx.createLinearGradient(-3, 0, 3, 0);
    gradient.addColorStop(0, "#8ba9ad"); gradient.addColorStop(.5, "#ffffff"); gradient.addColorStop(1, "#91b7b6");
    ctx.fillStyle = gradient; ctx.shadowColor = "#b1f3ce66"; ctx.shadowBlur = 12;
    const length = config.needleLength;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(3, 21); ctx.lineTo(2, length - 6); ctx.quadraticCurveTo(0, length + 1, -2, length - 6); ctx.lineTo(-3, 21); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = "#294b55"; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.ellipse(0, length - 12, 1.1, 5, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    if (celebrationPlayed && (mode === "celebrating" || mode === "result")) {
      drawCelebration();
      return;
    }
    drawBackground();
    ctx.save();
    // 窄屏上为分数和角度留出完整区域。
    const topClip = height <= 500 ? 80 : width <= 700 ? Math.min(275, height * .4) : 160;
    ctx.beginPath(); ctx.rect(0, topClip, width, Math.max(0, height - 130 - topClip)); ctx.clip();
    const popped = score;
    const low = Math.max(popped, Math.floor((cameraY + (originY - height) / scale - config.firstBalloonHeight) / config.balloonSpacing) - 1, 0);
    const high = Math.max(low, Math.ceil((cameraY + originY / scale - config.firstBalloonHeight) / config.balloonSpacing) + 1);
    for (let index = low; index <= high; index++) drawBalloon(index);
    ctx.restore();
    drawLauncher();
    for (const p of particles) {
      ctx.save(); ctx.globalAlpha = Math.max(0, p.life / .6); ctx.translate(width / 2 + p.x * scale, screenY(p.y)); ctx.rotate(p.rotation); ctx.fillStyle = p.color; ctx.fillRect(-3 * scale, -2 * scale, 6 * scale, 4 * scale); ctx.restore();
    }
    drawNeedle();
  }

  function frame(time) {
    const dt = previousTime === null ? 0 : Math.min((time - previousTime) / 1000, .05);
    previousTime = time;
    if (!document.hidden && !helpDialog.open && mode !== "result") update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  $("fireButton").addEventListener("click", launch);
  $("retryButton").addEventListener("click", restart);
  $("skipCelebrationButton").addEventListener("click", () => {
    if (mode === "celebrating" && celebrationTime >= .8) finish();
  });
  $("helpButton").addEventListener("click", () => helpDialog.showModal());
  $("closeHelpButton").addEventListener("click", () => helpDialog.close());
  helpDialog.addEventListener("close", () => { previousTime = null; $("helpButton").focus({ preventScroll: true }); });
  resultDialog.addEventListener("cancel", (event) => { event.preventDefault(); restart(); });
  $("soundButton").addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    if (soundEnabled) {
      try {
        audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
        audioContext.resume().catch(() => {});
      } catch { soundEnabled = false; }
    }
    $("soundButton").setAttribute("aria-pressed", String(soundEnabled));
    $("soundButton").setAttribute("aria-label", soundEnabled ? "关闭音效" : "开启音效");
    $("soundWaves").setAttribute("d", soundEnabled ? "M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" : "m16 9 5 6m0-6-5 6");
  });
  document.addEventListener("keydown", (event) => {
    if (event.code !== "Space" || event.repeat || event.altKey || event.ctrlKey || event.metaKey || helpDialog.open) return;
    const target = event.target;
    if (target instanceof HTMLElement && target.closest("a, input, select, textarea, button") && !["fireButton", "retryButton"].includes(target.id)) return;
    event.preventDefault();
    if (mode === "result") restart(); else launch();
  });
  document.addEventListener("visibilitychange", () => { previousTime = null; });
  new ResizeObserver(resize).observe(game);
  $("bestValue").textContent = record.perfect ? "∞" : formatScore(record.score, true);
  $("bestValue").title = record.perfect ? "终极目标达成 · 无限贯穿" : formatScore(record.score);
  resize(); updateAngle(); requestAnimationFrame(frame);
})();
