/*
 * K.Structs —— 玩家部署的设施（机枪塔 / 地雷 / 路障 / 小兵），跨阶段、跨章节保留。
 * canPlace 检查部署合法性；place 扣点数放置；updateTurret 机枪塔/小兵自动索敌开火；
 * updateMine 地雷布防与引爆；detonate 地雷爆炸——进攻伤民兵、防守伤玩家，是「因果报应」核心。
 */
// 玩家部署的设施：机枪塔、地雷、路障。设施跨阶段、跨章节保留。
// 进攻阶段它们攻击民兵；防守阶段同一批设施反过来攻击玩家。
(function () {
  const C = K.CFG, U = K.U, TAU = Math.PI * 2;
  const MAX_STRUCTS = 40; // 全场设施数量上限

  const S = {
    list: [], nextId: 1, // 设施列表与自增编号

    reset() { this.list.length = 0; this.nextId = 1; }, // 清空设施（重开游戏时）
    alive() { return this.list.filter((s) => !s.dead); }, // 取出所有存活的设施
    count(type) { let n = 0; for (const s of this.list) if (!s.dead && (!type || s.type === type)) n++; return n; }, // 统计存活设施数量（可指定类型）

    // 小兵需要称号「常胜将军」，且只能在 C.MINION.chapters 列出的章节放置
    unlocked(type) {
      if (type !== 'minion') return true; // 非小兵设施无需解锁条件
      const m = C.MINION;
      return K.Titles.has(m.title) && m.chapters.indexOf(K.Game.chapterIdx) >= 0; // 有称号且在允许章节
    },
    // 返回“为什么不能放置”的说明文字
    lockReason(type) {
      if (type !== 'minion') return '';
      return K.Titles.has(C.MINION.title) ? '本章无法放置小兵' : '需要称号「' + C.TITLES[C.MINION.title].name + '」';
    },

    // 检查能否在 (x, y) 部署某类型设施：逐条校验，任一不满足就返回原因
    canPlace(type, x, y) {
      const def = C.STRUCT[type], G = K.Game, P = K.Player;
      if (!def) return { ok: false, reason: '未知设施' };
      if (!this.unlocked(type)) return { ok: false, reason: this.lockReason(type) };
      if (G.phase !== 'attack' || G.chapter().final) return { ok: false, reason: '当前阶段无法部署' }; // 只能进攻阶段、非最终关部署
      if (G.points < def.cost) return { ok: false, reason: '部署点数不足' };
      if (this.count() >= MAX_STRUCTS) return { ok: false, reason: '设施数量已达上限' };
      if (U.dist(x, y, P.x, P.y) > C.DEPLOY_RANGE) return { ok: false, reason: '距离过远' }; // 不能离玩家太远
      if (x < 24 || y < 24 || x > C.W - 24 || y > C.H - 24) return { ok: false, reason: '位置无效' }; // 不能贴着地图边缘
      if (K.World.hitsWall(x, y, def.r + 2)) return { ok: false, reason: '被地形阻挡' };
      if (U.dist(x, y, C.DEFENSE_SPAWN.x, C.DEFENSE_SPAWN.y) < C.SAFE_ZONE) return { ok: false, reason: '此处将成为你的归处' }; // 防守出生点附近禁止布置
      if (def.solid && U.dist(x, y, P.x, P.y) < P.r + def.r + 3) return { ok: false, reason: '太靠近自己' }; // 实心设施不能压到自己
      for (const s of this.list) {
        if (!s.dead && U.dist(x, y, s.x, s.y) < s.r + def.r + 6) return { ok: false, reason: '过于靠近其他设施' };
      }
      return { ok: true }; // 全部通过，允许放置
    },

    // 部署设施：校验通过后扣点数、创建设施对象、计入统计并播放反馈
    place(type, x, y) {
      const chk = this.canPlace(type, x, y);
      if (!chk.ok) { // 校验失败：播放拒绝音 + 显示原因，不放置
        K.Audio.deny();
        K.FX.text(x, y - 16, chk.reason, '#a3262a', 1.1);
        return null;
      }
      const def = C.STRUCT[type], G = K.Game;
      G.points -= def.cost; // 扣除部署点数
      const s = {
        id: this.nextId++, type, x, y, r: def.r, hp: def.hp, max: def.hp, chapter: G.chapterIdx,
        ang: U.rand(0, TAU), cd: 0.5, acq: 0, arm: def.arm || 0, fuse: -1, flash: 0, recoil: 0, dead: false, age: 0
      };
      this.list.push(s); // 加入设施列表
      G.stats.deployed++; // 全局累计部署数
      G.cstats.deployed++; // 本章节部署数
      K.Audio.deploy();
      K.FX.smoke(x, y, 3, 6, 0.8); // 放置烟雾特效
      return s;
    },

    // 实心设施阻挡移动：仅当“新位置重叠且原位置不重叠”时阻挡，避免卡死
    blocks(nx, ny, r, ox, oy) {
      for (const s of this.list) {
        if (s.dead || !C.STRUCT[s.type].solid) continue; // 跳过已毁或非实心设施
        const lim = r + s.r; // 两圆半径和，即“重叠”判定距离
        if (Math.hypot(nx - s.x, ny - s.y) < lim && Math.hypot(ox - s.x, oy - s.y) >= lim - 0.01) return true;
      }
      return false;
    },

    // 只有“民兵阵营”的子弹（民兵、防守阶段的玩家）会伤害设施
    hitBullet(x, y, team) {
      if (team !== 'militia') return null; // karma 方子弹不伤己方设施
      for (const s of this.list) {
        if (s.dead) continue;
        if (Math.hypot(x - s.x, y - s.y) < s.r) return s; // 命中则返回该设施
      }
      return null;
    },

    // 设施受击：扣血、闪白；地雷被打爆直接引爆，其余死亡则销毁
    hurt(s, dmg) {
      if (s.dead) return;
      s.hp -= dmg;
      s.flash = 0.1; // 命中闪白时长
      K.Audio.hit();
      if (s.hp > 0) return; // 没死就到此为止
      if (s.type === 'mine') this.detonate(s); // 地雷被打爆立即引爆
      else this.destroy(s);
    },

    // 销毁设施（被击毁）
    destroy(s) {
      if (s.dead) return;
      s.dead = true;
      K.Game.stats.structsLost++; // 全局被毁数
      K.Game.cstats.structsLost++; // 本章被毁数
      K.FX.wreck(s);
    },

    // 玩家主动拆除（偿还章节）
    dismantle(s) {
      if (s.dead) return;
      s.dead = true;
      K.Game.stats.dismantled++;
      K.Game.cstats.dismantled++;
      K.Audio.dismantle();
      K.FX.smoke(s.x, s.y, 5, 8, 1.2);
      K.FX.text(s.x, s.y - 20, '已拆除', '#d8d8d2', 1.2);
    },

    // 在 (x, y) 半径 reach 内找最近的存活设施（用于拆除 / 交互）
    nearest(x, y, reach) {
      let best = null, bd = reach;
      for (const s of this.list) {
        if (s.dead) continue;
        const d = Math.hypot(x - s.x, y - s.y) - s.r; // 到设施边缘的距离
        if (d < bd) { bd = d; best = s; }
      }
      return best;
    },

    // 地雷爆炸：进攻阶段炸民兵、防守阶段炸玩家——同一批设施反过来伤自己，正是「因果报应」
    detonate(s) {
      if (s.dead) return;
      s.dead = true;
      const def = C.STRUCT.mine, G = K.Game;
      K.FX.explosion(s.x, s.y, def.blast); // 爆炸特效
      G.stats.minesBlown++; // 累计引爆数
      if (G.phase === 'defense') { // 防守阶段：伤害玩家自己
        const P = K.Player;
        const d = U.dist(s.x, s.y, P.x, P.y);
        if (P.alive && d < def.blast) P.hurt(K.Dmg.mine(d, def.blast), 'mine');
      } else { // 进攻阶段：伤害民兵
        for (const m of K.Units.militia) {
          if (m.dead) continue;
          const d = U.dist(s.x, s.y, m.x, m.y);
          if (d < def.blast) m.hurt(K.Dmg.mine(d, def.blast), 'mine');
        }
      }
      for (const o of this.list) { // 连锁：附近未布防的地雷被引爆波触发
        if (!o.dead && o.type === 'mine' && o.fuse < 0 && U.dist(s.x, s.y, o.x, o.y) < def.blast) o.fuse = 0.12;
      }
    },

    // 当前阶段该设施的敌人列表：防守=玩家，进攻=存活的民兵
    targets() {
      if (K.Game.phase === 'defense') return K.Player.alive ? [K.Player] : [];
      return K.Units.militia.filter((m) => !m.dead);
    },

    // 每帧更新所有设施：推进各计时器，按类型分派到机枪塔/地雷逻辑，最后清理已死设施
    update(dt) {
      const targets = this.targets();
      for (const s of this.list) {
        if (s.dead) continue;
        s.age += dt; // 存活时长
        s.flash = Math.max(0, s.flash - dt); // 闪白逐渐消退
        s.recoil = Math.max(0, s.recoil - dt * 30); // 后坐力快速回弹
        const def = C.STRUCT[s.type];
        if (s.type === 'turret' || s.type === 'minion') this.updateTurret(s, def, targets, dt);
        else if (s.type === 'mine') this.updateMine(s, def, targets, dt);
      }
      for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].dead) this.list.splice(i, 1); // 移除已销毁的设施
    },

    // 机枪塔 / 小兵的自动索敌与开火：找最近且视线不被挡的目标，转向、蓄能、到点开火
    updateTurret(s, def, targets, dt) {
      s.cd -= dt; // 射击冷却递减
      let tgt = null, bd = def.range;
      for (const t of targets) {
        if (t === K.Player && t.invuln > 0) continue; // 玩家无敌时不被打
        const d = U.dist(s.x, s.y, t.x, t.y);
        if (d < bd && !K.World.lineBlocked(s.x, s.y, t.x, t.y)) { bd = d; tgt = t; } // 取射程内、无遮挡的最近目标
      }
      if (tgt) { // 有目标：转向瞄准并蓄能
        const want = U.angleTo(s.x, s.y, tgt.x, tgt.y); // 理想朝向
        s.ang = U.rotateToward(s.ang, want, def.turn * dt); // 平滑转向
        s.acq = Math.min(def.acquire, s.acq + dt); // 瞄准蓄能累计
        if (s.acq >= def.acquire && s.cd <= 0 && Math.abs(U.angleDiff(s.ang, want)) < 0.12) { // 蓄能满、冷却好、已对准 → 开火
          s.cd = def.fireCD; // 重置射击冷却
          s.recoil = 3; // 后坐力
          const a = s.ang + U.rand(-0.05, 0.05); // 加一点随机散布
          const minion = s.type === 'minion';
          K.Bullets.spawn({ x: s.x + Math.cos(a) * 16, y: s.y + Math.sin(a) * 16, a, speed: def.bulletSpeed, dmg: minion ? K.Dmg.minion() : K.Dmg.turret(), team: 'karma', src: s.type, range: def.range + 30 });
          K.FX.muzzle(s.x, s.y, a); // 枪口火花
          K.Audio.shot(minion ? 'militia' : 'turret', K.Audio.vol(s.x, s.y)); // 按距离调音量
        }
      } else { // 无目标：蓄能衰减、炮管缓慢扫动
        s.acq = Math.max(0, s.acq - dt * 2);
        s.ang += dt * 0.5;
      }
    },

    // 地雷逻辑：先布防倒计时，再等敌人进入触发圈，进入引信倒计时后爆炸
    updateMine(s, def, targets, dt) {
      if (s.arm > 0) { s.arm -= dt; return; } // 布防期间不生效
      if (s.fuse >= 0) { // 已被触发：引信倒计时，到点爆炸
        s.fuse -= dt;
        if (s.fuse <= 0) this.detonate(s);
        return;
      }
      for (const t of targets) { // 扫描是否有目标进入触发圈
        if (U.dist(s.x, s.y, t.x, t.y) < def.trigger) {
          s.fuse = def.fuse; // 开始引信倒计时
          K.Audio.beep(); // 触发提示音
          K.FX.text(s.x, s.y - 14, '!', '#c4393c', 0.6); // 感叹号警示
          return;
        }
      }
    },

    // 绘制所有设施：机枪塔、小兵、地雷、路障各有画法，损血设施额外画血条
    draw(ctx, visible) {
      const defense = K.Game.phase === 'defense';
      for (const s of this.list) {
        if (s.dead || (visible && !visible(s.x, s.y))) continue; // 跳过已死或不可见（战争迷雾）设施
        const def = C.STRUCT[s.type];
        const fl = s.flash > 0; // 是否正在闪白
        if (s.type === 'turret') { // —— 机枪塔 ——
          if (defense) { // 防守阶段画出射程圈警示（它现在会打你）
            ctx.strokeStyle = 'rgba(163,38,42,0.18)'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 8]);
            ctx.beginPath(); ctx.arc(s.x, s.y, def.range, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
          }
          ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(s.x + 2, s.y + 3, s.r, 0, TAU); ctx.fill(); // 阴影
          ctx.fillStyle = fl ? '#e8e6de' : '#4a4c4d'; ctx.strokeStyle = '#101011'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill(); ctx.stroke(); // 底座
          ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.ang); // 炮管随朝向旋转
          ctx.fillStyle = '#1a1a1b'; ctx.fillRect(2 - s.recoil, -3, 20, 6); // 炮管（后坐力后缩）
          ctx.fillStyle = fl ? '#fff' : '#6f7172'; ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill(); ctx.stroke(); // 炮塔转轴
          ctx.restore();
          ctx.fillStyle = defense ? '#c4393c' : '#7a7c7e';
          ctx.beginPath(); ctx.arc(s.x, s.y, 2, 0, TAU); ctx.fill(); // 中心点（防守时变红）
        } else if (s.type === 'minion') { // —— 小兵 ——
          ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r + 3, 0, TAU); ctx.fill(); // 阴影
          // 进攻时画成玩家样子、防守时画成回响样子（它反过来打你）
          K.Fig.draw(ctx, s.x, s.y, s.ang, defense ? 'echo' : 'player', { hit: s.flash, recoil: s.recoil, mark: defense ? '#a3262a' : '#d8d8d2' });
        } else if (s.type === 'mine') { // —— 地雷 ——
          ctx.fillStyle = '#2b2c2d'; ctx.strokeStyle = '#0c0c0d'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill(); ctx.stroke(); // 本体
          const blink = s.fuse >= 0 ? (Math.floor(s.fuse * 14) % 2 === 0) : (s.arm <= 0 && Math.floor(performance.now() / 600) % 2 === 0); // 触发时快闪 / 待命时慢闪
          ctx.fillStyle = blink ? '#c4393c' : '#4a1b1d';
          ctx.beginPath(); ctx.arc(s.x, s.y, 2.4, 0, TAU); ctx.fill(); // 指示灯
        } else { // —— 路障（其余类型）——
          ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(s.x + 2, s.y + 3, s.r, 0, TAU); ctx.fill(); // 阴影
          ctx.fillStyle = fl ? '#e8e6de' : '#6a675f'; ctx.strokeStyle = '#161512'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill(); ctx.stroke(); // 沙袋本体
          ctx.strokeStyle = 'rgba(20,20,18,0.6)'; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(s.x - s.r * 0.7, s.y - 2); ctx.lineTo(s.x + s.r * 0.7, s.y - 2);
          ctx.moveTo(s.x - s.r * 0.7, s.y + 4); ctx.lineTo(s.x + s.r * 0.7, s.y + 4); ctx.stroke(); // 两道麻袋缝线
        }
        if (s.hp < s.max && s.type !== 'mine') { // 损血设施（地雷除外）画血条
          const w = 24, k = s.hp / s.max;
          ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(s.x - w / 2, s.y - s.r - 9, w, 3);
          ctx.fillStyle = K.CFG.COLORS.red; ctx.fillRect(s.x - w / 2, s.y - s.r - 9, w * k, 3);
        }
      }
    },

    // 战争迷雾中的“记忆标记”：你记得自己把东西放在了哪里
    drawMemory(ctx, visible) {
      for (const s of this.list) {
        if (s.dead || (visible && visible(s.x, s.y))) continue; // 只画迷雾里看不到的设施
        ctx.strokeStyle = 'rgba(196,57,60,0.45)'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r + 4, 0, TAU); ctx.stroke(); // 红圈提示位置
        ctx.fillStyle = 'rgba(196,57,60,0.55)';
        ctx.font = '10px Consolas,monospace'; ctx.textAlign = 'center';
        ctx.fillText(s.type === 'turret' ? 'T' : s.type === 'mine' ? 'M' : s.type === 'minion' ? 'S' : 'B', s.x, s.y + 3.5); // 首字母标注类型
      }
    }
  };
  K.Structs = S; // 挂载到全局命名空间 K
})();
