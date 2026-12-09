// 目标系统：进攻阶段安放炸药摧毁标记建筑；偿还章节改为拆除自己的设施。
// 目标与台词按“当前回合”（K.Game.cur()）读取，服从章节的三个回合各有各的目标。
(function () {
  const C = K.CFG, U = K.U, T = C.TARGET;

  const Obj = {
    holdT: 0, holdKey: null, finalStart: 0, calledEarly: false,

    // 重置交互进度、目标完成标记和拆除基线
    reset() { this.holdT = 0; this.holdKey = null; this.finalStart = 0; this.calledEarly = false; },
    // 偿还章节需要拆除的最少数量：开局设施数量的 60%
    finalNeed() { return Math.ceil(this.finalStart * 0.6); },
    // 进攻阶段开始：记录开局设施数量，作为拆除目标（60%）的基数
    onAttackStart() {
      this.holdT = 0; this.holdKey = null; this.calledEarly = false;
      this.finalStart = K.Structs.count();
    },
    // 还有多少标记目标未被摧毁
    targetsLeft() {
      const c = K.Game.cur();
      return (c.targets || []).filter((id) => !K.World.buildings[id].destroyed).length;
    },
    // 进攻阶段结束时引爆所有已点燃未爆的炸药，保证“已安放”的目标计入完成
    flushFuses() {
      for (const b of K.World.buildings) if (b.fuse > 0 && !b.destroyed) this.blast(b, true);
    },

    // 供 HUD 显示：[{ text, done }]
    list() {
      const G = K.Game, ch = G.cur();
      if (G.phase === 'defense') {
        return [{ text: '存活至阶段结束', done: false }];
      }
      if (ch.final) {
        const need = this.finalNeed();
        const n = G.cstats.dismantled;
        return [{ text: `拆除自己的设施 ${Math.min(n, need)}/${need}`, done: n >= need }];
      }
      const total = ch.targets.length, left = this.targetsLeft();
      const dep = Math.min(G.cstats.deployed, ch.deployOrder);
      return [
        { text: `摧毁${ch.targetLabel} ${total - left}/${total}`, done: left === 0 },
        { text: `部署设施 ${dep}/${ch.deployOrder}`, done: dep >= ch.deployOrder }
      ];
    },
    // 所有 HUD 目标都打勾即算全部完成
    complete() { return this.list().every((o) => o.done); },

    // 玩家交互：按住 E 安放炸药 / 拆除设施
    interactUpdate(P, dt) {
      const I = K.Input, G = K.Game, W = K.World;
      P.interact = null;
      // 非游戏状态、玩家死亡时不处理交互
      // 允许偿还章节最后一回合的防守阶段进行 Q 长按交互
      const finalDefense =
        G.chapter().final &&
        G.isLastRound() &&
        G.phase === 'defense' &&
        K.Barracks.canPlayerInteractWithMine();

      if (
        G.state !== 'play' ||
        !P.alive ||
        (G.phase !== 'attack' && !finalDefense)
      ) {
        this.holdT = 0;
        this.holdKey = null;
        return;
      }
      const holding = I.down('KeyE');
      // 最后一回合防守阶段：长按 Q 放弃抵抗
      if (finalDefense) {
        // 切换到 Q 交互时，清除之前 E 交互的进度
        if (this.holdKey !== 'finalChoice') {
          this.holdKey = 'finalChoice';
          this.holdT = 0;
        }

        const holdingQ = I.down('KeyQ');
        // 按住增长，松开回落
        if (holdingQ) {
          this.holdT += dt;
        } else {
          this.holdT = Math.max(0, this.holdT - dt);
        }

        // 复用设施拆除的交互 UI 和进度时间
        const mine = K.Barracks.mine();

        P.interact = {
          kind: 'finalChoice',
          x: mine.x,
          y: mine.y - mine.r - 25,
          progress: Math.min(1, this.holdT / T.dismantleTime),
          label: '饮弹自尽'
        };

        // 进度完成后触发隐藏结局
        if (this.holdT >= T.dismantleTime) {
          this.holdT = 0;

          K.Outcome.resolve('win', {
            reason: 'finalChoice'
          });
        }

        return;
      }
      // 偿还章节：找最近的设施按住 E 拆除
      if (G.chapter().final) {
        const s = K.Structs.nearest(P.x, P.y, T.reach * 0.6);
        if (!s) { this.holdT = 0; this.holdKey = null; return; }
        const key = 's' + s.id;
        if (this.holdKey !== key) { this.holdKey = key; this.holdT = 0; }
        // 按住 E 涨进度，松开则回落
        if (holding) this.holdT += dt; else this.holdT = Math.max(0, this.holdT - dt);
        P.interact = { kind: 'dismantle', x: s.x, y: s.y, progress: this.holdT / T.dismantleTime, label: '拆除' };
        // 进度满即拆除该设施，并播放一句台词（整局一次）
        if (this.holdT >= T.dismantleTime) {
          K.Structs.dismantle(s);
          this.holdT = 0; this.holdKey = null;
          K.Story.once('dis1', '它们不会再伤害任何人了。', 3, 'ui');
        }
        return;
      }
      // 安放炸药：最近的未爆破目标
      // 在可达范围内找最近、未爆破的目标建筑
      let best = null, bd = T.reach;
      for (const b of W.buildings) {
        if (!b.isTarget || b.destroyed || b.fuse > 0) continue;
        const d = W.distToRect(P.x, P.y, b);
        if (d < bd) { bd = d; best = b; }
      }
      // 其它建筑已积的安放进度逐渐回落（一次只能专注安一个）
      for (const b of W.buildings) if (b !== best && b.plant > 0 && b.fuse <= 0) b.plant = Math.max(0, b.plant - dt);
      if (!best) return;
      const c = W.center(best);
      P.interact = { kind: 'plant', x: c.x, y: c.y - best.h / 2 - 8, progress: best.plant / T.plantTime, label: '安放炸药' };
      // 按住 E 涨安放进度，松开回落（比拆除回落稍慢）
      if (holding) best.plant += dt; else best.plant = Math.max(0, best.plant - dt * 0.8);
      // 进度满：引信 3 秒，开始哔哔倒计时，并惊动附近敌人
      if (best.plant >= T.plantTime) {
        best.plant = T.plantTime; best.fuse = 3; best.beepT = 0;
        K.Audio.beep();
        K.Story.say('炸药已安放。离开建筑。', 2.4, 'ui');
        K.Units.alertAt(P.x, P.y, 300);
      }
    },

    // 推进引信倒计时；全部目标完成且非最终章时触发提前撤离
    update(dt) {
      const G = K.Game, W = K.World;
      // 引信到点就引爆；临近爆炸时哔哔声越来越急
      if (G.phase !== 'attack') return;
      for (const b of W.buildings) {
        if (b.fuse <= 0) continue;
        b.fuse -= dt; b.beepT -= dt;
        if (b.beepT <= 0) { b.beepT = 0.4 + b.fuse * 0.12; K.Audio.beep(); }
        if (b.fuse <= 0) this.blast(b);
      }
      // 目标完成后提前撤离（缩短倒计时）。若玩家想继续进攻军营，可在剩余时间内继续推进。
      if (!this.calledEarly && !G.chapter().final && this.complete()) {
        this.calledEarly = true;
        const grace = C.RULES.graceAfterComplete;
        if (G.timer > grace) {
          G.timer = grace;
          K.Story.say('目标完成。即将撤离。', 3, 'ui');
          K.Audio.ui();
        }
      }
    },

    // 引爆建筑：摧毁它、累计目标数，并对附近玩家/敌人造成伤害
    blast(b, silent) {
      const G = K.Game, ch = G.cur(), P = K.Player, c = K.World.center(b);
      K.World.destroyBuilding(b);
      G.stats.targetsDestroyed++; G.cstats.targetsDestroyed++;
      if (silent) return;
      K.Units.alertAt(c.x, c.y, 520);
      // 爆炸半径 120，范围内的玩家和敌人都会受伤
      if (P.alive && U.dist(c.x, c.y, P.x, P.y) < 120) P.hurt(K.Dmg.blast('player'), 'blast');
      for (const m of K.Units.militia) if (!m.dead && U.dist(c.x, c.y, m.x, m.y) < 120) m.hurt(K.Dmg.blast('enemy'), 'blast');
      const lines = ch.destroyLines || [];
      // 按已摧毁目标数从台词表里取对应的一句话（最后一句反复用）
      const line = lines[Math.min(lines.length - 1, G.cstats.targetsDestroyed - 1)];
      if (line) K.Story.say(line, 3.2, G.chapterIdx >= 1 ? 'red' : 'ui');
    }
  };
  K.Obj = Obj;
})();
