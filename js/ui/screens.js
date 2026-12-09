/* K.Screens —— 全屏界面（覆盖整个画面的关卡外界面）。
   包含：标题界面、回合引言卡、阶段切换转场、暂停界面、统一结算界面（按 win/fail/karma 取主题，内容来自 K.Endings 注册表）。
   另有 endingBook 绘制结局图鉴（已解锁/未解锁/预留格子），因果报应结算标题会抖动。 */
// 全屏界面：标题、回合引言卡、阶段切换转场、暂停、统一结算界面（胜利 / 失败 / 因果报应）。
(function () {
  const C = K.CFG, U = K.U, COL = C.COLORS;
  const FONT = '"Microsoft YaHei","PingFang SC",sans-serif';
  const MONO = 'Consolas,"Courier New",monospace';

  // 文字辅助：支持加粗，先画投影再画正文
  function txt(ctx, s, x, y, size, color, font, align, bold) {
    ctx.font = (bold ? 'bold ' : '') + size + 'px ' + (font || FONT); ctx.textAlign = align || 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillText(s, x + 2, y + 2);
    ctx.fillStyle = color || COL.ui; ctx.fillText(s, x, y);
  }
  // 半透明黑幕：盖住画面做背景压暗
  function veil(ctx, a) { ctx.fillStyle = `rgba(4,4,5,${a})`; ctx.fillRect(0, 0, C.W, C.H); }
  // 按周期闪烁：每隔 period 毫秒亮一次，用于“点击继续”这类提示
  function blink(period) { return Math.floor(performance.now() / period) % 2 === 0; }



  // 统一按钮绘制：暗色底板 + 鼠标跟随文字流光 + 边框流光
  function drawMenuButton(ctx, label, x, y, w, h, mx, my) {
    const hovered =
      mx >= x && mx <= x + w &&
      my >= y && my <= y + h;

    const centerX = x + w / 2;
    const centerY = y + h / 2 + 5;

    ctx.save();

    // 1. 默认暗色背景
    ctx.fillStyle = 'rgba(20,20,20,0.65)';
    ctx.fillRect(x, y, w, h);

    // 2. 默认暗色边框
    ctx.strokeStyle = 'rgba(160,165,160,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

    // 3. 默认暗色文字
    ctx.font = '16px "Microsoft YaHei","PingFang SC",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#55595A';
    ctx.fillText(label, centerX, centerY);

    // 4. 鼠标悬停：文字与边框同步产生局部流光
    if (hovered) {
      const gradient = ctx.createRadialGradient(
        mx, my, 0,
        mx, my, 75
      );

      gradient.addColorStop(0, 'rgba(255,255,245,1)');
      gradient.addColorStop(0.3, 'rgba(225,225,215,0.85)');
      gradient.addColorStop(0.65, 'rgba(190,195,190,0.35)');
      gradient.addColorStop(1, 'rgba(190,195,190,0)');

      // 文字流光
      ctx.fillStyle = gradient;
      ctx.shadowColor = 'rgba(230,230,220,0.45)';
      ctx.shadowBlur = 8;
      ctx.fillText(label, centerX, centerY);

      // 边框流光
      ctx.shadowBlur = 5;
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }

    ctx.restore();
  }



  const Screens = {
    // 根据当前游戏状态分派到对应的全屏界面
    draw(ctx) {
      const G = K.Game;
      switch (G.state) {
        case 'title': this.title(ctx); break;
        case 'guide': this.guide(ctx); break;
        case 'titleSettings': this.titleSettings(ctx); break;
        case 'intro': this.intro(ctx); break;
        case 'transition': this.transition(ctx); break;
        case 'paused': this.paused(ctx); break;
        case 'result': this.result(ctx); break;
      }
    },

    // 标题界面：游戏名、操作说明、“点击开始”提示
    title(ctx) {
      veil(ctx, 0.72);
      const t = performance.now() / 1000;

      // 低概率轻微抖动，营造标题的不安定感
      const jitter = Math.random() < 0.04 ? U.rand(-6, 6) : 0;
      ctx.save(); ctx.globalAlpha = 0.5; txt(ctx, '因果报应', C.W / 2 + 3 + jitter, 252, 104, '#6e1c1f', FONT, 'center', true); ctx.restore();
      txt(ctx, '因果报应', C.W / 2 + jitter, 248, 104, '#d8d8d2', FONT, 'center', true);
      txt(ctx, 'K A R M A', C.W / 2, 300, 26, COL.dim, MONO);
      txt(ctx, '你所发动的战争，最终都会报应到你的身上。', C.W / 2, 372, 20, '#b88a8c');
      const lines = [
        'WASD 移动    左键 射击    右键 / F 部署设施    1 / 2 / 3 切换设施 (4 小兵需称号)',
        '按住 E 安放炸药    向敌军营推进可获得更多部署点    Esc 暂停    M 静音'
      ];
      lines.forEach((l, i) => txt(ctx, l, C.W / 2, 450 + i * 26, 15, COL.dim));
      if (blink(700) || t < 1) txt(ctx, '点击鼠标 或 按空格 开始', C.W / 2, 560, 22, COL.ui);
      txt(ctx, '服从 → 罪行 → 轮回 → 偿还', C.W / 2, 685, 14, '#5d5f60');

      // 底部辅助按钮：流光跟随鼠标
      const mouse = K.Input.mouse;

      drawMenuButton(
        ctx, '指引',
        532, 600,
        100, 38,
        mouse.x, mouse.y
      );

      drawMenuButton(
        ctx, '设置',
        648, 600,
        100, 38,
        mouse.x, mouse.y
      );
    },


    // 指引页：玩法说明与制作人员名单
    guide(ctx) {
      veil(ctx, 0.88);

      // 左上角返回按钮
      this.drawBackButton(ctx);

      txt(ctx, '游戏指引', C.W / 2, 120, 48, COL.ui, FONT, 'center', true);
      txt(ctx, 'HOW TO PLAY', C.W / 2, 158, 15, COL.dim, MONO);

      // 玩法说明
      txt(ctx, '游戏目标', 300, 235, 22, '#b88a8c', FONT, 'left', true);
      txt(ctx, '在进攻阶段完成任务、部署设施；在防守阶段面对自己留下的一切。', 300, 272, 17, COL.ui, FONT, 'left');
      txt(ctx, '摧毁敌方军营，或完成全部章节，推进故事走向不同结局。', 300, 302, 17, COL.dim, FONT, 'left');

      // 操作说明
      txt(ctx, '基础操作', 300, 365, 22, '#b88a8c', FONT, 'left', true);

      const controls = [
        ['W / A / S / D', '移动角色'],
        ['鼠标左键', '射击'],
        ['鼠标右键 / F', '部署设施'],
        ['1 / 2 / 3', '切换设施'],
        ['4', '选择小兵（需解锁称号）'],
        ['按住 E', '安放炸药'],
        ['Esc / P', '暂停游戏'],
        ['M', '切换静音']
      ];

      controls.forEach((item, i) => {
        const y = 405 + i * 27;
        txt(ctx, item[0], 330, y, 15, COL.ui, MONO, 'left');
        txt(ctx, item[1], 570, y, 15, COL.dim, FONT, 'left');
      });

      // 制作人员名单：以后只需要在这里增加条目
      const credits = [
        { role: '游戏设计 / 开发 / 策划', name: 'LibertyS' },
        { role: '美术设计', name: 'Xiloydia' },
        { role: '文案 / 剧情', name: 'Rowan' },
        
        { role: '特别鸣谢', name: 'Claude Code' }
      ];

      txt(ctx, '制作人员', 900, 365, 22, '#b88a8c', FONT, 'left', true);

      credits.forEach((item, i) => {
        const y = 410 + i * 38;
        txt(ctx, item.role, 900, y, 15, COL.dim, FONT, 'left');
        txt(ctx, item.name, 900, y + 20, 15, COL.ui, FONT, 'left');
      });

      txt(ctx, 'K A R M A', C.W / 2, 665, 14, '#66686a', MONO);
    },

    // 主菜单设置页：与暂停菜单分离
    titleSettings(ctx) {
      veil(ctx, 0.88);

      this.drawBackButton(ctx);

      txt(ctx, '游戏设置', C.W / 2, 190, 48, COL.ui, FONT, 'center', true);
      txt(ctx, 'SETTINGS', C.W / 2, 228, 15, COL.dim, MONO);

      // 当前静音状态
      const muted = K.Audio.muted;

      ctx.fillStyle = 'rgba(20,20,20,0.75)';
      ctx.fillRect(C.W / 2 - 170, 310, 340, 70);
      ctx.strokeStyle = 'rgba(210,210,200,0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(C.W / 2 - 169.5, 310.5, 339, 69);

      txt(ctx, '游戏音效', C.W / 2 - 105, 352, 19, COL.ui, FONT, 'left');
      txt(ctx, muted ? '已关闭' : '已开启', C.W / 2 + 105, 352, 19,
        muted ? COL.redBright : '#b8c9ad', FONT, 'right');

      txt(ctx, '点击上方区域切换音效开关', C.W / 2, 425, 15, COL.dim);
      txt(ctx, '按 M 也可以随时切换静音', C.W / 2, 455, 14, COL.dim);
      txt(ctx, 'K A R M A', C.W / 2, 665, 14, '#66686a', MONO);
    },


    // 统一绘制返回按钮
    drawBackButton(ctx) {
      const mouse = K.Input.mouse;

      drawMenuButton(
        ctx,
        '返回',
        28, 28,
        100, 38,
        mouse.x, mouse.y
      );
    },



    // 回合引言卡：章节名、回合号、引言台词，逐帧淡入
    intro(ctx) {
      const G = K.Game, ch = G.chapter(), a = U.clamp(G.stateT * 2, 0, 1);
      veil(ctx, 0.86 * a);
      ctx.save(); ctx.globalAlpha = a;
      txt(ctx, G.roundCount() > 1 ? `${ch.en}   ·   第 ${G.roundIdx + 1} / ${G.roundCount()} 回合` : ch.en, C.W / 2, 238, 20, COL.dim, MONO);
      txt(ctx, ch.name, C.W / 2, 330, 96, '#d8d8d2', FONT, 'center', true);
      ch.intro.forEach((l, i) => txt(ctx, K.Hall.ui(l), C.W / 2, 400 + i * 34, 21, i === ch.intro.length - 1 ? '#b88a8c' : COL.ui));
      if (G.chapterIdx === 0 && G.roundIdx === 0) {
        const r = ['进攻阶段：摧毁红框目标，用部署点布置机枪塔、地雷、路障。每回合都圆满完成，才会获得称号。', '时间一到，你会站到对面，被自己布下的一切、以及被你杀死的人攻击。', '设施、废墟和痕迹不会消失。摧毁敌方军营即可获胜。'];
        r.forEach((l, i) => txt(ctx, l, C.W / 2, 530 + i * 24, 14, COL.dim));
      }
      // 新获得的称号：金色文字逐条列出
      G.newTitles.forEach((id, i) => {
        const d = C.TITLES[id];
        txt(ctx, `获得称号「${d.name}」`, C.W / 2, 190 + i * 26, 22, '#d8b070');
        if (i === 0 && id === C.MINION.title) txt(ctx, '下一局【罪行】起，你可以放置小兵（按 4，每个 1 点）', C.W / 2, 216, 14, COL.dim);
      });
      if (G.stateT > C.INTRO_MIN_TIME && blink(600)) txt(ctx, '点击 / 空格 继续', C.W / 2, 650, 18, COL.ui);
      ctx.restore();
    },

    // 阶段切换转场：黑幕淡入淡出，中间带画面撕裂条和标题文字
    transition(ctx) {
      const T = K.Game.trans;
      if (!T) return;
      // k = 转场进度 0~1，用正弦曲线做出平滑的淡入淡出
      const k = T.t / T.dur;
      const a = Math.pow(Math.sin(U.clamp(k, 0, 1) * Math.PI), 0.6);
      veil(ctx, a);
      // 切换瞬间画面撕裂
      if (k > 0.3 && k < 0.7) {
        const n = 6;
        for (let i = 0; i < n; i++) {
          const y = U.rand(0, C.H), h = U.rand(2, 14);
          ctx.fillStyle = `rgba(${T.kind === 'retry' ? '150,30,34' : '200,200,196'},${U.rand(0.05, 0.25)})`;
          ctx.fillRect(U.rand(-40, 40), y, C.W, h);
        }
      }
      if (T.title && k > 0.22 && k < 0.8) {
        const ta = Math.sin(U.clamp((k - 0.22) / 0.58, 0, 1) * Math.PI);
        ctx.save(); ctx.globalAlpha = ta;
        const defense = T.kind === 'toDefense';
        txt(ctx, T.title, C.W / 2, C.H / 2 - 6, 64, defense ? COL.redBright : COL.ui, FONT, 'center', true);
        txt(ctx, T.sub, C.W / 2, C.H / 2 + 42, 22, COL.dim);
        ctx.restore();
      }
    },

    // 暂停界面：暂停标题 + 继续 / 退出 / 静音提示
    paused(ctx) {
      veil(ctx, 0.7);
      txt(ctx, '暂停', C.W / 2, 290, 64, COL.ui, FONT, 'center', true);
      txt(ctx, '点击 / Esc / P 继续', C.W / 2, 350, 20, COL.dim);
      txt(ctx, 'Q 放弃并返回标题    M 静音', C.W / 2, 390, 16, COL.dim);
    },

    // 统一结算界面：按结局类别（win / fail / karma）取主题，内容来自 K.Endings 注册表
    result(ctx) {
      // 结算界面：按结局类别取主题色/背景，逐行显示结局文字
      const G = K.Game, R = G.result;
      if (!R || !R.ending) return;
      const kind = K.Endings.kinds[R.kind], e = R.ending, t = G.stateT;
      const a = U.clamp(t * 1.2, 0, 1), win = R.kind === 'win';
      ctx.fillStyle = win ? `rgba(5,5,6,${0.9 * a})` : `rgba(${kind.veil},${0.82 * a})`; ctx.fillRect(0, 0, C.W, C.H);
      ctx.save(); ctx.globalAlpha = a;
      txt(ctx, kind.label, C.W / 2, 150, 15, COL.dim, MONO);
      const title = '【' + e.name + '】';
      // 因果报应结算：标题偶尔抖动，渲染不安
      if (R.kind === 'karma') {
        const j = Math.random() < 0.05 ? U.rand(-4, 4) : 0;
        ctx.save(); ctx.globalAlpha *= 0.5; txt(ctx, title, C.W / 2 + 3 + j, 244, 66, '#6e1c1f', FONT, 'center', true); ctx.restore();
      }
      txt(ctx, title, C.W / 2, 240, 66, kind.color, FONT, 'center', true);
      txt(ctx, e.tag || '', C.W / 2, 282, 16, COL.dim, MONO);
      // 结算正文：逐行错开淡入（第一行大、其余小）
      let y = 340;
      K.Endings.resolveLines(e, R.ctx).forEach((l, i) => {
        const la = U.clamp(t - 0.5 - i * 0.7, 0, 1);
        if (la <= 0) return;
        ctx.save(); ctx.globalAlpha = a * la; txt(ctx, l, C.W / 2, y, i === 0 ? 22 : 16, i === 0 ? COL.ui : COL.dim); ctx.restore();
        y += i === 0 ? 42 : 30;
      });
      const fa = U.clamp(t - 3, 0, 1);
      if (e.foot && fa > 0) { ctx.save(); ctx.globalAlpha = a * fa; txt(ctx, e.foot, C.W / 2, y + 26, 20, R.kind === 'win' ? '#b88a8c' : COL.redBright); ctx.restore(); }
      if (R.firstTime) txt(ctx, '新结局已解锁', C.W / 2, 118, 14, '#d8b070');
      this.endingBook(ctx, e);
      const canRetry = kind.retry;
      if (t > 1.2 && blink(600)) txt(ctx, canRetry ? 'R / 点击：再承受一次    Esc：返回标题' : '点击 / 空格：返回标题', C.W / 2, 668, 18, COL.ui);
      ctx.restore();
    },

    // 结局图鉴：已解锁的显示名称，未解锁显示“？？？”，多出的格子是预留给后续更新的空位
    endingBook(ctx, cur) {
      // 把结局格子平均铺满一行：已解锁显示名称，未解锁显示“？？？”，空位标“预留”
      const slots = K.Endings.slots(), w = 78, gap = 8, total = slots.length * (w + gap) - gap, x0 = (C.W - total) / 2, y0 = 560;
      txt(ctx, `结局 ${K.Endings.count()} / ${slots.length}`, C.W / 2, y0 - 12, 12, COL.dim, MONO);
      slots.forEach((d, i) => {
        const x = x0 + i * (w + gap), got = d && K.Endings.unlocked[d.id], me = d && cur && d.id === cur.id;
        ctx.fillStyle = me ? 'rgba(200,200,194,0.18)' : 'rgba(0,0,0,0.35)'; ctx.fillRect(x, y0, w, 44);
        ctx.strokeStyle = me ? COL.ui : 'rgba(190,190,184,0.22)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y0 + 0.5, w - 1, 43);
        const label = !d ? '—' : got ? d.name : '？？？';
        const fs = ctx.measureText(label).width > w - 8 ? 11 : 13;
        txt(ctx, label, x + w / 2, y0 + 20, fs, got ? COL.ui : '#55575a');
        txt(ctx, !d ? '预留' : got ? K.Endings.kinds[d.kind].label : '未解锁', x + w / 2, y0 + 36, 10, '#6a6c6e');
      });
    }
  };
  K.Screens = Screens;
})();
