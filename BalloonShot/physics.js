(function (root) {
  "use strict";

  function createPhysics(config) {
    const { firstBalloonHeight: first, balloonSpacing: gap, balloonRadiusX: rx, balloonRadiusY: ry } = config;

    function createShot(angle) {
      const degrees = Math.max(-90, Math.min(90, angle));
      if (!Number.isFinite(degrees)) throw new TypeError("发射角度必须是有限数字");
      const radians = degrees * Math.PI / 180;
      // 保留真实发射角度；进入无限冲刺后自动沿中线贯穿。
      const perfect = Math.abs(degrees) < config.perfectAngle;
      const dx = perfect ? 0 : Math.sin(radians);
      const dy = perfect ? 1 : Math.cos(radians);
      const maximumHeight = perfect ? Infinity : Math.hypot(rx * dy / dx, ry);
      const total = perfect ? config.scoreLimit : Math.min(config.scoreLimit, Math.max(0, Math.floor((maximumHeight - first) / gap + 1e-12) + 1));
      return { angle: degrees, dx, dy, perfect, total };
    }

    // 射线与椭圆的首次交点。连续判定不会因为针太快而穿过气球漏算。
    function hitDistance(shot, index) {
      const height = first + index * gap;
      const a = shot.dx ** 2 / rx ** 2 + shot.dy ** 2 / ry ** 2;
      const halfB = shot.dy * height / ry ** 2;
      const discriminant = a - height ** 2 * shot.dx ** 2 / (rx ** 2 * ry ** 2);
      return (halfB - Math.sqrt(Math.max(0, discriminant))) / a;
    }

    function countHits(shot, distance) {
      if (distance < 0) return 0;
      let low = 0;
      let high = shot.total;
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (hitDistance(shot, mid - 1) <= distance) low = mid;
        else high = mid - 1;
      }
      return low;
    }

    function travelAtTime(seconds) {
      const normal = Math.min(seconds, config.accelerationDelay);
      const fast = Math.max(0, seconds - config.accelerationDelay);
      return config.needleLength + config.flightSpeed * (normal + Math.expm1(fast * config.flightAcceleration) / config.flightAcceleration);
    }

    function advanceAim(state, dt) {
      let { phase, hold = 0 } = state;
      let remaining = dt;
      const rate = Math.PI * 2 / config.swingPeriod;
      while (remaining > 0) {
        if (hold > 0) {
          const consumed = Math.min(remaining, hold);
          hold -= consumed;
          remaining -= consumed;
          if (remaining <= 0) break;
        }
        const boundary = (Math.floor(phase / Math.PI) + 1) * Math.PI;
        const untilCenter = (boundary - phase) / rate;
        if (remaining < untilCenter) {
          phase += remaining * rate;
          remaining = 0;
        } else {
          phase = boundary >= Math.PI * 2 ? 0 : boundary;
          remaining -= untilCenter;
          hold = config.perfectHoldDuration;
        }
      }
      return { phase, hold, angle: hold > 0 ? 0 : Math.sin(phase) * config.maxAngle };
    }

    return Object.freeze({ createShot, hitDistance, countHits, travelAtTime, advanceAim });
  }

  root.createBalloonPhysics = createPhysics;
  if (typeof module !== "undefined" && module.exports) module.exports = createPhysics;
})(globalThis);
