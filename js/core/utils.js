/*
 * K.U 工具集：数学、几何、随机、碰撞检测与文字特效。
 * clamp/lerp/ease 数值运算；rand/randi/pick 随机取数；dist/angleTo/angleDiff/rotateToward 距离与转向；
 * circleRect/pointInRect/segRect 碰撞检测（segRect 用 Liang–Barsky 算法）；glitch 文字乱码；fmtTime 倒计时格式化。
 */
// 数学与碰撞工具
(function () {
  const U = {
    // 把 v 限制在 [a, b] 区间内，越界就取边界值。
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
    // 线性插值：在 a 和 b 之间按比例 t（0~1）取中间值。
    lerp: (a, b, t) => a + (b - a) * t,
    // [a, b] 之间的随机小数。
    rand: (a, b) => a + Math.random() * (b - a),
    // [a, b] 之间的随机整数（含两端）。
    randi: (a, b) => Math.floor(a + Math.random() * (b - a + 1)),
    // 从数组里随机挑一个元素。
    pick: (arr) => arr[Math.floor(Math.random() * arr.length)],
    // 两点间的直线距离。
    dist: (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay),
    // 从点 (ax,ay) 指向点 (bx,by) 的方向角（弧度）。
    angleTo: (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax),
    // 缓动函数：t 从 0 到 1 平滑过渡（先慢后快再慢）。
    ease: (t) => t * t * (3 - 2 * t),

    // 计算两个角度之间的最小差值，结果归一到 [-π, π]。
    angleDiff(a, b) {
      let d = b - a;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return d;
    },
    // 让角度 a 朝 target 最多转 maxStep 弧度；已经很近就直接对准。
    rotateToward(a, target, maxStep) {
      const d = U.angleDiff(a, target);
      return Math.abs(d) <= maxStep ? target : a + Math.sign(d) * maxStep;
    },
    // 圆与矩形是否相交：取圆到矩形最近点，比较距离与半径。
    circleRect(cx, cy, r, rc) {
      const nx = U.clamp(cx, rc.x, rc.x + rc.w);
      const ny = U.clamp(cy, rc.y, rc.y + rc.h);
      const dx = cx - nx, dy = cy - ny;
      return dx * dx + dy * dy < r * r;
    },
    // 点 (x,y) 是否落在矩形 rc 内。
    pointInRect(x, y, rc) {
      return x >= rc.x && x <= rc.x + rc.w && y >= rc.y && y <= rc.y + rc.h;
    },
    // 线段与矩形是否相交（Liang–Barsky）
    segRect(x1, y1, x2, y2, rc) {
      let t0 = 0, t1 = 1;
      const dx = x2 - x1, dy = y2 - y1;
      const p = [-dx, dx, -dy, dy];
      const q = [x1 - rc.x, rc.x + rc.w - x1, y1 - rc.y, rc.y + rc.h - y1];
      for (let i = 0; i < 4; i++) {
        if (p[i] === 0) {
          if (q[i] < 0) return false;
        } else {
          const t = q[i] / p[i];
          if (p[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
          else { if (t < t0) return false; if (t < t1) t1 = t; }
        }
      }
      return true;
    },
    // 乱码字符池，用于 glitch() 随机替换。
    GLITCH_CHARS: '罪你我他们谁债▒░█',
    // 以概率 p 把文本中的非空格字符换成乱码，制造“被污染”的文字效果。
    glitch(text, p) {
      if (p <= 0) return text;
      let out = '';
      for (const ch of text) out += (ch !== ' ' && Math.random() < p) ? U.pick(U.GLITCH_CHARS) : ch;
      return out;
    },
    // 把秒数格式化成 mm:ss 倒计时文本（向上取整，负数当 0）。
    fmtTime(s) {
      s = Math.max(0, Math.ceil(s));
      return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    }
  };
  K.U = U;
})();
