/* =====================================================================
 * terrain.js —— 地面与建筑绘制
 * 静态地面（灰底/斑驳/土路/车辙/枯草/出发点/障碍物）用固定种子(seed=7)预渲染到离屏画布缓存；
 * 建筑每帧实时绘制：可被摧毁、目标红框闪烁、炸药进度与倒计时。
 * ===================================================================== */
// 地形与建筑绘制。静态地面预渲染到离屏画布；建筑每帧绘制（会被摧毁、被标记、被安放炸药）。
(function () {
  const C = K.CFG, U = K.U, TAU = Math.PI * 2;
  // 确定性伪随机：固定种子（build 时重置为 7），保证每次开局地面图案完全一致
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  const T = {
    cache: null,

    // 预渲染静态地面到离屏画布缓存：只画一次，之后每帧直接贴图（省性能）
    build() {
      const cv = document.createElement('canvas');
      cv.width = C.W; cv.height = C.H;
      const g = cv.getContext('2d');
      seed = 7;
      // 基底：偏冷的灰
      const bg = g.createLinearGradient(0, 0, C.W, C.H);
      bg.addColorStop(0, '#2b2d2d'); bg.addColorStop(1, '#232525');
      g.fillStyle = bg; g.fillRect(0, 0, C.W, C.H);
      // 地面斑驳
      for (let i = 0; i < 2600; i++) {
        const v = Math.floor(30 + rnd() * 26);
        g.fillStyle = `rgba(${v},${v},${v + 1},${0.10 + rnd() * 0.18})`;
        g.fillRect(rnd() * C.W, rnd() * C.H, 2 + rnd() * 14, 1 + rnd() * 6);
      }
      // 土路：自出发点蜿蜒通向村庄，村内十字街
      g.strokeStyle = '#323433'; g.lineCap = 'round'; g.lineJoin = 'round';
      g.lineWidth = 64;
      g.beginPath(); g.moveTo(0, 360); g.bezierCurveTo(240, 380, 420, 340, 640, 362); g.lineTo(1250, 352); g.stroke();
      g.lineWidth = 44;
      g.beginPath(); g.moveTo(905, 40); g.lineTo(905, 690); g.moveTo(735, 215); g.lineTo(1250, 215); g.moveTo(735, 440); g.lineTo(1250, 440); g.stroke();
      // 主路中央的虚线（车道分隔线）
      g.strokeStyle = 'rgba(14,14,15,0.30)'; g.lineWidth = 2; g.setLineDash([10, 14]);
      g.beginPath(); g.moveTo(0, 360); g.bezierCurveTo(240, 380, 420, 340, 640, 362); g.lineTo(1250, 352); g.stroke();
      g.setLineDash([]);
      // 车辙
      g.strokeStyle = 'rgba(10,10,11,0.18)'; g.lineWidth = 3;
      for (const off of [-12, 12]) {
        g.beginPath(); g.moveTo(0, 360 + off); g.bezierCurveTo(240, 380 + off, 420, 340 + off, 640, 362 + off); g.lineTo(780, 358 + off); g.stroke();
      }
      // 枯草丛
      for (let i = 0; i < 90; i++) {
        const x = rnd() * 700, y = rnd() * C.H;
        if (Math.abs(y - 360) < 45) continue;
        g.strokeStyle = `rgba(70,74,70,${0.25 + rnd() * 0.25})`; g.lineWidth = 1;
        for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x + k * 3, y); g.lineTo(x + k * 3 + rnd() * 4 - 2, y - 6 - rnd() * 6); g.stroke(); }
      }
      // 出发点标记
      g.strokeStyle = 'rgba(190,190,184,0.35)'; g.lineWidth = 2;
      g.strokeRect(24, 318, 92, 84);
      g.fillStyle = 'rgba(190,190,184,0.35)'; g.font = '12px Consolas,monospace'; g.textAlign = 'left';
      g.fillText('START', 30, 314);
      // 障碍物：混凝土与沙袋
      for (const o of K.World.obstacles) {
        g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(o.x + 4, o.y + 5, o.w, o.h);
        g.fillStyle = '#585a5a'; g.fillRect(o.x, o.y, o.w, o.h);
        g.strokeStyle = '#151616'; g.lineWidth = 2; g.strokeRect(o.x, o.y, o.w, o.h);
        g.strokeStyle = 'rgba(20,20,20,0.35)'; g.lineWidth = 1;
        const horiz = o.w >= o.h;
        for (let k = 1; k < (horiz ? o.w / 16 : o.h / 16); k++) {
          g.beginPath();
          if (horiz) { g.moveTo(o.x + k * 16, o.y); g.lineTo(o.x + k * 16, o.y + o.h); }
          else { g.moveTo(o.x, o.y + k * 16); g.lineTo(o.x + o.w, o.y + k * 16); }
          g.stroke();
        }
      }
      this.cache = cv;
    },

    // 把缓存好的地面贴到画布（没有缓存则先构建）
    drawGround(ctx) {
      if (!this.cache) this.build();
      ctx.drawImage(this.cache, 0, 0);
    },

    // 每帧实时绘制所有建筑：外观、目标红框、安放炸药进度、引信倒计时
    drawBuildings(ctx) {
      const G = K.Game, ch = G.chapter(), t = performance.now();
      for (const b of K.World.buildings) {
        // 已摧毁的建筑不再画（由废墟痕迹代替）
        if (b.destroyed) continue;
        ctx.fillStyle = 'rgba(0,0,0,0.42)'; ctx.fillRect(b.x + 6, b.y + 8, b.w, b.h);
        ctx.fillStyle = b.kind === 'depot' ? '#4d4f4e' : '#565856'; ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.strokeStyle = '#121313'; ctx.lineWidth = 3; ctx.strokeRect(b.x, b.y, b.w, b.h);
        // 屋顶
        ctx.fillStyle = b.kind === 'depot' ? '#3d3f3f' : '#454746';
        ctx.fillRect(b.x + 8, b.y + 8, b.w - 16, b.h - 16);
        ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1.5;
        // 民房画屋顶横线纹理；仓库画多层嵌套矩形
        if (b.kind === 'house') {
          ctx.beginPath(); ctx.moveTo(b.x + 8, b.y + b.h / 2); ctx.lineTo(b.x + b.w - 8, b.y + b.h / 2); ctx.stroke();
          for (let k = 1; k < 4; k++) { const yy = b.y + 8 + k * (b.h - 16) / 4; ctx.beginPath(); ctx.moveTo(b.x + 8, yy); ctx.lineTo(b.x + b.w - 8, yy); ctx.globalAlpha = 0.35; ctx.stroke(); ctx.globalAlpha = 1; }
        } else {
          for (let k = 0; k < 3; k++) ctx.strokeRect(b.x + 16 + k * 6, b.y + 16 + k * 4, b.w - 32 - k * 12, b.h - 32 - k * 8);
        }
        // 门
        ctx.fillStyle = '#1a1b1b'; ctx.fillRect(b.x + b.w / 2 - 7, b.y + b.h - 4, 14, 6);
        // 目标建筑：红色虚线闪烁外框 + 顶部红色箭头 + 文字标签
        if (b.isTarget) {
          const pulse = 0.5 + Math.sin(t / 260) * 0.25;
          ctx.strokeStyle = `rgba(196,57,60,${0.55 + pulse * 0.4})`; ctx.lineWidth = 2.5;
          ctx.setLineDash([10, 6]); ctx.strokeRect(b.x - 5, b.y - 5, b.w + 10, b.h + 10); ctx.setLineDash([]);
          const cx = b.x + b.w / 2, cy = b.y - 18;
          ctx.fillStyle = '#c4393c'; ctx.beginPath(); ctx.moveTo(cx, cy + 7); ctx.lineTo(cx - 7, cy - 4); ctx.lineTo(cx + 7, cy - 4); ctx.closePath(); ctx.fill();
          ctx.font = '12px "Microsoft YaHei",sans-serif'; ctx.textAlign = 'center';
          ctx.fillStyle = '#000'; ctx.fillText(K.Hall.alt(ch.targetLabel || '目标', '住所'), cx + 1, cy - 8);
          ctx.fillStyle = '#d8b0b0'; ctx.fillText(K.Hall.alt(ch.targetLabel || '目标', '住所'), cx, cy - 9);
        }
        // 正在安放炸药：建筑下方画红色进度条
        if (b.plant > 0 && b.fuse <= 0) {
          const k = b.plant / C.TARGET.plantTime;
          ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(b.x, b.y + b.h + 6, b.w, 5);
          ctx.fillStyle = '#c4393c'; ctx.fillRect(b.x, b.y + b.h + 6, b.w * k, 5);
        }
        // 引信倒计时：红色闪烁覆盖 + 中央数字
        if (b.fuse > 0) {
          const on = Math.floor(b.fuse * 6) % 2 === 0;
          ctx.fillStyle = on ? 'rgba(196,57,60,0.35)' : 'rgba(0,0,0,0)'; ctx.fillRect(b.x, b.y, b.w, b.h);
          ctx.font = 'bold 22px Consolas,monospace'; ctx.textAlign = 'center';
          ctx.fillStyle = '#000'; ctx.fillText(b.fuse.toFixed(1), b.x + b.w / 2 + 1, b.y + b.h / 2 + 9);
          ctx.fillStyle = '#e0a0a0'; ctx.fillText(b.fuse.toFixed(1), b.x + b.w / 2, b.y + b.h / 2 + 8);
        }
      }
    }
  };
  K.Terrain = T;
})();
