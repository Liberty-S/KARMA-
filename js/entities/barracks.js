/*
 * K.Barracks —— 双方军营（敌方军营在右侧村庄后方，我方军营在左上）。
 * 只在进攻阶段承受子弹伤害；敌营被毁 → 胜，我营被毁 → 败（统一交给 K.Outcome 判定）。
 * 我方军营受击可缓慢修复、每个进攻回合开始修满；敌方损伤跨回合保留。
 */
// 军营：敌方军营（右侧村庄后方）与我方军营（左上）。只在进攻阶段承受子弹伤害。
// 敌方军营被摧毁 → 胜利；我方军营被摧毁 → 失败（统一交给 K.Outcome 判定）。
(function () {
  const C = K.CFG, U = K.U, TAU = Math.PI * 2, B = C.BARRACKS;

  const Barracks = {
    list: [], // 两个军营：list[0]=敌方，list[1]=我方

    // 初始化两个军营：根据 B.enemy / B.player 的配置创建对象
    reset() {
      const mk = (side, name, d) => ({ side, name, x: d.x, y: d.y, r: d.r, hp: d.hp, max: d.hp, flash: 0, regenT: 0, alertT: 0 });
      this.list = [mk('enemy', '敌军营', B.enemy), mk('player', '我军营', B.player)];
    },
    enemy() { return this.list[0]; }, // 敌方军营
    mine() { return this.list[1]; }, // 我方军营

    // 判断玩家是否进入我方军营交互范围
    canPlayerInteractWithMine() {
      const b = this.mine();
      const p = K.Player;

      if (!b || b.hp <= 0 || !p.alive) return false;

      const dist = Math.hypot(
        p.x - b.x,
        p.y - b.y
      );

      return dist <= b.r + 45;
    },

    // 军营阻挡移动：仅当“新位置重叠且原位置不重叠”时阻挡，与设施一致，避免卡死
    blocks(nx, ny, r, ox, oy) {
      for (const b of this.list) {
        if (b.hp <= 0) continue; // 被毁的军营不再阻挡
        const lim = r + b.r;
        if (Math.hypot(nx - b.x, ny - b.y) < lim && Math.hypot(ox - b.x, oy - b.y) >= lim - 0.01) return true;
      }
      return false;
    },

    // karma 阵营子弹（玩家、机枪塔、小兵）打敌方军营；militia 阵营子弹（敌兵）打我方军营。
    // 防守阶段军营不受击，子弹直接穿过。
    hitBullet(x, y, team) {
      if (K.Game.phase !== 'attack') return null; // 防守阶段不判定
      const b = team === 'karma' ? this.enemy() : this.mine(); // 按阵营选目标军营
      return b.hp > 0 && Math.hypot(x - b.x, y - b.y) < b.r + 4 ? b : null;
    },

    // 军营受击：扣血、闪白、警报；血量归零则触发摧毁 → 胜负判定
    hurt(b, dmg) {
      if (b.hp <= 0 || K.Outcome.decided) return; // 已毁或已决出胜负不再结算
      b.hp = Math.max(0, b.hp - K.Dmg.vsBarracks(dmg));
      b.flash = 0.1; b.regenT = B.regenDelay; // 重置修复等待计时
      K.Audio.hit();
      if (b.alertT <= 0) { // 首次受击才触发警报
        if (b.side === 'enemy') { b.alertT = 1.5; K.Units.alertAt(b.x, b.y, 460); } // 敌营被袭 → 附近民兵赶来
        else { b.alertT = 6; K.Story.say('我方军营正在遭到攻击！', 2.4, 'red'); } // 我营被袭 → 剧情提示
      }
      if (b.hp <= 0) this.destroy(b);
    },

    // 军营被摧毁：留废墟贴花 + 爆炸烟雾特效，然后交给 K.Outcome 判定胜负
    destroy(b) {
      K.FX.addDecal({ t: 'wreck', x: b.x, y: b.y, r: b.r, a: 0.4 }); // 永久废墟痕迹
      K.FX.explosion(b.x, b.y, 120);
      K.FX.smoke(b.x, b.y, 14, 18, 3.4);
      K.Outcome.barracksDestroyed(b.side); // 通知结局系统
    },

    // 每帧更新：推进闪白/警报计时，我方军营受损后缓慢自动修复
    update(dt) {
      for (const b of this.list) {
        b.flash = Math.max(0, b.flash - dt); // 闪白消退
        b.alertT = Math.max(0, b.alertT - dt); // 警报计时消退
        if (b.side === 'player' && b.hp > 0 && b.hp < b.max) { // 只修复我方、且已受损的军营
          b.regenT -= dt; // 受击后需等一段时间才开始修复
          if (b.regenT <= 0) b.hp = Math.min(b.max, b.hp + B.regen * dt); // 按速率回血
        }
      }
    },

    // 我方军营每个进攻回合开始时修复满（C.BARRACKS.repairEachRound）；敌方军营的损伤跨回合保留
    repairMine() { const b = this.mine(); b.hp = b.max; b.flash = 0; b.regenT = 0; b.alertT = 0; },

    // 存档 / 读档：只记录血量，被毁军营的废墟由持久痕迹负责
    save() { return this.list.map((b) => b.hp); }, // 存：导出两个军营的血量
    restore(arr) { this.list.forEach((b, i) => { b.hp = arr[i]; b.flash = 0; b.regenT = 0; b.alertT = 0; }); }, // 读：恢复血量并清空临时状态

    // 进攻阶段的区域圈：以敌方军营为圆心，按放置点数的区域划分
    drawZones(ctx) {
      const G = K.Game, e = this.enemy();
      if (G.phase !== 'attack' || G.chapter().final) return; // 只在非最终关的进攻阶段画
      const zs = C.POINTS.zones;
      ctx.save();
      ctx.strokeStyle = 'rgba(190,190,184,0.13)'; ctx.lineWidth = 1.5; ctx.setLineDash([8, 12]);
      ctx.fillStyle = 'rgba(190,190,184,0.4)'; ctx.font = '11px "Microsoft YaHei",sans-serif'; ctx.textAlign = 'center';
      let inner = 0; // 上一圈半径，用来定位当前圈的文字
      for (const z of zs) {
        if (isFinite(z.maxDist)) { ctx.beginPath(); ctx.arc(e.x, e.y, z.maxDist, 0, TAU); ctx.stroke(); } // 画分圈圆环
        const mid = isFinite(z.maxDist) ? (inner + z.maxDist) / 2 : inner + 130; // 文字放在两圈之间
        const lx = U.clamp(e.x - mid, 60, C.W - 60); // 文字横坐标夹在安全范围内
        ctx.fillText(`${z.name} ×${z.pts}`, lx, C.H - 106); // 部署栏上方
        inner = z.maxDist;
      }
      ctx.restore();
    },

    // 绘制两个军营：沙袋围圈 → 顶棚 → 旗杆旗子 → 名称与血条
    draw(ctx) {
      const t = performance.now() / 1000; // 秒级时间，用于旗帜摆动动画
      for (const b of this.list) {
        if (b.hp <= 0) continue; // 被毁军营不画（只剩废墟痕迹）
        const enemy = b.side === 'enemy', fl = b.flash > 0;
        ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.beginPath(); ctx.arc(b.x + 4, b.y + 6, b.r + 6, 0, TAU); ctx.fill(); // 地面阴影
        // 沙袋围圈
        ctx.fillStyle = fl ? '#e8e6de' : enemy ? '#4a4c4b' : '#6a6c6a'; ctx.strokeStyle = '#111212'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 4, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.5;
        for (let k = 0; k < 14; k++) { // 一圈 14 道缝线，模拟沙袋
          const a = k / 14 * TAU;
          ctx.beginPath(); ctx.moveTo(b.x + Math.cos(a) * (b.r - 4), b.y + Math.sin(a) * (b.r - 4));
          ctx.lineTo(b.x + Math.cos(a) * (b.r + 4), b.y + Math.sin(a) * (b.r + 4)); ctx.stroke();
        }
        // 顶棚
        ctx.fillStyle = enemy ? '#2f3133' : '#4d5052'; ctx.strokeStyle = '#111212'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r - 8, 0, TAU); ctx.fill(); ctx.stroke();
        // 旗杆与旗
        const sway = Math.sin(t * 2.2 + b.x) * 2; // 旗帜左右摆动量（随时间/位置变化）
        ctx.strokeStyle = '#1a1a1b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(b.x, b.y + 6); ctx.lineTo(b.x, b.y - 22); ctx.stroke(); // 旗杆
        ctx.fillStyle = enemy ? '#a3262a' : '#d8d8d2'; // 敌旗红、我旗白
        ctx.beginPath(); ctx.moveTo(b.x, b.y - 22); ctx.lineTo(b.x + 15 + sway, b.y - 18); ctx.lineTo(b.x, b.y - 12); ctx.closePath(); ctx.fill(); // 三角旗面
        // 名称与血条
        ctx.font = '12px "Microsoft YaHei",sans-serif'; ctx.textAlign = 'center';
        ctx.fillStyle = '#000'; ctx.fillText(b.name, b.x + 1, b.y + b.r + 21); // 名称描边（黑字偏移）
        ctx.fillStyle = enemy ? '#d8b0b0' : '#d8d8d2'; ctx.fillText(b.name, b.x, b.y + b.r + 20); // 名称
        const w = 60, k = b.hp / b.max; // 血条宽与血量比例
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(b.x - w / 2, b.y + b.r + 26, w, 4); // 血条底
        ctx.fillStyle = enemy ? C.COLORS.redBright : '#a9aaa4'; ctx.fillRect(b.x - w / 2, b.y + b.r + 26, w * k, 4); // 当前血量
      }
    }
  };
  K.Barracks = Barracks; // 挂载到全局命名空间 K
})();
