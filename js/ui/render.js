/* K.Render —— 主渲染调度：每帧把整个画面一层层画出来。
   顺序：世界层（含摄像机/幻觉晃动）→ 战争迷雾与记忆标记 → 幻觉低语 → 后期特效 → HUD → 全屏界面 → 准星。 */
// 渲染编排：世界层（含摄像机）→ 防守视野迷雾 → 幻觉层 → 后期 → HUD → 全屏界面。
(function () {
  const C = K.CFG, U = K.U;
  // 主菜单背景图片
  const titleBg = new Image();
  titleBg.src = 'assets/images/title-bg.webp';
  const Render = {
    fogT: 0,

    // 每帧主入口：按固定顺序把整幅画面画出来
    draw(ctx, canvas, dt) {
      // 取出常用引用：游戏状态、玩家、幻觉等级 L、当前时间 t
      const G = K.Game, P = K.Player, H = K.Hall, L = H.level();
      const t = performance.now() / 1000;


      // 根据游戏状态控制系统鼠标是否显示
      const showCursorStates = [
        'title',          // 开始界面
        'guide',          // 指引界面
        'titleSettings',  // 主菜单设置
        'paused',         // 暂停界面
        'result'          // 结算界面
      ];

      canvas.classList.toggle(
        'show-cursor',
        showCursorStates.includes(G.state)
      );

      // 只在“防守阶段且玩家活着”时判定视野：太远的单位不画（战争迷雾）
      const defense = G.phase === 'defense' && G.state !== 'title';
      const vis = defense && P.alive ? (x, y) => U.dist(x, y, P.x, P.y) < C.CAM.vision : null;

      // 先用近黑底色清屏
      ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, C.W, C.H);
    // 主菜单、指引、主菜单设置共用背景图片
if (
  ['title', 'guide', 'titleSettings'].includes(G.state) &&
  titleBg.complete &&
  titleBg.naturalWidth > 0
) {
  const scale = Math.max(
    C.W / titleBg.width,
    C.H / titleBg.height
  );

  const w = titleBg.width * scale;
  const h = titleBg.height * scale;

  ctx.drawImage(
    titleBg,
    (C.W - w) / 2,
    (C.H - h) / 2,
    w,
    h
  );
}
      if (!['title', 'guide', 'titleSettings'].includes(G.state)) {
        // ---- 世界层 ----
        ctx.save();
        K.Cam.apply(ctx);
        if (L > 0.5) ctx.rotate(Math.sin(t * 0.7) * 0.004 * (L - 0.4)); // 轻微晃动：站不稳
        K.Terrain.drawGround(ctx);
        K.FX.drawGround(ctx);
        K.Barracks.drawZones(ctx);
        K.Terrain.drawBuildings(ctx);
        K.Barracks.draw(ctx);
        K.Structs.draw(ctx, vis);
        K.Units.draw(ctx, vis);
        K.Echoes.draw(ctx, vis);
        K.Spirits.draw(ctx, vis);
        K.Player.draw(ctx);
        K.Bullets.draw(ctx);
        K.FX.drawParts(ctx);
        this.drawPhantoms(ctx);
        K.FX.drawTexts(ctx);
        ctx.restore();
      }
      // ---- 雾 ----
      // 战争迷雾：防守时更浓（0.07），进攻时较淡（0.045）
      this.drawHaze(ctx, t, defense ? 0.07 : 0.045);
      // 防守阶段：只给玩家脚下留一圈可见视野，越往外越暗
      if (defense && G.state !== 'intro') {
        // 以玩家为圆心画径向渐变：中心透明、边缘接近全黑
        const p = K.Cam.toScreen(P.x, P.y), r = C.CAM.vision * K.Cam.zoom;
        const g = ctx.createRadialGradient(p.x, p.y, r * 0.4, p.x, p.y, r);
        g.addColorStop(0, 'rgba(5,6,6,0)'); g.addColorStop(1, 'rgba(5,6,6,0.95)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, C.W, C.H);
        // 视野外只保留“记忆标记”：你记得自己把东西放在哪
        ctx.save(); K.Cam.apply(ctx); K.Structs.drawMemory(ctx, vis); ctx.restore();
      }

      // ---- 幻觉文字 ----
      // 幻觉强时飘出的暗红低语文字
      this.drawWhispers(ctx);

      // ---- 后期 ----
      K.Post.draw(ctx, canvas, dt);

      // ---- UI ----
      // 游玩/暂停/转场时才画 HUD；全屏界面和准星始终最后画
      if (G.state === 'play' || G.state === 'paused' || G.state === 'transition') {
        K.HUD.draw(ctx);
      }
      K.Screens.draw(ctx);

      // 只在实际游戏过程中绘制准星
      if (G.state === 'play') {
        K.HUD.drawCrosshair(ctx);
      }
    },

    // 战争迷雾：4 团缓慢漂移的灰雾，营造看不清的压迫感
    drawHaze(ctx, t, a) {
      ctx.save();
      // 每团雾用时间 + 固定偏移错开位置，避免重叠
      for (let i = 0; i < 4; i++) {
        const x = ((t * (8 + i * 5) + i * 420) % (C.W + 600)) - 300, y = 140 + i * 160 + Math.sin(t * 0.2 + i) * 40;
        const g = ctx.createRadialGradient(x, y, 20, x, y, 300);
        g.addColorStop(0, `rgba(150,155,155,${a})`); g.addColorStop(1, 'rgba(150,155,155,0)');
        ctx.fillStyle = g; ctx.fillRect(x - 300, y - 300, 600, 600);
      }
      ctx.restore();
    },

    // 幻觉人影：看起来像回响，但不会攻击
    drawPhantoms(ctx) {
      for (const p of K.Hall.phantoms) {
        const a = Math.min(1, p.life) * 0.45;
        K.Fig.draw(ctx, p.x, p.y, p.ang, 'echo', { alpha: a, mark: '#a3262a' });
      }
    },

    // 幻觉低语：漂浮的暗红文字，按生命值淡入淡出
    drawWhispers(ctx) {
      for (const w of K.Hall.whispers) {
        // 用正弦曲线让文字在出现/消失时平滑淡入淡出
        const k = w.life / w.max, a = Math.sin(U.clamp(k, 0, 1) * Math.PI) * 0.5;
        ctx.save(); ctx.globalAlpha = a;
        ctx.font = `${w.size}px "Microsoft YaHei",sans-serif`; ctx.textAlign = 'left';
        // 先画深色阴影再画浅色字，制造立体浮起感
        ctx.fillStyle = '#7d2a2d'; ctx.fillText(w.str, w.x + 2, w.y + 1);
        ctx.fillStyle = '#b5b0aa'; ctx.fillText(w.str, w.x, w.y);
        ctx.restore();
      }
    }
  };
  K.Render = Render;
})();
