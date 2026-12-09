
/*
 * KARMA 游戏启动入口
 *
 * 负责：
 * 1. 初始化画布与键鼠输入
 * 2. 初始化游戏状态
 * 3. 加载背景音乐
 * 4. 根据游戏状态切换背景音乐
 * 5. 启动游戏主循环
 */

(function () {
  // ==============================
  // 一、基础初始化
  // ==============================

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const dbg = document.getElementById('debug');

  // 初始化输入
  K.Input.init(canvas);

  // 进入主菜单
  K.Game.toTitle();

  // 错误记录
  K.errors = [];

  // 保存画布引用
  K.canvas = canvas;
  K.ctx = ctx;


  // ==============================
  // 二、背景音乐初始化
  // ==============================

  // 加载四首背景音乐
  K.Audio.loadMusic('menu', 'assets/audio/menu.mp3');
  K.Audio.loadMusic('attack', 'assets/audio/attack.mp3');
  K.Audio.loadMusic('defense13', 'assets/audio/defense_1_3.mp3');
  K.Audio.loadMusic('defense4', 'assets/audio/defense_4.mp3');


  // ==============================
  // 三、背景音乐播放控制
  // ==============================

  // 浏览器是否已经获得用户交互授权
  let musicUnlocked = false;

  // 根据当前游戏状态选择对应音乐
  function syncBackgroundMusic() {
    const G = K.Game;

    if (!G || !musicUnlocked) return;

    // 主菜单、指引、设置
    if (
      G.state === 'title' ||
      G.state === 'guide' ||
      G.state === 'titleSettings'
    ) {
      K.Audio.playMusic('menu');
      return;
    }

    // 正式游戏阶段
    if (G.state === 'play') {

      // 进攻阶段
      if (G.phase === 'attack') {
        K.Audio.playMusic('attack');
      }

      // 防守阶段
      else if (G.phase === 'defense') {
        const musicName =
          G.chapterIdx === 3 ? 'defense4' : 'defense13';

        K.Audio.playMusic(musicName);
      }

      return;
    }

    // 剧情介绍、结算界面、阶段过渡期间停止背景音乐
if (
  G.state === 'intro' ||
  G.state === 'result' ||
  G.state === 'transition'
) {
  if (K.Audio.currentMusic !== null) {
    K.Audio.stopMusic();
  }

  return;
}

// 暂停界面保留当前音乐
// paused 不执行停止操作

    // paused 和 transition 保留当前音乐
  }


  // ==============================
  // 四、首次交互与音乐启动
  // ==============================

  function unlockMusic() {
    if (musicUnlocked) return;

    musicUnlocked = true;

    // 首次交互时，根据当前游戏状态启动对应音乐
    syncBackgroundMusic();
  }

  // 鼠标、触屏首次交互
  document.addEventListener(
    'pointerdown',
    unlockMusic,
    { once: true }
  );

  // 键盘首次交互
  document.addEventListener(
    'keydown',
    unlockMusic,
    { once: true }
  );

  // 页面加载时尝试直接播放主菜单音乐
  // 如果浏览器拦截，会在首次交互时重新尝试
  K.Audio.playMusic('menu');


  // ==============================
  // 五、每帧游戏执行逻辑
  // ==============================

  K.step = function (dt) {

    // 更新游戏逻辑
    K.Game.update(dt);

    // 同步背景音乐
    syncBackgroundMusic();

    // 绘制游戏画面
    K.Render.draw(ctx, canvas, dt);

    // 清理本帧输入状态
    K.Input.endFrame();
  };


  // ==============================
  // 六、自动化测试模式
  // ==============================

  // 自动化测试模式不启动手动游戏循环
  if (/autotest/.test(location.search)) {
    return;
  }


  // ==============================
  // 七、游戏主循环
  // ==============================

  // 记录上一帧时间
  let last = performance.now();

  function frame(now) {

    // 计算帧间隔
    const dt = Math.min(
      0.05,
      Math.max(0.001, (now - last) / 1000)
    );

    last = now;

    try {

      // 执行游戏逻辑
      K.step(dt);

    } catch (e) {

      // 捕获错误
      K.errors.push(e);

      dbg.textContent =
        '[error] ' + (e && e.stack ? e.stack : e);

      K.Input.endFrame();
    }

    // 继续下一帧
    requestAnimationFrame(frame);
  }

  // 启动主循环
  requestAnimationFrame(frame);

})();
