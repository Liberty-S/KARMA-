// 回响：玩家过去进攻行动的幽灵重演。防守阶段它们沿你当时的路线走来，
// 你开过多少枪，它们就朝你开多少枪；轨迹走完后会直接追猎。
// 偿还章节的回响不再敌对，只是沿着你的路线默默走过。
(function () {
  const C = K.CFG, U = K.U, E = C.ECHO;

  class Echo {
    // 构造一个回响：绑定某段录制的轨迹，delay 秒后开始重演
    constructor(run, delay, hostile) {
      this.run = run; this.t = 0; this.delay = delay; this.hostile = hostile;
      this.state = 'wait'; this.x = -100; this.y = -100; this.ang = 0; this.r = E.r;
      this.hp = E.hp; this.max = E.hp; this.cd = 0.5; this.hitT = 0; this.recoil = 0;
      this.fade = 1; this.dead = false; this.trail = []; this.trailT = 0; this.lastX = 0; this.lastY = 0;
    }
    // 登场：从轨迹第一帧的位置出现，进入重演状态
    spawnIn() {
      const f = K.Recorder.frameAt(this.run, 0);
      this.x = f.x; this.y = f.y; this.ang = f.a; this.lastX = f.x; this.lastY = f.y;
      this.state = 'replay';
      K.FX.smoke(this.x, this.y, 4, 8, 1.2);
    }
    // 被子弹击中：只有敌对回响会受伤，打死后计入击杀并触发剧情
    hurt(dmg) {
      if (!this.hostile || this.dead) return;
      this.hp -= dmg; this.hitT = 0.12;
      if (this.hp <= 0) {
        this.dead = true;
        K.Game.stats.echoKills++; K.Game.cstats.echoKills++;
        K.FX.body(this.x, this.y, this.ang);
        K.Story.once('echoKill', '倒下的那个人，和你长得一样。', 3.5, 'red');
      }
    }
    // 朝玩家开火：有冷却、射程、视线与玩家无敌判定
    shoot(P) {
      if (this.cd > 0 || !P.alive || P.invuln > 0) return;
      const d = U.dist(this.x, this.y, P.x, P.y);
      if (d > E.range || K.World.lineBlocked(this.x, this.y, P.x, P.y)) return;
      this.cd = E.fireCD * U.rand(0.85, 1.2);
      const a = U.angleTo(this.x, this.y, P.x, P.y) + U.rand(-E.spread, E.spread);
      this.ang = a; this.recoil = 3;
      K.Bullets.spawn({ x: this.x + Math.cos(a) * 16, y: this.y + Math.sin(a) * 16, a, speed: C.BULLET_SPEED_AI * 1.05, dmg: K.Dmg.echo(), team: 'karma', src: 'echo', range: E.range + 40 });
      K.FX.muzzle(this.x, this.y, a);
      K.Audio.shot('echo', K.Audio.vol(this.x, this.y));
    }
    // 每帧更新：等待 → 重演轨迹 → 追击 / 淡出
    update(dt) {
      const P = K.Player;
      this.cd -= dt; this.hitT -= dt; this.recoil = Math.max(0, this.recoil - dt * 30);
      if (this.state === 'wait') {
        this.delay -= dt;
        if (this.delay <= 0) this.spawnIn();
        return;
      }
      this.trailT -= dt;
      if (this.trailT <= 0) {
        this.trailT = 0.07;
        this.trail.push({ x: this.x, y: this.y });
        if (this.trail.length > 7) this.trail.shift();
      }
      if (this.state === 'replay') {
        this.t += dt * E.timeScale;
        const f = K.Recorder.frameAt(this.run, this.t);
        const moved = U.dist(this.x, this.y, f.x, f.y);
        this.x = f.x; this.y = f.y; this.ang = f.a;
        if (this.hostile && f.f) this.shoot(P); // 在你当年开枪的那一帧，它也朝你开一枪
        K.FX.footstep(this.x, this.y, f.a, moved);
        if (this.t >= this.run.dur) this.state = this.hostile ? 'hunt' : 'fade'; // 轨迹走完：敌对转追击，非敌对淡出
      } else if (this.state === 'hunt') { // 追猎：轨迹结束后直接锁定玩家追击开火
        if (P.alive) {
          const a = U.angleTo(this.x, this.y, P.x, P.y);
          const d = U.dist(this.x, this.y, P.x, P.y);
          this.ang = U.rotateToward(this.ang, a, 7 * dt);
          if (d > E.range * 0.55) {
            const ox = this.x, oy = this.y;
            K.World.moveCircle(this, Math.cos(a) * E.huntSpeed * dt, Math.sin(a) * E.huntSpeed * dt, true);
            K.FX.footstep(this.x, this.y, a, U.dist(ox, oy, this.x, this.y));
          }
          this.shoot(P);
        }
      } else if (this.state === 'fade') {
        this.fade -= dt * 0.6;
        if (this.fade <= 0) this.dead = true;
      }
    }
  }

  // 回响管理器：按章节配置生成回响并统一更新 / 绘制
  const Echoes = {
    list: [],
    reset() { this.list.length = 0; },
    // 依据章节配置生成回响。delay 依次错开，避免同时出现。
    spawnFor(ch) {
      this.list.length = 0;
      const runs = K.Recorder.runsFor(ch.echoes);
      const hostile = ch.echoHostile !== false;
      runs.forEach((run, i) => this.list.push(new Echo(run, E.firstDelay + i * 1.6, hostile)));
    },
    alive() { return this.list.filter((e) => !e.dead && e.state !== 'wait').length; },
    pending() { return this.list.filter((e) => !e.dead && e.hostile).length; },
    // 子弹命中判定：只对正在重演 / 追击的敌对回响生效
    hit(x, y) {
      for (const e of this.list) {
        if (e.dead || !e.hostile || (e.state !== 'replay' && e.state !== 'hunt')) continue;
        if (Math.hypot(x - e.x, y - e.y) < e.r + 2) return e;
      }
      return null;
    },
    // 每帧更新全体回响（仅防守阶段），并清理已死亡的
    update(dt) {
      if (K.Game.phase !== 'defense') return;
      for (const e of this.list) if (!e.dead) e.update(dt);
      for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].dead) this.list.splice(i, 1);
    },
    // 绘制：残影轨迹 + 闪烁的玩家形像 + 敌对时的血条
    draw(ctx, visible) {
      const lvl = K.Hall.level();
      for (const e of this.list) {
        if (e.dead || e.state === 'wait') continue;
        if (visible && !visible(e.x, e.y)) continue;
        for (let i = 0; i < e.trail.length; i++) {
          const p = e.trail[i];
          ctx.fillStyle = `rgba(160,40,44,${0.05 + i * 0.012})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, 8, 0, Math.PI * 2); ctx.fill();
        }
        const flick = 0.78 + Math.sin(performance.now() / 90 + e.x) * 0.08 * (1 + lvl);
        K.Fig.draw(ctx, e.x, e.y, e.ang, 'echo', { alpha: flick * e.fade, hit: e.hitT, recoil: e.recoil, mark: '#a3262a' });
        if (e.hostile && e.hp < e.max) {
          ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - 12, e.y - 20, 24, 3);
          ctx.fillStyle = C.COLORS.redBright; ctx.fillRect(e.x - 12, e.y - 20, 24 * e.hp / e.max, 3);
        }
      }
    }
  };
  K.Echoes = Echoes;
})();
