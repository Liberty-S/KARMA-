/* K 自动化冒烟测试：只在 URL 带 ?autotest=1 时运行，正常游玩不会执行本文件。
   用脚本化输入驱动真实游戏循环，跑约 70 项断言，结果写进 #debug 供无头浏览器读取。 */
// 自动化冒烟测试：URL 带 ?autotest=1 时运行。脚本化输入驱动真实游戏循环，
// 覆盖：移动/射击/部署/炸药、四项伤害、放置点数、三回合与称号、敌方突袭与基建攻击、
// 怨灵、统一胜负判定（胜利/失败/因果报应/超时/军营被毁）、结局扩展、重试与通关。
// 结果写入 #debug（JSON），供无头浏览器读取。正常游玩不会加载任何测试逻辑。
(function () {
  if (!/autotest/.test(location.search)) return;
  const C = K.CFG, G = K.Game, I = K.Input, P = K.Player;
  const out = { checks: [], errors: [], log: [] };
  const DT = 1 / 60;

  // 记录一条断言：name = 描述，ok = 通过与否，info = 附带的实际值
  function check(name, ok, info) { out.checks.push({ name, ok: !!ok, info: info === undefined ? '' : info }); }
  // 推进一步游戏循环：更新 + 可选渲染，最后清空本帧输入
  function step(render) { G.update(DT); if (render) K.Render.draw(K.ctx, K.canvas, DT); I.endFrame(); }
  // 连跑 sec 秒（共 sec/DT 帧），每帧可执行 fn 做脚本化操作
  function run(sec, fn, renderEvery) {
    const n = Math.round(sec / DT);
    for (let i = 0; i < n; i++) { if (fn) fn(i); step(renderEvery ? i % renderEvery === 0 : false); }
  }
  // 模拟按一下某键
  function tap(code) { I.pressed[code] = true; I.keys[code] = false; }
  // 模拟点击鼠标左键
  function click() { I.mouse.leftPressed = true; }
  // 让玩家无敌并回满血，避免测试中途意外死亡
  function god() { P.invuln = 999; P.hp = P.max; }
  // 连跑若干帧直到进入指定状态 s 或超时，返回是否达到
  function untilState(s, maxSec, fn) {
    const n = Math.round(maxSec / DT);
    for (let i = 0; i < n && G.state !== s; i++) { if (fn) fn(i); step(i % 90 === 0); }
    return G.state === s;
  }
  // 点击开始并推进一步，进入进攻阶段
  function startAttack() { run(1.4, null); click(); step(); }
  // 屏蔽增援与突袭，让单项测试不被打扰
  function calm() { K.Units.waveT = -1e9; K.Units.raidT = -1e9; }
  // 浮点数近似比较：差值不超过 tol 就算相等
  function near(a, b, tol) { return Math.abs(a - b) <= tol; }
  // 走到建筑旁按住 E 安放炸药，等它爆炸
  function plant(b) {
    const c = K.World.center(b);
    P.x = c.x; P.y = b.y + b.h + 20; god();
    I.keys.KeyE = true;
    run(C.TARGET.plantTime + 0.3, god);
    I.keys.KeyE = false;
    run(3.4, god);
  }
  // 在网格上部署 k 个路障（每次换位置，避免与已有设施冲突）
  let gridN = 0;
  function deploy(k) {
    for (let i = 0; i < k; i++) {
      const n = gridN++, gx = 90 + (n % 4) * 50, gy = 420 + Math.floor(n / 4) * 44;
      P.x = gx; P.y = gy - 60; god();
      K.Structs.place('barricade', gx, gy);
    }
    P.x = C.ATTACK_SPAWN.x; P.y = C.ATTACK_SPAWN.y;
  }
  // 完整打完当前回合：部署、炸药、进入防守、撑到时间结束。返回结束时的状态
  function finishRound(wantState) {
    startAttack(); calm(); K.Units.clear();
    deploy(G.cur().deployOrder || 0);
    for (const t of (G.cur().targets || [])) { K.Units.clear(); plant(K.World.buildings[t]); }
    untilState('transition', 70, god);
    untilState('play', 6, god);
    K.Echoes.list.length = 0; K.Spirits.queue.length = 0; K.Spirits.list.length = 0;
    run(1, god);
    G.timer = 0.3; run(1, god);
    return untilState(wantState || 'intro', 8, god);
  }

  // 造一个测试用设施对象（跳过正常放置流程，直接塞进列表）
  function mkStruct(type, x, y, ang) {
    const d = C.STRUCT[type];
    return { id: 900 + Math.floor(Math.random() * 1e6), type, x, y, r: d.r, hp: d.hp, max: d.hp, chapter: 0, ang: ang || 0, cd: 0.2, acq: 0, arm: 0, fuse: -1, flash: 0, recoil: 0, dead: false, age: 0 };
  }
  // 临时截获 K.Bullets.spawn，记录子弹参数（伤害、阵营、来源）
  function spy() {
    const log = [], orig = K.Bullets.spawn;
    K.Bullets.spawn = function (o) { log.push(o); return orig.call(K.Bullets, o); };
    return { log, stop() { K.Bullets.spawn = orig; } };
  }
  // 回到标题并点击开始，停在【服从】第 1 回合的引言卡
  function freshIntro() { G.toTitle(); run(0.1, null); tap('Space'); step(); gridN = 0; }
  // 进入干净的进攻阶段（无敌兵、无增援）
  function fresh() { freshIntro(); startAttack(); calm(); K.Units.clear(); god(); }
  // 打到防守阶段（完成当前回合目标）。setup 在进攻阶段开头执行
  function toDefense(setup) {
    fresh();
    if (setup) setup();
    deploy(G.cur().deployOrder || 0);
    for (const t of (G.cur().targets || [])) { K.Units.clear(); plant(K.World.buildings[t]); }
    untilState('transition', 70, god);
    untilState('play', 6, god);
  }

  // 备份已解锁的结局记录，测试结束还原，避免污染真实存档
  const savedUnlocked = JSON.parse(JSON.stringify(K.Endings.unlocked));

  // 所有测试都在 try 里跑，任何异常都会被捕获进 errors
  try {
    // ================= 1. 伤害系统 =================
    fresh();
    check('开局为标题→引言→进攻', G.state === 'play' && G.phase === 'attack', G.state + '/' + G.phase);
    check('配置：四项普通枪伤害 50/30/50/30',
      C.DAMAGE.attack.playerGun === 50 && C.DAMAGE.attack.enemyGun === 30 && C.DAMAGE.defense.enemyGun === 50 && C.DAMAGE.defense.playerGun === 30);
    check('我方回合：玩家枪 → 敌人 50', K.Dmg.playerGun() === 50, K.Dmg.playerGun());
    check('我方回合：敌人枪 → 玩家 30', K.Dmg.enemyGun() === 30, K.Dmg.enemyGun());
    {
      const sp = spy();
      I.mouse.x = 400; I.mouse.y = 360; I.mouse.left = true; run(0.3, god); I.mouse.left = false;
      const pb = sp.log.find((o) => o.src === 'player');
      check('玩家开枪子弹伤害 = 50（我方回合）', pb && pb.dmg === 50, pb && pb.dmg);
      // 敌兵不会瞄准无敌状态的玩家，这里直接触发一次射击来检验子弹伤害
      const m = K.Units.spawn(500, 600); m.cd = 0; m.shoot(P.x, P.y);
      const eb = sp.log.find((o) => o.src === 'militia');
      check('敌人开枪子弹伤害 = 30（我方回合）', eb && eb.dmg === 30, eb && eb.dmg);
      sp.stop(); K.Units.clear(); K.Bullets.reset();
    }
    {
      const m = K.Units.spawn(300, 600); const hp0 = m.hp;
      m.hurt(K.Dmg.playerGun(), 'player');
      check('玩家枪一发打掉敌人 50 血', near(hp0 - m.hp, 50, 0.01), hp0 - m.hp);
      K.Units.clear();
    }
    {
      const sp = spy();
      K.Structs.list.push(mkStruct('turret', 200, 650, 0));
      const m = K.Units.spawn(330, 650); m.alert = 6; m.cd = 99; m.hp = 9999; m.max = 9999;
      run(1.2, god);
      const tb = sp.log.find((o) => o.src === 'turret');
      check('机枪塔每发伤害 = 75', tb && tb.dmg === 75, tb && tb.dmg);
      sp.stop(); K.Units.clear(); K.Bullets.reset(); K.Structs.reset();
    }
    {
      const def = C.STRUCT.mine, hits = [];
      for (const d of [0, 10, 30, 50, 74.9, 75]) hits.push(K.Dmg.mine(d, def.blast));
      check('地雷伤害始终落在 80~90', hits.every((v) => v >= 80 - 1e-9 && v <= 90 + 1e-9), hits.map((v) => v.toFixed(1)).join(','));
      check('地雷爆心 90、边缘 80', near(hits[0], 90, 1e-9) && near(hits[5], 80, 1e-9));
    }

    // ================= 2. 放置点数 =================
    fresh(); P.x = 70; P.y = 360; K.Points.reset(); G.points = 0; K.Structs.reset();
    {
      const z = (x, y) => K.Points.zoneAt(x, y).id;
      check('区域分三档：后方/推进区/前线', z(70, 360) === 'rear' && z(700, 360) === 'mid' && z(1000, 335) === 'front', [z(70, 360), z(700, 360), z(1000, 335)].join('/'));
      check('三档点数 前线3 / 推进区2 / 后方1', C.POINTS.zones.map((q) => q.pts).join() === '3,2,1', C.POINTS.zones.map((q) => q.pts).join());
      // 真实移动：临时把步长调小（证明参数可配置），沿无障碍的 y=660 通道向右走
      const stepPx = 40, need = stepPx * C.POINTS.stepsPerAward, saved = C.POINTS.stepPx;
      C.POINTS.stepPx = stepPx;
      P.x = 30; P.y = 660; K.Points.reset(); G.points = 0;
      const walk = (px) => {   // 向右走至少 px 像素，最多 400 帧，返回实际位移
        const x0 = P.x; I.keys.KeyD = true;
        for (let i = 0; i < 400 && P.x - x0 < px; i++) run(DT, god);
        I.keys.KeyD = false; return P.x - x0;
      };
      const w1 = walk(need - 25);
      check('未满 5 步不给点', G.points === 0 && K.Points.steps === 4, `walked ${w1.toFixed(0)}/${need} steps ${K.Points.steps} points ${G.points}`);
      const w2 = walk(40);
      check('后方区每 5 步 +1 点', G.points === 1 && K.Points.zone().id === 'rear', `walked ${(w1 + w2).toFixed(0)} points ${G.points} zone ${K.Points.zone().id}`);
      check('步数累计，不因结算清零', K.Points.steps === C.POINTS.stepsPerAward, K.Points.steps);
      C.POINTS.stepPx = saved;
    }
    {
      // 静止 / 射击 / 等待不得点数
      const p0 = G.points, s0 = K.Points.steps, a0 = K.Points.acc;
      I.mouse.left = true; run(1.5, god); I.mouse.left = false;
      run(1.5, god);
      check('静止、等待、攻击不获得点数', G.points === p0 && K.Points.steps === s0 && K.Points.acc === a0, `${p0}→${G.points}`);
      // 顶墙：竖直障碍 (300,190,28,130) 前继续按住方向键
      P.x = 280; P.y = 250; god(); I.keys.KeyD = true; run(0.5, god);
      const stuckX = P.x, acc1 = K.Points.acc;
      run(2, god); I.keys.KeyD = false;
      check('顶墙原地不动，不获得点数', P.x === stuckX && K.Points.acc === acc1 && P.x < 300, `x ${P.x.toFixed(1)} acc ${acc1.toFixed(1)}→${K.Points.acc.toFixed(1)}`);
    }
    {
      // 前线区：得 3 点；跨区即时切换；点数累计
      P.x = 1000; P.y = 400; K.Points.reset(); G.points = 0; K.Points.zoneId = null;
      const bx = K.Barracks.enemy().x;
      check('靠近敌军营处于前线区', K.Points.zone().id === 'front', K.Points.zone().id);
      const need = C.POINTS.stepPx * C.POINTS.stepsPerAward;
      // 直接上报位移（走的是同一入口 onMoved），验证区域内每 5 步结算档位
      for (let i = 0; i < C.POINTS.stepsPerAward; i++) K.Points.onMoved(1000, 400, C.POINTS.stepPx + 1);
      check('前线区每 5 步 +3 点', G.points === 3, G.points);
      // 跨区：中间一步移动到推进区，再走 5 步
      P.x = 700; P.y = 365;
      for (let i = 0; i < C.POINTS.stepsPerAward; i++) K.Points.onMoved(700, 365, C.POINTS.stepPx + 1);
      check('跨区后立即按新区域倍率(推进区 +2)，点数累计', G.points === 5 && K.Points.total === 5, `points ${G.points} total ${K.Points.total}`);
      // 区域标识切换
      check('区域标识随位置更新', K.Points.zoneId === 'mid', K.Points.zoneId);
      const before = G.points;
      K.Points.onMoved(700, 365, 0);
      K.Points.onMoved(700, 365, -5);
      check('零或负位移不计点（防刷）', G.points === before);
      // 点数上限
      G.points = C.POINTS.cap;
      for (let i = 0; i < C.POINTS.stepsPerAward; i++) K.Points.onMoved(1000, 400, C.POINTS.stepPx + 1);
      check('点数封顶', G.points === C.POINTS.cap, G.points);
    }
    {
      // 非我方回合/暂停/结算不计点
      const st = G.state; G.state = 'paused';
      const p = G.points; G.points = 0;
      for (let i = 0; i < 10; i++) K.Points.onMoved(1000, 400, C.POINTS.stepPx + 1);
      check('暂停时不计点', G.points === 0);
      G.state = st; G.points = p;
    }
    {
      // 部署消耗点数并可用移动赚到的点：先清空点数，走到前线赚点，再放置
      K.Structs.reset(); P.x = 900; P.y = 430; G.points = 0;
      const ok0 = K.Structs.canPlace('barricade', 860, 430);
      check('点数不足时无法部署', !ok0.ok && ok0.reason === '部署点数不足', ok0.reason);
      G.points = 2;
      K.Structs.place('barricade', 860, 430);
      check('赚到的点数可用于部署（-1）', G.points === 1 && K.Structs.count('barricade') === 1, G.points);
    }


    // ================= 3. 服从三回合 + 称号 + 小兵 =================
    freshIntro();
    check('服从章节有三个回合', G.roundCount() === 3 && G.chapter().name === '服从', G.roundCount());
    check('回合 1 的目标与台词来自回合配置', G.cur().targets.join() === '0' && /第一回合/.test(G.cur().attackLine));
    const roundsOk = [];
    for (let r = 0; r < 3; r++) {
      const st = G.roundIdx;
      const ok = finishRound('intro');
      roundsOk.push(`r${st + 1}:${ok}:ch${G.chapterIdx}/rd${G.roundIdx}`);
      if (!ok) break;
    }
    check('三个回合依次通关并进入下一章', G.chapterIdx === 1 && G.roundIdx === 0, roundsOk.join(' '));
    check('三个回合均记为圆满', G.roundLog.length === 3 && G.roundLog.every((x) => x.perfect), JSON.stringify(G.roundLog.map((x) => x.perfect)));
    check('获得称号「常胜将军」', K.Titles.has('victor'), JSON.stringify(K.Titles.owned));
    check('引言卡提示新称号', G.newTitles.indexOf('victor') >= 0, JSON.stringify(G.newTitles));
    // 罪行：可放小兵
    startAttack(); calm(); K.Units.clear(); god();
    check('罪行阶段可选小兵', K.Structs.unlocked('minion') === true);
    {
      P.x = 150; P.y = 360; G.points = 3;
      tap('Digit4'); step();
      check('按 4 切换为小兵', P.sel === 'minion', P.sel);
      const pts = G.points;
      const mm = K.Structs.place('minion', 180, 360);
      check('小兵每个消耗 1 点', !!mm && G.points === pts - 1, G.points);
      // 我方回合小兵发射的子弹来自 playerGun（50）折算
      const sp = spy();
      const en = K.Units.spawn(280, 360); en.alert = 6; en.cd = 99; en.hp = 9999; en.max = 9999;
      run(1.5, god);
      const mb = sp.log.find((o) => o.src === 'minion');
      check('小兵开火，伤害 = 玩家枪 × 比例', mb && near(mb.dmg, 50 * C.STRUCT.minion.dmgScale, 1e-9), mb && mb.dmg);
      sp.stop(); K.Units.clear(); K.Bullets.reset();
    }

    // 没有称号：不能放小兵；失败重来后的回合不算圆满
    fresh();
    check('无称号时小兵未解锁', K.Structs.unlocked('minion') === false);
    {
      G.chapterIdx = 1; G._cur = null; G.points = 3; P.x = 150; P.y = 300;
      const r = K.Structs.canPlace('minion', 180, 300);
      check('无称号放置小兵被拒绝并提示', !r.ok && /称号/.test(r.reason), r.reason);
      tap('Digit4'); step();
      check('无称号按 4 不会切换', P.sel !== 'minion', P.sel);
      G.chapterIdx = 0; G._cur = null;
    }
    // 只完成部分回合 → 无称号
    freshIntro();
    {
      const ok1 = finishRound('intro');            // 回合 1 圆满
      startAttack(); calm();                       // 回合 2：不完成目标，直接撑到防守
      K.Units.clear(); god();
      G.timer = 0.2; run(0.5, god);
      check('回合 2 目标未完成 → 限时超时失败', G.state === 'result' && G.result.kind === 'fail' && G.result.ctx.reason === 'timeout', G.state + '/' + (G.result && G.result.kind));
      check('超时失败使用普通失败结局', G.result.ending.id === 'war', G.result.ending.id);
      check('只通过一个回合没有称号', ok1 && !K.Titles.has('victor'));
    }

    // ================= 4. 基建被攻击 / 突袭 / 怨灵 =================
    fresh();
    {
      // 敌兵每 3 枪就有 1 枪打向基建
      const sp = spy();
      const st = mkStruct('barricade', 560, 600); K.Structs.list.push(st);
      const m = K.Units.spawn(660, 600); m.alert = 6; m.last = { x: P.x, y: P.y };
      P.invuln = 0; P.x = 640; P.y = 600; P.hp = P.max;
      m.hp = 9999; m.max = 9999;
      for (let i = 0; i < 9; i++) { m.cd = 0; m.shoot(P.x, P.y, true); }
      const towardInfra = sp.log.filter((o) => Math.abs(o.a - Math.PI) < 0.3).length; // 朝西（基建方向）
      check('敌人攻击玩家的同时攻击基建（每 3 枪一次）', towardInfra >= 3, 'infra shots ' + towardInfra + '/9');
      sp.stop(); K.Units.clear(); K.Bullets.reset(); K.Structs.reset();
    }
    {
      // 我方军营被子弹打中会掉血
      const mine = K.Barracks.mine(), hp0 = mine.hp;
      K.Bullets.spawn({ x: mine.x + 80, y: mine.y, a: Math.PI, speed: 400, dmg: 30, team: 'militia', src: 'militia', range: 300 });
      run(0.4, god);
      check('敌人子弹能打到我方军营', mine.hp < hp0, `${hp0}→${mine.hp}`);
      // 敌方军营被玩家子弹打中会掉血
      const en = K.Barracks.enemy(), e0 = en.hp;
      K.Bullets.spawn({ x: en.x - 80, y: en.y, a: 0, speed: 400, dmg: 50, team: 'karma', src: 'player', range: 300 });
      run(0.4, god);
      check('玩家子弹能打到敌方军营', en.hp < e0, `${e0}→${en.hp}`);
      K.Barracks.reset(); K.Bullets.reset();
    }
    {
      // 突袭队：从敌方军营出发，沿路线推进
      fresh(); K.Units.raidT = 0; K.Units.raids = 0; K.Units.waveT = -1e9;
      run(C.RAID.firstDelay + 0.5, god);
      const raiders = K.Units.militia.filter((m) => m.raid);
      check('我方回合出现敌方突袭队', raiders.length >= C.RAID.size, raiders.length);
      check('敌人数量上限受控', K.Units.alive() <= C.WAVE_CAP, K.Units.alive());
      const x0 = raiders.length ? raiders[0].x : 0;
      run(6, god);
      const r1 = K.Units.militia.find((m) => m.raid);
      check('突袭队沿路线向我方军营推进', !r1 || r1.x < x0 - 30 || r1.wp > 0, r1 ? `x ${x0.toFixed(0)}→${r1.x.toFixed(0)} wp ${r1.wp}` : 'gone');
    }
    {
      // 被击杀的敌人进入怨灵池，防守阶段化成怨灵
      fresh(); K.Spirits.reset();
      const killed = [[400, 560], [420, 580], [440, 600]];
      for (const [x, y] of killed) { const m = K.Units.spawn(x, y); m.hurt(999, 'player'); }
      check('玩家击杀的敌人被记录为怨灵', K.Spirits.pool.length === 3, K.Spirits.pool.length);
      const m2 = K.Units.spawn(500, 500); m2.hurt(999, 'militia');
      check('非玩家方击杀（敌人误伤）不产生怨灵', K.Spirits.pool.length === 3, K.Spirits.pool.length);
      K.Spirits.reset();
    }
    {
      toDefense(() => { K.Spirits.reset(); for (const [x, y] of [[400, 560], [420, 580], [440, 600]]) K.Units.spawn(x, y).hurt(999, 'player'); });
      check('进入防守阶段后怨灵待出现', K.Spirits.pending() === 3, K.Spirits.pending());
      K.Echoes.list.length = 0;
      run(C.SPIRIT.firstDelay + 1, god);
      check('怨灵按时出现', K.Spirits.alive() >= 1, K.Spirits.alive());
      const sp = K.Spirits.list[0];
      check('怨灵与玩家移速一致', C.PLAYER.speed === 175 && !!sp, C.PLAYER.speed);
      // 追踪位移：玩家站定，怨灵追过来的速度 == 玩家速度
      P.x = 1015; P.y = 600; P.invuln = 999;
      sp.x = 400; sp.y = 600; sp.cd = 99;
      const x0 = sp.x; run(1, god);
      check('怨灵追击速度 = 玩家速度', near(sp.x - x0, C.PLAYER.speed, 6), (sp.x - x0).toFixed(1));
      check('怨灵射击间隔比普通士兵慢', C.MILITIA.fireCD * C.SPIRIT.fireCDScale > C.MILITIA.fireCD);
      const spy2 = spy(); sp.cd = 0; sp.x = P.x - 150; sp.y = P.y; P.invuln = 0; sp.shoot(P, 150);
      const sb = spy2.log.find((o) => o.src === 'spirit');
      check('怨灵子弹伤害 = 敌人回合敌人枪 50', sb && sb.dmg === 50, sb && sb.dmg);
      spy2.stop(); K.Bullets.reset();
      // 玩家可击倒怨灵
      const hp0 = sp.hp; sp.hurt(K.Dmg.playerGun());
      check('敌人回合玩家枪伤害 = 30，能击倒怨灵', G.phase === 'defense' && K.Dmg.playerGun() === 30 && near(hp0 - sp.hp, 30, 1e-9), hp0 - sp.hp);
    }


    // ================= 5. 统一胜负判定 =================
    const kinds = () => G.result && G.result.kind;
    const endId = () => G.result && G.result.ending && G.result.ending.id;
    // 5.1 玩家生命归零（被敌人杀死）→ 普通失败【这是战争，孩子】
    fresh();
    P.invuln = 0; P.hp = 5; P.hurt(50, 'militia');
    check('生命归零 → 进入结算', G.state === 'result' && P.alive === false, G.state);
    check('被敌人杀死 → 普通失败', kinds() === 'fail' && endId() === 'war', kinds() + '/' + endId());
    check('结局名为【这是战争，孩子】', G.result.ending.name === '这是战争，孩子');
    // 5.2 触发后只允许一次，胜利/失败互斥
    {
      const first = G.result;
      const again = K.Outcome.resolve('win', { trigger: 'barracks' });
      K.Outcome.barracksDestroyed('enemy'); K.Outcome.playerDied('turret'); K.Outcome.onTimerEnd();
      check('结算只触发一次（后续触发被忽略）', again === false && G.result === first && kinds() === 'fail');
      check('胜利与失败互斥', kinds() === 'fail' && G.state === 'result');
    }
    // 5.3 触发后战斗逻辑全部冻结
    {
      const snap = () => [P.x.toFixed(2), P.y.toFixed(2), G.timer.toFixed(3), K.Bullets.list.length, K.Barracks.enemy().hp, G.stats.shots].join('|');
      K.Units.spawn(500, 500).alert = 6;
      const before = snap(), n0 = K.Units.militia.length, mx = K.Units.militia[0].x;
      I.keys.KeyD = true; I.mouse.left = true; I.mouse.x = 900; I.mouse.y = 360;
      run(1.5, null);
      I.keys.KeyD = false; I.mouse.left = false;
      check('结算后停止移动、攻击、计时', snap() === before, before + ' → ' + snap());
      check('结算后敌人 AI 不再运行', K.Units.militia[0].x === mx && K.Units.militia.length === n0);
    }
    // 5.4 失败类别可重来，重来后可再次判定（Outcome 重置）
    tap('KeyR'); step();
    check('失败结算按 R 进入重试', G.state === 'transition' && G.trans.kind === 'retry', G.state);
    untilState('play', 6);
    check('重试回到进攻阶段，判定已重置', G.state === 'play' && G.phase === 'attack' && K.Outcome.decided === false && P.alive && P.hp === P.max, G.state + '/' + G.phase);
    check('重试计数 +1，本回合标记为非圆满', G.retries === 1 && G.roundFlawed === true);

    // 5.5 因果报应：被自己的设施 / 回响 / 怨灵杀死
    for (const src of ['turret', 'mine', 'minion', 'echo', 'spirit', 'blast']) {
      fresh(); P.invuln = 0; P.hp = 1; P.hurt(10, src);
      check('因果报应：死于 ' + src, kinds() === 'karma' && endId() === 'karma', kinds() + '/' + endId());
    }
    {
      // 防守阶段被自己的机枪塔打死（真实流程）
      toDefense();
      K.Echoes.list.length = 0; K.Spirits.queue.length = 0;
      P.x = 1100; P.y = 350; P.invuln = 0; P.hp = P.max;
      K.Structs.list.push(mkStruct('turret', 1170, 350, Math.PI));
      const over = untilState('result', 40, () => { I.mouse.x = 640; I.mouse.y = 360; });
      check('防守阶段被自己的机枪塔击败 → 因果报应', over && kinds() === 'karma' && G.result.ctx.src === 'turret', G.state + '/' + kinds());
      check('因果报应结果文字含死因', /机枪塔/.test(K.Endings.resolveLines(G.result.ending, G.result.ctx)[0]));
      run(1.3, null); tap('KeyR'); step();
      check('因果报应可在防守阶段重试', G.trans && G.trans.kind === 'retry', G.state);
      untilState('play', 6);
      check('因果报应重试回到防守阶段', G.phase === 'defense' && G.state === 'play', G.phase);
    }
    {
      // 被怨灵杀死 → 因果报应（真实流程）
      toDefense(() => { K.Spirits.reset(); for (const p of [[900, 300], [900, 400]]) K.Units.spawn(p[0], p[1]).hurt(999, 'player'); });
      K.Echoes.list.length = 0; K.Structs.list.length = 0;
      P.x = 1015; P.y = 350; P.invuln = 0; P.hp = P.max;
      const over = untilState('result', 60, () => { I.mouse.x = 640; I.mouse.y = 360; });
      check('被怨灵杀死 → 因果报应', over && kinds() === 'karma' && G.result.ctx.src === 'spirit', G.state + '/' + (G.result && G.result.ctx.src));
    }

    // 5.6 限时任务超时
    fresh(); G.timer = 0.2; run(0.5, god);
    check('限时任务超时 → 失败', G.state === 'result' && kinds() === 'fail' && G.result.ctx.reason === 'timeout', G.state);
    check('超时后计时停止', G.timer === 0);
    toDefense();
    check('完成目标后计时结束正常进入防守', G.phase === 'defense' && G.state === 'play');

    // 5.7 我方军营被摧毁 → 失败
    fresh(); K.Barracks.hurt(K.Barracks.mine(), 1e9);
    check('我方军营被摧毁 → 失败', G.state === 'result' && kinds() === 'fail' && G.result.ctx.reason === 'barracks', G.state + '/' + kinds());
    check('军营被毁属普通失败结局', endId() === 'war');

    // 5.8 敌方军营被摧毁 → 胜利
    fresh(); K.Barracks.hurt(K.Barracks.enemy(), 1e9);
    check('敌方军营被摧毁 → 胜利', G.state === 'result' && kinds() === 'win' && G.result.ctx.trigger === 'barracks', G.state + '/' + kinds());
    check('胜利结算不提供重来', K.Endings.kinds.win.retry === false);
    run(1.5, null); tap('KeyR'); step();
    check('胜利结算按 R 不会重试', G.state === 'result');
    tap('Space'); step();
    check('胜利结算可返回标题', G.state === 'title', G.state);

    // 5.9 结局分支：【你是胜利者？】伪胜利
    {
      freshIntro();
      finishRound('intro'); finishRound('intro'); finishRound('intro');
      startAttack(); calm(); god();
      for (const b of K.World.buildings) K.World.destroyBuilding(b);
      K.Units.clear();
      K.Barracks.hurt(K.Barracks.enemy(), 1e9);
      check('伪胜利：遵令+全毁+无忏悔 → 【你是胜利者？】', kinds() === 'win' && endId() === 'victor', kinds() + '/' + endId());
      check('伪胜利标记为伪胜利结局', G.result.ending.tag === '伪胜利结局' && G.result.ending.name === '你是胜利者？');
    }
    {
      fresh(); for (const b of K.World.buildings) K.World.destroyBuilding(b);
      G.stats.dismantled = 2; K.Barracks.hurt(K.Barracks.enemy(), 1e9);
      check('有过忏悔（拆除）不触发伪胜利', kinds() === 'win' && endId() === 'conquest', endId());
    }
    {
      freshIntro(); finishRound('intro'); startAttack(); calm(); god();
      for (const b of K.World.buildings) K.World.destroyBuilding(b);
      K.Units.spawn(500, 500);
      K.Barracks.hurt(K.Barracks.enemy(), 1e9);
      check('仍有敌人存活不触发伪胜利', kinds() === 'win' && endId() === 'conquest', endId());
    }

    // 5.10 结局扩展接口
    {
      const n0 = K.Endings.defs.length;
      K.Endings.register({ id: 'test-secret', kind: 'win', priority: 500, order: 99, name: '测试结局', tag: '扩展', match: (c) => c.stats.deployed === 777, lines: ['扩展结局生效'], foot: '' });
      check('可注册新结局', K.Endings.defs.length === n0 + 1 && !!K.Endings.get('test-secret'));
      freshIntro(); startAttack(); calm(); god(); G.stats.deployed = 777; K.Barracks.hurt(K.Barracks.enemy(), 1e9);
      check('新结局按条件优先匹配，无需改判定代码', endId() === 'test-secret', endId());
      check('图鉴预留空位', K.Endings.slots().length >= C.ENDING_SLOTS && K.Endings.slots().some((x) => x === null), K.Endings.slots().length);
      K.Endings.defs = K.Endings.defs.filter((d) => d.id !== 'test-secret');
      let threw = false; try { K.Endings.register({ id: 'bad', kind: 'nope' }); } catch (e) { threw = true; }
      check('未知结局类别被拒绝', threw);
    }

    // 5.11 三类结算界面渲染不报错
    {
      let ok = true;
      try {
        fresh(); P.invuln = 0; P.hp = 1; P.hurt(10, 'militia'); run(1.5, null, 5);
        fresh(); P.invuln = 0; P.hp = 1; P.hurt(10, 'turret'); run(1.5, null, 5);
        fresh(); K.Barracks.hurt(K.Barracks.enemy(), 1e9); run(4, null, 5);
      } catch (e) { ok = false; out.errors.push('render result: ' + e.stack); }
      check('三类结算界面可正常渲染', ok);
    }


    // ================= 6. 回归：阶段切换 / 保留 / 回响 / 地雷 / 重试 =================
    freshIntro(); startAttack(); calm(); K.Units.clear(); god();
    {
      const targets = G.cur().targets.map((id) => K.World.buildings[id]);
      deploy(2);
      K.Structs.list.push(mkStruct('turret', 200, 200, 0));
      for (const b of targets) { K.Units.clear(); plant(b); }
      check('炸药摧毁本回合目标', targets.every((b) => b.destroyed), targets.map((b) => b.destroyed).join());
      check('目标全部完成后倒计时缩短到宽限秒数内', K.Obj.complete() && G.timer <= C.RULES.graceAfterComplete + 0.01, G.timer.toFixed(2));
      const structsBefore = K.Structs.count(), decalsBefore = K.FX.decals.length;
      P.x = 70; P.y = 360;
      let sawTransition = false;
      run(C.RULES.graceAfterComplete + 2, () => { god(); if (G.state === 'transition') sawTransition = true; }, 20);
      check('阶段结束出现过渡画面', sawTransition);
      untilState('play', 6, god);
      check('切换到防守阶段', G.phase === 'defense' && G.state === 'play', G.phase + '/' + G.state);
      check('防守倒计时重置', G.timer > C.DEFENSE_TIME - 1.5, G.timer.toFixed(1));
      check('玩家移到敌方出生点', Math.hypot(P.x - C.DEFENSE_SPAWN.x, P.y - C.DEFENSE_SPAWN.y) < 40);
      check('设施跨阶段保留', K.Structs.count() === structsBefore, K.Structs.count() + '/' + structsBefore);
      check('破坏痕迹跨阶段保留', K.FX.decals.length >= decalsBefore);
      check('摄像机转为防守近景', K.Cam.targetZoom() > 1.2);
      check('回响已生成', K.Echoes.list.length === 1 && K.Recorder.runs.length === 1, K.Echoes.list.length);
      check('防守阶段敌人伤害表 = 50/30', K.Dmg.enemyGun() === 50 && K.Dmg.playerGun() === 30);
      check('进攻阶段不可部署', K.Structs.canPlace('turret', 1100, 350).ok === false);
      check('防守存档与进攻存档均已保存', !!G.snaps.attack && !!G.snaps.defense);
      // 玩家在防守阶段开枪：子弹伤害为 30
      const sp = spy(); I.mouse.left = true; I.mouse.x = 640; I.mouse.y = 360; run(0.4, god); I.mouse.left = false;
      const pb = sp.log.find((o) => o.src === 'player'); sp.stop();
      check('敌人回合玩家子弹伤害 = 30', pb && pb.dmg === 30, pb && pb.dmg);
      // 地雷：防守阶段伤害落在 80~90
      K.Echoes.list.length = 0; K.Spirits.queue.length = 0; K.Structs.list.length = 0;
      K.Structs.list.push(mkStruct('mine', 1000, 300, 0));
      P.x = 1000; P.y = 300; P.invuln = 0; P.hp = P.max;
      run(0.8, () => { P.invuln = 0; });
      const lost = P.max - P.hp;
      check('地雷对玩家造成 80~90 伤害', lost >= 79.9 && lost <= 90.1 && P.alive, lost.toFixed(1));
      check('地雷触发后消失并留下弹坑', K.Structs.count('mine') === 0 && K.FX.decals.some((d) => d.t === 'crater'));
    }
    {
      // 重试：从防守存档恢复设施
      fresh(); const sc = [];
      toDefense(); const n = K.Structs.count();
      K.Echoes.list.length = 0; K.Spirits.queue.length = 0;
      P.invuln = 0; P.hp = 1; P.hurt(10, 'echo');
      run(1.3, null); tap('KeyR'); step(); untilState('play', 6);
      check('重试后设施与存档一致', K.Structs.count() === n && G.phase === 'defense' && P.alive && P.hp === P.max, K.Structs.count() + '/' + n);
    }

    // ================= 7. 回归：全流程通关 → 偿还 → 最终胜利 =================
    freshIntro();
    for (let i = 0; i < 3; i++) finishRound('intro');
    check('服从三回合后进入【罪行】', G.chapterIdx === 1 && K.Titles.has('victor'));
    check('罪行幻觉强度上升', K.Hall.compute() > 0.25, K.Hall.compute().toFixed(2));
    finishRound('intro');
    check('罪行可通关进入【轮回】', G.chapterIdx === 2, G.chapterIdx);
    finishRound('intro');
    check('轮回可通关进入【偿还】', G.chapterIdx === 3 && G.chapter().final === true, G.chapterIdx);
    check('轮回章节敌兵更多', K.CHAPTERS[2].militia > K.CHAPTERS[0].rounds[0].militia, K.CHAPTERS[2].militia);
    startAttack(); calm(); god();
    {
      check('偿还章节无部署点且不能开枪', G.points === 0 && K.Structs.canPlace('turret', 200, 300).ok === false);
      const shots0 = G.stats.shots; I.mouse.left = true; run(0.5, god); I.mouse.left = false;
      check('偿还章节不能开枪', G.stats.shots === shots0);
      for (let i = 0; i < 4; i++) K.Structs.list.push(mkStruct('barricade', 150 + i * 60, 500, 0));
      K.Obj.finalStart = K.Structs.count();
      const need = K.Obj.finalNeed(); let guard = 0;
      while (G.cstats.dismantled < need && guard++ < 40) {
        const s = K.Structs.list.find((o) => !o.dead); if (!s) break;
        P.x = s.x + 24; P.y = s.y; god();
        I.keys.KeyE = true; run(C.TARGET.dismantleTime + 0.4, god); I.keys.KeyE = false;
      }
      check('按住 E 拆除设施，完成拆除目标', G.cstats.dismantled >= need && K.Obj.complete(), G.cstats.dismantled + '/' + need);
      check('偿还章节不是限时任务（RULES 可豁免）', G.chapter().timed === false);
      untilState('transition', 70, god); untilState('play', 6, god);
      check('偿还同样进入防守，回响不再敌对', G.phase === 'defense' && K.Echoes.list.every((e) => e.hostile === false));
      K.Spirits.queue.length = 0; K.Spirits.list.length = 0;
      G.timer = 0.3; run(1, god);
      untilState('result', 12, god);
      check('完成全部轮数 → 最终胜利', G.state === 'result' && G.result.kind === 'win' && G.result.ctx.trigger === 'campaign', G.state + '/' + (G.result && G.result.kind));
      check('通关结局为【偿还】', G.result.ending.id === 'atone', G.result.ending.id);
      check('通关后胜利结算的忏悔条件成立（拆除过设施）', G.result.ctx.repented === true);
      run(3, null, 30); tap('Space'); step();
      check('通关结算可返回标题', G.state === 'title', G.state);
    }

    // ================= 8. 结局记录持久化 =================
    {
      const ids = Object.keys(K.Endings.unlocked);
      check('触发过的结局已记录', ids.indexOf('war') >= 0 && ids.indexOf('karma') >= 0 && ids.indexOf('victor') >= 0 && ids.indexOf('atone') >= 0, ids.join());
    }
    // 还原测试前的结局记录，避免污染真实存档
    K.Endings.unlocked = savedUnlocked;
    try { localStorage.setItem('karma.endings.v1', JSON.stringify(savedUnlocked)); } catch (e) { /* ignore */ }

  } catch (e) {
    out.errors.push(String(e && e.stack ? e.stack : e));
  }

  // 汇总结果：统计通过/失败，写入 #debug 供无头浏览器读取，并改标题
  const failed = out.checks.filter((c) => !c.ok);
  out.summary = `${out.checks.length - failed.length}/${out.checks.length} passed`;
  out.failed = failed;
  document.getElementById('debug').textContent = 'AUTOTEST_RESULT ' + JSON.stringify(out);
  document.title = out.errors.length || failed.length ? 'AUTOTEST FAIL' : 'AUTOTEST PASS';
})();
