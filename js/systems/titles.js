// 称号：按章节内各回合的表现授予，一局内保留，并解锁对应能力（常胜将军 → 可放置小兵）。
// 称号定义见 K.CFG.TITLES，新增称号只需在配置里加一项。
(function () {
  const C = K.CFG;

  const Titles = {
    owned: {}, // 已获得的称号表：id → true

    // 重置：清空所有已获称号（新游戏 / 返回标题时调用）
    reset() { this.owned = {}; },
    has(id) { return !!this.owned[id]; }, // 是否已拥有某称号
    // 列出已获称号的完整配置（带上 id），供结局匹配 / UI 使用
    list() { return Object.keys(this.owned).map((id) => Object.assign({ id }, C.TITLES[id])); },

    // 章节结束时调用：该章节每个回合都“圆满完成”才授予
    evaluate(chapterIdx) {
      // 取出回合日志中属于该章节的回合，以及该章节应有的总回合数
      const G = K.Game, rounds = G.roundLog.filter((r) => r.ch === chapterIdx), need = G.roundCount(chapterIdx);
      for (const id of Object.keys(C.TITLES)) {
        const d = C.TITLES[id];
        if (d.chapter !== chapterIdx || this.owned[id]) continue; // 跳过不属于本章或已拥有的称号
        if (rounds.length >= need && rounds.every((r) => r.perfect)) this.grant(id); // 回合数齐全且每回合都圆满完成 → 授予
      }
    },

    grant(id) {
      if (this.owned[id]) return; // 已拥有则不再重复授予
      this.owned[id] = true;
      K.Game.newTitles.push(id); // 登记到“本局新获”列表，供结算界面展示
      K.Story.say(`获得称号「${C.TITLES[id].name}」`, 4.5, 'ui'); // 弹出称号提示
      K.FX.doFlash(0.3, '255,240,200'); // 暖色闪光
      K.Audio.ui();
    }
  };
  K.Titles = Titles;
})();
