// 伤害统一入口：所有武器伤害都从 K.CFG.DAMAGE 取值，调整数值只改配置，不改战斗代码。
// 四项独立的普通枪伤害按“当前回合”区分：
//   我方回合(attack)：玩家枪→敌人 playerGun；敌人枪→玩家 enemyGun
//   敌人回合(defense)：玩家枪→敌人 playerGun；敌人枪→玩家 enemyGun
// 机枪塔、地雷伤害与回合无关，始终是固定值 / 固定区间。
(function () {
  const C = K.CFG, U = K.U;

  const D = {
    // 返回“当前回合”对应的普通枪伤害表（防守回合取 defense，否则取 attack）。
    tbl() { return C.DAMAGE[K.Game.phase === 'defense' ? 'defense' : 'attack']; },
    // 玩家枪当前阶段的普通伤害。
    playerGun() { return this.tbl().playerGun; },
    // 敌人枪当前阶段的普通伤害。
    enemyGun() { return this.tbl().enemyGun; },
    // 机枪塔每发固定伤害。
    turret() { return C.DAMAGE.turret; },
    // 玩家放置的小兵：我方回合是玩家一方的普通枪，敌人回合它们站到对面按敌人普通枪算；再乘 dmgScale
    minion() { return (K.Game.phase === 'defense' ? this.enemyGun() : this.playerGun()) * C.STRUCT.minion.dmgScale; },
    // 地雷：爆心 max，爆炸半径边缘 min，始终落在 [min, max]
    mine(dist, radius) {
      const m = C.DAMAGE.mine;
      return m.max - (m.max - m.min) * U.clamp(dist / radius, 0, 1);
    },
    // 回响是过去的自己：只按敌人普通枪伤害的 ECHO.dmgScale 比例伤人
    echo() { return this.enemyGun() * C.ECHO.dmgScale; },
    // 怨灵是敌人，用敌人普通枪伤害
    spirit() { return this.enemyGun(); },
    // 炸药爆破伤害：who 为 'player' 或 'enemy'。
    blast(who) { return C.DAMAGE.blast[who]; },
    // 子弹打设施的折算伤害。
    vsStructure(dmg) { return dmg * C.DAMAGE.vsStructure; },
    // 子弹打军营的折算伤害。
    vsBarracks(dmg) { return dmg * C.DAMAGE.vsBarracks; }
  };
  K.Dmg = D;
})();
