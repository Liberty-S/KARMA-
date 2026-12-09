/*
 * K.Fig —— 俯视角人形绘制模块。
 * 玩家 / 民兵 / 回响 / 怨灵四种人形共用一套画法，只换配色（styles）。
 * 支持命中闪白、后坐力、缩放、透明度、头顶标记。
 */
// 俯视角人形绘制（玩家、民兵、回响共用，颜色不同）。
// 幻觉等级高时民兵会被画成“玩家的样子”，表现身份反转。
(function () {
  const TAU = Math.PI * 2; // 一整圈（2π），画圆 / 椭圆用
  const Fig = {
    // 四种人形的配色：body 身体、head 头、line 描边、gun 枪
    styles: {
      player: { body: '#a8a9a4', head: '#6d6f6f', line: '#141415', gun: '#1b1b1c' },
      militia: { body: '#56585a', head: '#3a3b3d', line: '#0e0e0f', gun: '#161617' },
      echo: { body: '#c9cac5', head: '#9fa09c', line: '#8d2226', gun: '#5a1a1c' },
      spirit: { body: '#8d98a2', head: '#6c7882', line: '#27323c', gun: '#2a3036' }
    },
    // 绘制一个人形：先画影子，再按角度旋转，依次画枪、身体、头
    draw(ctx, x, y, ang, style, o) {
      o = o || {}; // 参数 o 可选，缺省当空对象
      const st = this.styles[style] || this.styles.player; // 未匹配到的配色回退为玩家配色
      ctx.save(); // 保存画布状态，绘制完恢复
      ctx.translate(x, y); // 把原点移到人形中心
      ctx.globalAlpha *= (o.alpha == null ? 1 : o.alpha); // 应用透明度，默认不透明
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; // 半透明地面阴影
      ctx.beginPath(); ctx.ellipse(2, 3, 11, 9, 0, 0, TAU); ctx.fill();
      ctx.rotate(ang); // 转向面向角度
      if (o.scale) ctx.scale(o.scale, o.scale); // 可选缩放
      ctx.fillStyle = o.hit > 0 ? '#e8e6de' : st.gun; // 命中闪白时枪也变白
      ctx.fillRect(4 - (o.recoil || 0), 3, 17, 3.2); // 枪管，后坐力让它后缩
      ctx.fillStyle = o.hit > 0 ? '#f0eee8' : st.body; // 命中闪白时身体变白
      ctx.strokeStyle = st.line; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(0, 0, 7, 11, 0, 0, TAU); ctx.fill(); ctx.stroke(); // 身体（椭圆）
      ctx.fillStyle = o.hit > 0 ? '#f0eee8' : st.head;
      ctx.beginPath(); ctx.arc(1, 0, 6, 0, TAU); ctx.fill(); ctx.stroke(); // 头（圆）
      if (o.mark) { ctx.fillStyle = o.mark; ctx.fillRect(-4, -1.2, 5, 2.4); } // 头顶可选标记条
      ctx.restore(); // 恢复画布状态
    }
  };
  K.Fig = Fig; // 挂载到全局命名空间 K
})();
