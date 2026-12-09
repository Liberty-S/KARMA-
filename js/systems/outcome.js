// 胜负统一判定。所有胜利 / 失败都必须经过 resolve()：
//   - 只允许触发一次（decided 为真后，后续任何触发直接忽略），胜利与失败互斥；
//   - 触发后游戏状态切到 'result'，主循环不再运行移动、射击、计时、AI 等战斗逻辑；
//   - 具体结局由 K.Endings 按 kind + 条件挑选，这里不写死任何结局。
//
// 触发入口（其他系统只调用这些，不要直接改 G.state）：
//   Outcome.playerDied(src)        玩家生命归零（src 在 RULES.karmaSources 内 → 因果报应）
//   Outcome.barracksDestroyed(side) 敌方军营被毁 → 胜利；我方军营被毁 → 失败
//   Outcome.onTimerEnd()           阶段倒计时结束：限时任务未完成 → 超时失败；否则进入下一阶段
//   Outcome.campaignComplete()     走完全部章节与轮数 → 最终胜利
(function () {
  const C = K.CFG;

  const Outcome = {
    decided: false, // 是否已判定胜负：一旦为真，后续触发一律忽略

    reset() { this.decided = false; }, // 新游戏 / 重试时恢复未判定状态

    // 供结局匹配用的上下文。新增结局需要的新条件，往这里加字段即可。
    context(kind, info) {
      const G = K.Game, W = K.World;
      return Object.assign({
        // 基础字段：结局类型、触发方式、失败原因、死亡来源（默认为空，由 info 覆盖）
        kind, trigger: null, reason: null, src: null,
        stats: G.stats, retries: G.retries, chapter: G.chapterIdx, round: G.roundIdx, noEnemyDamage: G.noEnemyDamage, phase: G.phase,
        // 遵令：此前每个回合都圆满完成，且没有靠“轮回”重来过
        // 此前回合是否全部圆满完成
        previousRoundsPerfect: G.roundLog.every((r) => r.perfect),

        // 当前回合是否没有使用轮回
        currentRoundClean: !G.roundFlawed,

        // 是否处于轮回章节
        isRebirthChapter: G.chapterIdx === 2,

        // 是否摧毁敌方全部设施（这里暂时沿用原有设施判定）
        allBuildingsDestroyed: W.buildings.every((b) => b.destroyed),

        enemiesLeft: K.Units.alive(),
        repented: G.stats.dismantled > 0 || !!G.chapter().final,
        // 最终章节累计拆除数
        finalChapterDismantled:
          G.stats.dismantled - G.finalChapterDismantledStart,

        // 最终章节拆除标准
        finalDismantleNeed: K.Obj.finalNeed(),
        titles: K.Titles.list().map((t) => t.id) // 已获称号 id 列表
      }, info || {});
    },

    resolve(kind, info) {
      if (this.decided) return false; // 已判定过：直接忽略，保证只触发一次
      const G = K.Game;
      this.decided = true; // 先锁死，防止同帧内重复触发
      const ctx = this.context(kind, info); // 构造结局匹配上下文
      const ending = K.Endings.pick(kind, ctx); // 按类型 + 条件挑选结局
      const first = ending ? K.Endings.unlock(ending.id) : false; // 是否首次解锁该结局
      G.result = { kind, ending, ctx, firstTime: first, phase: G.phase };
      G.trans = null; G.state = 'result'; G.stateT = 0; // 切到结算状态，冻结战斗逻辑
      K.Player.interact = null;
      K.Story.reset();
      K.Cam.kick(kind === 'win' ? 4 : 10); // 镜头震动：胜利轻、失败重
      if (kind === 'win') { K.Audio.transition(false); K.FX.doFlash(0.5, '255,255,255'); } // 胜利：白闪
      else { K.Audio.death(); K.FX.doFlash(kind === 'karma' ? 0.7 : 0.5, '170,30,34'); } // 失败 / 因果报应：红闪
      return true;
    },

    playerDied(src) {
      const G = K.Game;

      // 最后一章的防守阶段：被击败优先进入隐藏结局
      if (
        G.chapter().final &&
        G.isLastRound() &&
        G.phase === 'defense'
      ) {
        return this.resolve('fail', {
          src,
          reason: 'finalDefenseDeath'
        });
      }

      // 其他章节保持原有死亡判定
      const karma = C.RULES.karmaSources.indexOf(src) >= 0;
      return this.resolve(karma ? 'karma' : 'fail', { src, reason: karma ? 'karma' : 'killed' });
    },
    barracksDestroyed(side) {
      if (side === 'enemy') return this.resolve('win', { trigger: 'barracks' }); // 敌方军营被毁 → 胜利
      return this.resolve('fail', { reason: 'barracks' }); // 我方军营被毁 → 失败
    },
    campaignComplete() { return this.resolve('win', { trigger: 'campaign' }); }, // 走完全部章节 → 最终胜利

    // 阶段倒计时归零：限时任务未完成判超时失败，其余正常进入下一阶段
    onTimerEnd() {
      const G = K.Game;
      if (this.decided) return; // 已判定则不再处理
      const ch = G.chapter();
      if (G.phase === 'attack') K.Obj.flushFuses(); // 已点燃的炸药在时限到达时一并引爆，计入完成
      // 限时进攻任务且目标未完成 → 超时失败；否则由 G.endPhase 正常进入下一阶段
      if (G.phase === 'attack' && C.RULES.timedMission && ch.timed !== false && !K.Obj.complete()) {
        this.resolve('fail', { reason: 'timeout' });
        return;
      }
      G.endPhase();
    }
  };
  K.Outcome = Outcome;
})();
