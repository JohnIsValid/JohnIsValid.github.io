// 所有距离使用游戏世界单位，不随手机或电脑的显示尺寸改变。
globalThis.BALLOON_SHOT_CONFIG = Object.freeze({
  swingPeriod: 4.8, // 一次左—右—左摆动的基础秒数，不含正中的短暂停留。
  perfectHoldDuration: .035, // 每次经过正中时停留35毫秒，让0°完美发射可以实际操作。
  maxAngle: 90,
  perfectAngle: 1, // 偏离中线严格小于1°，进入自动沿中线贯穿的无限冲刺。
  scoreLimit: 500,
  celebrationDuration: 5.2,
  reducedCelebrationDuration: 1.8,
  firstBalloonHeight: 220,
  balloonSpacing: 142,
  balloonRadiusX: 54,
  balloonRadiusY: 60,
  needleLength: 88,
  flightSpeed: 640,
  accelerationDelay: 1.4, // 长连击在此秒数后逐渐加快演出。
  flightAcceleration: 1.8,
  storageKey: "balloon-shot-record-v1",
  colors: ["#aaf0cc", "#f6bda5", "#baa8e6", "#e9d48f", "#94c7ed"],
});
