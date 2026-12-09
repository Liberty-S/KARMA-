/* K.HUD —— 极简军事风 HUD（覆盖在画面最上层的信息面板）。
   包含：左上阶段/倒计时、目标清单、右上状态、底部部署栏、双方军营血量、字幕、交互进度条、准星。
   幻觉强时文字会错乱或被改写；txt / panel / bar 是三个通用绘制小工具。 */
// 极简军事风 HUD：阶段、倒计时、目标、状态、设施栏、字幕、准星。幻觉强时文字会错乱或被改写。
(function () {
  const C = K.CFG, U = K.U, COL = C.COLORS;
  const FONT = '"Microsoft YaHei","PingFang SC",sans-serif';
  const MONO = 'Consolas,"Courier New",monospace';

  // 文字辅助：先画黑色投影再画正文，保证在任何背景上都看得清
  function txt(ctx, s, x, y, size, color, align, font) {
    ctx.font = size + 'px ' + (font || FONT); ctx.textAlign = align || 'left';
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillText(s, x + 1, y + 1);
    ctx.fillStyle = color || COL.ui; ctx.fillText(s, x, y);
  }
  // 半透明面板：深色底 + 浅色细边框
  function panel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(8,9,9,0.62)'; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(190,190,184,0.28)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }
  // 进度条：黑底 + 按比例 k 填充的前景 + 边框
  function bar(ctx, x, y, w, h, k, color) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color; ctx.fillRect(x, y, w * U.clamp(k, 0, 1), h);
    ctx.strokeStyle = 'rgba(190,190,184,0.3)'; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  const HUD = {
    // 每帧绘制整个 HUD
    draw(ctx) {
      // 常用引用：游戏、玩家、当前章节、幻觉；atk = 是否进攻阶段，red = 醒目红色
      const G = K.Game, P = K.Player, ch = G.chapter(), H = K.Hall;
      const atk = G.phase === 'attack', red = COL.redBright;
      const L = H.level();

      // 左上：阶段与时间
      panel(ctx, 20, 18, 270, 96);
      ctx.fillStyle = atk ? COL.ui : red; ctx.fillRect(20, 18, 4, 96);
      const phaseName = atk ? (ch.final ? '拆除阶段' : '进攻阶段') : '防守阶段';
      const phaseAlt = atk ? '施暴阶段' : '受刑阶段';
      txt(ctx, H.ui(H.alt(phaseName, phaseAlt)), 36, 46, 22, atk ? COL.ui : red);
      const rn = G.roundCount() > 1 ? `  回合 ${G.roundIdx + 1}/${G.roundCount()}` : '';
      txt(ctx, `${ch.en}  ${ch.name}${rn}`, 36, 68, 13, COL.dim, 'left', MONO);
      // 最后 10 秒进入紧急状态：倒计时红色并隔 0.3 秒闪烁一次
      const urgent = G.timer <= 10;
      const flash = urgent && Math.floor(performance.now() / 300) % 2 === 0;
      txt(ctx, U.fmtTime(G.timer), 274, 52, 34, urgent ? (flash ? red : COL.ui) : COL.ui, 'right', MONO);
      // 倒计时进度条：剩余时间占总时长的比例
      bar(ctx, 36, 90, 238, 6, G.timer / G.phaseTotal(), atk ? '#8e9090' : COL.red);
      txt(ctx, atk ? '→ 阶段结束后你将站到对面' : '→ 撑到时间结束', 36, 108, 11, COL.dim);

      // 左上下：目标
      // 目标清单：每项目标前画一个小方框，完成就勾选并变灰
      const objs = K.Obj.list();
      panel(ctx, 20, 122, 270, 28 + objs.length * 24);
      txt(ctx, H.ui(H.alt('目标', '罪行')), 36, 142, 13, COL.dim);
      objs.forEach((o, i) => {
        const y = 166 + i * 24;
        // 方框：未完成空心，完成实心并打勾
        ctx.strokeStyle = o.done ? COL.ui : COL.dim; ctx.lineWidth = 1.5; ctx.strokeRect(36.5, y - 11.5, 12, 12);
        if (o.done) { ctx.beginPath(); ctx.moveTo(39, y - 5); ctx.lineTo(42, y - 2); ctx.lineTo(47, y - 10); ctx.stroke(); }
        txt(ctx, H.ui(o.text), 58, y, 14, o.done ? COL.dim : COL.ui);
      });

      // 称号：顶部中央用金色列出已获得的称号
      const ts = K.Titles.list();
      if (ts.length) txt(ctx, '称号 · ' + ts.map((t) => t.name).join(' '), C.W / 2, 76, 12, '#d8b070', 'center');

      // 右上：状态面板（HP、击杀、设施、轮回、幻觉强度、敌人数）
      const sx = C.W - 290;
      panel(ctx, sx, 18, 270, 96);
      txt(ctx, H.ui(H.alt('状态', '负罪')), sx + 16, 40, 13, COL.dim);
      // 血量条：低于 35% 变红警告
      const hpK = P.hp / P.max;
      bar(ctx, sx + 16, 48, 238, 14, hpK, hpK < 0.35 ? red : '#a9aaa4');
      txt(ctx, `HP ${Math.ceil(P.hp)}`, sx + 20, 60, 11, '#000', 'left', MONO);
      txt(ctx, atk ? `击杀 ${G.stats.kills}` : `击倒 ${G.stats.echoKills + G.stats.spiritKills}`, sx + 16, 86, 13, COL.ui);
      txt(ctx, `设施 ${K.Structs.count()}`, sx + 120, 86, 13, COL.ui);
      txt(ctx, `轮回 ${G.retries}`, sx + 16, 104, 12, COL.dim);
      // 幻觉强度用 8 格小方块表示：实心越多越严重，过半变红
      txt(ctx, `幻觉 ${'▮'.repeat(Math.round(L * 8))}${'▯'.repeat(8 - Math.round(L * 8))}`, sx + 100, 104, 12, L > 0.5 ? red : COL.dim, 'left', MONO);
      if (atk && K.Units) txt(ctx, `敌方 ${K.Units.alive()}`, sx + 190, 86, 13, COL.ui);
      if (!atk) txt(ctx, `敌方 ${K.Echoes.pending() + K.Spirits.pending()}`, sx + 190, 86, 13, red);

      // 底部中央：部署栏（仅进攻阶段显示）；最终章改为拆除提示
      if (atk && !ch.final) { this.drawDeployBar(ctx); this.drawBarracksBars(ctx); }
      else if (ch.final && atk) {
        panel(ctx, C.W / 2 - 230, C.H - 70, 460, 44);
        txt(ctx, '靠近自己的设施，按住 E 拆除。没有枪。', C.W / 2, C.H - 42, 15, COL.ui, 'center');
      }

      // 防守阶段：威胁方位提示
      if (!atk) txt(ctx, H.ui('你布下的每一件东西都想杀你'), C.W / 2, 34, 13, 'rgba(163,38,42,0.85)', 'center');

      this.drawCaption(ctx);
      this.drawInteract(ctx);
    },

    // 底部部署栏：点数、当前所处区域与 5 步进度、各设施按钮（未解锁的小兵显示锁）
    drawDeployBar(ctx) {
      // 部署栏：左边是点数/区域/5 步进度，右边是 4 个设施按钮
      const G = K.Game, P = K.Player, PC = C.POINTS, w = 730, x = (C.W - w) / 2, y = C.H - 92;
      panel(ctx, x, y, w, 70);
      const z = K.Points.zone();
      txt(ctx, '部署点', x + 14, y + 22, 12, COL.dim);
      txt(ctx, String(G.points), x + 14, y + 52, 28, G.points > 0 ? COL.ui : COL.dim, 'left', MONO);
      txt(ctx, `${z.name} +${z.pts}`, x + 66, y + 22, 12, z.id === 'front' ? COL.redBright : COL.ui);
      // 5 步进度条：走够多少步就点亮几格，满了奖励点数并清零
      const cyc = K.Points.cycle();
      for (let i = 0; i < PC.stepsPerAward; i++) {
        ctx.fillStyle = i < cyc ? COL.ui : 'rgba(120,120,118,0.28)';
        ctx.fillRect(x + 66 + i * 14, y + 34, 10, 6);
      }
      txt(ctx, `${cyc}/${PC.stepsPerAward} 步`, x + 66, y + 58, 11, COL.dim, 'left', MONO);
      // 设施按钮：显示快捷键、名称、消耗；未解锁显示原因，点数不够标红
      C.STRUCT_ORDER.forEach((t, i) => {
        const d = C.STRUCT[t], bx = x + 168 + i * 138, sel = P.sel === t;
        const open = K.Structs.unlocked(t), can = open && G.points >= d.cost;
        ctx.fillStyle = sel ? 'rgba(200,200,194,0.16)' : 'rgba(0,0,0,0.25)'; ctx.fillRect(bx, y + 8, 130, 54);
        ctx.strokeStyle = sel ? COL.ui : 'rgba(190,190,184,0.2)'; ctx.lineWidth = sel ? 2 : 1; ctx.strokeRect(bx + 0.5, y + 8.5, 129, 53);
        txt(ctx, `[${d.key}]`, bx + 8, y + 28, 12, sel ? COL.redBright : COL.dim, 'left', MONO);
        txt(ctx, K.Hall.ui(d.name), bx + 40, y + 28, 15, can ? COL.ui : '#55575a');
        if (!open) txt(ctx, K.Structs.lockReason(t), bx + 8, y + 52, 11, '#6a6c6e');
        else {
          txt(ctx, `消耗 ${d.cost}`, bx + 8, y + 52, 12, can ? COL.dim : COL.red);
          txt(ctx, `已有 ${K.Structs.count(t)}`, bx + 72, y + 52, 12, COL.dim);
        }
      });
    },

    // 顶部中央：双方军营血量
    drawBarracksBars(ctx) {
      // 顶部中央两条军营血量：左边我方（灰）、右边敌方（红）
      const e = K.Barracks.enemy(), m = K.Barracks.mine(), cx = C.W / 2, w = 150;
      panel(ctx, cx - 172, 18, 344, 40);
      txt(ctx, '我军营', cx - 162, 34, 11, COL.dim);
      bar(ctx, cx - 162, 40, w, 8, m.hp / m.max, '#a9aaa4');
      txt(ctx, '敌军营', cx + 12, 34, 11, COL.dim);
      bar(ctx, cx + 12, 40, w, 8, e.hp / e.max, COL.redBright);
    },

    // 底部字幕：按生命值淡入淡出，色调由 c.tone 决定
    drawCaption(ctx) {
      const c = K.Story.cur;
      if (!c) return;
      // 出现和消失两端都做淡入淡出
      const a = U.clamp(Math.min(c.life, c.max - c.life + 0.0) * 3, 0, 1);
      const col = c.tone === 'red' ? '#c4393c' : c.tone === 'dim' ? '#9a9c9c' : '#e2e2dc';
      ctx.save(); ctx.globalAlpha = a;
      const s = K.Hall.ui(c.text);
      ctx.font = '19px ' + FONT;
      const w = ctx.measureText(s).width + 48;
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect((C.W - w) / 2, C.H - 150, w, 36);
      txt(ctx, s, C.W / 2, C.H - 126, 19, col, 'center');
      ctx.restore();
    },

// 交互提示：优先显示原有 E 键交互，否则显示军营 Q 键提示
drawInteract(ctx) {
  const G = K.Game;
  const P = K.Player;

  let it = P.interact;

  // 没有其他交互时，检查是否显示隐藏结局提示
  if (
    !it &&
    G.chapterIdx === 3 &&
    G.phase === 'defense' &&
    G.state === 'play' &&
    P.alive &&
    K.Barracks.canPlayerInteractWithMine()
  ) {
    const mine = K.Barracks.mine();

    // 创建临时提示数据，不修改玩家原有交互状态
    it = {
      kind: 'shadow',
      label: '进入隐藏结局',
      x: mine.x,
      y: mine.y - mine.r - 25,
      progress: 1
    };
  }

  if (!it) return;

  // 转换为屏幕坐标
  const p = K.Cam.toScreen(it.x, it.y);
  const w = 96;

  // 沿用原有 E 键 UI
  panel(ctx, p.x - w / 2 - 6, p.y - 40, w + 12, 40);

  const keyLabel = it.kind === 'shadow'
    ? 'Q'
    : it.kind === 'finalChoice'
      ? 'Q'
      : 'E';

  txt(
    ctx,
    `按${keyLabel === 'Q' ? ' ' : '住 '}${keyLabel} ${it.label}`,
    p.x,
    p.y - 24,
    12,
    COL.ui,
    'center'
  );

  bar(
    ctx,
    p.x - w / 2,
    p.y - 15,
    w,
    7,
    it.progress,
    COL.redBright
  );
},

    // 屏幕空间的准星（隐藏系统光标）
    drawCrosshair(ctx) {
      // 屏幕空间准星：圆圈 + 十字线，随鼠标移动，死亡时变暗
      const m = K.Input.mouse, G = K.Game;
      // 只在游玩/暂停/结算时显示
      if (G.state !== 'play' && G.state !== 'paused' && G.state !== 'result') return;
      const P = K.Player;
      ctx.save(); ctx.translate(m.x, m.y);
      ctx.strokeStyle = P.alive ? 'rgba(225,225,218,0.9)' : 'rgba(120,120,118,0.6)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-15, 0); ctx.lineTo(-5, 0); ctx.moveTo(15, 0); ctx.lineTo(5, 0); ctx.moveTo(0, -15); ctx.lineTo(0, -5); ctx.moveTo(0, 15); ctx.lineTo(0, 5); ctx.stroke();
      ctx.restore();
    },

  };
  K.HUD = HUD;
})();
