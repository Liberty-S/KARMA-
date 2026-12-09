/* =====================================================================
 * camera.js —— 摄像机
 * 进攻阶段俯瞰全图(zoom=1)，防守阶段拉近跟随玩家(defZoom=1.45)；
 * 负责平滑缩放/移动、震屏、世界↔屏幕坐标换算，并把变换应用到画布。
 * ===================================================================== */
// 摄像机：进攻阶段俯瞰全图，防守阶段拉近并跟随玩家（视角转换）。
(function () {
  const C = K.CFG, U = K.U;
  const Cam = {
    x: C.W / 2, y: C.H / 2, zoom: 1, shake: 0, ox: 0, oy: 0,

    // 目标缩放：防守阶段拉近(1.45)，标题/过场/进攻阶段回到全景(1)
    targetZoom() { return (K.Game.phase === 'defense' && K.Game.state !== 'title' && K.Game.state !== 'intro') ? C.CAM.defZoom : 1; },
    // 计算相机想对准的位置：进攻阶段固定地图中心；拉近后跟随玩家
    desired(z) {
      const hw = C.W / 2 / z, hh = C.H / 2 / z;
      let tx = C.W / 2, ty = C.H / 2;
      // 拉近时：对准玩家，并朝鼠标方向偏移一点（鼠标可微调视野）
      if (z > 1.001) {
        const P = K.Player, m = K.Input.mouse;
        tx = P.x + (m.x - C.W / 2) / z * 0.3;
        ty = P.y + (m.y - C.H / 2) / z * 0.3;
      }
      return { x: U.clamp(tx, hw, C.W - hw), y: U.clamp(ty, hh, C.H - hh) };
    },
    // 立即跳转到目标位置/缩放（阶段切换瞬间用，不做平滑过渡）
    snap() {
      this.zoom = this.targetZoom();
      const d = this.desired(this.zoom);
      this.x = d.x; this.y = d.y;
    },
    // 每帧更新：平滑逼近缩放与位置，衰减震屏并生成随机抖动偏移
    update(dt) {
      // 缩放缓慢逼近目标（lerp 插值）
      this.zoom = U.lerp(this.zoom, this.targetZoom(), Math.min(1, dt * 3));
      const d = this.desired(this.zoom);
      const k = Math.min(1, dt * 7);
      this.x = U.lerp(this.x, d.x, k);
      this.y = U.lerp(this.y, d.y, k);
      // 震屏幅度随时间衰减到 0
      this.shake = Math.max(0, this.shake - dt * 14);
      // 震屏期间给相机加随机偏移，制造抖动感
      this.ox = this.shake > 0 ? U.rand(-1, 1) * this.shake : 0;
      this.oy = this.shake > 0 ? U.rand(-1, 1) * this.shake : 0;
    },
    // 触发震屏：把震动幅度提到 a（上限 14）
    kick(a) { this.shake = Math.min(14, Math.max(this.shake, a)); },
    // 把相机的位移/缩放/震动偏移应用到画布变换（画世界前调用）
    apply(ctx) {
      ctx.translate(C.W / 2 + this.ox, C.H / 2 + this.oy);
      ctx.scale(this.zoom, this.zoom);
      ctx.translate(-this.x, -this.y);
    },
    // 屏幕坐标 → 世界坐标（把鼠标位置映射回地图）
    toWorld(sx, sy) {
      return { x: this.x + (sx - C.W / 2) / this.zoom, y: this.y + (sy - C.H / 2) / this.zoom };
    },
    // 世界坐标 → 屏幕坐标
    toScreen(wx, wy) {
      return { x: (wx - this.x) * this.zoom + C.W / 2, y: (wy - this.y) * this.zoom + C.H / 2 };
    }
  };
  K.Cam = Cam;
})();
