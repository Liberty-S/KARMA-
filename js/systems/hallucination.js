// 心理幻觉：强度由章节基准 + 阶段进度 + 受击脉冲决定，驱动
// 屏幕低语、幽灵人影、UI 文字错乱/改写、画面畸变和音效。
(function () {
  const C = K.CFG, U = K.U;
  const Hall = {
    pulse: 0, whispers: [], phantoms: [], glitchOn: false, glitchT: 0, cache: {}, whT: 4, phT: 6, snd: 9, lvl: 0,

    // 重置：清空脉冲、低语、人影和缓存，关闭文字错乱
    reset() {
      this.pulse = 0; this.whispers.length = 0; this.phantoms.length = 0; this.cache = {};
      this.glitchOn = false; this.whT = 4; this.phT = 6; this.snd = 9; this.lvl = 0;
    },
    // 返回上一次算出的幻觉强度（供 HUD 等读取）
    level() { return this.lvl; },
    // 计算当前幻觉强度：章节基准 + 阶段进度 + 防守加成 + 受击脉冲
    compute() {
      const G = K.Game;
      if (G.state === 'title') return 0.04;
      const ch = G.chapter();
      // 本阶段总时长：用于算“阶段进行到几分之几”
      const total = G.phase === 'attack' ? (ch.final ? C.FINAL_ATTACK_TIME : C.ATTACK_TIME) : C.DEFENSE_TIME;
      // 进度 0→1：越接近阶段结束越接近 1
      const prog = U.clamp(1 - G.timer / total, 0, 1);
      // 基准 + 进度 + 防守额外 + 受击脉冲，最后夹在 0~1 之间
      let l = ch.halluc + prog * 0.1 + (G.phase === 'defense' ? 0.12 : 0) + this.pulse * 0.12;
      // 最终章封顶 0.8，避免效果过强
      if (ch.final) l = Math.min(l, 0.8);
      return U.clamp(l, 0, 1);
    },
    // 文字错乱：偶尔整体乱码，保持短暂闪烁而不是每帧抖动
    ui(str) {
      if (!this.glitchOn) return str;
      if (this.cache[str] == null) this.cache[str] = U.glitch(str, 0.12 + this.lvl * 0.25);
      return this.cache[str];
    },
    // 文字改写：偶尔把标签替换成负罪感的措辞
    alt(normal, other) { return this.glitchOn && this.lvl > 0.45 ? other : normal; },

    // 每帧推进：衰减脉冲、随机开关文字错乱，并按强度生成低语/人影/音效
    update(dt) {
      const L = this.lvl = this.compute();
      // 受击脉冲随时间衰减，最终归零
      this.pulse = Math.max(0, this.pulse - dt * 1.2);
      this.glitchT -= dt;
      // 每隔一小段时间随机决定是否开启文字错乱（强度越高越容易开）
      if (this.glitchT <= 0) {
        this.glitchT = U.rand(0.25, 0.6); this.cache = {};
        this.glitchOn = L > 0.3 && Math.random() < (L - 0.25) * 0.28;
      }
      // 低语倒计时，到期就移除
      for (let i = this.whispers.length - 1; i >= 0; i--) {
        const w = this.whispers[i]; w.life -= dt;
        if (w.life <= 0) this.whispers.splice(i, 1);
      }
      // 人影倒计时，到期或玩家靠近到 80 以内就消失
      for (let i = this.phantoms.length - 1; i >= 0; i--) {
        const p = this.phantoms[i]; p.life -= dt;
        if (p.life <= 0 || U.dist(p.x, p.y, K.Player.x, K.Player.y) < 80) this.phantoms.splice(i, 1);
      }
      const playing = K.Game.state === 'play';
      // 非游戏进行中就不再生成新的幻觉效果
      if (!playing) return;
      // 强度 >0.25 才开始出现屏幕低语
      if (L > 0.25) {
        this.whT -= dt;
        // 到时间就生成一条随机位置、随机内容的低语
        if (this.whT <= 0) {
          this.whT = U.rand(3, 7) - L * 2;
          const max = U.rand(2.4, 4);
          this.whispers.push({
            x: U.rand(120, C.W - 280), y: U.rand(110, C.H - 130), str: U.pick(K.WHISPERS),
            life: max, max, size: U.rand(18, 30) + L * 14
          });
        }
      }
      // 强度 >0.5 才出现幽灵人影和回响枪声
      if (L > 0.5) {
        this.phT -= dt;
        // 在玩家周围随机方位生成一个人影（不放在墙里）
        if (this.phT <= 0) {
          this.phT = U.rand(4, 9) - L * 2;
          const a = U.rand(0, Math.PI * 2), d = U.rand(150, 270), P = K.Player;
          const x = U.clamp(P.x + Math.cos(a) * d, 30, C.W - 30), y = U.clamp(P.y + Math.sin(a) * d, 30, C.H - 30);
          if (!K.World.wallAt(x, y)) this.phantoms.push({ x, y, ang: a + Math.PI, life: U.rand(1.6, 3.2) });
        }
        this.snd -= dt;
        // 随机播放一次回响枪声，营造压迫感
        if (this.snd <= 0) { this.snd = U.rand(7, 14); K.Audio.shot('echo', 0.5); }
      }
    }
  };
  K.Hall = Hall;
})();
