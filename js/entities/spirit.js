// 怨灵：进攻阶段被玩家（含其机枪塔、地雷、小兵、炸药）击杀的敌人，在防守阶段化成怨灵。
// 主动追击并射击玩家。移速恒等于玩家移速；射击间隔 = 敌兵射击间隔 × fireCDScale（更慢）。
// 怨灵是幽灵但不可穿墙，只会被玩家的子弹击倒。
(function () {
  const C = K.CFG, U = K.U, S0 = C.SPIRIT;

  class Spirit {
    // 构造一个怨灵：出现在被击杀敌人的位置
    constructor(x, y) {
      this.x = x; this.y = y; this.r = S0.r; this.hp = S0.hp; this.max = S0.hp; this.ang = 0;
      this.cd = U.rand(0.6, 1.2); this.hitT = 0; this.recoil = 0; this.fade = 0; this.dead = false;
      this.trail = []; this.trailT = 0;
      // 寻路数据
      this.path = [];
      this.pathIndex = 0;
      this.pathTimer = 0;
      this.lastTargetX = -9999;
      this.lastTargetY = -9999;
      // 卡住检测
      this.lastMoveX = x;
      this.lastMoveY = y;
      this.stuckTimer = 0;
      // 玩家静止检测
      this.stationaryTimer = 0;
      this.lastPlayerX = K.Player.x;
      this.lastPlayerY = K.Player.y;
      this.isChasing = true;
    }
    // 被玩家子弹击中：血尽后化为烟雾，计入击杀并触发剧情
    hurt(dmg) {
      if (this.dead) return;
      this.hp -= dmg; this.hitT = 0.12;
      if (this.hp > 0) return;
      this.dead = true;
      K.Game.stats.spiritKills++; K.Game.cstats.spiritKills++;
      K.FX.smoke(this.x, this.y, 5, 9, 1.4);
      K.Story.once('spiritKill', '他们倒下过一次。你又让他们倒下了一次。', 3.5, 'red');
    }
    // 朝玩家开火：射击间隔比敌兵更慢（fireCDScale），有射程 / 视线 / 无敌判定
    shoot(P, d) {
      if (this.cd > 0 || !P.alive || P.invuln > 0 || d > S0.range || K.World.lineBlocked(this.x, this.y, P.x, P.y)) return;
      this.cd = C.MILITIA.fireCD * S0.fireCDScale * U.rand(0.9, 1.15);
      const a = U.angleTo(this.x, this.y, P.x, P.y) + U.rand(-S0.spread, S0.spread);
      this.ang = a; this.recoil = 3;
      K.Bullets.spawn({ x: this.x + Math.cos(a) * 16, y: this.y + Math.sin(a) * 16, a, speed: C.BULLET_SPEED_AI, dmg: K.Dmg.spirit(), team: 'karma', src: 'spirit', range: S0.range + 40 });
      K.FX.muzzle(this.x, this.y, a);
      K.Audio.shot('echo', K.Audio.vol(this.x, this.y));
    }
    // 每帧更新：锁定玩家、以和玩家相同的速度追击并开火（幽灵可穿墙）
    update(dt) {
      const P = K.Player;
      this.cd -= dt; this.hitT -= dt; this.recoil = Math.max(0, this.recoil - dt * 30);
      this.fade = Math.min(1, this.fade + dt * 1.5);
      this.trailT -= dt;
      if (this.trailT <= 0) { this.trailT = 0.08; this.trail.push({ x: this.x, y: this.y }); if (this.trail.length > 6) this.trail.shift(); }
      if (!P.alive) return;
      const d = U.dist(
        this.x, this.y,
        P.x, P.y
      );
      // 判断攻击路线是否被障碍物阻挡
      const attackBlocked = K.World.lineBlocked(
        this.x, this.y,
        P.x, P.y
      );
      // 玩家静止检测
      const moved = Math.hypot(
        P.x - this.lastPlayerX,
        P.y - this.lastPlayerY
      ) > 0.5;

      if (moved) {
        this.stationaryTimer = 0;
        this.isChasing = true;
      } else {
        this.stationaryTimer += dt;
        this.isChasing = this.stationaryTimer >= 3;
      }

      this.lastPlayerX = P.x;
      this.lastPlayerY = P.y;

      if (this.isChasing) {
        if (d > S0.keep || attackBlocked) {

          // 判断是否可以直接追击
          const direct = K.World.canMoveSegment(
            this.x, this.y,
            P.x, P.y,
            this.r
          );

          let targetX = P.x;
          let targetY = P.y;
          let shouldMove = false;

          if (direct) {

            // 没有障碍物，直接追击
            this.path = [];
            this.pathIndex = 0;
            this.pathTimer = 0;

            shouldMove = true;

          } else {

            // 有障碍物，进入寻路模式
            this.pathTimer -= dt;

            const targetChanged = Math.hypot(
              P.x - this.lastTargetX,
              P.y - this.lastTargetY
            ) > 32;

            const nextNode = this.path[this.pathIndex];

            const nodeBlocked = nextNode &&
              !K.World.canSpiritOccupy(
                nextNode.x,
                nextNode.y,
                this.r
              );

            // 定时刷新、玩家移动、路线失效时重新寻路
            if (
              this.pathTimer <= 0 ||
              targetChanged ||
              !this.path.length ||
              nodeBlocked
            ) {

              this.path = K.World.findPath(
                this.x,
                this.y,
                P.x,
                P.y,
                this.r
              );

              this.pathIndex = 0;
              this.pathTimer = 0.35;

              this.lastTargetX = P.x;
              this.lastTargetY = P.y;
            }

            // 沿着路径节点移动
            while (this.pathIndex < this.path.length) {

              const node = this.path[this.pathIndex];

              const nodeDistance = Math.hypot(
                node.x - this.x,
                node.y - this.y
              );

              if (nodeDistance > Math.max(6, this.r * 0.5)) {
                break;
              }

              this.pathIndex++;
            }

            const node = this.path[this.pathIndex];

            if (node) {

              targetX = node.x;
              targetY = node.y;

              shouldMove = true;
            }
          }

          if (shouldMove) {

            const moveAngle = U.angleTo(
              this.x, this.y,
              targetX, targetY
            );

            this.ang = U.rotateToward(
              this.ang,
              moveAngle,
              7 * dt
            );
            
            // 被障碍物挡住攻击时，使用缓慢移动速度
            const moveSpeed = attackBlocked
              ? S0.blockedMoveSpeed
              : C.PLAYER.speed;

            K.World.moveCircle(
              this,
              Math.cos(moveAngle) * C.PLAYER.speed * dt,
              Math.sin(moveAngle) * C.PLAYER.speed * dt,
              false
            );
          }

          // 卡住检测
          const enemyMoved = Math.hypot(
            this.x - this.lastMoveX,
            this.y - this.lastMoveY
          );

          if (enemyMoved < 0.5) {
            this.stuckTimer += dt;
          } else {
            this.stuckTimer = 0;
          }

          this.lastMoveX = this.x;
          this.lastMoveY = this.y;
        }
        // 长时间无法移动，清除路线并立即重新寻路
        if (this.stuckTimer > 0.6) {

          this.path = [];
          this.pathIndex = 0;
          this.pathTimer = 0;
          this.stuckTimer = 0;
        }

      }


      // 保留原来的射击逻辑
      this.shoot(P, d);
    }
  }

  // 怨灵管理器：记录进攻阶段被击杀的敌人，防守阶段排队生成并统一更新
  const Spirits = {
    pool: [], list: [], queue: [], t: 0, spawnT: 0,

    reset() { this.pool.length = 0; this.list.length = 0; this.queue.length = 0; this.t = 0; this.spawnT = 0; },
    // 进攻阶段：记录被击杀敌人的位置
    record(x, y, src) {
      if (!S0.sources.includes(src)) return;
      this.pool.push({ x, y });
      if (this.pool.length > 40) this.pool.shift();
    },
    // 防守阶段开始：把进攻阶段的击杀按顺序排成待出现队列（取最近的 total 个）
    spawnFromPool() {
      this.list.length = 0; this.t = 0; this.spawnT = 0;
      this.queue = this.pool.slice(-S0.total).map((p) => ({ x: p.x, y: p.y }));
    },
    // 出现位置：原地；若离玩家太近就沿远离玩家的方向推开，避免贴脸刷出
    place(p) {
      const P = K.Player;
      let x = p.x, y = p.y;
      if (U.dist(x, y, P.x, P.y) < S0.minSpawnDist) {
        for (let i = 0; i < 24; i++) {
          const a = i === 0 ? U.angleTo(P.x, P.y, x, y) : U.rand(0, Math.PI * 2);
          x = U.clamp(P.x + Math.cos(a) * S0.minSpawnDist, 30, C.W - 30);
          y = U.clamp(P.y + Math.sin(a) * S0.minSpawnDist, 30, C.H - 30);
          if (U.dist(x, y, P.x, P.y) >= S0.minSpawnDist * 0.8 && !K.World.hitsWall(x, y, S0.r + 2)) break;
        }
      }
      return { x, y };
    },
    alive() { return this.list.filter((s) => !s.dead).length; },
    pending() { return this.alive() + this.queue.length; },
    // 子弹命中判定：返回被玩家子弹击中的怨灵
    hit(x, y) {
      for (const s of this.list) if (!s.dead && Math.hypot(x - s.x, y - s.y) < s.r + 2) return s;
      return null;
    },

    // 每帧更新（仅防守阶段）：到点后按队列逐个放出怨灵，再更新 / 清理
    update(dt) {
      if (K.Game.phase !== 'defense') return;
      this.t += dt;
      if (this.queue.length && this.t >= S0.firstDelay) {
        this.spawnT -= dt;
        if (this.spawnT <= 0 && this.alive() < S0.max) {
          this.spawnT = S0.stagger;
          const q = this.place(this.queue.shift()), s = new Spirit(q.x, q.y);
          s.ang = U.angleTo(s.x, s.y, K.Player.x, K.Player.y);
          this.list.push(s);
          K.FX.smoke(s.x, s.y, 4, 8, 1.2);
          K.Story.once('spiritSpawn', '被你击倒的人，站了起来。', 3.6, 'red');
        }
      }
      for (const s of this.list) if (!s.dead) s.update(dt);
      for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].dead) this.list.splice(i, 1);
    },

    // 绘制：残影轨迹 + 闪烁的怨灵形像 + 血条
    draw(ctx, visible) {
      for (const s of this.list) {
        if (s.dead || (visible && !visible(s.x, s.y))) continue;
        for (let i = 0; i < s.trail.length; i++) {
          const p = s.trail[i];
          ctx.fillStyle = `rgba(130,140,150,${0.04 + i * 0.012})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, 8, 0, Math.PI * 2); ctx.fill();
        }
        const flick = 0.62 + Math.sin(performance.now() / 110 + s.x) * 0.1;
        K.Fig.draw(ctx, s.x, s.y, s.ang, 'spirit', { alpha: flick * s.fade, hit: s.hitT, recoil: s.recoil, mark: '#a3262a' });
        if (s.hp < s.max) {
          ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(s.x - 12, s.y - 20, 24, 3);
          ctx.fillStyle = C.COLORS.redBright; ctx.fillRect(s.x - 12, s.y - 20, 24 * s.hp / s.max, 3);
        }
      }
    }
  };
  K.Spirits = Spirits;
})();
