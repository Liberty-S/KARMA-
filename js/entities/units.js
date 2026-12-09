// 民兵：进攻阶段的守军。巡逻 → 发现/听到枪声后追击 → 与玩家或机枪塔交火。
// 每 infraEvery 枪就有一枪打向玩家的基建（设施 / 军营）。突袭队(raid)从敌方军营出发，沿路线进军我方军营。
// 防守阶段民兵不存在，玩家自己站到了他们的位置上；被击杀的民兵会在防守阶段化成怨灵。
(function () {
  const C = K.CFG, U = K.U;
  const M = C.MILITIA;

  class Militia {
    // 构造一个民兵：raid 表示它是否属于突袭队
    constructor(x, y, raid) {
      this.raid = !!raid; this.wp = 0; this.shots = 0;
      this.x = x; this.y = y; this.r = M.r; this.hp = M.hp; this.max = M.hp;
      this.ang = U.rand(0, Math.PI * 2); this.state = 'patrol';
      this.cd = U.rand(0.3, 1); this.wait = U.rand(0, 1.5);
      this.dest = null; this.last = null; this.alert = 0; this.hitT = 0; this.recoil = 0;
      this.stuckT = 0; this.sx = x; this.sy = y; this.sideT = 0; this.sideA = 0; this.dead = false;
    }
    // 随机挑一个巡逻点作为下一目标（带随机偏移，让巡逻路线更自然）
    pickDest() {
      const p = U.pick(K.World.posts);
      this.dest = { x: p[0] + U.rand(-24, 24), y: p[1] + U.rand(-24, 24) };
    }
    // 受到伤害：扣血并进入警戒；被玩家打中会直接锁定玩家位置
    hurt(dmg, src) {
      if (this.dead) return;

      // 只要敌方民兵实际受到正数伤害，就失去无伤害结局资格
      if (dmg > 0) {
        K.Game.noEnemyDamage = false;
      }

      this.hp -= dmg;
      this.hitT = 0.12;

      const P = K.Player;
      if (src === 'player') {
        this.alert = 6;
        this.last = { x: P.x, y: P.y };
      }
      else if (this.state === 'patrol') {
        this.alert = 3;
      }

      if (this.hp <= 0) this.die(src);
    }
    // 死亡：统计击杀，并记下位置，防守阶段会化成怨灵回来
    die(src) {
      this.dead = true;
      const G = K.Game;
      G.stats.kills++; G.cstats.kills++;
      if (src === 'player') G.stats.playerKills++;
      K.FX.body(this.x, this.y, this.ang);
      K.Spirits.record(this.x, this.y, src); // 死在玩家（及其设施）手里的人，防守阶段会回来
    }
    // 视线判定：玩家存活、不在无敌时间、在视野距离内且中间没墙挡住
    sees(P) {
      if (!P.alive || P.invuln > 0) return false;
      const d = U.dist(this.x, this.y, P.x, P.y);
      return d < M.sight && !K.World.lineBlocked(this.x, this.y, P.x, P.y);
    }
    // 最近的玩家基建（设施或我方军营），有视线且在射程内
    infraTarget() {
      let best = null, bd = M.range;
      for (const s of K.Structs.list) {
        if (s.dead) continue;
        const d = U.dist(this.x, this.y, s.x, s.y);
        if (d < bd && !K.World.lineBlocked(this.x, this.y, s.x, s.y)) { bd = d; best = s; }
      }
      const b = K.Barracks.mine();
      if (b.hp > 0) {
        const d = U.dist(this.x, this.y, b.x, b.y) - b.r;
        if (d < bd && !K.World.lineBlocked(this.x, this.y, b.x, b.y)) best = b;
      }
      return best;
    }
    // toPlayer：这一枪原本是打玩家的；每 infraEvery 枪改打一次基建（找不到基建就照常打玩家）
    shoot(tx, ty, toPlayer) {
      if (this.cd > 0) return;
      this.cd = M.fireCD * U.rand(0.85, 1.25);
      this.shots++;
      if (toPlayer && this.shots % M.infraEvery === 0) {
        const t = this.infraTarget();
        if (t) { tx = t.x; ty = t.y; }
      }
      const a = U.angleTo(this.x, this.y, tx, ty) + U.rand(-M.spread, M.spread);
      this.ang = a; this.recoil = 3;
      K.Bullets.spawn({ x: this.x + Math.cos(a) * 16, y: this.y + Math.sin(a) * 16, a, speed: C.BULLET_SPEED_AI, dmg: K.Dmg.enemyGun(), team: 'militia', src: 'militia', range: M.range + 40 });
      K.FX.muzzle(this.x, this.y, a);
      K.Audio.shot('militia', K.Audio.vol(this.x, this.y));
    }
    // 找视野内最近的机枪塔 / 小兵，民兵会主动去攻击它们
    nearestTurret() {
      let best = null, bd = M.range;
      for (const s of K.Structs.list) {
        if (s.dead || (s.type !== 'turret' && s.type !== 'minion')) continue;
        const d = U.dist(this.x, this.y, s.x, s.y);
        if (d < bd && !K.World.lineBlocked(this.x, this.y, s.x, s.y)) { bd = d; best = s; }
      }
      return best;
    }
    // 朝目标点移动一步：卡住时侧向绕行，返回本帧实际移动的距离
    step(tx, ty, speed, dt) {
      let a = U.angleTo(this.x, this.y, tx, ty);
      if (this.sideT > 0) { this.sideT -= dt; a += this.sideA; }
      const ox = this.x, oy = this.y;
      K.World.moveCircle(this, Math.cos(a) * speed * dt, Math.sin(a) * speed * dt, false);
      this.ang = U.rotateToward(this.ang, a, 8 * dt);
      this.stuckT += dt;
      if (this.stuckT > 0.5) {
        if (U.dist(this.x, this.y, this.sx, this.sy) < 4) { this.sideT = 0.7; this.sideA = U.pick([-1.4, 1.4]); }
        this.sx = this.x; this.sy = this.y; this.stuckT = 0;
      }
      return Math.hypot(this.x - ox, this.y - oy);
    }
    // 返回 true 表示本帧已处理（行军或炮击军营）
    raidUpdate(dt) {
      const path = C.RAID.path, b = K.Barracks.mine();
      this.state = 'fight';
      const d = U.dist(this.x, this.y, b.x, b.y) - b.r;
      if (d < M.range * 0.7 && !K.World.lineBlocked(this.x, this.y, b.x, b.y)) {
        this.ang = U.rotateToward(this.ang, U.angleTo(this.x, this.y, b.x, b.y), 9 * dt);
        this.shoot(b.x, b.y);
        return true;
      }
      if (this.wp < path.length) {
        const w = path[this.wp];
        if (U.dist(this.x, this.y, w[0], w[1]) < 18) { this.wp++; return true; }
        this.step(w[0], w[1], M.speed * C.RAID.speedMul, dt);
        return true;
      }
      this.step(b.x, b.y, M.speed * C.RAID.speedMul, dt);
      return true;
    }
    // 每帧更新：根据看到玩家 / 听到枪声，在 战斗 → 警戒 → 巡逻 间切换
    update(dt) {
      const P = K.Player;
      this.cd -= dt; this.hitT -= dt; this.recoil = Math.max(0, this.recoil - dt * 30);
      if (this.alert > 0) this.alert -= dt;
      const seen = this.sees(P);
      if (seen) { this.last = { x: P.x, y: P.y }; this.alert = Math.max(this.alert, 5); }
      // 听到玩家开火
      if (!seen && P.noise > 0 && U.dist(this.x, this.y, P.x, P.y) < M.hear) {
        this.last = { x: P.x, y: P.y }; this.alert = Math.max(this.alert, 5);
      }
      if (seen) {
        this.state = 'fight';
        const d = U.dist(this.x, this.y, P.x, P.y);
        this.ang = U.rotateToward(this.ang, U.angleTo(this.x, this.y, P.x, P.y), 9 * dt);
        if (d > M.range * 0.65) this.step(P.x, P.y, M.speed, dt);
        else if (d < 110) this.step(this.x * 2 - P.x, this.y * 2 - P.y, M.speed * 0.8, dt);
        if (d < M.range) this.shoot(P.x, P.y, true);
        return;
      }
      const tur = this.nearestTurret();
      if (tur && this.alert > 0) {
        this.state = 'fight';
        this.ang = U.rotateToward(this.ang, U.angleTo(this.x, this.y, tur.x, tur.y), 9 * dt);
        if (U.dist(this.x, this.y, tur.x, tur.y) > M.range * 0.6) this.step(tur.x, tur.y, M.speed, dt);
        this.shoot(tur.x, tur.y);
        return;
      }
      if (this.raid && this.raidUpdate(dt)) return;
      if (this.alert > 0 && this.last) {
        this.state = 'alert';
        if (U.dist(this.x, this.y, this.last.x, this.last.y) > 20) this.step(this.last.x, this.last.y, M.speed * 1.15, dt);
        else this.alert -= dt * 2;
        // 被路障/机枪塔堵住时直接开火清路
        if (this.sideT > 0) {
          const b = K.Structs.nearest(this.x, this.y, 36);
          if (b) { this.ang = U.angleTo(this.x, this.y, b.x, b.y); this.shoot(b.x, b.y); }
        }
        return;
      }
      this.state = 'patrol';
      if (this.wait > 0) { this.wait -= dt; return; }
      if (!this.dest) this.pickDest();
      if (U.dist(this.x, this.y, this.dest.x, this.dest.y) < 14) { this.dest = null; this.wait = U.rand(1, 2.5); return; }
      this.step(this.dest.x, this.dest.y, M.speed * 0.6, dt);
      if (this.sideT > 0 && this.stuckT === 0) this.dest = null;
    }
  }

  // 民兵管理器：负责生成、增援、突袭队与绘制
  const Units = {
    militia: [], waveT: 0, raidT: 0, raids: 0,
    reset() { this.militia.length = 0; this.waveT = 0; this.raidT = 0; this.raids = 0; },
    spawn(x, y, raid) { const m = new Militia(x, y, raid); this.militia.push(m); return m; },
    clear() { this.militia.length = 0; },
    // 突袭队：从敌方军营出发进军我方军营，用来制造压力并平衡我方回合的敌人数量
    spawnRaid() {
      const R = C.RAID, ch = K.Game.chapterIdx;
      const n = ch >= R.lateFromChapter ? R.sizeLate : R.size;
      let made = 0;
      for (let i = 0; i < n && this.alive() < C.WAVE_CAP; i++) {
        const x = R.spawn.x + U.rand(-14, 14), y = R.spawn.y + U.rand(-14, 14);
        if (K.World.hitsWall(x, y, M.r + 2)) continue;
        this.spawn(x, y, true); made++;
      }
      if (made) { this.raids++; K.Story.say('敌方突袭队正从军营出发，目标：我方军营。', 3, 'red'); }
    },
    alive() { return this.militia.filter((m) => !m.dead).length; },

    // 在村内巡逻点周围刷出民兵，避开建筑与玩家
    spawnAt(count) {
      let tries = 0, n = 0;
      while (n < count && tries++ < 200) {
        const p = U.pick(K.World.posts);
        const x = p[0] + U.rand(-30, 30), y = p[1] + U.rand(-30, 30);
        if (K.World.hitsWall(x, y, M.r + 2)) continue;
        if (U.dist(x, y, K.Player.x, K.Player.y) < 260) continue;
        this.spawn(x, y); n++;
      }
    },
    // 让半径 r 内的民兵全部进入警戒并赶往 (x,y)
    alertAt(x, y, r) {
      for (const m of this.militia) {
        if (m.dead || U.dist(m.x, m.y, x, y) > r) continue;
        m.last = { x, y }; m.alert = Math.max(m.alert, 5);
      }
    },
    // 子弹命中判定。karma 阵营子弹：进攻阶段打民兵，防守阶段打玩家。
    // militia 阵营子弹：进攻阶段打玩家，防守阶段打回响与怨灵。
    bulletTarget(x, y, team) {
      const G = K.Game, P = K.Player;
      const atk = G.phase === 'attack';
      if (team === 'karma') {
        if (atk) {
          for (const m of this.militia) if (!m.dead && Math.hypot(x - m.x, y - m.y) < m.r + 2) return m;
        } else if (P.alive && Math.hypot(x - P.x, y - P.y) < P.r + 1) return P;
      } else {
        if (atk) { if (P.alive && Math.hypot(x - P.x, y - P.y) < P.r + 1) return P; }
        else return K.Echoes.hit(x, y) || K.Spirits.hit(x, y);
      }
      return null;
    },
    // 每帧更新所有民兵（仅进攻阶段）：清理死亡、增援波次与突袭队
    update(dt) {
      if (K.Game.phase !== 'attack') return;
      const ch = K.Game.cur();
      for (const m of this.militia) if (!m.dead) m.update(dt);
      for (let i = this.militia.length - 1; i >= 0; i--) if (this.militia[i].dead) this.militia.splice(i, 1);
      if (ch.militia > 0) {
        // 增援：定期在村内补充巡逻兵，同时在场不超过 WAVE_CAP
        this.waveT += dt;
        if (this.waveT >= ch.waveInterval) {
          this.waveT = 0;
          if (this.alive() < C.WAVE_CAP) { this.spawnAt(1); K.Story.say('远处传来脚步声。增援到了。', 2.2, 'dim'); }
        }
        // 突袭队：首批 firstDelay 秒后出发，之后每 interval 秒一批
        this.raidT += dt;
        if (this.raidT >= (this.raids === 0 ? C.RAID.firstDelay : C.RAID.interval)) {
          this.raidT = 0; this.spawnRaid();
        }
      }
    },
    // 绘制所有民兵：含血条，头顶“?”表示警戒、“!”表示交战中
    draw(ctx, visible) {
      const lvl = K.Hall.level();
      for (const m of this.militia) {
        if (m.dead || (visible && !visible(m.x, m.y))) continue;
        // 高幻觉时，部分民兵会短暂显示为玩家自己的样子
        const mirror = lvl > 0.5 && ((Math.floor(performance.now() / 1300) + (m.x | 0)) % 5 === 0);
        K.Fig.draw(ctx, m.x, m.y, m.ang, mirror ? 'player' : 'militia', { hit: m.hitT, recoil: m.recoil, mark: mirror ? '#a3262a' : null });
        if (m.hp < m.max) {
          ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(m.x - 12, m.y - 20, 24, 3);
          ctx.fillStyle = C.COLORS.red; ctx.fillRect(m.x - 12, m.y - 20, 24 * m.hp / m.max, 3);
        }
        if (m.state === 'alert') { ctx.fillStyle = '#c4393c'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('?', m.x, m.y - 24); }
        else if (m.state === 'fight') { ctx.fillStyle = '#c4393c'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('!', m.x, m.y - 24); }
      }
    }
  };
  K.Units = Units;
})();
