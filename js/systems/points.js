// 放置点数：我方回合中，玩家每实际移动 stepsPerAward 步获得一次点数。
// 一步 = 累计有效位移 stepPx 像素。点数档位取决于玩家到敌方军营的距离分区，越近越高。
// 只统计 Player 移动系统在 moveCircle 之后上报的“实际位移”：撞墙、静止、射击、
// 传送 / 重生都不产生位移，因此不会刷点。所有参数见 K.CFG.POINTS。
(function () {
  const C = K.CFG, U = K.U, PC = C.POINTS;

  const Points = {
    // 累计有效位移、累计步数、本局获得总点数、当前区域 id、最近一次结算记录
    acc: 0, steps: 0, total: 0, zoneId: null, last: null,

    reset() { this.acc = 0; this.steps = 0; this.total = 0; this.zoneId = null; this.last = null; },
    // 仅在“我方回合”的有效战斗中生效；偿还章节没有部署，不启用
    active() {
      const G = K.Game;
      return G.state === 'play' && G.phase === 'attack' && !G.chapter().final && !K.Outcome.decided;
    },
    // 按与敌方军营的距离找到所在区域：命中的第一个区域即当前档位；超出所有区域则取最后一档
    zoneAt(x, y) {
      const b = K.Barracks.enemy(), d = U.dist(x, y, b.x, b.y);
      for (const z of PC.zones) if (d <= z.maxDist) return z;
      return PC.zones[PC.zones.length - 1];
    },
    zone() { return this.zoneAt(K.Player.x, K.Player.y); }, // 玩家当前位置所处的区域
    // 当前这一轮已走的步数（0 ~ stepsPerAward-1），供 UI 显示进度
    cycle() { return this.steps % PC.stepsPerAward; },

    // 由 Player.update 在 moveCircle 之后调用。moved = 本帧实际位移（像素）
    onMoved(x, y, moved) {
      // 未激活或位移几乎为 0（静止 / 顶墙）→ 直接跳过，防止刷点
      if (!this.active() || !(moved > 0.01)) return;
      const z = this.zoneAt(x, y);
      if (this.zoneId !== z.id) {
        // 每一步后实时检测区域：跨区后立刻按新区域的倍率结算
        if (this.zoneId !== null) K.FX.text(x, y - 34, `进入${z.name} ×${z.pts}`, '#d8d8d2', 1.3); // 首次进入不提示，跨区才提示
        this.zoneId = z.id;
      }
      this.acc += moved; // 累计有效位移
      while (this.acc >= PC.stepPx) {
        this.acc -= PC.stepPx; // 每满 stepPx 像素记一步
        this.steps++;
        if (this.steps % PC.stepsPerAward === 0) this.award(this.zoneAt(x, y), x, y); // 每满 stepsPerAward 步结算一次
      }
    },

    award(zone, x, y) {
      // 本次获得点数 = 该区域倍率，且不超过剩余可加点数（封顶）
      const G = K.Game, gain = Math.min(zone.pts, Math.max(0, PC.cap - G.points));
      if (gain <= 0) { K.FX.text(x, y - 26, '点数已满', '#7a7c7e', 1.0); return; } // 已到上限
      G.points += gain; this.total += gain; // 加到可用点数和本局累计
      G.stats.pointsEarned += gain; G.cstats.pointsEarned += gain; // 统计整局 / 本回合收入
      this.last = { at: performance.now(), pts: gain, zone: zone.id }; // 记录最近一次结算，供 UI 动画
      K.FX.text(x, y - 26, `+${gain} 点`, zone.id === 'front' ? '#c4393c' : '#d8d8d2', 1.2); // 前线档用红色
      K.Audio.ui();
    }
  };
  K.Points = Points;
})();
