// 底部字幕队列。say 可重复触发；once 以 key 去重，整局只出现一次。
(function () {
  const S = {
    cur: null, queue: [], seen: {},

    // 重置：清空当前字幕、队列和去重记录
    reset() { this.cur = null; this.queue.length = 0; this.seen = {}; },
    // 说一句话：把字幕压入队列等待显示
    say(text, dur, tone) {
      // 默认显示 3 秒；tone 决定颜色/音效，默认 'ui'
      const m = { text, life: dur || 3, max: dur || 3, tone: tone || 'ui' };
      // 同一句话不重复排队
      if ((this.cur && this.cur.text === text) || this.queue.some((q) => q.text === text)) return;
      // 当前字幕还剩很久就提前结束，让新字幕尽快出现
      if (this.cur && this.cur.life > 1.2) this.cur.life = 1.2;
      this.queue.push(m);
      // 队列最多留 3 条，超出就丢弃最旧的
      if (this.queue.length > 3) this.queue.shift();
    },
    // 只出现一次：用 key 去重，整局里同样的 key 不会再次播放
    once(key, text, dur, tone) {
      if (this.seen[key]) return;
      this.seen[key] = true;
      this.say(text, dur, tone);
    },
    // 每帧推进：计时当前字幕，显示完就换队列里的下一条
    update(dt) {
      if (this.cur) {
        this.cur.life -= dt;
        if (this.cur.life <= 0) this.cur = null;
      }
      // 当前字幕结束后，立即取出队列头部作为新的当前字幕
      if (!this.cur && this.queue.length) this.cur = this.queue.shift();
    }
  };
  K.Story = S;
})();
