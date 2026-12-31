/**
 * UNO Royale — Celebratory Canvas Confetti Burst
 */
class ConfettiEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.particles = [];
    this.rafId = null;
    this.palette = ['#e53935', '#f9b625', '#1ea857', '#2575e8', '#f5e1a4', '#ffffff'];
  }

  resize() {
    if (!this.canvas) return;
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  burst(count = 130) {
    if (!this.ctx) return;
    this.resize();
    const w = this.canvas.width;
    const h = this.canvas.height;
    const origins = [
      { x: w * 0.25, y: h * 0.35 },
      { x: w * 0.5, y: h * 0.24 },
      { x: w * 0.75, y: h * 0.35 }
    ];

    for (let i = 0; i < count; i++) {
      const origin = origins[i % origins.length];
      const angle = Math.random() * Math.PI * 2;
      const speed = 4 + Math.random() * 11;
      this.particles.push({
        x: origin.x + (Math.random() - 0.5) * 40,
        y: origin.y + (Math.random() - 0.5) * 30,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 4.5,
        w: 7 + Math.random() * 7,
        h: 5 + Math.random() * 9,
        color: this.palette[Math.floor(Math.random() * this.palette.length)],
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.24,
        gravity: 0.24 + Math.random() * 0.1,
        drag: 0.985,
        life: 1,
        decay: 0.0055 + Math.random() * 0.004
      });
    }

    if (!this.rafId) this.loop();
  }

  stop() {
    this.particles = [];
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.ctx) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  loop() {
    if (!this.ctx) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    this.ctx.clearRect(0, 0, w, h);

    this.particles = this.particles.filter((p) => p.life > 0 && p.y < h + 40);
    for (const p of this.particles) {
      p.vx *= p.drag;
      p.vy *= p.drag;
      p.vy += p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.rotSpeed;
      p.life -= p.decay;

      this.ctx.save();
      this.ctx.translate(p.x, p.y);
      this.ctx.rotate(p.rot);
      this.ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      this.ctx.fillStyle = p.color;
      this.ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      this.ctx.restore();
    }

    if (this.particles.length > 0) {
      this.rafId = requestAnimationFrame(() => this.loop());
    } else {
      this.ctx.clearRect(0, 0, w, h);
      this.rafId = null;
    }
  }
}

window.ConfettiEngine = ConfettiEngine;
