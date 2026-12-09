// 流程控制：开局、回合引言、进攻/防守阶段设置、阶段切换过渡、重试（轮回）、存档。
// 胜负不在这里判定，一律交给 K.Outcome（outcome.js）。
(function () {
  const C = K.CFG, G = K.Game;

  // 进攻阶段时长：终章用更长的 FINAL_ATTACK_TIME，其余用 ATTACK_TIME
  G.attackTime = function () { return this.chapter().final ? C.FINAL_ATTACK_TIME : C.ATTACK_TIME; };

  // 整局重置（开始新游戏 / 返回标题共用）
  G.resetRun = function () {
    K.Outcome.reset(); // 重置胜负判定
    // 先重置所有世界 / 系统，再清空进度字段
    K.World.reset(); K.FX.reset(); K.Structs.reset(); K.Bullets.reset(); K.Units.reset(); K.Echoes.reset(); K.Spirits.reset();
    K.Recorder.reset(); K.Story.reset(); K.Hall.reset(); K.Obj.reset(); K.Points.reset(); K.Titles.reset();
    this.chapterIdx = 0; this.roundIdx = 0; this._cur = null; this.retries = 0; this.points = 0;
    this.finalChapterDismantledStart = 0;
    this.noEnemyDamage = true; // 新的一局开始，重新获得无伤害资格
    this.roundLog = []; this.snaps = {}; this.result = null; this.newTitles = [];
    this.roundFlawed = false; this.roundObjDone = false;
    this.stats = this.newStats(); this.cstats = this.newStats(); // 整局与当前回合统计都归零
    // 阿道夫助手结局：最终章节统计基准
    this.finalChapterInitialized = false;
    this.finalChapterFacilityStart = 0;
    this.finalChapterDismantledStart = 0;
    K.Player.sel = 'turret'; // 默认选中的设施
  };

  G.startRun = function () { // 开始新游戏：重置后进入第一回合引言
    this.resetRun();
    this.enterIntro();
  };

  G.toTitle = function () { // 回到标题：重置并摆好标题画面
    this.resetRun();
    this.state = 'title'; this.stateT = 0; this.phase = 'attack'; this.trans = null;
    this.timer = C.ATTACK_TIME;
    K.Player.reset(C.ATTACK_SPAWN.x, C.ATTACK_SPAWN.y, 0); // 玩家放回进攻出生点
    K.Cam.snap(); // 镜头立即到位
  };

  // 回合引言卡：世界保持上一回合留下的样子，只清掉单位
  G.enterIntro = function () {
    const c = this.cur();
    this.phase = 'attack';
    this.timer = this.attackTime();
    K.Audio.resetMusicFade();
    this.roundFlawed = false; this.roundObjDone = false; // 新回合：未动用轮回、目标未完成
    K.World.setTargets(c.targets || []); // 设置本回合要摧毁的目标建筑
    K.Units.clear(); K.Bullets.reset(); K.Echoes.reset(); K.Spirits.reset(); K.FX.clearTransient(); // 清掉上一回合留下的单位，但保留世界与痕迹
    K.Player.reset(C.ATTACK_SPAWN.x, C.ATTACK_SPAWN.y, 0); // 玩家回进攻出生点
    K.Cam.snap();
    this.state = 'intro'; this.stateT = 0; // 进入引言卡
  };

  G.setupAttack = function () {
    const c = this.cur();
    this.phase = 'attack';
    this.timer = this.attackTime();
    K.Audio.resetMusicFade();
    this.points = c.final ? 0 : C.POINTS_PER_CHAPTER; // 终章不发放章节初始点数
    this.cstats = this.newStats(); this.lastBeep = -1; this.roundObjDone = false;
    K.World.setTargets(c.targets || []);
    K.Bullets.reset(); K.Units.reset(); K.Echoes.reset(); K.Spirits.reset(); K.FX.clearTransient();
    K.Player.reset(C.ATTACK_SPAWN.x, C.ATTACK_SPAWN.y, 1.2); // 玩家落位（1.2 秒无敌缓冲）
    if (C.BARRACKS.repairEachRound) K.Barracks.repairMine(); // 每回合开始时修复我方军营
    if (!K.Structs.unlocked(K.Player.sel)) K.Player.sel = 'turret'; // 上一回合选中的设施在本回合被锁定时回退
    K.Points.reset();
    K.Units.spawnAt(c.militia || 0); // 刷出本回合的敌方小兵
    K.Obj.onAttackStart();

    // 最终章节只初始化一次，避免后续回合覆盖统计基准
    if (c.final && !this.finalChapterInitialized) {
      this.finalChapterInitialized = true;

      // onAttackStart 已经记录了当前设施数量
      this.finalChapterFacilityStart = K.Obj.finalStart;

      // 记录进入最终章节前的累计拆除数
      this.finalChapterDismantledStart = this.stats.dismantled || 0;

    } else if (c.final) {

      // 后续回合及失败重试：恢复最初记录的设施数量
      K.Obj.finalStart = this.finalChapterFacilityStart;
    }
    K.Recorder.start(); // 开始录制本回合，供防守阶段生成“回响”
    K.Cam.snap();
    K.Story.say(c.attackLine, 5, 'ui'); // 显示进攻台词
    if (this.chapterIdx === 0 && this.roundIdx === 0) K.Story.once('ctrl', 'WASD 移动 · 左键射击 · 右键部署 · 1/2/3 切换设施 · 按住 E 安放炸药', 6, 'dim'); // 首回合操作教学
    if (this.chapterIdx === 0 && this.roundIdx === 1) K.Story.once('pts', '向敌方军营推进可获得更多部署点：每移动 5 步结算一次。', 5, 'dim'); // 第二回合点数教学
    if (K.Titles.has(C.MINION.title) && C.MINION.chapters.indexOf(this.chapterIdx) >= 0) {
      K.Story.once('minion', '「' + C.TITLES[C.MINION.title].name + '」：按 4 选择小兵，每个 1 点。', 5, 'ui'); // 拥有“常胜将军”后提示可用小兵
    }
    this.saveSnapshot('attack'); // 进攻阶段失败（阵亡 / 超时 / 军营被毁）后从这里重来
  };

  G.beginAttack = function () { // 真正进入进攻：清空“本局新获称号”并开始
    this.newTitles = [];
    this.setupAttack();
    this.state = 'play'; this.stateT = 0;
  };

  // 进攻阶段结束：引爆未完成的炸药、记录本回合是否完成目标、封存录制、存档，然后进入防守
  G.setupDefense = function () {
    K.Obj.flushFuses(); // 把已点燃但没炸的炸药引爆，确保目标结算完整
    this.roundObjDone = K.Obj.complete(); // 记下本回合是否完成了目标
    K.Recorder.finish(); // 结束录制，保存本回合“过去”
    this.saveSnapshot('defense'); // 防守阶段开始时的存档
    this.resetDefense(); // 构建防守场景
  };

  // 构建（或重建）防守阶段：重试时直接从存档调用
  G.resetDefense = function () {
    const c = this.cur();
    this.phase = 'defense';
    this.timer = C.DEFENSE_TIME; this.lastBeep = -1;
    K.Audio.resetMusicFade();
    K.Units.clear(); K.Bullets.reset(); K.FX.clearTransient(); K.Story.reset();
    for (const b of K.World.buildings) { b.fuse = 0; b.plant = 0; } // 清空建筑上的引信 / 埋设标记
    K.Player.reset(C.DEFENSE_SPAWN.x, C.DEFENSE_SPAWN.y, C.PLAYER.invuln + 1.5); // 玩家到防守出生点并给无敌时间
    K.Echoes.spawnFor(c); // 生成上回合“自己”的回响（复现玩家行为）
    K.Spirits.spawnFromPool(); // 从怨灵池生成怨灵
    K.Cam.snap();
    K.Story.say(c.defenseIntro, 5, 'red');
    K.Story.once('swap', '你现在是被攻击的一方。你布下的一切，都在对着你。', 5.5, 'dim');
  };

  // 阶段计时结束（由 K.Outcome.onTimerEnd 在确认没有触发失败后调用）
  G.endPhase = function () {
    // 根据当前所处阶段决定去向：进攻结束转防守；防守结束按回合 / 章节推进
    if (this.phase === 'attack') this.startTransition('toDefense');
    else if (this.hasNextRound()) this.startTransition('toRound');
    else if (this.isLastChapter()) this.startTransition('toEnding');
    else this.startTransition('toNext');
  };

  G.startTransition = function (kind) {
    // 每种过渡的文案与完成后要切到的状态
    const T = {
      toDefense: { after: 'play', title: '阵营转换', sub: '进攻  →  防守' },
      toRound: { after: 'intro', title: '防守完成', sub: this.roundObjDone && !this.roundFlawed ? '本回合圆满完成' : '下一回合' },
      toNext: { after: 'intro', title: '防守完成', sub: this.roundObjDone && !this.roundFlawed ? '本回合圆满完成' : '循环继续' },
      toEnding: { after: 'result', title: '', sub: '' },
      retry: { after: 'play', title: '轮回', sub: '再来一次' }
    }[kind];
    // 存下过渡状态：时长、是否已执行“中点动作”、完成后的目标状态与文案
    this.trans = { kind, t: 0, dur: kind === 'toEnding' ? C.TRANSITION_TIME * 1.4 : C.TRANSITION_TIME, swapped: false, after: T.after, title: T.title, sub: T.sub };
    this.state = 'transition'; this.stateT = 0;
    if (kind === 'retry') K.Audio.collapse(); else K.Audio.transition(kind === 'toDefense'); // 轮回用独特音效
    K.Cam.kick(8);
    K.FX.doFlash(0.5, kind === 'retry' ? '200,60,60' : '255,255,255'); // 轮回用红色闪光
  };

  // 记录刚结束的回合：目标按时完成且没有动用“轮回”重来，才算圆满
  G.logRound = function () {
    this.roundLog.push({ ch: this.chapterIdx, round: this.roundIdx, perfect: this.roundObjDone && !this.roundFlawed });
  };

  G.updateTransition = function (dt) {
    const T = this.trans;
    T.t += dt;
    // 过渡进行到一半时执行“中点动作”（真正的切换 / 推进），再继续播放到结束
    if (!T.swapped && T.t >= T.dur * 0.5) {
      T.swapped = true;
      if (T.kind === 'toDefense') this.setupDefense(); // 进攻 → 防守
      else if (T.kind === 'toRound') {
        this.logRound(); this.roundIdx++; this._cur = null; // 记录并推进到下一回合
        this.enterIntro(); this.state = 'transition';
      }
      else if (T.kind === 'toNext') {
        this.logRound();
        K.Titles.evaluate(this.chapterIdx);

        this.chapterIdx++;
        this.roundIdx = 0;
        this._cur = null;

        // 进入最终章节时，记录此前累计拆除设施数量
        if (this.chapter().final) {
          this.finalChapterDismantledStart = this.stats.dismantled;
        }

        this.enterIntro();
        this.state = 'transition';
      }
      else if (T.kind === 'toEnding') {
        this.logRound(); K.Titles.evaluate(this.chapterIdx);
        K.Outcome.campaignComplete(); // 完成全部轮数 → 最终胜利（进入 result，不再走下面的过渡收尾）
      } else if (T.kind === 'retry') {
        this.restoreSnapshot(this.retryPhase); // 从存档恢复到失败发生时的阶段
        if (this.retryPhase === 'attack') this.setupAttack(); else this.resetDefense();
      }
    }
    if (this.state !== 'transition') return; // 中点动作可能已切走状态（如进入 result），则不再收尾
    if (T.t >= T.dur) { this.state = T.after; this.stateT = 0; this.trans = null; } // 过渡结束，切到目标状态
  };

  // 失败后重来：回到“失败发生时所处阶段”的开头
  G.retry = function () {
    this.retryPhase = this.result ? this.result.phase : 'defense'; // 记住失败发生在进攻还是防守
    this.retries++; this.roundFlawed = true; // 动用轮回后本回合不再算“圆满”
    K.Outcome.reset(); this.result = null; // 撤销已判定的胜负
    this.startTransition('retry');
  };

  // 存档：设施、建筑、痕迹、录制数量、军营血量。kind = 'attack'（进攻开始）| 'defense'（防守开始）
  G.saveSnapshot = function (kind) {
    this.snaps[kind] = {
      structs: K.Structs.list.filter((s) => !s.dead).map((s) => Object.assign({}, s)), // 存活的设施（浅拷贝）
      nextId: K.Structs.nextId, // 设施自增 id，恢复后新设施不冲突
      buildings: K.World.buildings.map((b) => b.destroyed), // 各建筑是否被毁
      decals: K.FX.decals.slice(), // 地面痕迹
      runs: K.Recorder.runs.length, // 已录制的回响段数
      barracks: K.Barracks.save(), // 军营血量
      stats: Object.assign({}, this.stats) // 整局统计
    };
  };

  G.restoreSnapshot = function (kind) {
    const s = this.snaps[kind];
    // 恢复设施列表：重置引信 / 枪口火光 / 后坐力 / 锁定等瞬态，全部设为存活
    K.Structs.list = s.structs.map((o) => Object.assign({}, o, { fuse: -1, flash: 0, recoil: 0, acq: 0, dead: false }));
    K.Structs.nextId = s.nextId;
    K.World.buildings.forEach((b, i) => { b.destroyed = s.buildings[i]; b.plant = 0; b.fuse = 0; }); // 恢复建筑毁坏状态
    K.FX.decals = s.decals.slice();
    K.Recorder.runs.length = s.runs; // 恢复录制段数
    K.Barracks.restore(s.barracks);
    this.stats = Object.assign({}, s.stats);
  };
})();
