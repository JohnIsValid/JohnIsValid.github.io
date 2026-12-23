const { test } = require("node:test");
const assert = require("node:assert/strict");
require("./config.js");
const physics = require("./physics.js")(globalThis.BALLOON_SHOT_CONFIG);
const config = globalThis.BALLOON_SHOT_CONFIG;

test("正中进入500连破，左右水平发射均为零分", () => {
  assert.equal(physics.createShot(0).total, config.scoreLimit);
  assert.equal(physics.createShot(-90).total, 0);
  assert.equal(physics.createShot(90).total, 0);
  assert.equal(physics.createShot(45).total, 0);
  assert.throws(() => physics.createShot(NaN), TypeError);
});

test("角度不取整：左右对称，越靠近中线命中越多", () => {
  let previous = 0;
  for (const angle of [15, 9, 5, 2, 1, .1, .001]) {
    const shot = physics.createShot(angle);
    assert.equal(shot.total, physics.createShot(-angle).total);
    assert.ok(shot.total >= previous);
    assert.equal(shot.perfect, angle < config.perfectAngle);
    previous = shot.total;
  }
});

test("偏角严格小于1°才进入贯穿，保留实际角度且500封顶", () => {
  for (const angle of [-.999999, -.5, 0, .5, .999999]) {
    const shot = physics.createShot(angle);
    assert.equal(shot.perfect, true);
    assert.equal(shot.angle, angle);
    assert.equal(shot.dx, 0);
    assert.equal(shot.total, 500);
    assert.equal(physics.countHits(shot, 1e12), 500);
  }
  for (const angle of [-1, 1, -1.000001, 1.000001]) {
    const shot = physics.createShot(angle);
    assert.equal(shot.perfect, false);
    assert.ok(shot.total < 500);
  }
});

test("第一只气球的擦边也计分，略偏出则不计分", () => {
  const tangent = Math.atan(config.balloonRadiusX / Math.sqrt(config.firstBalloonHeight ** 2 - config.balloonRadiusY ** 2)) * 180 / Math.PI;
  assert.equal(physics.createShot(tangent).total, 1);
  assert.equal(physics.createShot(tangent + .00001).total, 0);
});

test("连续交点满足椭圆边界，飞得再快也不会漏掉中间气球", () => {
  for (const angle of [.0001, .07, 1, 4, 9, -2]) {
    const shot = physics.createShot(angle);
    const indices = [...new Set([0, Math.floor(shot.total / 2), shot.total - 1])].filter((i) => i >= 0);
    for (const index of indices) {
      const distance = physics.hitDistance(shot, index);
      const height = config.firstBalloonHeight + index * config.balloonSpacing;
      const boundary = (shot.dx * distance / config.balloonRadiusX) ** 2 + ((shot.dy * distance - height) / config.balloonRadiusY) ** 2;
      assert.ok(Math.abs(boundary - 1) < 1e-6);
      assert.equal(physics.countHits(shot, distance - .00001), index);
      assert.equal(physics.countHits(shot, distance + .00001), index + 1);
    }
    assert.equal(physics.countHits(shot, 1e15), shot.total);
  }
});

test("0°飞行中的计分仍然递增，尚未碰到第一只时是0分", () => {
  const shot = physics.createShot(0);
  assert.equal(physics.countHits(shot, config.needleLength), 0);
  const firstContact = config.firstBalloonHeight - config.balloonRadiusY;
  assert.equal(physics.countHits(shot, firstContact + 1e-6), 1);
  assert.equal(physics.countHits(shot, firstContact + config.balloonSpacing * 99 + 1e-6), 100);
});

test("长连击的演出加速连续且单调", () => {
  assert.equal(physics.travelAtTime(0), config.needleLength);
  assert.ok(Math.abs(physics.travelAtTime(config.accelerationDelay + 1e-8) - physics.travelAtTime(config.accelerationDelay)) < .0001);
  assert.ok(physics.travelAtTime(8) > physics.travelAtTime(7));
});

test("30、60、144帧下每次经过正中都有可操作的0°窗口", () => {
  for (const fps of [30, 60, 144]) {
    let aim = { phase: -Math.PI / 2, hold: 0 };
    let windows = 0;
    let wasPerfect = false;
    for (let frame = 0; frame < fps * 10; frame++) {
      aim = physics.advanceAim(aim, 1 / fps);
      const perfect = aim.angle === 0;
      if (perfect && !wasPerfect) windows++;
      wasPerfect = perfect;
      assert.ok(Math.abs(aim.angle) <= 90);
    }
    assert.equal(windows, 4);
  }
});
