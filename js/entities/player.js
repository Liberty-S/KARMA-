// 玩家：移动、射击、部署选择、交互（安放炸药 / 拆除设施）、受伤与重生。
// 进攻与防守阶段是同一个角色，只是阵营与视角不同。
(function () {
  const C = K.CFG, U = K.U, P0 = C.PLAYER;

  // 玩家：全局单例，进攻 / 防守共用，阵营随阶段切换
  const P = {
    x: 70, y: 360, r: P0.r, ang: 0, hp: P0.hp, max: P0.hp, alive: true, invuln: 0,
    cd: 0, noise: 0, hitT: 0, recoil: 0, regenT: 0, fireFlag: false,
    sel: 'turret', interact: null, moveAng: 0, moving: false, aimX: 0, aimY: 0,

    // 重生 / 重置：回满血、清除状态，可给一段无敌时间
    reset(x, y, invuln) {
      this.x = x; this.y = y; this.hp = this.max; this.alive = true; this.invuln = invuln || 0;
      this.cd = 0.2; this.noise = 0; this.hitT = 0; this.recoil = 0; this.regenT = 0;
      this.fireFlag = false; this.interact = null; this.moving = false;
    },

    // 每帧更新：移动、瞄准、射击、部署、交互与缓慢回血
    update(dt) {
      const I = K.Input, G = K.Game;
      this.hitT -= dt; this.noise = Math.max(0, this.noise - dt);
      this.invuln = Math.max(0, this.invuln - dt);
      this.recoil = Math.max(0, this.recoil - dt * 30);
      const w = K.Cam.toWorld(I.mouse.x, I.mouse.y);
      this.aimX = w.x; this.aimY = w.y;

      if (!this.alive) { this.interact = null; return; }

      // 移动
      let mx = (I.down('KeyD') || I.down('ArrowRight') ? 1 : 0) - (I.down('KeyA') || I.down('ArrowLeft') ? 1 : 0);
      let my = (I.down('KeyS') || I.down('ArrowDown') ? 1 : 0) - (I.down('KeyW') || I.down('ArrowUp') ? 1 : 0);
      this.moving = mx !== 0 || my !== 0;
      if (this.moving) {
        const l = Math.hypot(mx, my); mx /= l; my /= l;
        const ox = this.x, oy = this.y;
        K.World.moveCircle(this, mx * P0.speed * dt, my * P0.speed * dt, false);
        this.moveAng = Math.atan2(my, mx);
        const moved = U.dist(ox, oy, this.x, this.y);
        K.FX.footstep(this.x, this.y, this.moveAng, moved);
        K.Points.onMoved(this.x, this.y, moved); // 放置点数：只统计碰撞后的实际位移
      }
      this.ang = U.angleTo(this.x, this.y, this.aimX, this.aimY); // 枪口始终朝向鼠标

      // 射击：进攻阶段子弹属于“因果”阵营，防守阶段属于“民兵”阵营（能打掉自己的设施和回响）
      this.cd -= dt;
      const disarmed = G.phase === 'attack' && G.chapter().final; // 偿还章节：放下枪
      if (I.mouse.left && this.cd <= 0 && G.stateT > 0.15 && !disarmed) {
        this.cd = P0.fireCD;
        this.recoil = 3; this.noise = 0.35; this.fireFlag = true;
        const a = this.ang + U.rand(-0.02, 0.02);
        K.Bullets.spawn({ x: this.x + Math.cos(a) * 18, y: this.y + Math.sin(a) * 18, a, speed: P0.bulletSpeed, dmg: K.Dmg.playerGun(), team: G.phase === 'attack' ? 'karma' : 'militia', src: 'player', range: P0.range });
        K.FX.muzzle(this.x, this.y, a);
        K.Audio.shot('player');
        G.stats.shots++;
      }

      // 部署
      if (G.phase === 'attack' && !G.chapter().final) {
        for (const t of C.STRUCT_ORDER) {
          if (I.hit('Digit' + C.STRUCT[t].key) || I.hit('Numpad' + C.STRUCT[t].key)) {
            if (K.Structs.unlocked(t)) { this.sel = t; K.Audio.ui(); }
            else { K.Audio.deny(); K.FX.text(this.x, this.y - 24, K.Structs.lockReason(t), '#a3262a', 1.4); }
          }
        }
        if (I.mouse.rightPressed || I.hit('KeyF')) K.Structs.place(this.sel, this.aimX, this.aimY);
      }

      K.Obj.interactUpdate(this, dt); // 交互：E 安放炸药 / 拆除设施，Q 放弃抵抗

      // 缓慢恢复
      this.regenT -= dt;
      if (this.regenT <= 0 && this.hp < this.max) this.hp = Math.min(this.max, this.hp + P0.regen * dt);
    },

    // 受到伤害：无敌期免疫，扣血后开始回血冷却并抖动镜头
    hurt(dmg, src) {
      if (!this.alive || this.invuln > 0 || K.Outcome.decided) return;
      this.hp -= dmg; this.hitT = 0.15; this.regenT = P0.regenDelay;
      K.Audio.hurt();
      K.Cam.kick(3);
      K.Hall.pulse = Math.max(K.Hall.pulse, 0.6);
      if (this.hp <= 0) { this.hp = 0; this.die(src); }
    },

    // 死亡：统计死亡次数，交给 Outcome 判定是普通失败还是因果报应
    die(src) {
      this.alive = false; this.interact = null;
      K.FX.body(this.x, this.y, this.ang);
      K.Game.stats.deaths++; K.Game.cstats.deaths++;
      K.Outcome.playerDied(src); // 生命归零 → 统一判定（普通失败 / 因果报应）
    },

    // 绘制玩家：无敌时间内闪烁表示
    draw(ctx) {
      if (!this.alive) return;
      const blink = this.invuln > 0 && Math.floor(performance.now() / 90) % 2 === 0;
      K.Fig.draw(ctx, this.x, this.y, this.ang, 'player', { hit: this.hitT, recoil: this.recoil, alpha: blink ? 0.45 : 1 });
    }
  };
  K.Player = P;
})();
