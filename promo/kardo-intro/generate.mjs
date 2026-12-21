import { createCanvas, loadImage, registerFont } from 'canvas';
import { spawn } from 'child_process';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';
import ffmpegStatic from 'ffmpeg-static';

const WIDTH = 1080;
const HEIGHT = 1920;
const FPS = 30;
const DURATION = 45; // seconds
const TOTAL_FRAMES = DURATION * FPS;

const OUT_DIR = './out';
const FRAMES_DIR = './out/frames';
mkdirSync(FRAMES_DIR, { recursive: true });

function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function lerp(a, b, t) { return a + (b - a) * t; }
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawGradientBg(ctx, frame) {
  const t = frame / TOTAL_FRAMES;
  const grad = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  grad.addColorStop(0, '#0a0f1a');
  grad.addColorStop(0.5, '#0f172a');
  grad.addColorStop(1, '#020617');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  
  // Animated particles
  ctx.save();
  for (let i = 0; i < 30; i++) {
    const x = (Math.sin(t * 0.3 + i) * 200 + WIDTH / 2 + i * 40) % WIDTH;
    const y = (t * 100 + i * 60) % HEIGHT;
    const alpha = (Math.sin(t * 2 + i) * 0.3 + 0.4) * (1 - y / HEIGHT);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.arc(x, y, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawLogo(ctx, frame, alpha = 1) {
  const t = frame / FPS;
  const scale = 0.8 + easeOutCubic(clamp(t / 1.2, 0, 1)) * 0.2;
  const y = 400 + (1 - easeOutCubic(clamp(t / 1.2, 0, 1))) * -50;
  
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(WIDTH / 2, y);
  ctx.scale(scale, scale);
  
  // Logo box
  drawRoundedRect(ctx, -80, -80, 160, 160, 24);
  const grad = ctx.createLinearGradient(-80, -80, 80, 80);
  grad.addColorStop(0, '#3b82f6');
  grad.addColorStop(1, '#1d4ed8');
  ctx.fillStyle = grad;
  ctx.fill();
  
  // Warehouse icon
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(-40, -20);
  ctx.lineTo(0, -40);
  ctx.lineTo(40, -20);
  ctx.lineTo(40, 30);
  ctx.lineTo(-40, 30);
  ctx.closePath();
  ctx.fill();
  
  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.moveTo(-15, 0);
  ctx.lineTo(-15, 30);
  ctx.lineTo(15, 30);
  ctx.lineTo(15, 0);
  ctx.closePath();
  ctx.fill();
  
  ctx.restore();
}

function drawText(ctx, text, x, y, size, color, align = 'center', weight = '700') {
  ctx.save();
  ctx.font = `${weight} ${size}px Tahoma, Arial, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawMockSidebar(ctx, x, y) {
  drawRoundedRect(ctx, x, y, 200, 620, 16);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();
  
  // Logo area
  drawRoundedRect(ctx, x + 20, y + 20, 40, 40, 10);
  ctx.fillStyle = '#3b82f6';
  ctx.fill();
  drawText(ctx, 'ک', x + 40, y + 40, 20, '#fff');
  drawText(ctx, 'کاردو', x + 130, y + 40, 18, '#e2e8f0', 'left');
  
  const items = ['صندوق فروش', 'مشتریان', 'اسناد', 'گزارش‌ها', 'محصولات', 'موجودی', 'انبارگردانی', 'تنظیمات'];
  items.forEach((item, i) => {
    const iy = y + 100 + i * 45;
    if (i === 0) {
      drawRoundedRect(ctx, x + 15, iy - 18, 170, 36, 10);
      ctx.fillStyle = 'rgba(59, 130, 246, 0.2)';
      ctx.fill();
    }
    ctx.fillStyle = i === 0 ? '#60a5fa' : '#94a3b8';
    ctx.beginPath();
    ctx.arc(x + 35, iy, 4, 0, Math.PI * 2);
    ctx.fill();
    drawText(ctx, item, x + 55, iy, 14, i === 0 ? '#e2e8f0' : '#94a3b8', 'left');
  });
}

function drawMockPOS(ctx, x, y, progress) {
  drawRoundedRect(ctx, x, y, 820, 620, 16);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();
  
  // Header
  drawRoundedRect(ctx, x + 20, y + 20, 780, 60, 12);
  ctx.fillStyle = 'rgba(30, 41, 59, 0.6)';
  ctx.fill();
  drawText(ctx, 'صندوق فروش - فاکتور جدید', x + 50, y + 50, 18, '#e2e8f0', 'left');
  
  // Search
  drawRoundedRect(ctx, x + 20, y + 100, 500, 50, 12);
  ctx.fillStyle = 'rgba(30, 41, 59, 0.6)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
  ctx.stroke();
  drawText(ctx, 'جستجوی کالا با نام، بارکد یا کد...', x + 40, y + 125, 14, '#64748b', 'left');
  
  // Cart items
  const items = [
    { name: 'فیلتر روغن', qty: 2, price: '450,000' },
    { name: 'لنت ترمز جلو', qty: 1, price: '1,250,000' },
    { name: 'روغن موتور 5W-30', qty: 4, price: '320,000' },
  ];
  
  items.forEach((item, i) => {
    if (i * 15 > progress * 100) return;
    const iy = y + 180 + i * 80;
    drawRoundedRect(ctx, x + 20, iy, 500, 65, 12);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.4)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.stroke();
    
    drawText(ctx, item.name, x + 40, iy + 25, 16, '#e2e8f0', 'left');
    drawText(ctx, `${item.qty} عدد × ${item.price} ریال`, x + 40, iy + 48, 13, '#94a3b8', 'left');
    drawText(ctx, `${(parseInt(item.price.replace(/,/g,'')) * item.qty).toLocaleString('fa-IR')} ریال`, x + 500, iy + 37, 16, '#60a5fa', 'right');
  });
  
  // Total panel
  drawRoundedRect(ctx, x + 540, y + 100, 260, 250, 12);
  ctx.fillStyle = 'rgba(30, 41, 59, 0.6)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.4)';
  ctx.stroke();
  
  drawText(ctx, 'جمع کل', x + 670, y + 135, 16, '#94a3b8');
  drawText(ctx, '3,270,000 ریال', x + 670, y + 175, 24, '#e2e8f0');
  drawText(ctx, 'تخفیف', x + 670, y + 215, 14, '#94a3b8');
  drawText(ctx, '0 ریال', x + 670, y + 245, 16, '#e2e8f0');
  drawText(ctx, 'مبلغ قابل پرداخت', x + 670, y + 285, 16, '#60a5fa');
  drawText(ctx, '3,270,000 ریال', x + 670, y + 325, 22, '#22c55e');
  
  drawRoundedRect(ctx, x + 560, y + 380, 220, 55, 12);
  const payGrad = ctx.createLinearGradient(x + 560, y + 380, x + 780, y + 435);
  payGrad.addColorStop(0, '#22c55e');
  payGrad.addColorStop(1, '#16a34a');
  ctx.fillStyle = payGrad;
  ctx.fill();
  drawText(ctx, 'پرداخت و صدور فاکتور', x + 670, y + 407.5, 16, '#fff');
}

function drawMockInventory(ctx, x, y, progress) {
  drawRoundedRect(ctx, x, y, 820, 620, 16);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();
  
  drawText(ctx, 'مدیریت موجودی انبار', x + 50, y + 50, 20, '#e2e8f0', 'left');
  
  // Table header
  drawRoundedRect(ctx, x + 30, y + 80, 760, 50, 12);
  ctx.fillStyle = 'rgba(30, 41, 59, 0.6)';
  ctx.fill();
  const headers = ['کد کالا', 'نام کالا', 'انبار', 'موقعیت', 'موجودی', 'حداقل'];
  headers.forEach((h, i) => {
    const hx = x + 60 + i * 130;
    drawText(ctx, h, hx, y + 105, 13, '#94a3b8', 'left');
  });
  
  const rows = [
    ['PRD-001', 'فیلتر روغن', 'انبار اصلی', 'A-01-02', '156', '20'],
    ['PRD-002', 'لنت ترمز جلو', 'انبار اصلی', 'B-02-01', '23', '15'],
    ['PRD-003', 'روغن موتور 5W-30', 'انبار اصلی', 'C-01-05', '8', '30'],
    ['PRD-004', 'شمع خودرو', 'انبار اصلی', 'A-03-01', '245', '25'],
  ];
  
  rows.forEach((row, i) => {
    if (i * 12 > progress * 80) return;
    const ry = y + 150 + i * 70;
    drawRoundedRect(ctx, x + 30, ry, 760, 60, 12);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(30, 41, 59, 0.3)' : 'rgba(30, 41, 59, 0.2)';
    ctx.fill();
    row.forEach((cell, j) => {
      const cx = x + 60 + j * 130;
      let color = '#e2e8f0';
      if (j === 4) {
        const val = parseInt(cell);
        if (val < 30) color = '#ef4444';
        else if (val < 50) color = '#f59e0b';
        else color = '#22c55e';
      }
      drawText(ctx, cell, cx, ry + 30, 14, color, 'left');
    });
  });
}

function drawMockReports(ctx, x, y, progress) {
  drawRoundedRect(ctx, x, y, 820, 620, 16);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(59, 130, 246,  0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();
  
  drawText(ctx, 'گزارش‌های فروش و موجودی', x + 50, y + 50, 20, '#e2e8f0', 'left');
  
  // Cards
  const cards = [
    { title: 'فروش امروز', value: '12,450,000', color: '#22c55e', label: '۱۲ فاکتور' },
    { title: 'فروش این ماه', value: '245,800,000', color: '#3b82f6', label: '۲۴۵ فاکتور' },
    { title: 'بدهکاران', value: '45,200,000', color: '#f59e0b', label: '۱۸ مشتری' },
    { title: 'کالاهای کم‌موجود', value: '۱۲', color: '#ef4444', label: 'نیاز به سفارش' },
  ];
  
  cards.forEach((card, i) => {
    const cx = x + 30 + i * 195;
    drawRoundedRect(ctx, cx, y + 90, 175, 110, 12);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.6)';
    ctx.fill();
    ctx.strokeStyle = card.color + '40';
    ctx.stroke();
    
    drawText(ctx, card.title, cx + 87.5, y + 115, 14, '#94a3b8');
    drawText(ctx, card.value + ' ریال', cx + 87.5, y + 145, 16, '#e2e8f0');
    drawText(ctx, card.label, cx + 87.5, y + 175, 12, card.color);
  });
  
  // Chart
  drawRoundedRect(ctx, x + 30, y + 230, 760, 350, 12);
  ctx.fillStyle = 'rgba(30, 41, 59, 0.4)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.stroke();
  
  drawText(ctx, 'نمودار فروش هفت روز اخیر', x + 50, y + 260, 16, '#e2e8f0', 'left');
  
  const bars = [60, 80, 45, 90, 70, 100, 85];
  bars.forEach((h, i) => {
    if (i * 15 > progress * 100) return;
    const bx = x + 80 + i * 100;
    const barHeight = h * 2.5;
    drawRoundedRect(ctx, bx, y + 530 - barHeight, 60, barHeight, 8);
    const barGrad = ctx.createLinearGradient(bx, y + 530 - barHeight, bx, y + 530);
    barGrad.addColorStop(0, '#3b82f6');
    barGrad.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = barGrad;
    ctx.fill();
    const days = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه'];
    drawText(ctx, days[i], bx + 30, y + 550, 11, '#64748b');
  });
}

function generateFrame(frame) {
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  
  drawGradientBg(ctx, frame);
  
  const t = frame / FPS;
  
  // Scene 1: Intro (0-8s)
  if (t < 8) {
    const sceneT = t;
    drawLogo(ctx, frame, easeOutCubic(clamp(sceneT / 2, 0, 1)));
    
    if (sceneT > 2) {
      const alpha = easeOutCubic(clamp((sceneT - 2) / 1.5, 0, 1));
      ctx.globalAlpha = alpha;
      drawText(ctx, 'کاردو', WIDTH / 2, 520, 72, '#ffffff');
      drawText(ctx, 'سیستم مدیریت انبار حرفه‌ای', WIDTH / 2, 590, 28, '#94a3b8');
      ctx.globalAlpha = 1;
    }
    
    if (sceneT > 4) {
      const alpha = easeOutCubic(clamp((sceneT - 4) / 1.5, 0, 1));
      ctx.globalAlpha = alpha;
      drawText(ctx, 'مناسب برای فروشگاه‌های لوازم یدکی خودرو', WIDTH / 2, 680, 24, '#60a5fa');
      ctx.globalAlpha = 1;
    }
  }
  // Scene 2: POS (8-17s)
  else if (t < 17) {
    const sceneT = t - 8;
    const alpha = sceneT < 1 ? easeOutCubic(sceneT) : (sceneT > 8 ? easeInOutCubic((9 - sceneT) / 1) : 1);
    ctx.globalAlpha = alpha;
    
    if (sceneT > 0.5) {
      drawText(ctx, 'صندوق فروش سریع و هوشمند', WIDTH / 2, 120, 38, '#ffffff');
      drawText(ctx, 'فروش با بارکد، محاسبه خودکار و صدور فاکتور فوری', WIDTH / 2, 170, 22, '#94a3b8');
    }
    
    ctx.save();
    ctx.translate(130, 240);
    ctx.scale(0.9, 0.9);
    drawMockSidebar(ctx, 0, 0);
    drawMockPOS(ctx, 220, 0, sceneT);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  // Scene 3: Inventory (17-25s)
  else if (t < 25) {
    const sceneT = t - 17;
    const alpha = sceneT < 1 ? easeOutCubic(sceneT) : (sceneT > 7 ? easeInOutCubic((8 - sceneT) / 1) : 1);
    ctx.globalAlpha = alpha;
    
    if (sceneT > 0.5) {
      drawText(ctx, 'مدیریت موجودی پیشرفته', WIDTH / 2, 120, 38, '#ffffff');
      drawText(ctx, 'ردیابی دقیق کالا، موقعیت در انبار و هشدار کمبود', WIDTH / 2, 170, 22, '#94a3b8');
    }
    
    ctx.save();
    ctx.translate(130, 240);
    ctx.scale(0.9, 0.9);
    drawMockSidebar(ctx, 0, 0);
    drawMockInventory(ctx, 220, 0, sceneT);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  // Scene 4: Reports (25-33s)
  else if (t < 33) {
    const sceneT = t - 25;
    const alpha = sceneT < 1 ? easeOutCubic(sceneT) : (sceneT > 7 ? easeInOutCubic((8 - sceneT) / 1) : 1);
    ctx.globalAlpha = alpha;
    
    if (sceneT > 0.5) {
      drawText(ctx, 'گزارش‌گیری و تحلیل فروش', WIDTH / 2, 120, 38, '#ffffff');
      drawText(ctx, 'آمار دقیق، بدهکاران و تصمیم‌گیری هوشمندانه', WIDTH / 2, 170, 22, '#94a3b8');
    }
    
    ctx.save();
    ctx.translate(130, 240);
    ctx.scale(0.9, 0.9);
    drawMockSidebar(ctx, 0, 0);
    drawMockReports(ctx, 220, 0, sceneT);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  // Scene 5: Features & Outro (33-45s)
  else {
    const sceneT = t - 33;
    const alpha = sceneT < 1 ? easeOutCubic(sceneT) : 1;
    ctx.globalAlpha = alpha;
    
    drawLogo(ctx, frame, sceneT > 1 ? easeOutCubic(clamp((sceneT - 1) / 1, 0, 1)) : (sceneT < 2 ? easeOutCubic(clamp(sceneT / 2, 0, 1)) : 1));
    
    if (sceneT > 2) {
      const a2 = easeOutCubic(clamp((sceneT - 2) / 1.5, 0, 1));
      ctx.globalAlpha = a2;
      drawText(ctx, 'ویژگی‌های کلیدی', WIDTH / 2, 520, 42, '#ffffff');
      ctx.globalAlpha = 1;
    }
    
    if (sceneT > 3) {
      const features = ['فاکتور خرید و فروش', 'مدیریت تأمین‌کنندگان', 'انبارگردانی دقیق', 'سیستم حقوقی و مالی', 'اپ اندروید اپراتور', 'پشتیبان‌گیری خودکار'];
      features.forEach((feat, i) => {
        const a2 = easeOutCubic(clamp((sceneT - 3 - i * 0.3) / 0.8, 0, 1));
        ctx.globalAlpha = a2;
        drawRoundedRect(ctx, WIDTH / 2 - 200, 580 + i * 55, 400, 45, 22);
        ctx.fillStyle = 'rgba(59, 130, 246, 0.15)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(96, 165, 250, 0.4)';
        ctx.stroke();
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(WIDTH / 2 - 170, 602.5 + i * 55, 4, 0, Math.PI * 2);
        ctx.fill();
        drawText(ctx, feat, WIDTH / 2, 602.5 + i * 55, 20, '#e2e8f0');
        ctx.globalAlpha = 1;
      });
    }
    
    if (sceneT > 9) {
      const a2 = easeOutCubic(clamp((sceneT - 9) / 1.5, 0, 1));
      ctx.globalAlpha = a2;
      drawText(ctx, 'کاردو - انبار هوشمند، تجارت راحت‌تر', WIDTH / 2, 980, 32, '#60a5fa');
      drawText(ctx, 'Warehouse OS', WIDTH / 2, 1025, 24, '#64748b');
      ctx.globalAlpha = 1;
    }
  }
  
  return canvas.toBuffer('image/png');
}

console.log('Generating frames...');
for (let i = 0; i < TOTAL_FRAMES; i++) {
  const buffer = generateFrame(i);
  writeFileSync(join(FRAMES_DIR, `frame${String(i).padStart(6, '0')}.png`), buffer);
  if (i % 30 === 0) console.log(`Progress: ${i}/${TOTAL_FRAMES} frames`);
}

console.log('Frames generated, creating video...');
const ffmpeg = spawn(ffmpegStatic, [
  '-y',
  '-framerate', String(FPS),
  '-i', join(FRAMES_DIR, 'frame%06d.png'),
  '-c:v', 'libx264',
  '-pix_fmt', 'yuv420p',
  '-crf', '18',
  '-preset', 'medium',
  '-vf', 'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2',
  join(OUT_DIR, 'kardo-intro-vertical-1080x1920.mp4')
]);

ffmpeg.stdout.on('data', (d) => console.log(d.toString()));
ffmpeg.stderr.on('data', (d) => console.log(d.toString()));
ffmpeg.on('close', (code) => {
  console.log(`FFmpeg exited with code ${code}`);
});
