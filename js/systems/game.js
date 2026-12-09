// 游戏状态机：title → intro → play(进攻/防守) ⇄ transition → result（胜利 / 失败 / 因果报应）。
// 阶段切换、回合推进在 phases.js，重试存档在 snapshot.js，胜负一律由 K.Outcome 统一裁决。
(function () {
  const C = K.CFG;

  const G = {
    state: 'title', // title | guide | titleSettings | intro | play | transition | paused | result
    phase: 'attack',     // attack | defense
    chapterIdx: 0, roundIdx: 0, // 当前章节 / 回合下标
    timer: C.ATTACK_TIME, stateT: 0, points: 0, retries: 0, // 阶段倒计时、状态停留时长、可用点数、重试次数
    noEnemyDamage: true, // 是否从未伤害过敌人
    stats: null, cstats: null, trans: null, result: null, snaps: {}, retryPhase: 'attack', // 整局 / 本回合统计、过渡、结局、存档、重试阶段
    roundLog: [], roundFlawed: false, roundObjDone: false, newTitles: [], // 回合日志、是否动用轮回、目标是否完成、本局新获称号
    prevState: 'play', lastBeep: -1, _cur: null, // 暂停前状态、上次倒计时提示秒、当前回合配置缓存

    chapter() { return K.CHAPTERS[this.chapterIdx]; }, // 当前章节配置
    // 某章节的总回合数（缺省取当前章节）；没写 rounds 就按 1 回合
    roundCount(ci) { const ch = K.CHAPTERS[ci == null ? this.chapterIdx : ci]; return ch.rounds ? ch.rounds.length : 1; },
    // 当前回合的有效配置 = 章节配置 + 本回合覆盖项（目标、敌兵数量、台词等）
    cur() {
      const key = this.chapterIdx * 10 + this.roundIdx; // 用 章节*10+回合 做缓存键
      if (!this._cur || this._cur.key !== key) { // 缓存失效才重建
        const ch = this.chapter();
        this._cur = { key, cfg: Object.assign({}, ch, ch.rounds ? ch.rounds[this.roundIdx] : null) };
      }
      return this._cur.cfg;
    },
    hasNextRound() { return this.roundIdx < this.roundCount() - 1; }, // 本章是否还有下一回合
    isLastChapter() { return this.chapterIdx >= K.CHAPTERS.length - 1; }, // 是否最后一章
    isLastRound() { return this.isLastChapter() && !this.hasNextRound(); }, // 是否全游戏的最后一回合
    newStats() { // 一份全零的统计对象（整局与当前回合各用一份）
      return {
        deployed: 0, structsLost: 0, kills: 0, playerKills: 0, echoKills: 0, spiritKills: 0, deaths: 0, shots: 0,
        minesBlown: 0, targetsDestroyed: 0, dismantled: 0, pointsEarned: 0
      };
    },
    phaseTotal() { return this.phase === 'attack' ? this.attackTime() : C.DEFENSE_TIME; }, // 当前阶段的时长上限

    update(dt) {
      const I = K.Input;
      if (I.hit('KeyM')) K.Audio.toggleMute(); // 全局静音切换
      this.stateT += dt; // 当前状态已停留时长

      switch (this.state) {

        case 'title':
          if (I.mouse.leftPressed) {
            const mx = I.mouse.x;
            const my = I.mouse.y;

            // 点击左上角【指引】
            if (mx >= 532 && mx <= 632 && my >= 600 && my <= 638) {
              this.state = 'guide';
              this.stateT = 0;
              K.Audio.init();
              K.Audio.ui();
              break;
            }

            // 点击左上角【设置】
            if (mx >= 648 && mx <= 748 && my >= 600 && my <= 638) {
              this.state = 'titleSettings';
              this.stateT = 0;
              K.Audio.init();
              K.Audio.ui();
              break;
            }
          }

          // 其他位置点击、空格或回车仍然开始游戏
          if (I.anyStart()) {
            K.Audio.init();
            K.Audio.ui();
            this.startRun();
          }
          break;



        case 'guide':
          // 按 Esc 或点击返回按钮回到主菜单
          if (
            I.hit('Escape') ||
            (
              I.mouse.leftPressed &&
              I.mouse.x >= 28 && I.mouse.x <= 128 &&
              I.mouse.y >= 28 && I.mouse.y <= 66
            )
          ) {
            this.state = 'title';
            this.stateT = 0;
            K.Audio.ui();
          }
          break;

        case 'titleSettings':
          // 按 Esc 或点击返回按钮回到主菜单
          if (I.hit('Escape')) {
            this.state = 'title';
            this.stateT = 0;
            K.Audio.ui();
            break;
          }

          if (I.mouse.leftPressed) {
            const mx = I.mouse.x;
            const my = I.mouse.y;

            // 左上角返回按钮
            if (mx >= 28 && mx <= 128 && my >= 28 && my <= 66) {
              this.state = 'title';
              this.stateT = 0;
              K.Audio.ui();
              break;
            }

            // 点击音效区域切换静音
            if (
              mx >= 470 && mx <= 810 &&
              my >= 310 && my <= 380
            ) {
              K.Audio.toggleMute();
              if (!K.Audio.muted) K.Audio.ui();
            }
          }
          break;



        case 'intro':
          // 引言卡显示满最短时间后才允许跳过
          if (this.stateT > C.INTRO_MIN_TIME && I.anyStart()) { K.Audio.init(); K.Audio.ui(); this.beginAttack(); }
          break;
        case 'play':
          if (I.hit('Escape') || I.hit('KeyP')) { this.prevState = 'play'; this.state = 'paused'; K.Audio.ui(); break; } // Esc / P 暂停
          this.updatePlay(dt); // 正常跑战斗逻辑
          break;
        case 'paused':
          if (I.hit('Escape') || I.hit('KeyP') || I.mouse.leftPressed) { this.state = this.prevState; K.Audio.ui(); } // 恢复游戏
          if (I.hit('KeyQ')) this.toTitle(); // 暂停中可回标题
          break;
        case 'transition':
          this.updateTransition(dt); // 阶段过渡动画
          break;
        case 'result':
          this.updateResult(); // 结算界面输入
          break;
      }

      const frozen = this.state === 'paused';
      if (!frozen) {
        K.FX.update(dt);
        K.Story.update(dt);
        K.Hall.update(dt);
      }
      K.Cam.update(dt);
      K.Audio.update(dt, K.Hall.level(), this.state === 'play' || this.state === 'transition');
    },

    // 结算界面输入：失败类可重来；胜利类只能返回标题
    updateResult() {
      const I = K.Input, R = this.result;
      if (this.stateT < 1.2 || !R) return; // 结算界面先停 1.2 秒，防止误触
      const retry = K.Endings.kinds[R.kind].retry; // 该结局是否允许重来
      if (retry && (I.hit('KeyR') || I.hit('Enter') || I.hit('Space') || I.mouse.leftPressed)) { K.Audio.ui(); this.retry(); }
      else if (I.hit('Escape') || I.hit('KeyQ') || (!retry && I.anyStart())) this.toTitle(); // 不能重来的结局直接回标题
    },

    // 战斗逻辑按固定顺序更新；任何一步触发胜负（state 离开 play）立即停止本帧后续逻辑，包括计时
    updatePlay(dt) {
      const I = K.Input;
      const systems = [K.Player, K.Units, K.Structs, K.Barracks, K.Echoes, K.Spirits, K.Obj, K.Bullets];
      for (const s of systems) {
        s.update(dt);
        if (this.state !== 'play') return; // 某一步触发了胜负，立即停掉本帧后续逻辑
      }
      if (this.phase === 'attack') K.Recorder.sample(dt); // 进攻阶段才录制“过去”的回响
      // 第四章防守阶段：靠近我方军营按 Q 触发隐藏结局
      if (
        this.chapterIdx === 3 &&
        this.phase === 'defense' &&
        K.Barracks.canPlayerInteractWithMine() &&
        I.hit('KeyQ')
      ) {
        K.Outcome.resolve('win', {
          reason: 'finalChoice'
        });
        return;
      }
      this.timer -= dt; // 阶段倒计时
      const sec = Math.ceil(this.timer);
      if (this.timer <= 10 && this.timer > 0 && sec !== this.lastBeep) { this.lastBeep = sec; K.Audio.beep(); } // 最后 10 秒逐秒提示
      // 最后 5 秒，根据实际剩余时间控制音乐音量
      if (this.timer <= 5) {
        K.Audio.fadeMusicByRemainingTime(
          Math.max(0, this.timer),
          5
        );
      }
      if (this.timer <= 0) {
        this.timer = 0;
        // 倒计时结束，停止背景音乐
        K.Audio.stopMusic();

        K.Outcome.onTimerEnd(); // 限时任务超时 → 失败；否则正常进入下一阶段
      }
    }
  };
  K.Game = G;
})();
