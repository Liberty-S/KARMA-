/*
 * 全局配置中心。创建 window.K 命名空间，集中存放所有可调参数：
 * 画布尺寸、攻防时长、玩家/民兵/回响/怨灵属性、DAMAGE 伤害表、POINTS 放置点数、
 * STRUCT 设施、RULES 规则、TITLES 称号，以及 K.CHAPTERS 四章节数据和 K.WHISPERS 低语台词。
 * 想新增章节、设施、称号或结局时，优先改这个文件。
 */
// 全局命名空间与所有可调参数。扩展新章节/设施时优先改这里。
window.K = window.K || {};


K.CFG = {
  W: 1280,
  H: 720,
  ATTACK_TIME: 50,
  DEFENSE_TIME: 45,
  FINAL_ATTACK_TIME: 60,
  TRANSITION_TIME: 2.8,
  INTRO_MIN_TIME: 1.2,
  ATTACK_SPAWN: { x: 70, y: 360 },
  DEFENSE_SPAWN: { x: 1015, y: 350 },
  VILLAGE_X: 780,
  DEPLOY_RANGE: 170,
  POINTS_PER_CHAPTER: 6,   // 每个进攻阶段开始时的基础部署点（移动还会额外获得，见 POINTS）
  PLAYER: { hp: 100, speed: 175, r: 11, fireCD: 0.16, bulletSpeed: 640, range: 340, regenDelay: 4, regen: 3, invuln: 2 },
  // infraEvery：敌兵每开 N 枪，就有 1 枪打向玩家的基建（设施 / 军营）
  // 血量按新伤害量级折算（玩家 hp 100 为参照）：玩家枪 50 → 民兵 2 枪；防守阶段玩家枪 30 → 回响 3 枪
  // dmgScale：回响是过去的自己，只按敌人普通枪伤害的这个比例伤人（设 1 即与敌兵相同）
  MILITIA: { hp: 75, speed: 70, r: 10, fireCD: 0.95, range: 330, spread: 0.12, sight: 360, hear: 450, infraEvery: 3 },

  ECHO: { hp:500, r: 11, fireCD: 0.55, range: 300, spread: 0.1, timeScale: 1.8, huntSpeed: 105, max: 8, firstDelay: 3, dmgScale: 0.2 },
  // 怨灵：防守阶段由进攻阶段被击倒的敌人化成。移速直接取 PLAYER.speed（与玩家一致），
  // 射击间隔 = MILITIA.fireCD × fireCDScale（比普通士兵慢）。keep：与玩家保持的距离。
  // sources：哪些击杀会让敌人化成怨灵；minSpawnDist：怨灵出现位置距防守出生点的最小距离
  SPIRIT: {
    hp: 60, r: 11, range: 280, spread: 0.16, fireCDScale: 1.6, max: 6, total: 12, firstDelay: 2.5, stagger: 1.1, keep: 150,blockedMoveSpeed:15 , // 攻击被障碍物阻挡时的移动速度
    //  minSpawnDist: 190,
    sources: ['player', 'turret', 'mine', 'minion', 'blast']
  },
  BULLET_SPEED_AI: 420,
  WAVE_CAP: 12,            // 同时在场的敌兵上限

  // ===== 伤害（四项独立参数 + 机枪 / 地雷）=====
  // attack = 我方回合（进攻阶段）；defense = 敌人回合（防守阶段）
  DAMAGE: {
    attack:  { playerGun: 50, enemyGun: 30 },  // 我方回合：玩家枪→敌人 50；敌人枪→玩家 30
    defense: { playerGun: 30, enemyGun: 50 },  // 敌人回合：玩家枪→敌人 30；敌人枪→玩家 50
    turret: 75,                                 // 机枪塔每发，始终 75
    mine: { max: 90, min: 80 },                 // 地雷：爆心 90，爆炸半径边缘 80，始终
    blast: { player: 35, enemy: 90 },           // 炸药爆破：对玩家 / 对敌人（敌人血量上调后同步上调，保持“一炸即死”）
    vsStructure: 0.25,                          // 子弹打设施的折算系数（敌人枪 30×0.25 = 7.5）
    vsBarracks: 0.4                             // 子弹打军营的折算系数（玩家枪 50×0.4 = 20，敌人枪 30×0.4 = 12）
  },
  ENDING_SLOTS: 8,                              // 结局图鉴的总格数（未开放的格子显示为预留）

  // ===== 放置点数（我方回合，按移动距离获得）=====
  // 一“步” = 玩家累计实际移动 stepPx 像素（以碰撞后的真实位移计：静止、顶墙、射击、等待、重生传送都不产生位移）。
  // 每满 stepsPerAward 步，按“当前所处区域”结算一次点数；步数累计，不因跨区域而清零。
  // 区域按玩家到敌方军营的距离划分，由近到远依次判定（最后一档 maxDist 必须为 Infinity）。
  // cap：未使用点数的上限。
  POINTS: {
    stepPx: 160, stepsPerAward: 5, cap: 30,
    zones: [
      { id: 'front', name: '前线', maxDist: 360,      pts: 3 },
      { id: 'mid',   name: '推进区', maxDist: 720,    pts: 2 },
      { id: 'rear',  name: '后方', maxDist: Infinity, pts: 1 }
    ]
  },

  // ===== 军营 =====
  BARRACKS: {
    enemy:  { x: 1205, y: 335, r: 34, hp: 2000 },
    player: { x: 85,   y: 236, r: 32, hp: 1200 },
    regenDelay: 8, regen: 3,         // 我方军营：受击后 regenDelay 秒内未再受击则每秒修复 regen 点
    repairEachRound: true            // 我方军营每个进攻阶段开始时修复满；敌方军营的损伤跨回合保留
  },

  // ===== 敌方突袭队：从敌军营出发，沿 path 进军我方军营 =====
  RAID: {
    firstDelay: 8, interval: 16, size: 2, sizeLate: 3, lateFromChapter: 1, speedMul: 1.25, spawn: { x: 1150, y: 372 },
    // 路线已避开 world.js 中的障碍物：村口 → 南侧绕行 → 西侧缺口(x≈314) → 我方军营
    path: [[1100, 372], [790, 410], [700, 440], [540, 455], [420, 455], [400, 380], [314, 365], [220, 345], [150, 280]]
  },

  // ===== 胜负规则 =====
  // timedMission：进攻阶段为限时任务，倒计时结束仍未完成目标 → 失败（章节可用 timed:false 豁免）。
  // karmaSources：玩家死于这些来源 → 触发特殊失败“因果报应”（自己的设施 / 回响 / 怨灵 / 炸药）。
  RULES: {
    timedMission: true,
    graceAfterComplete: 10,   // 目标全部完成后，倒计时最多还剩这么多秒（沿用原有“提前撤离”机制）
    karmaSources: ['turret', 'mine', 'minion', 'echo', 'spirit', 'blast']
  },

  // ===== 称号 =====
  // chapter：该章节（0 起算）的所有回合都“圆满完成”（目标全部完成且未超时）时授予
  TITLES: {
    victor: { name: '常胜将军', desc: '服从阶段三个回合全部圆满完成', chapter: 0 }
  },
  // 小兵：持有 title 称号时，可在 chapters 列出的章节（0 起算，1 = 罪行）放置
  MINION: { title: 'victor', chapters: [1] },
  TARGET: { reach: 62, plantTime: 2.0, dismantleTime: 0.9 },
  SAFE_ZONE: 140,
  CAM: { attZoom: 1.0, defZoom: 1.45, vision: 290 },
  // 可放置设施：机枪塔/地雷/路障为通用设施，小兵需要称号解锁。
  STRUCT: {
    turret:    { name: '机枪塔', key: '1', cost: 3, hp: 60, r: 14, range: 270, fireCD: 0.34, bulletSpeed: 480, acquire: 0.45, turn: 4.5, solid: true },
    mine:      { name: '地雷',   key: '2', cost: 1, hp: 1,  r: 7,  trigger: 26, blast: 75, fuse: 0.35, arm: 1.0 },
    barricade: { name: '路障',   key: '3', cost: 1, hp: 90, r: 17, solid: true },
    // 小兵：需要称号才能放置，每个 1 点。用普通枪，伤害 = 当前阶段对应普通枪伤害 × dmgScale
    minion:    { name: '小兵',   key: '4', cost: 1, hp: 40, r: 10, range: 260, fireCD: 0.85, bulletSpeed: 460, acquire: 0.3, turn: 6, solid: false, dmgScale: 0.5 }
  },
  STRUCT_ORDER: ['turret', 'mine', 'barricade', 'minion'],
  COLORS: {
    ui: '#d8d8d2',
    dim: '#7a7c7e',
    red: '#a3262a',
    redBright: '#c4393c'
  }
};

// 叙事章节：服从 → 罪行 → 轮回 → 偿还
K.CHAPTERS = [
  {
    name: '服从', en: 'I · OBEY', halluc: 0.0,
    intro: ['命令很简单：摧毁标记目标，部署防线。', '一共三个回合。你没有问为什么。'],
    targetLabel: '军事目标', echoes: 'last',
    // 三个回合，每回合各有自己的目标建筑；每回合都圆满完成才能获得「常胜将军」
    rounds: [
      { targets: [0], deployOrder: 2, militia: 5, waveInterval: 15,
        attackLine: '第一回合。上级命令：摧毁标记的军事目标，部署至少 2 个设施。',
        destroyLines: ['目标已清除。'], defenseIntro: '现在，轮到你站在那里。' },
      { targets: [3], deployOrder: 2, militia: 6, waveInterval: 14,
        attackLine: '第二回合。同样的命令。',
        destroyLines: ['上级很满意。'], defenseIntro: '你又站在了那里。' },
      { targets: [5], deployOrder: 3, militia: 7, waveInterval: 13,
        attackLine: '第三回合。全部完成，你将获得嘉奖。',
        destroyLines: ['你没有看里面。'], defenseIntro: '第三次。你认得每一个角落。' }
    ]
  },
  {
    name: '罪行', en: 'II · CRIME', halluc: 0.3,
    intro: ['又一次出发。同样的命令。', '你开始记得一些细节。'],
    attackLine: '同样的命令。同样的村庄。',
    targets: [1, 6, 4], targetLabel: '补给仓库', deployOrder: 2, militia: 7,
    destroyLines: ['里面没有武器。', '只有粮食。', '墙上挂着一张合照。'],
    waveInterval: 11, echoes: 'last',
    defenseIntro: '你认出了那些脚印。是你的。'
  },
  {
    name: '轮回', en: 'III · CYCLE', halluc: 0.6,
    intro: ['你已经来过这里很多次了。', '每一次，都是同一个人在开枪。'],
    attackLine: '这些房子，你都认得。',
    targets: [2, 7], targetLabel: '民居', deployOrder: 2, militia: 8,
    destroyLines: ['门口有一双小鞋。', '你不记得这是第几次。'],
    waveInterval: 11, echoes: 'all',
    defenseIntro: '所有的你，一起来了。'
  },
  {
    name: '偿还', en: 'IV · ATONE', halluc: 0.85, final: true, timed: false,   // 偿还不是限时任务，超时不判负
    intro: ['这一次，没有命令。', '拆掉你留下的东西。放下枪，走过去。'],
    attackLine: '没有人命令你。走近你的设施，按住 E 拆除。',
    targets: [], militia: 0,
    waveInterval: 14, echoes: 'all', echoHostile: false,
    defenseIntro: '最后一次。承受你留下的一切。'
  }
];

// 幻觉状态下随机飘出的低语台词，用于渲染心理压力氛围。
K.WHISPERS = ['命令就是命令', '他们也有家人', '是你开的枪', '你还记得吗', '别回头',
  '他们在看着你', '你是谁', '我们都一样', '为什么', '那天下着雨'];
