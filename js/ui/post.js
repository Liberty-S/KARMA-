/* K.Post —— 后期特效（在所有游戏画面之上叠加的滤镜层）。
   包含：暗角、颗粒噪点、扫描线、心跳红边、低血量红边、色差与画面撕裂（高幻觉时）、全屏闪光。
   init 预生成离屏画布（暗角贴图 / 颗粒纹理 / 扫描线图案），draw 每帧把它们叠到画面上。 */
// 后期效果：暗角、颗粒、扫描线、心跳脉冲、色差与画面撕裂（幻觉）、全屏闪光。
// 低饱和灰调在素材与调色板层面完成，这里只负责氛围叠加。
(function () {
  const C = K.CFG, U = K.U;
  const Post = {
    vig: null, grain: [], grainI: 0, grainT: 0, tmp: null, tctx: null, scan: null,

    // 预生成各种离屏贴图，避免每帧重复创建画布
    init() {
      // 暗角贴图：中心透明、四角发黑的径向渐变
      const vc = document.createElement('canvas'); vc.width = C.W; vc.height = C.H;
      const g = vc.getContext('2d');
      const gr = g.createRadialGradient(C.W / 2, C.H / 2, C.H * 0.32, C.W / 2, C.H / 2, C.W * 0.62);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.88)');
      g.fillStyle = gr; g.fillRect(0, 0, C.W, C.H);
      this.vig = vc;
      // 生成 4 张随机灰阶噪点图，轮流取用让颗粒不断变化
      for (let n = 0; n < 4; n++) {
        const c = document.createElement('canvas'); c.width = 256; c.height = 256;
        const x = c.getContext('2d'), im = x.createImageData(256, 256);
        for (let i = 0; i < im.data.length; i += 4) {
          const v = Math.random() * 255;
          im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255;
        }
        x.putImageData(im, 0, 0);
        this.grain.push(c);
      }
      this.tmp = document.createElement('canvas'); this.tmp.width = C.W; this.tmp.height = C.H;
      this.tctx = this.tmp.getContext('2d');
      // 扫描线图案：4 像素高的小图里只有最上面 1 像素有黑线，重复平铺成横纹
      const sc = document.createElement('canvas'); sc.width = 4; sc.height = 4;
      const sx = sc.getContext('2d'); sx.fillStyle = 'rgba(0,0,0,0.12)'; sx.fillRect(0, 0, 4, 1);
      this.scan = sc;
    },

    // 每帧把各种特效叠加到最终画面上
    draw(ctx, canvas, dt) {
      if (!this.vig) this.init();
      // L = 幻觉强度，pulse = 心跳脉冲（用于边缘泛红）
      const L = K.Hall.level(), G = K.Game, pulse = K.Hall.pulse;
      const inGame = G.state !== 'title';

      // 色差 + 画面撕裂：只在幻觉较强时出现
      if (inGame && L > 0.35) {
        // 先把当前画面复制到临时画布，再把红/蓝偏移两份叠回去
        this.tctx.clearRect(0, 0, C.W, C.H);
        this.tctx.drawImage(canvas, 0, 0);
        // 偏移量随幻觉和心跳增大，画面越“抽”
        const off = (L - 0.3) * 5 + pulse * 3;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.10 + L * 0.08;
        ctx.drawImage(this.tmp, off, 0);
        ctx.globalAlpha = 0.05;
        ctx.drawImage(this.tmp, -off, 0);
        ctx.restore();
        // 画面撕裂：随机截取几条横条左右错位重贴
        if (K.Hall.glitchOn) {
          const n = 2 + Math.floor(L * 3);
          for (let i = 0; i < n; i++) {
            const y = Math.floor(U.rand(0, C.H - 40)), h = Math.floor(U.rand(6, 34)), sh = U.rand(-30, 30) * L;
            ctx.drawImage(this.tmp, 0, y, C.W, h, sh, y, C.W, h);
          }
        }
      }

      // 暗角：幻觉越强越暗
      ctx.save();
      ctx.globalAlpha = U.clamp(0.7 + L * 0.3 + pulse * 0.1, 0, 1);
      ctx.drawImage(this.vig, 0, 0);
      ctx.restore();

      // 防守阶段：整体偏冷暗并带一点红色压迫
      if (G.phase === 'defense' && inGame) {
        ctx.fillStyle = 'rgba(40,6,8,0.10)'; ctx.fillRect(0, 0, C.W, C.H);
      }
      // 心跳红边：危险逼近时画面边缘泛红，随脉搏强度变化
      if (pulse > 0.02) {
        const g = ctx.createRadialGradient(C.W / 2, C.H / 2, C.H * 0.35, C.W / 2, C.H / 2, C.W * 0.6);
        g.addColorStop(0, 'rgba(120,0,0,0)'); g.addColorStop(1, `rgba(120,10,12,${Math.min(0.5, pulse * 0.5)})`);
        ctx.fillStyle = g; ctx.fillRect(0, 0, C.W, C.H);
      }
      // 低血量红边：血量低于 45% 时四周泛红，越少越明显并轻微脉动
      const P = K.Player;
      if (inGame && P.alive && P.hp < P.max * 0.45) {
        const k = 1 - P.hp / (P.max * 0.45);
        const g = ctx.createRadialGradient(C.W / 2, C.H / 2, C.H * 0.3, C.W / 2, C.H / 2, C.W * 0.6);
        g.addColorStop(0, 'rgba(100,0,0,0)'); g.addColorStop(1, `rgba(130,10,14,${0.15 + k * 0.35 + Math.sin(performance.now() / 180) * 0.05})`);
        ctx.fillStyle = g; ctx.fillRect(0, 0, C.W, C.H);
      }
      // 受击瞬间整屏闪红一下
      if (P.hitT > 0) { ctx.fillStyle = `rgba(150,20,22,${P.hitT * 0.9})`; ctx.fillRect(0, 0, C.W, C.H); }

      // 颗粒 + 扫描线
      // 每 0.07 秒换一张噪点图，让颗粒持续跳动
      this.grainT -= dt;
      if (this.grainT <= 0) { this.grainT = 0.07; this.grainI = (this.grainI + 1 + Math.floor(Math.random() * 3)) % this.grain.length; }
      ctx.save();
      ctx.globalAlpha = 0.05 + L * 0.05;
      ctx.globalCompositeOperation = 'overlay';
      // 随机起点把 256×256 噪点图平铺满整个屏幕
      const gc = this.grain[this.grainI], ox = Math.floor(Math.random() * 256), oy = Math.floor(Math.random() * 256);
      for (let y = -oy; y < C.H; y += 256) for (let x = -ox; x < C.W; x += 256) ctx.drawImage(gc, x, y);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = ctx.createPattern(this.scan, 'repeat');
      ctx.fillRect(0, 0, C.W, C.H);
      ctx.restore();

      // 全屏闪光：爆炸等事件时整屏亮起
      if (K.FX.flash.a > 0.005) {
        ctx.fillStyle = `rgba(${K.FX.flash.c},${K.FX.flash.a})`; ctx.fillRect(0, 0, C.W, C.H);
      }
    }
  };
  K.Post = Post;
})();
