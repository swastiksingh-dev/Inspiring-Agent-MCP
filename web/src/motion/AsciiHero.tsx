import { useEffect, useRef } from 'react';
import { useMotionPreference } from './useReducedMotion.js';

interface Props {
  className?: string;
  /** 0..1 — share of grid cells that actually get a dot. */
  density?: number;
}

/**
 * M-01: slow-drifting dotted field, 30 fps cap, cursor-reactive, paused when
 * hidden or off-screen. Reduced motion renders one static frame.
 */
export function AsciiHero({ className = '', density = 0.42 }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useMotionPreference();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    let width = 0;
    let height = 0;
    let visible = true;
    let frame = 0;
    let last = 0;
    let phase = 0;
    const pointer = { x: -1000, y: -1000 };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    };

    const draw = () => {
      context.clearRect(0, 0, width, height);
      const step = Math.max(10, Math.floor(Math.sqrt((width * height) / 700)));
      const cols = Math.ceil(width / step);
      const rows = Math.ceil(height / step);
      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          // Stable hash keeps the texture from flickering between frames.
          const hash = ((col * 73856093) ^ (row * 19349663)) >>> 0;
          if ((hash % 1000) / 1000 > density) continue;
          const x = col * step + (hash % step);
          const y = row * step + (hash % (step * 2));
          const drift = Math.sin(phase + col * 0.18 + row * 0.12) * 1.4;
          const dx = x + drift - pointer.x;
          const dy = y - pointer.y;
          const near = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / 120);
          const alpha = 0.07 + near * 0.22 + (hash % 5) * 0.012;
          const coral = hash % 47 === 0;
          context.fillStyle = coral
            ? `rgba(232, 128, 95, ${Math.min(0.5, alpha + 0.12)})`
            : `rgba(237, 237, 237, ${Math.min(0.4, alpha)})`;
          const radius = near > 0.2 ? 1.5 : 1;
          context.beginPath();
          context.arc(x + drift, y, radius, 0, Math.PI * 2);
          context.fill();
        }
      }
    };

    const loop = (time: number) => {
      frame = requestAnimationFrame(loop);
      if (!visible || time - last < 1000 / 30) return;
      last = time;
      phase += 0.003;
      draw();
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top;
      if (reduced) draw();
    };
    const onVisibility = () => {
      visible = document.visibilityState === 'visible';
    };

    const observer = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? false;
    });
    observer.observe(canvas);

    resize();
    if (!reduced) frame = requestAnimationFrame(loop);

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [density, reduced]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full opacity-90 ${className}`}
    />
  );
}
