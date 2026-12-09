// 进攻阶段的行动录制。防守阶段由“回响”按录制轨迹重演，并在你当时开枪的时刻朝你开火。
(function () {
  const U = K.U;
  const R = {
    // STEP=0.05 秒：每 0.05 秒采一帧位置/朝向/是否开枪
    STEP: 0.05, runs: [], cur: null, acc: 0, t: 0,

    // 清空所有已录制数据
    reset() { this.runs = []; this.cur = null; this.acc = 0; this.t = 0; },
    // 开始一次录制：记录章节编号，帧数据初始为空
    start() { this.cur = { chapter: K.Game.chapterIdx, frames: [], dur: 0 }; this.acc = 0; this.t = 0; },
    // 玩家阵亡期间不录制；开枪标记在采样时被消耗
    sample(dt) {
      if (!this.cur) return;
      const P = K.Player;
      // 累积时间，攒满一个 STEP 就采一帧
      this.acc += dt;
      while (this.acc >= this.STEP) {
        this.acc -= this.STEP;
        // 存活期间才记录：帧 = [x, y, 朝向, 是否开枪]
        if (P.alive) {
          this.cur.frames.push([P.x, P.y, P.ang, P.fireFlag ? 1 : 0]);
          P.fireFlag = false;
        }
      }
    },
    // 结束录制：帧太少（太短）则丢弃，否则封存为一次 run
    finish() {
      const c = this.cur;
      this.cur = null;
      if (!c || c.frames.length < 6) return null;
      c.dur = c.frames.length * this.STEP;
      this.runs.push(c);
      return c;
    },
    // 中途取消录制（直接丢弃当前未完成的 run）
    abort() { this.cur = null; },
    // 按章节 echoes 配置返回重演队列：'all' 取最近若干次，否则只取最后一次
    runsFor(mode) {
      if (!this.runs.length) return [];
      if (mode === 'all') return this.runs.slice(-K.CFG.ECHO.max);
      return [this.runs[this.runs.length - 1]];
    },
    // 在时刻 t 求轨迹上的位置：对相邻两帧做线性插值，朝向用角度插值
    frameAt(run, t) {
      const f = run.frames, i = Math.min(f.length - 1, Math.max(0, Math.floor(t / this.STEP)));
      const j = Math.min(f.length - 1, i + 1), k = U.clamp(t / this.STEP - i, 0, 1);
      const a = f[i], b = f[j];
      return { x: U.lerp(a[0], b[0], k), y: U.lerp(a[1], b[1], k), a: a[2] + U.angleDiff(a[2], b[2]) * k, f: a[3] };
    }
  };
  K.Recorder = R;
})();
