import { OYSTER_BONUS, systems } from './systems.js';

// 黄金矿工式抓生蚝：钩子来回摆，按空格/点击发射，抓住就收杆。
// 适配 960×634 全宽湖床分布、水下光斑气泡、稀有蚝珠光环与连中计数（连中 3 竿触发「投机者·碎片①」）。

const NAMES = ['小蚝球', '生蚝精', '千年生蚝精', '万年生蚝精'];
const COLORS = ['#b9a88f', '#7fd6a0', '#6fb8ff', '#ffc23a'];
const SIZES = [18, 24, 32, 42];
const REEL = [280, 215, 162, 118]; // retract speed px/s by tier
const TAU = Math.PI * 2;

export class OysterGame {
  constructor(canvas, { onCatch, onEnd }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onCatch = onCatch;
    this.onEnd = onEnd;
    this.active = false;
    this.time = 0;
    this.bubbles = [];
  }

  /** @param throwsLeft number of attempts this session */
  open(throwsLeft) {
    this.active = true;
    this.time = 0;
    this.doneAt = 0;
    this.lastCatch = undefined;
    this.lastBonus = 0;
    this.throwsLeft = throwsLeft;
    this.score = 0;
    this.hitStreak = 0;
    this.phase = 'swing';
    systems.completeStoryStep('lake_visit');
    this.angle = 0;
    this.len = 44;
    this.grabbed = null;
    this.items = [];

    const W = this.canvas.width || 960;
    const H = this.canvas.height || 634;
    const rnd = Math.random.bind(Math);

    // 4 层水深全宽分布（覆盖整片 960×634 湖床，越深越容易出高阶生蚝精）
    const usableW = Math.max(420, W - 150);
    const topY = 195;
    const rowStep = Math.max(58, (H - topY - 95) / 3.6);
    for (let r = 0; r < 4; r++) {
      const n = 4 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const tier = Math.min(3, Math.max(0, r + (rnd() < 0.32 ? (rnd() < 0.5 ? -1 : 1) : 0)));
        const slotW = usableW / n;
        const bx = 75 + i * slotW + (0.18 + rnd() * 0.64) * slotW;
        const by = topY + r * rowStep + (rnd() - 0.3) * 28;
        this.items.push({
          x: bx,
          baseX: bx,
          y: Math.min(H - 58, Math.max(175, by)),
          tier,
          alive: true,
          w: rnd() * TAU,
          driftAmp: 6 + rnd() * 14,
          driftSpd: 0.5 + rnd() * 0.7,
        });
      }
    }

    this.bubbles = Array.from({ length: 22 }, () => ({
      x: 40 + rnd() * (W - 80),
      y: 120 + rnd() * (H - 140),
      r: 1.8 + rnd() * 3.6,
      spd: 14 + rnd() * 24,
      ph: rnd() * TAU,
    }));
  }

  close() {
    if (!this.active) return;
    this.active = false;
    this.onEnd?.(this.score);
  }

  press() {
    if (!this.active) return;
    if (this.phase === 'swing' && this.throwsLeft > 0) {
      this.phase = 'fire';
      this.throwsLeft--;
    } else if (this.phase === 'done') {
      if (this.throwsLeft <= 0) this.close();
      else this.phase = 'swing';
    }
  }

  update(dt) {
    if (!this.active) return;
    this.time += dt;
    const W = this.canvas.width || 960;
    const H = this.canvas.height || 634;
    const ox = W / 2;
    const oy = 92;

    for (const it of this.items) {
      if (!it.alive) continue;
      it.x = it.baseX + Math.sin(this.time * it.driftSpd + it.w) * it.driftAmp;
    }
    for (const b of this.bubbles) {
      b.y -= b.spd * dt;
      if (b.y < 105) {
        b.y = H - 20;
        b.x = 40 + Math.random() * (W - 80);
      }
    }

    if (this.phase === 'swing') {
      this.angle = Math.sin(this.time * 1.85) * 1.18;
    } else if (this.phase === 'fire') {
      this.len += 470 * dt;
      const hx = ox + Math.sin(this.angle) * this.len;
      const hy = oy + Math.cos(this.angle) * this.len;
      for (const it of this.items) {
        const iy = it.y + Math.sin(this.time * 1.5 + it.w) * 4;
        if (it.alive && Math.hypot(it.x - hx, iy - hy) < SIZES[it.tier] * 0.72 + 11) {
          it.alive = false;
          this.grabbed = it;
          this.phase = 'retract';
          break;
        }
      }
      if (hx < 16 || hx > W - 16 || hy > H - 18 || this.len > Math.hypot(W, H)) {
        this.phase = 'retract';
      }
    } else if (this.phase === 'retract') {
      const sp = this.grabbed ? REEL[this.grabbed.tier] : 500;
      this.len -= sp * dt;
      if (this.len <= 44) {
        this.len = 44;
        if (this.grabbed) {
          const t = this.grabbed.tier;
          const bonus = OYSTER_BONUS[t];
          if (!systems.isInfinite) systems.rp = Math.round((systems.rp + bonus) * 100) / 100;
          systems.addPet('oyster', t);
          this.score += bonus;
          this.lastBonus = bonus;
          this.lastCatch = t;
          this.hitStreak = (this.hitStreak || 0) + 1;
          if (this.hitStreak >= 3) {
            systems.triggerShardEvent('oyster_3_streak');
          }
          const over = this.throwsLeft <= 0;
          const streakNote = this.hitStreak >= 2 ? ` · 连中 ×${this.hitStreak}` : '';
          const msg = over
            ? `🦪 抓到${NAMES[t]}（+${bonus} RP）！收工共获 +${this.score} RP`
            : `🦪 抓到${NAMES[t]}（+${bonus} RP${streakNote} · 剩 ${this.throwsLeft} 竿）`;
          this.onCatch?.({ done: over, bonus, total: this.score, streak: this.hitStreak, msg });
          this.phase = 'done';
          this.doneAt = this.time;
          this.grabbed = null;
        } else {
          this.hitStreak = 0;
          if (this.throwsLeft <= 0) {
            this.onCatch?.({ done: true, bonus: 0, total: this.score, streak: 0, msg: `收工！本场共获 +${this.score} RP` });
            this.close();
          } else {
            this.phase = 'swing';
          }
        }
      }
    } else if (this.phase === 'done') {
      const wait = this.throwsLeft <= 0 ? 1.15 : 0.72;
      if (this.time - this.doneAt > wait) {
        if (this.throwsLeft <= 0) this.close();
        else this.phase = 'swing';
      }
    }
  }

  draw() {
    if (!this.active) return;
    const { ctx, canvas: c } = this;
    const W = c.width || 960;
    const H = c.height || 634;
    const ox = W / 2;
    const oy = 92;

    // 天空与湖面分层渐变
    const sky = ctx.createLinearGradient(0, 0, 0, 108);
    sky.addColorStop(0, '#a8cff0');
    sky.addColorStop(1, '#d8ecff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, 108);

    const water = ctx.createLinearGradient(0, 104, 0, H);
    water.addColorStop(0, '#3a84bd');
    water.addColorStop(0.45, '#1d5788');
    water.addColorStop(1, '#0c2947');
    ctx.fillStyle = water;
    ctx.fillRect(0, 104, W, H - 104);

    // 水下斜射阳光光束
    ctx.save();
    for (let i = 0; i < 5; i++) {
      const rx = W * (0.14 + i * 0.18) + Math.sin(this.time * 0.45 + i) * 18;
      const g = ctx.createLinearGradient(rx, 104, rx + 70, H * 0.82);
      g.addColorStop(0, 'rgba(186, 230, 255, 0.14)');
      g.addColorStop(1, 'rgba(186, 230, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(rx - 22, 104);
      ctx.lineTo(rx + 26, 104);
      ctx.lineTo(rx + 108, H * 0.85);
      ctx.lineTo(rx + 24, H * 0.85);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 水面微波白线
    ctx.strokeStyle = 'rgba(225, 246, 255, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 24) {
      const y = 104 + Math.sin(x * 0.035 + this.time * 2.6) * 2.5;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 气泡
    ctx.fillStyle = 'rgba(210, 242, 255, 0.32)';
    for (const b of this.bubbles) {
      ctx.beginPath();
      ctx.arc(b.x + Math.sin(this.time * 2 + b.ph) * 4, b.y, b.r, 0, TAU);
      ctx.fill();
    }

    // 湖底沙床与水草
    const bedY = H - 72;
    ctx.fillStyle = '#263849';
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 48) ctx.lineTo(x, bedY + Math.sin(x * 0.015 + 1.2) * 14);
    ctx.lineTo(W, H);
    ctx.fill();

    ctx.strokeStyle = 'rgba(72, 152, 122, 0.45)';
    ctx.lineWidth = 3;
    for (let x = 45; x < W - 30; x += 78) {
      const sway = Math.sin(this.time * 1.6 + x * 0.05) * 9;
      ctx.beginPath();
      ctx.moveTo(x, H - 18);
      ctx.quadraticCurveTo(x + sway * 0.5, H - 52, x + sway, H - 86 - (x % 3) * 14);
      ctx.stroke();
    }

    // 木栈码头 + 垂钓小人
    ctx.fillStyle = '#8a6543';
    ctx.fillRect(ox - 84, 62, 168, 14);
    ctx.fillStyle = '#5d422a';
    for (const px of [-62, 0, 62]) ctx.fillRect(ox + px - 4, 76, 8, 36);
    ctx.fillStyle = '#1f2b3e';
    ctx.fillRect(ox - 9, 26, 18, 34);
    ctx.beginPath();
    ctx.arc(ox, 19, 11, 0, TAU);
    ctx.fill();

    // 水下生蚝猎物
    for (const it of this.items) {
      if (!it.alive) continue;
      const r = SIZES[it.tier] / 2;
      const iy = it.y + Math.sin(this.time * 1.5 + it.w) * 4;
      ctx.save();
      ctx.translate(it.x, iy);
      if (it.tier >= 2) {
        const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.85);
        glow.addColorStop(0, it.tier === 3 ? 'rgba(255, 210, 74, 0.42)' : 'rgba(111, 184, 255, 0.34)');
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.85, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#473f35';
      ctx.beginPath();
      ctx.ellipse(0, 3, r * 1.28, r * 0.8, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = COLORS[it.tier];
      ctx.beginPath();
      ctx.arc(0, -1, r * 0.6, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(-r * 0.2, -r * 0.14, r * 0.13, 0, TAU);
      ctx.arc(r * 0.2, -r * 0.14, r * 0.13, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // 钓绳 + 钩爪
    const hx = ox + Math.sin(this.angle) * this.len;
    const hy = oy + Math.cos(this.angle) * this.len;
    ctx.strokeStyle = '#f5e6c3';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(hx, hy);
    ctx.stroke();

    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(-this.angle);
    ctx.strokeStyle = '#dce3ee';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.lineTo(0, 12);
    ctx.moveTo(-8, 8);
    ctx.quadraticCurveTo(0, 17, 8, 8);
    ctx.stroke();
    ctx.restore();

    if (this.grabbed) {
      const g = this.grabbed;
      const r = SIZES[g.tier] / 2;
      ctx.save();
      ctx.translate(hx, hy + r + 5);
      ctx.fillStyle = '#473f35';
      ctx.beginPath();
      ctx.ellipse(0, 2, r * 1.2, r * 0.75, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = COLORS[g.tier];
      ctx.beginPath();
      ctx.arc(0, -1, r * 0.58, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // 顶部 HUD 胶囊
    ctx.fillStyle = 'rgba(10, 18, 34, 0.78)';
    ctx.beginPath();
    ctx.roundRect?.(16, 14, 276, 36, 11) ?? ctx.rect(16, 14, 276, 36);
    ctx.fill();
    ctx.fillStyle = '#ffd76a';
    ctx.font = '700 16px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText(`剩余 ${this.throwsLeft} 竿 · 本场 +${this.score} RP`, 28, 37);

    if (this.hitStreak > 0) {
      ctx.fillStyle = this.hitStreak >= 3 ? 'rgba(16, 185, 129, 0.88)' : 'rgba(73, 105, 232, 0.85)';
      ctx.beginPath();
      ctx.roundRect?.(302, 14, 118, 36, 11) ?? ctx.rect(302, 14, 118, 36);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 14px "Microsoft YaHei", "PingFang SC", sans-serif';
      ctx.fillText(`🎯 连中 ×${this.hitStreak}`, 317, 37);
    }

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '600 14px "Microsoft YaHei", "PingFang SC", sans-serif';
    const footMsg =
      this.phase === 'done' && this.lastCatch !== undefined
        ? `✨ 抓到了 ${NAMES[this.lastCatch]}（+${this.lastBonus} RP）！`
        : '按 空格 或 点击画面 发射鱼钩（连中 3 竿不空钩有惊喜）';
    ctx.fillText(footMsg, 20, H - 18);
  }
}
