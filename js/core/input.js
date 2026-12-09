/*
 * K.Input 键盘鼠标监听。
 * keys 记录“持续按住”状态，pressed 只记录“本帧刚按下”（供边沿触发），
 * 鼠标坐标按画布实际尺寸缩放换算；endFrame 每帧清空刚按下状态，窗口失焦时清空所有按键。
 */
// 键鼠输入，按帧记录“刚按下”事件
(function () {
  const I = {
    keys: {},
    pressed: {},
    mouse: { x: 640, y: 360, left: false, right: false, leftPressed: false, rightPressed: false },

    // 绑定键盘、鼠标事件：监听按键按下/抬起、失焦清空、鼠标移动与点击。
    init(canvas) {
      // 键盘按下：键之前没按住才记为“刚按下”，再标记为按住；屏蔽这些键的默认滚动/切焦点行为。
      window.addEventListener('keydown', (e) => {
        if (!this.keys[e.code]) this.pressed[e.code] = true;
        this.keys[e.code] = true;
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      });
      // 键盘抬起：清除按住状态。
      window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
      // 窗口失焦时清空所有按键和鼠标按住状态，避免切走后按键卡住。
      window.addEventListener('blur', () => {
        this.keys = {};
        this.mouse.left = this.mouse.right = false;
      });
      // 把鼠标在页面上的坐标换算成游戏逻辑坐标（画布可能被 CSS 拉伸，需按比例缩放）。
      const pos = (e) => {
        const r = canvas.getBoundingClientRect();
        this.mouse.x = (e.clientX - r.left) * canvas.width / r.width;
        this.mouse.y = (e.clientY - r.top) * canvas.height / r.height;
      };
      canvas.addEventListener('mousemove', pos);
      // 鼠标按下：更新坐标并标记对应键为按住 + 本帧刚按下。
      canvas.addEventListener('mousedown', (e) => {
        pos(e);
        if (e.button === 0) { this.mouse.left = true; this.mouse.leftPressed = true; }
        if (e.button === 2) { this.mouse.right = true; this.mouse.rightPressed = true; }
      });
      // 鼠标抬起：清除对应按键的按住状态。
      window.addEventListener('mouseup', (e) => {
        if (e.button === 0) this.mouse.left = false;
        if (e.button === 2) this.mouse.right = false;
      });
      // 屏蔽画布上的右键菜单。
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    },
    // 按键是否正被按住。
    down(code) { return !!this.keys[code]; },
    // 按键是否在本帧刚被按下（边沿触发用）。
    hit(code) { return !!this.pressed[code]; },
    // 是否发生了“开始”操作：点鼠标左键或按空格/回车。
    anyStart() { return this.mouse.leftPressed || this.hit('Space') || this.hit('Enter'); },
    // 每帧结束时清空“刚按下”状态，让 hit 只在本帧有效。
    endFrame() {
      this.pressed = {};
      this.mouse.leftPressed = false;
      this.mouse.rightPressed = false;
    }
  };
  K.Input = I;
})();
