// 结局注册表：所有结局以数据形式注册，Outcome 只负责“触发哪一类”，由这里按条件挑出具体结局。
// 新增结局：在文件末尾 K.Endings.register({...}) 一条即可，结算界面与图鉴自动出现，无需改其他代码。
//
//   id        唯一标识
//   kind      类别：'win' 普通胜利 / 'fail' 普通失败 / 'karma' 因果报应（见 KINDS，可扩展新类别）
//   priority  同类别内数字大者优先匹配
//   name/tag  结局名 / 副标签（如“伪胜利结局”）
//   match(ctx)  可选。ctx 由 K.Outcome.context() 构造，不写则恒为真
//   lines(ctx)  结算界面正文（字符串数组，或返回数组的函数）
//   foot      结算界面底部一句话
(function () {
  const C = K.CFG, KEY = 'karma.endings.v1';

  // 类别 → 结算界面主题与规则。retry：该类别的结算界面是否提供“再来一次”
  const KINDS = {
    win: { label: '胜利', color: '#d8d8d2', veil: '8,8,9', retry: false },
    fail: { label: '失败', color: '#a9aaa4', veil: '10,10,11', retry: true },
    karma: { label: '因果报应', color: '#c4393c', veil: '20,2,3', retry: true }
  };

  const E = {
    kinds: KINDS, defs: [], unlocked: {},

    // 注册一个结局：按 id 去重后加入列表，并按优先级从高到低排序
    register(def) {
      if (!KINDS[def.kind]) throw new Error('未知结局类别: ' + def.kind);
      this.defs = this.defs.filter((d) => d.id !== def.id);
      this.defs.push(def);
      this.defs.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    },
    // 按 id 取结局定义
    get(id) { return this.defs.find((d) => d.id === id) || null; },
    // 同类别中优先级最高且条件满足的结局；该类别没有任何匹配时退回同类别优先级最低者
    pick(kind, ctx) {
      const same = this.defs.filter((d) => d.kind === kind);
      return same.find((d) => !d.match || d.match(ctx)) || same[same.length - 1] || null;
    },

    // 从 localStorage 读取已解锁结局（数据损坏时当空处理）
    load() {
      try { this.unlocked = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { this.unlocked = {}; }
    },
    // 解锁结局并立即持久化，返回是否是“首次解锁”
    unlock(id) {
      const first = !this.unlocked[id];
      this.unlocked[id] = true;
      try { localStorage.setItem(KEY, JSON.stringify(this.unlocked)); } catch (e) { /* 无存储权限时仅本次有效 */ }
      return first;
    },
    // 已解锁结局的数量（图鉴显示用）
    count() { return this.defs.filter((d) => this.unlocked[d.id]).length; },
    // 图鉴格子：已注册的结局在前，其余为“预留”，总数 = CFG.ENDING_SLOTS（至少容纳全部已注册结局）
    slots() {
      const n = Math.max(C.ENDING_SLOTS, this.defs.length);
      const order = this.defs.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
      return Array.from({ length: n }, (_, i) => order[i] || null);
    },
    // 把 lines 统一成字符串数组：支持写死数组或用 ctx 现算的函数
    resolveLines(def, ctx) {
      const l = typeof def.lines === 'function' ? def.lines(ctx) : def.lines;
      return l || [];
    }
  };
  K.Endings = E;

  // ---------------- 已有结局 ----------------
  const KARMA_TEXT = {
    turret: '你死于自己架设的机枪塔。', mine: '你死于自己埋下的地雷。', minion: '你死于自己放置的小兵。',
    echo: '你死于过去的自己。', spirit: '你死于被你杀死的人。', blast: '你死于自己引爆的炸药。'
  };

  // 1 // 【你是胜利者？】伪胜利：此前回合全部按时完成且从未重试，
  // 当前轮回章节未重试，摧毁敌方全部设施，最终摧毁敌方兵营。
  E.register({
    id: 'victor', kind: 'win', priority: 100, order: 1, name: '你是胜利者？', tag: '伪胜利结局',
    match: (c) =>
      c.trigger === 'barracks' &&
      c.isRebirthChapter &&
      c.previousRoundsPerfect &&
      c.currentRoundClean &&
      c.allBuildingsDestroyed,
    lines: (c) => [
      '敌人的营地陷落了。',
      '每一道命令，你都执行了。',
      '每一座建筑，每一个人，都不再动了。',
      `你部署了 ${c.stats.deployed} 件设施，击倒了 ${c.stats.kills} 个人。没有人让你停下。`
    ],
    foot: '你没有问过为什么。'
  });
  // 普通胜利（摧毁敌方军营，但没有满足伪胜利条件）
  E.register({
    id: 'conquest', kind: 'win', priority: 10, order: 2, name: '战争结束', tag: '普通胜利',
    lines: (c) => [
      '敌方军营被摧毁了。',
      `你击倒了 ${c.stats.kills} 个人，摧毁了 ${c.stats.targetsDestroyed} 处目标。`,
      '可是村子里，还有你没有看过的东西。'
    ],
    foot: '战争暂时结束了。'
  });
  // 完成全部轮数后的最终胜利（偿还）
  E.register({
    id: 'atone', kind: 'win', priority: 50, order: 3, name: '偿还？', tag: '普通胜利',
    match: (c) => c.trigger === 'campaign',
    lines: (c) => [
      '战争结束了。',
      '你没有赢。你只是走完了自己的路。',
      `你部署了 ${c.stats.deployed} 件设施，击倒了 ${c.stats.kills} 名民兵。`,
      `你被自己的造物击倒 ${c.stats.deaths} 次，在轮回中重来了 ${c.retries} 次。`,
      `最后，你亲手拆除了 ${c.stats.dismantled} 件。`
    ],
    foot: '每一颗子弹，都会找到回来的路。'
  });
  // 2 【这是战争，孩子】普通失败：被敌人杀死（超时、我方军营被毁同属普通失败）
  E.register({
    id: 'war', kind: 'fail', priority: 10, order: 4, name: '这是战争，孩子', tag: '普通失败',
    lines: (c) => [
      c.reason === 'timeout' ? '时间到了。命令没有完成。'
        : c.reason === 'barracks' ? '我方军营陷落了。'
          : '你倒在了敌人的枪下。',
      `本局部署 ${c.stats.deployed}　击杀 ${c.stats.kills}　轮回 ${c.retries}`
    ],
    foot: '战争不会记得你是谁。'
  });

  // 3 【因果报应】特殊失败：被自己的武器、设施、回响或怨灵杀死
  E.register({
    id: 'karma', kind: 'karma', priority: 10, order: 5, name: '因果报应', tag: '特殊失败',
    lines: (c) => [
      KARMA_TEXT[c.src] || '你死于自己留下的一切。',
      `本局部署 ${c.stats.deployed}　击杀 ${c.stats.kills}　轮回 ${c.retries}`
    ],
    foot: '你布下的东西，没有分辨你是谁。'
  });

// 隐藏结局：阴霾未散
E.register({
  id: 'shadow',
  kind: 'fail',
  priority: 1000,//优先级
  order: 6,
  name: '·············',
  tag: '隐藏结局',

  match: (c) =>
    c.chapter === 3 &&
    c.phase === 'defense' &&
    (
      c.reason === 'finalChoice' ||
      c.reason === 'finalDefenseDeath'
    ),

  lines: () => [
    '战争结束了。',
    '可你仍然没有走出那片阴影。',
    '这场战争，到底结束了什么？'
  ],

  foot: '有些战争，会在停火之后继续。'
});

  // 【放下枪，走出森林】全程不伤害敌人
E.register({
  id: 'peace',
  kind: 'win',
  priority: 110,
  order: 6,
  name: '放下枪，走出森林',
  tag: '隐藏结局',

  match: (c) =>
    c.trigger === 'campaign' &&
    c.noEnemyDamage,

  lines: [
    '你没有再扣动扳机。',
    '这一次，没有人倒下。',
    '你放下枪，独自走出了森林。'
  ],

  foot: '有些胜利，是不再伤害任何人。'
});


// 【阿道夫助手】隐藏结局
E.register({
  id: 'adolf_assistant',
  kind: 'win',

  // 必须高于 peace 的 110，避免优先级冲突
  priority: 120,

  order: 7,
  name: '阿道夫助手',
  tag: '隐藏结局',

  match: (c) =>
    c.trigger === 'campaign' &&
    c.stats.kills >= 50 &&
    c.finalChapterDismantled < c.finalDismantleNeed,

  lines: (c) => [
    '你完成了战争，却逃避了自己的恶行',
    `你夺走了 ${c.stats.kills} 条生命。`,
    `最终章节，你只拆除了 ${c.finalChapterDismantled} 件设施。`,
    `而你本应拆除至少 ${c.finalDismantleNeed} 件。`,
    '你是战争的帮凶。',
    '或许，你才是最合格的助手。'
  ],

  foot: '你知道自己做过什么。'
});


  E.load();
})();
