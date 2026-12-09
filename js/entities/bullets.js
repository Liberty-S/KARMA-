/*
 * K.Bullets —— 子弹系统。
 * spawn 生成子弹；update 分步移动（每步 ≤5px）防穿墙，依次检测墙 / 设施 / 军营 / 单位并结算伤害。
 * team 决定子弹归属（karma=玩家方 / militia=敌兵方），src 决定颜色与音效。
 */
// 子弹：分步移动防穿墙，命中墙体 / 设施 / 敌对单位。
(function () {
  const C = K.CFG;
  const B = {
    list: [], // 当前所有在飞的子弹
    reset() { this.list.length = 0; }, // 清空子弹（重开 / 换关时）
    // 生成一颗子弹：按方向角与速度算出水平/垂直速度分量，记录伤害、阵营、来源、剩余射程
    spawn(o) {
      this.list.push({
        x: o.x, y: o.y, a: o.a, vx: Math.cos(o.a) * o.speed, vy: Math.sin(o.a) * o.speed,
        dmg: o.dmg, team: o.team, src: o.src, left: o.range || 400
      });
    },
    // 每帧更新所有子弹：把一帧的位移拆成若干小步（每步 ≤5px），防止高速子弹穿墙
    update(dt) {
      const W = C.W, H = C.H;
      for (let i = this.list.length - 1; i >= 0; i--) { // 倒序遍历，方便边命中边删除
        const b = this.list[i];
        const dist = Math.hypot(b.vx, b.vy) * dt; // 本帧应飞行的距离
        const n = Math.max(1, Math.ceil(dist / 5)); // 拆成若干小步，每步不超过 5px
        const sx = b.vx * dt / n, sy = b.vy * dt / n, sl = dist / n; // 每步的位移与射程消耗
        let dead = false; // 命中后置 true，循环结束移除这颗子弹
        for (let k = 0; k < n; k++) {
          b.x += sx; b.y += sy; b.left -= sl; // 前进一小步并扣减射程
          if (b.left <= 0 || b.x < 0 || b.y < 0 || b.x > W || b.y > H) { dead = true; break; } // 射程耗尽或飞出边界
          if (K.World.wallAt(b.x, b.y)) { K.FX.spark(b.x, b.y, 3, b.a + Math.PI, 1.0, '200,200,195'); dead = true; break; } // 撞墙，打火花
          const s = K.Structs.hitBullet(b.x, b.y, b.team); // 检查是否命中设施
          if (s) { K.FX.spark(b.x, b.y, 3, b.a + Math.PI, 1.0); K.Structs.hurt(s, K.Dmg.vsStructure(b.dmg), b.src); dead = true; break; }
          const br = K.Barracks.hitBullet(b.x, b.y, b.team); // 检查是否命中军营
          if (br) { K.FX.spark(b.x, b.y, 3, b.a + Math.PI, 1.0, '200,200,195'); K.Barracks.hurt(br, b.dmg); dead = true; break; }
          const t = K.Units.bulletTarget(b.x, b.y, b.team); // 检查是否命中敌对单位
          if (t) {
            K.FX.spark(b.x, b.y, 2, b.a, 0.6, '210,210,205');
            t.hurt(b.dmg, b.src); // 结算伤害
            if (t !== K.Player) K.Audio.hit(); // 命中非玩家单位才播命中音
            dead = true; break;
          }
        }
        if (dead) this.list.splice(i, 1); // 移除已结算的子弹
      }
    },
    // 绘制所有子弹：一条短线段，颜色按来源区分（回响 / 怨灵 / 机枪塔小兵 / 普通）
    draw(ctx) {
      for (const b of this.list) {
        const echo = b.src === 'echo', tur = b.src === 'turret' || b.src === 'minion', sp = b.src === 'spirit';
        ctx.strokeStyle = echo ? 'rgba(196,57,60,0.95)' : sp ? 'rgba(150,170,190,0.95)' : tur ? 'rgba(255,230,170,0.95)' : 'rgba(235,232,215,0.95)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.022, b.y - b.vy * 0.022); ctx.stroke(); // 沿速度反方向画一小段“尾巴”
      }
    }
  };
  K.Bullets = B; // 挂载到全局命名空间 K
})();
