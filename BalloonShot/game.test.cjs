const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// 执行真实游戏脚本和逐帧更新；只替换画布、浏览器输入和存储。
function createGame({ storageBlocked = false, reducedMotion = true, previousRecord = null, fps = 60 } = {}) {
  class Element {
    constructor(id) { this.id = id; this.textContent = ""; this.style = {}; this.open = false; this.listeners = {}; this.classList = { add() {}, remove() {} }; }
    addEventListener(type, callback) { this.listeners[type] = callback; }
    setAttribute() {}
    focus() {}
    showModal() { this.open = true; }
    close() { this.open = false; this.listeners.close?.(); }
    getBoundingClientRect() { return { width: 1090, height: 900 }; }
    closest() { return this; }
    click() { this.listeners.click?.(); }
  }
  const elements = new Map();
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, new Element(id));
    return elements.get(id);
  };
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, { get: (_target, key) => key.startsWith("create") ? () => gradient : () => {}, set: () => true });
  get("gameCanvas").getContext = () => ctx;
  const saved = new Map(previousRecord ? [["balloon-shot-record-v1", JSON.stringify(previousRecord)]] : []);
  const context = vm.createContext({
    console, Intl, Math, Number, Object, TypeError, HTMLElement: Element,
    document: { getElementById: get, addEventListener() {}, hidden: false },
    localStorage: {
      getItem(key) { if (storageBlocked) throw Error("blocked"); return saved.get(key) ?? null; },
      setItem(key, value) { if (storageBlocked) throw Error("blocked"); saved.set(key, value); },
    },
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: reducedMotion }),
    ResizeObserver: class { observe() {} },
    requestAnimationFrame: (callback) => { context.nextFrame = callback; },
  });
  for (const name of ["config.js", "physics.js", "game.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, name), "utf8"), context, { timeout: 1000 });
  }
  let time = 0;
  function frame() {
    time += 1000 / fps;
    context.testTime = time;
    // 回归保护：逐帧绘制和庆祝动画不能阻塞页面。
    vm.runInContext("nextFrame(testTime)", context, { timeout: 1000 });
  }
  function advance(seconds) { for (let i = 0; i < Math.ceil(seconds * fps); i++) frame(); }
  return { get, frame, advance, saved };
}

test("500触发无限成就庆典，显示精度而非数量，重试恢复正常", () => {
  const game = createGame({ reducedMotion: false });
  for (let i = 0; i < 180 && game.get("angleValue").textContent !== "0.00"; i++) game.frame();
  assert.equal(game.get("angleValue").textContent, "0.00");
  game.get("fireButton").click();
  assert.equal(game.get("fireButton").disabled, true);
  for (let i = 0; i < 600 && game.get("warpOverlay").hidden !== false; i++) game.frame();
  assert.equal(game.get("scoreValue").textContent, "∞");
  assert.equal(game.get("warpTitle").textContent, "终极目标达成");
  assert.match(game.get("warpCopy").textContent, /0\.00°.*1°/);
  assert.equal(game.get("warpOverlay").hidden, false);
  assert.equal(game.get("resultDialog").open, false);
  game.advance(2);
  assert.equal(game.get("warpTitle").textContent, "无限贯穿");
  assert.equal(game.get("scoreValue").textContent, "∞");
  assert.equal(game.get("resultDialog").open, false);
  game.advance(4);
  assert.equal(game.get("resultDialog").open, true);
  assert.equal(game.get("warpOverlay").hidden, true);
  assert.equal(game.get("resultScore").textContent, "∞");
  assert.equal(game.get("resultScoreUnit").textContent, "无限贯穿");
  assert.equal(game.get("resultTitle").textContent, "终极目标达成");
  assert.equal(game.get("resultAngleLabel").textContent, "中线误差");
  assert.equal(game.get("resultAngle").textContent, "0.00°");
  assert.equal(game.get("statusText").textContent, "终极目标达成 · 无限贯穿");
  assert.doesNotMatch(game.get("announcement").textContent, /500/);
  assert.equal(JSON.parse([...game.saved.values()][0]).score, 500);
  assert.equal(JSON.parse([...game.saved.values()][0]).perfect, true);
  game.advance(1);
  game.get("retryButton").click();
  assert.equal(game.get("resultDialog").open, false);
  assert.equal(game.get("scoreValue").textContent, "0");
  assert.equal(game.get("fireButton").disabled, false);
  assert.equal(game.get("scoreUnit").textContent, "个");
  assert.equal(game.get("bestValue").textContent, "∞");
  assert.equal(game.get("warpOverlay").hidden, true);
  game.get("fireButton").click();
  game.advance(2);
  assert.equal(game.get("resultScore").textContent, "0");
  assert.equal(game.get("resultScoreUnit").textContent, "个气球");
  assert.equal(game.get("resultAngleLabel").textContent, "发射角度");
  assert.equal(game.get("resultBest").textContent, "∞");
  assert.equal(game.get("resultBestUnit").textContent, "无限贯穿");
});

test("非零但小于1°同样达成无限成就，并保留实际误差", () => {
  const game = createGame({ fps: 240 });
  for (let i = 0; i < 480; i++) {
    game.frame();
    const angle = Number(game.get("angleValue").textContent);
    if (angle > .1 && angle < 1) break;
  }
  const launchAngle = game.get("angleValue").textContent;
  assert.ok(Number(launchAngle) > .1 && Number(launchAngle) < 1);
  game.get("fireButton").click();
  game.advance(7);
  assert.equal(game.get("resultScore").textContent, "∞");
  assert.equal(game.get("resultAngle").textContent, `${launchAngle}°`);
  assert.ok(game.get("resultCopy").textContent.includes(`${launchAngle}°`));
  assert.match(game.get("resultDirection").textContent, /小于 1°/);
});

test("庆典可以跳至成就，旧版无限纪录仍然显示∞", () => {
  const game = createGame({ previousRecord: { score: 0, perfect: true } });
  assert.equal(game.get("bestValue").textContent, "∞");
  for (let i = 0; i < 180 && game.get("angleValue").textContent !== "0.00"; i++) game.frame();
  game.get("fireButton").click();
  for (let i = 0; i < 600 && game.get("warpOverlay").hidden !== false; i++) game.frame();
  game.get("skipCelebrationButton").click();
  assert.equal(game.get("resultDialog").open, false);
  game.advance(1);
  game.get("skipCelebrationButton").click();
  assert.equal(game.get("resultDialog").open, true);
  assert.equal(game.get("resultBest").textContent, "∞");
});

test("普通命中与失手均能结束，结算数量来自真实碰撞", () => {
  const game = createGame();
  for (let i = 0; i < 180; i++) {
    game.frame();
    const angle = Number(game.get("angleValue").textContent);
    if (angle > 1 && angle < 2) break;
  }
  game.get("fireButton").click();
  game.advance(4);
  assert.equal(game.get("resultDialog").open, true);
  assert.ok(Number(game.get("resultScore").textContent) > 0);
  assert.notEqual(game.get("resultScore").textContent, "∞");
  const best = game.get("bestValue").textContent;
  game.get("retryButton").click();
  game.get("fireButton").click();
  game.advance(2);
  assert.equal(game.get("resultScore").textContent, "0");
  assert.equal(game.get("bestValue").textContent, best);
});

test("玩法说明暂停摆针，存储不可用时仍能完成一局", () => {
  const game = createGame({ storageBlocked: true });
  game.advance(.4);
  game.get("helpButton").click();
  const pausedAngle = game.get("angleValue").textContent;
  game.advance(3);
  assert.equal(game.get("angleValue").textContent, pausedAngle);
  game.get("closeHelpButton").click();
  game.get("fireButton").click();
  game.advance(2);
  assert.equal(game.get("resultDialog").open, true);
});
