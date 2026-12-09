/*
 * K.Audio 用 Web Audio API 实时合成所有音效，不依赖任何外部素材。
 * noise/tone 是带包络的两种发声原语；_startDrone/update 维持随幻觉强度变化的持续低鸣；
 * heartbeat/whisper 对应心跳与耳语；shot/explosion/hurt/deploy/transition 等为各场景音效；
 * vol 按与玩家的距离衰减音量，toggleMute 一键静音。
 */
// Web Audio 实时合成音效，无外部素材
(function () {
  const A = {
    ctx: null, master: null, noiseBuf: null, drone: null,
    muted: false,
    volume: 1,
    hb: 0,
    wh: 6,
    // 外部背景音乐管理
    externalAudio: {},
    currentMusic: null,
    // 背景音乐淡出控制
    musicFadeLevel: 1,
    musicFadeActive: false,
    musicFadeDuration: 5,
    musicFadeElapsed: 0,

    // 每首音乐的播放起点（单位：秒）
    musicStartTimes: {
      menu: 0,
      attack: 1,
      defense13: 0,
      defense4: 0
    },

    // 首次调用时创建 AudioContext 与主音量节点、生成白噪声缓冲并启动持续低鸣。
    init() {
      // 已初始化过：若被浏览器暂停（自动播放策略）就恢复播放，然后直接返回。
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      // 兼容新旧浏览器取 AudioContext；拿不到或创建失败就静默退出（不播音效）。
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch (e) { return; }
      const c = this.ctx;
      // 主音量节点：所有音效最终汇到这里，再输出到扬声器。
      this.master = c.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume * 0.7;
      this.master.connect(c.destination);
      // 预生成 2 秒白噪声供所有噪声音效复用，避免每次临时造。
      const len = c.sampleRate * 2;
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this._startDrone();
    },
    // 给增益节点 g 套一个音量包络：从 t 起快速升到 gain，再指数衰减到接近 0，形成“起音-衰减”。
    _env(g, t, gain, attack, dur) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    },
    // 噪声音效原语：播放白噪声，经滤波器塑形并套包络。o 里配 freq/type/dur/gain 等参数。
    noise(o) {
      if (!this.ctx) return;
      const c = this.ctx, t = c.currentTime + (o.delay || 0);
      const src = c.createBufferSource();
      src.buffer = this.noiseBuf; src.loop = true;
      const f = c.createBiquadFilter();
      f.type = o.type || 'lowpass';
      f.frequency.setValueAtTime(o.freq || 1000, t);
      if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(o.freqEnd, t + o.dur);
      f.Q.value = o.q || 1;
      const g = c.createGain();
      this._env(g, t, o.gain || 0.2, o.attack || 0.004, o.dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t, Math.random() * 1.5);
      src.stop(t + o.dur + 0.05);
    },
    // 纯音音效原语：播放振荡器（正弦/方波等），可指定频率、滑音和包络。
    tone(o) {
      if (!this.ctx) return;
      const c = this.ctx, t = c.currentTime + (o.delay || 0);
      const osc = c.createOscillator();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.freq, t);
      if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, t + o.dur);
      const g = c.createGain();
      this._env(g, t, o.gain || 0.15, o.attack || 0.005, o.dur);
      osc.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + o.dur + 0.05);
    },
    // 启动持续低鸣：两个频率极接近的锯齿波叠加产生“嗡鸣拍频”，低频滤波让声音发闷。
    _startDrone() {
      const c = this.ctx;
      const g = c.createGain(); g.gain.value = 0;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 240;
      const o1 = c.createOscillator(), o2 = c.createOscillator();
      o1.type = o2.type = 'sawtooth';
      o1.frequency.value = 55; o2.frequency.value = 55.3;
      o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.master);
      o1.start(); o2.start();
      this.drone = { g, f, o2 };
    },
    // 背景低鸣、心跳、耳语随幻觉强度变化
    update(dt, level, active) {

      if (!this.ctx) return;
      const t = this.ctx.currentTime, d = this.drone;
      d.g.gain.setTargetAtTime(active ? 0.035 + level * 0.07 : 0.02, t, 0.5);
      d.o2.frequency.setTargetAtTime(55.3 + level * 4, t, 1);
      d.f.frequency.setTargetAtTime(240 + level * 420, t, 1);
      // 幻觉强度超过阈值时，按计时器周期性播放心跳，强度越高跳得越快。
      if (active && level > 0.25) {
        this.hb -= dt;
        if (this.hb <= 0) { this.heartbeat(level); this.hb = 1.15 - level * 0.45; }
      }
      // 强度更高时，随机间隔播放耳语低语。
      if (active && level > 0.4) {
        this.wh -= dt;
        if (this.wh <= 0) { this.whisper(); this.wh = K.U.rand(5, 11) - level * 3; }
      }
    },
    // 按与玩家的距离衰减音量
    vol(x, y) {
      const P = K.Player;
      if (!P) return 1;
      return K.U.clamp(1.1 - K.U.dist(x, y, P.x, P.y) / 850, 0.12, 1);
    },
    // 枪声：按来源 src（玩家/回响/机枪塔/其他）选择不同的噪声与音色组合。
    shot(src, v) {
      v = v == null ? 1 : v;
      if (src === 'player') {
        this.noise({ type: 'highpass', freq: 1400, dur: 0.07, gain: 0.23 * v });
        this.tone({ type: 'square', freq: 160, freqEnd: 55, dur: 0.06, gain: 0.07 * v });
      } else if (src === 'echo') {
        this.noise({ type: 'bandpass', freq: 2200, q: 3, dur: 0.12, gain: 0.16 * v });
      } else if (src === 'turret') {
        this.noise({ type: 'bandpass', freq: 700, q: 0.7, dur: 0.07, gain: 0.15 * v });
        this.tone({ type: 'square', freq: 110, freqEnd: 60, dur: 0.05, gain: 0.04 * v });
      } else {
        this.noise({ type: 'bandpass', freq: 900, q: 0.8, dur: 0.06, gain: 0.07 * v });
      }
    },
    // 爆炸：低频噪声 + 低沉下滑音，制造冲击感。
    explosion(v) {
      v = v == null ? 1 : v;
      this.noise({ type: 'lowpass', freq: 500, freqEnd: 60, dur: 1.1, gain: 0.65 * v });
      this.tone({ freq: 70, freqEnd: 28, dur: 0.8, gain: 0.35 * v });
    },
    // 命中提示音（短促下滑方波）。
    hit() { this.tone({ type: 'square', freq: 320, freqEnd: 140, dur: 0.05, gain: 0.07 }); },
    // 受伤：锯齿波下滑 + 低频噪声。
    hurt() {
      this.tone({ type: 'sawtooth', freq: 110, freqEnd: 50, dur: 0.22, gain: 0.20 });
      this.noise({ type: 'lowpass', freq: 300, dur: 0.15, gain: 0.25 });
    },
    // 放置设施：两个上行方波提示音。
    deploy() {
      this.tone({ type: 'square', freq: 420, dur: 0.05, gain: 0.05 });
      this.tone({ type: 'square', freq: 630, dur: 0.08, gain: 0.05, delay: 0.06 });
    },
    // 操作被拒绝的低沉提示音。
    deny() { this.tone({ type: 'square', freq: 150, dur: 0.12, gain: 0.05 }); },
    // 通用“哔”提示音。
    beep() { this.tone({ type: 'square', freq: 1250, dur: 0.06, gain: 0.05 }); },
    // 建筑倒塌：长噪声下滑 + 极低频轰鸣。
    collapse() {
      this.noise({ type: 'lowpass', freq: 900, freqEnd: 80, dur: 1.6, gain: 0.4 });
      this.tone({ freq: 48, freqEnd: 30, dur: 1.2, gain: 0.25 });
    },
    // 拆除设施的下滑三角波提示音。
    dismantle() { this.tone({ type: 'triangle', freq: 520, freqEnd: 260, dur: 0.4, gain: 0.07 }); },
    // 心跳音：双声“咚-咚”，并顺带触发画面脉冲（K.Hall.pulse）。
    heartbeat(l) {
      if (K.Hall) K.Hall.pulse = 1;
      const g = 0.25 + l * 0.25;
      this.tone({ freq: 58, freqEnd: 38, dur: 0.13, gain: g });
      this.tone({ freq: 52, freqEnd: 36, dur: 0.12, gain: g * 0.7, delay: 0.2 });
    },
    // 耳语：随机频段、长衰减的窄带噪声，听感像人声呢喃。
    whisper() {
      this.noise({ type: 'bandpass', freq: K.U.rand(1800, 3200), freqEnd: K.U.rand(900, 1500), q: 6, dur: 1.4, gain: 0.06, attack: 0.5 });
    },
    // 阶段切换：低频冲击 + 上升扫频 + 不协和双音
    transition(toDefense) {
      this.tone({ freq: 42, freqEnd: 25, dur: 2.2, gain: 0.45 });
      this.noise({ type: 'bandpass', freq: 180, freqEnd: 4200, q: 2, dur: 1.8, gain: 0.25, attack: 1.5 });
      const base = toDefense ? 220 : 196;
      this.tone({ type: 'triangle', freq: base, dur: 2.6, gain: 0.08, attack: 0.05, delay: 0.1 });
      this.tone({ type: 'triangle', freq: base * 1.06, dur: 2.6, gain: 0.07, attack: 0.05, delay: 0.1 });
    },
    // UI 点击提示音。
    ui() { this.tone({ type: 'triangle', freq: 880, dur: 0.05, gain: 1 }); },
    // 死亡：锯齿波下滑 + 长噪声，表现“落幕”的沉重感。
    death() {
      this.tone({ type: 'sawtooth', freq: 220, freqEnd: 35, dur: 2, gain: 0.18 });
      this.noise({ type: 'lowpass', freq: 600, freqEnd: 50, dur: 2.5, gain: 0.3, attack: 0.05 });
    },
    // 切换静音：翻转标志并同步主音量。

    // 加载外部背景音乐
    loadMusic(name, path) {
      const audio = new Audio(path);

      audio.preload = 'auto';
      audio.loop = true;

      this.externalAudio[name] = audio;

      this._syncMusicVolume();

      return audio;
    },

    // 同步外部音乐音量
    _syncMusicVolume() {
      Object.values(this.externalAudio).forEach(audio => {
        audio.volume = this.muted
          ? 0
          : this.volume * 0.7 * this.musicFadeLevel;
      });
    },

    // 播放指定背景音乐
    playMusic(name) {
      const audio = this.externalAudio[name];

      if (!audio) return;

      // 已经在播放同一首音乐，不重复开始
      if (this.currentMusic === name && !audio.paused) return;

      // 停止其他背景音乐
      Object.values(this.externalAudio).forEach(item => {
        if (item !== audio) {
          item.pause();
          item.currentTime = 0;
        }
      });
      // 新音乐开始时，重置上一首音乐的淡出状态
      this.musicFadeActive = false;
      this.musicFadeElapsed = 0;
      this.musicFadeLevel = 1;
      this.currentMusic = name;

      audio.currentTime = this.musicStartTimes[name] || 0;

      audio.play().catch(err => {
        console.warn('背景音乐播放失败：', err);
      });
    },

    // 停止当前背景音乐
stopMusic() {
  Object.values(this.externalAudio).forEach(audio => {
    audio.pause();
    audio.currentTime = 0;
  });

  this.currentMusic = null;
  this.musicFadeActive = false;
  this.musicFadeElapsed = 0;
  this.musicFadeLevel = 1;

  this._syncMusicVolume();
},

    // 停止背景音乐
    stopMusic() {
      Object.values(this.externalAudio).forEach(audio => {
        audio.pause();
        audio.currentTime = 0;
      });

      this.currentMusic = null;
    },

    // 在指定时间内逐渐降低背景音乐音量
    fadeMusicOut(duration = 5) {
      if (this.musicFadeActive || !this.currentMusic) return;

      this.musicFadeActive = true;
      this.musicFadeDuration = duration;
      this.musicFadeElapsed = 0;
      this.musicFadeLevel = 1;
    },
    // 根据游戏剩余时间控制背景音乐音量
    fadeMusicByRemainingTime(remaining, duration = 5) {
      if (!this.currentMusic) return;

      const level = Math.max(0, Math.min(1, remaining / duration));

      this.musicFadeActive = false;
      this.musicFadeElapsed = 0;

      if (Math.abs(this.musicFadeLevel - level) > 0.001) {
        this.musicFadeLevel = level;
        this._syncMusicVolume();
      }
    },

    // 根据游戏剩余时间逐帧控制背景音乐音量
    fadeMusicByRemainingTime(remaining, duration = 5) {
      if (!this.currentMusic) return;

      // 计算音乐音量比例：剩余 5 秒时为 100%，剩余 0 秒时为 0%
      const level = Math.max(0, Math.min(1, remaining / duration));

      // 关闭旧的独立计时淡出，避免两套淡出逻辑互相干扰
      this.musicFadeActive = false;
      this.musicFadeElapsed = 0;

      // 只在音量比例发生变化时更新
      if (Math.abs(this.musicFadeLevel - level) > 0.001) {
        this.musicFadeLevel = level;
        this._syncMusicVolume();
      }
    },

    // 新阶段开始时恢复背景音乐正常音量
    resetMusicFade() {
      this.musicFadeActive = false;
      this.musicFadeElapsed = 0;
      this.musicFadeLevel = 1;
      this._syncMusicVolume();
    },

    setVolume(value) {
      this.volume = Math.max(0, Math.min(1, value));

      if (this.master) {
        this.master.gain.value = this.muted
          ? 0
          : this.volume * 0.7;
      }
      this._syncMusicVolume();
    },

    toggleMute() {
      this.muted = !this.muted;

      if (this.master)
        this.master.gain.value = this.muted
          ? 0
          : this.volume * 0.7;
      this._syncMusicVolume();
    }
  }

  K.Audio = A;
})();
