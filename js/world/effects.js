/* =====================================================================
 * effects.js —— 粒子与持久痕迹（K.FX）
 * 火花/烟/枪口焰等粒子；跨阶段保留的痕迹 decals（弹坑/焦痕/废墟/残骸/人形轮廓/脚印）；
 * 世界内浮动文字与屏幕闪光。阵亡只留灰色人形轮廓（无血腥）。
 * ===================================================================== */
// 粒子、持久痕迹（弹坑/焦痕/废墟/脚印/人形残影）、世界内浮动文字、屏幕闪光。
// 痕迹跨阶段保留，体现“行动结果不会消失”。无血腥：阵亡只留下灰色人形轮廓。
(function () {
  const U = K.U, TAU = Math.PI * 2;
  const FX = {
    parts: [], decals: [], texts: [], flash: { a: 0, c: '255,255,255' }, footAcc: 0, footSide: 1,

    // 全部清空（重新开局）
    reset() { this.parts.length = 0; this.decals.length = 0; this.texts.length = 0; this.flash.a = 0; this.footAcc = 0; },
    // 只清空临时效果（粒子/文字/闪光），保留持久痕迹 decals（跨阶段延续）
    clearTransient() { this.parts.length = 0; this.texts.length = 0; this.flash.a = 0; },
    // 添加一条持久痕迹；超过 900 条丢弃最旧的，防止无限增长拖慢渲染
    addDecal(d) { this.decals.push(d); if (this.decals.length > 900) this.decals.shift(); },
    // 添加一个粒子（上限 800，防卡顿）
    part(p) { if (this.parts.length < 800) this.parts.push(p); },

    // 生成 n 个火花粒子：沿 ang 方向以 ±spread 随机散射
    spark(x, y, n, ang, spread, color) {
      for (let i = 0; i < n; i++) {
        const a = ang + U.rand(-spread, spread), s = U.rand(60, 220);
        this.part({ t: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: U.rand(0.1, 0.3), max: 0.3, size: 1.4, color: color || '230,225,200', drag: 3 });
      }
    },
    // 生成烟雾粒子
    smoke(x, y, n, size, life) {
      for (let i = 0; i < n; i++) {
        this.part({ t: 'smoke', x: x + U.rand(-6, 6), y: y + U.rand(-6, 6), vx: U.rand(-18, 18), vy: U.rand(-24, 6),
          life: U.rand(0.7, 1.0) * (life || 1.6), max: life || 1.6, size: size || 10, grow: 14, color: '70,70,72', drag: 1.2, a0: 0.35 });
      }
    },
    // 枪口焰：在枪口方向前方一点生成极短暂的闪光
    muzzle(x, y, a) {
      this.part({ t: 'flash', x: x + Math.cos(a) * 20, y: y + Math.sin(a) * 20, vx: 0, vy: 0, life: 0.05, max: 0.05, size: 7, color: '240,230,190', drag: 0 });
    },
    // 爆炸：火花+烟+闪光，留下焦痕与弹坑，触发震屏/音效/屏幕闪白
    explosion(x, y, r) {
      this.spark(x, y, 20, 0, Math.PI, '255,200,140');
      this.smoke(x, y, 10, r * 0.22, 2.2);
      this.part({ t: 'flash', x, y, vx: 0, vy: 0, life: 0.18, max: 0.18, size: r * 0.9, color: '255,225,190', drag: 0 });
      this.addDecal({ t: 'scorch', x, y, r: r * 0.95 });
      this.addDecal({ t: 'crater', x, y, r: r * 0.42 });
      K.Cam.kick(r > 60 ? 10 : 5);
      K.Audio.explosion(K.Audio.vol(x, y));
      this.flash.a = Math.max(this.flash.a, r > 60 ? 0.22 : 0.1); this.flash.c = '255,240,220';
    },
    // 建筑废墟：生成碎块痕迹，再触发爆炸与浓烟
    rubble(b) {
      const pieces = [];
      for (let i = 0; i < 14; i++) {
        pieces.push({ x: U.rand(0, b.w - 10), y: U.rand(0, b.h - 8), w: U.rand(8, 26), h: U.rand(6, 16), s: U.rand(0.25, 0.55) });
      }
      this.addDecal({ t: 'rubble', x: b.x, y: b.y, w: b.w, h: b.h, pieces });
      this.explosion(b.x + b.w / 2, b.y + b.h / 2, 100);
      this.smoke(b.x + b.w / 2, b.y + b.h / 2, 14, 18, 3.4);
    },
    // 载具残骸：随机朝向的残骸痕迹 + 爆炸（炮塔爆炸更大）
    wreck(s) {
      this.addDecal({ t: 'wreck', x: s.x, y: s.y, r: s.r, a: U.rand(0, TAU) });
      this.explosion(s.x, s.y, s.type === 'turret' ? 46 : 34);
    },
    // 阵亡者：只留下灰色人形轮廓（无血腥）+ 一点烟
    body(x, y, a) { this.addDecal({ t: 'body', x, y, a }); this.smoke(x, y, 2, 6, 1.0); },
    // 脚印：累计移动距离，每隔一段距离在脚两侧留下脚印痕迹
    footstep(x, y, a, dist) {
      this.footAcc += dist;
      if (this.footAcc < 24) return;
      this.footAcc = 0; this.footSide *= -1;
      this.addDecal({ t: 'foot', x: x + Math.cos(a + 1.57) * 4 * this.footSide, y: y + Math.sin(a + 1.57) * 4 * this.footSide, a });
    },
    // 世界内浮动文字（如伤害数字、提示），会缓慢上浮并淡出
    text(x, y, str, color, life) { this.texts.push({ x, y, str, color: color || '#d8d8d2', life: life || 1.6, max: life || 1.6 }); },
    // 屏幕闪光：取更大强度，颜色默认白色
    doFlash(a, c) { this.flash.a = Math.max(this.flash.a, a); this.flash.c = c || '255,255,255'; },

    // 每帧更新：衰减粒子/文字/闪光，移动粒子并销毁过期项
    update(dt) {
      for (let i = this.parts.length - 1; i >= 0; i--) {
        const p = this.parts[i];
        p.life -= dt;
        if (p.life <= 0) { this.parts.splice(i, 1); continue; }
        // 阻力减速，再按速度移动
        const d = Math.max(0, 1 - p.drag * dt);
        p.vx *= d; p.vy *= d; p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.grow) p.size += p.grow * dt;
      }
      for (let i = this.texts.length - 1; i >= 0; i--) {
        const t = this.texts[i];
        t.life -= dt; t.y -= 16 * dt; // 文字上浮
        if (t.life <= 0) this.texts.splice(i, 1);
      }
      this.flash.a = Math.max(0, this.flash.a - dt * 0.9);
    },

    // 绘制所有持久痕迹（画在地面之上、建筑之下）
    drawGround(ctx) {
      for (const d of this.decals) {
        if (d.t === 'scorch') {
          ctx.fillStyle = 'rgba(8,8,9,0.30)'; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, TAU); ctx.fill();
        } else if (d.t === 'crater') {
          ctx.fillStyle = 'rgba(10,10,11,0.55)'; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, TAU); ctx.fill();
          ctx.strokeStyle = 'rgba(120,120,118,0.30)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, TAU); ctx.stroke();
        } else if (d.t === 'rubble') {
          ctx.fillStyle = 'rgba(14,14,15,0.8)'; ctx.fillRect(d.x, d.y, d.w, d.h);
          for (const p of d.pieces) {
            const g = Math.floor(60 + p.s * 120);
            ctx.fillStyle = `rgb(${g},${g},${g + 2})`; ctx.fillRect(d.x + p.x, d.y + p.y, p.w, p.h);
          }
        } else if (d.t === 'wreck') {
          ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.a);
          ctx.fillStyle = 'rgba(12,12,12,0.7)'; ctx.beginPath(); ctx.arc(0, 0, d.r, 0, TAU); ctx.fill();
          ctx.strokeStyle = 'rgba(90,90,90,0.6)'; ctx.lineWidth = 2; ctx.beginPath();
          ctx.moveTo(-d.r, 0); ctx.lineTo(d.r * 0.6, d.r * 0.3); ctx.moveTo(0, -d.r); ctx.lineTo(-d.r * 0.2, d.r); ctx.stroke();
          ctx.restore();
        } else if (d.t === 'body') {
          ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.a);
          ctx.fillStyle = 'rgba(150,150,148,0.22)'; ctx.strokeStyle = 'rgba(20,20,20,0.5)'; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.ellipse(0, 0, 7, 11, 0, 0, TAU); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.arc(1, 0, 6, 0, TAU); ctx.fill(); ctx.stroke();
          ctx.restore();
        } else if (d.t === 'foot') {
          ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.a);
          ctx.fillStyle = 'rgba(6,6,7,0.28)'; ctx.beginPath(); ctx.ellipse(0, 0, 3.4, 1.8, 0, 0, TAU); ctx.fill();
          ctx.restore();
        }
      }
    },
    // 绘制所有粒子：烟/闪光/火花（透明度随剩余生命递减）
    drawParts(ctx) {
      for (const p of this.parts) {
        const k = p.life / p.max; // 剩余生命比例，用作透明度
        if (p.t === 'smoke') {
          ctx.fillStyle = `rgba(${p.color},${(p.a0 || 0.3) * k})`; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
        } else if (p.t === 'flash') {
          ctx.fillStyle = `rgba(${p.color},${0.85 * k})`; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.2 - k * 0.4), 0, TAU); ctx.fill();
        } else {
          ctx.strokeStyle = `rgba(${p.color},${k})`; ctx.lineWidth = p.size;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04); ctx.stroke();
        }
      }
    },
    // 绘制浮动文字（带黑色描边，末尾淡出）
    drawTexts(ctx) {
      ctx.font = '13px "Microsoft YaHei",sans-serif'; ctx.textAlign = 'center';
      for (const t of this.texts) {
        ctx.globalAlpha = Math.min(1, t.life / t.max * 2);
        ctx.fillStyle = '#000'; ctx.fillText(t.str, t.x + 1, t.y + 1);
        ctx.fillStyle = t.color; ctx.fillText(t.str, t.x, t.y);
      }
      ctx.globalAlpha = 1;
    }
  };
  K.FX = FX;
})();
