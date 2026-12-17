import { useEffect, useRef } from 'react';
import gsap from 'gsap';

// 32 progressive candlesticks rising from deep emerald on the left to bright lime on the upper right
const CANDLESTICKS = [
  { x: 38, y: 585, h: 48, wt: 545, wb: 655, color: '#274F1E', op: 0.45 },
  { x: 82, y: 615, h: 52, wt: 575, wb: 690, color: '#2D5C22', op: 0.5 },
  { x: 126, y: 590, h: 44, wt: 552, wb: 660, color: '#2A5520', op: 0.5 },
  { x: 170, y: 505, h: 64, wt: 442, wb: 590, color: '#336926', op: 0.55 },
  { x: 214, y: 520, h: 58, wt: 468, wb: 604, color: '#316424', op: 0.55 },
  { x: 258, y: 455, h: 68, wt: 400, wb: 555, color: '#3A762B', op: 0.6 },
  { x: 302, y: 418, h: 46, wt: 378, wb: 492, color: '#3E7E2E', op: 0.65 },
  { x: 346, y: 422, h: 54, wt: 376, wb: 508, color: '#3C7A2C', op: 0.65 },
  { x: 390, y: 348, h: 66, wt: 306, wb: 442, color: '#458A32', op: 0.7 },
  { x: 434, y: 412, h: 16, wt: 388, wb: 456, color: '#4A9236', op: 0.7 },
  { x: 478, y: 310, h: 98, wt: 278, wb: 432, color: '#4C9737', op: 0.75 },
  { x: 522, y: 398, h: 88, wt: 342, wb: 524, color: '#468C33', op: 0.72 },
  { x: 566, y: 492, h: 68, wt: 446, wb: 596, color: '#4A9436', op: 0.75 },
  { x: 610, y: 458, h: 44, wt: 416, wb: 534, color: '#51A03B', op: 0.78 },
  { x: 654, y: 432, h: 28, wt: 382, wb: 486, color: '#55A83E', op: 0.8 },
  { x: 698, y: 436, h: 38, wt: 356, wb: 506, color: '#58AE40', op: 0.82 },
  { x: 742, y: 424, h: 44, wt: 368, wb: 504, color: '#5CB543', op: 0.84 },
  { x: 786, y: 446, h: 78, wt: 410, wb: 552, color: '#5EB944', op: 0.85 },
  { x: 830, y: 550, h: 74, wt: 518, wb: 662, color: '#68C74B', op: 0.88 },
  { x: 874, y: 478, h: 88, wt: 436, wb: 612, color: '#6CCD4E', op: 0.9 },
  { x: 918, y: 446, h: 58, wt: 396, wb: 562, color: '#72D553', op: 0.9 },
  { x: 962, y: 416, h: 52, wt: 374, wb: 502, color: '#74D855', op: 0.9 },
  { x: 1006, y: 452, h: 38, wt: 388, wb: 524, color: '#78DD58', op: 0.92 },
  { x: 1050, y: 300, h: 162, wt: 248, wb: 484, color: '#82E55E', op: 0.95 },
  { x: 1094, y: 234, h: 118, wt: 196, wb: 382, color: '#8CEB64', op: 0.96 },
  { x: 1138, y: 222, h: 66, wt: 186, wb: 318, color: '#94F069', op: 0.96 },
  { x: 1182, y: 244, h: 42, wt: 204, wb: 326, color: '#9AF36D', op: 0.95 },
  { x: 1226, y: 256, h: 44, wt: 196, wb: 332, color: '#9DF46F', op: 0.95 },
  { x: 1270, y: 272, h: 52, wt: 212, wb: 368, color: '#A1F671', op: 0.95 },
  { x: 1314, y: 314, h: 62, wt: 242, wb: 412, color: '#A6F873', op: 0.96 },
  { x: 1358, y: 218, h: 136, wt: 196, wb: 396, color: '#AEFB76', op: 0.98 },
  { x: 1402, y: 92, h: 146, wt: 44, wb: 268, color: '#B8FF65', op: 1 },
];

const POLY_VERTICES = [
  { x: 0, y: 405 },
  { x: 184, y: 376 },
  { x: 356, y: 286 },
  { x: 522, y: 352 },
  { x: 604, y: 696 },
  { x: 804, y: 500 },
  { x: 960, y: 324 },
  { x: 1084, y: 426 },
  { x: 1292, y: 364 },
  { x: 1402, y: 310 },
  { x: 1460, y: 294 },
];

const X_MARKS = [
  { x: 82, y: 294, size: 7, opacity: 0.32 },
  { x: 300, y: 180, size: 7, opacity: 0.68 },
  { x: 590, y: 294, size: 7, opacity: 0.35 },
  { x: 890, y: 696, size: 7.5, opacity: 0.85 },
  { x: 1178, y: 412, size: 7.5, opacity: 0.55 },
  { x: 1252, y: 68, size: 7, opacity: 0.28 },
];

const GRID_X = [120, 240, 360, 480, 600, 720, 840, 960, 1080, 1200, 1320];
const GRID_Y = [95, 190, 285, 380, 475, 570, 665];

export function HeroChartVisual() {
  const wrapperRef = useRef(null);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) {
      return undefined;
    }

    const mm = gsap.matchMedia();

    mm.add(
      '(min-width: 1024px) and (prefers-reduced-motion: no-preference)',
      () => {
        const host = wrapper.closest('section') || wrapper;
        const layers = wrapper.querySelectorAll('[data-parallax-depth]');
        const quickSetters = Array.from(layers).map((layer) => ({
          depth: Number(layer.getAttribute('data-parallax-depth')) || 0.4,
          xTo: gsap.quickTo(layer, 'x', { duration: 0.6, ease: 'power2.out' }),
          yTo: gsap.quickTo(layer, 'y', { duration: 0.6, ease: 'power2.out' }),
        }));

        const handlePointerMove = (event) => {
          const rect = host.getBoundingClientRect();
          const normX = (event.clientX - rect.left) / rect.width - 0.5;
          const normY = (event.clientY - rect.top) / rect.height - 0.5;

          for (const item of quickSetters) {
            item.xTo(normX * 18 * item.depth);
            item.yTo(normY * 12 * item.depth);
          }
        };

        const handlePointerLeave = () => {
          for (const item of quickSetters) {
            item.xTo(0);
            item.yTo(0);
          }
        };

        host.addEventListener('pointermove', handlePointerMove);
        host.addEventListener('pointerleave', handlePointerLeave);

        return () => {
          host.removeEventListener('pointermove', handlePointerMove);
          host.removeEventListener('pointerleave', handlePointerLeave);
        };
      },
    );

    return () => mm.revert();
  }, []);

  const polyPoints = POLY_VERTICES.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <div
      ref={wrapperRef}
      className="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    >
      {/* Upper-right atmospheric lime illumination matching reference */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 56% 68% at 88% 10%, rgba(132, 204, 22, 0.24), rgba(184, 255, 101, 0.06) 44%, transparent 74%)',
        }}
      />

      <svg
        viewBox="0 0 1440 760"
        preserveAspectRatio="xMaxYMid slice"
        className="h-full w-full select-none"
      >
        <defs>
          <linearGradient id="tradexSweepStroke" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#3B6E2A" stopOpacity="0.55" />
            <stop offset="55%" stopColor="#6CD149" stopOpacity="0.75" />
            <stop offset="100%" stopColor="#B8FF65" stopOpacity="0.98" />
          </linearGradient>
          <filter
            id="tradexPointGlow"
            x="-100%"
            y="-100%"
            width="300%"
            height="300%"
          >
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Layer 1: Faint Charcoal Financial Grid */}
        <g data-parallax-depth="0.2">
          {GRID_Y.map((y) => (
            <line
              key={`gy-${y}`}
              x1="0"
              y1={y}
              x2="1440"
              y2={y}
              stroke="#171E19"
              strokeWidth="1"
            />
          ))}
          {GRID_X.map((x) => (
            <line
              key={`gx-${x}`}
              x1={x}
              y1="0"
              x2={x}
              y2="760"
              stroke="#171E19"
              strokeWidth="1"
            />
          ))}
        </g>

        {/* Layer 2: Polygonal Trend Line & Dot Vertices */}
        <g data-parallax-depth="0.4">
          <polyline
            data-hero-line="secondary"
            points={polyPoints}
            fill="none"
            stroke="#364239"
            strokeWidth="1.5"
            strokeLinejoin="round"
            opacity="0.85"
          />
          {POLY_VERTICES.slice(1, -1).map((pt) => (
            <circle
              key={`pv-${pt.x}-${pt.y}`}
              data-hero-node
              cx={pt.x}
              cy={pt.y}
              r="3.5"
              fill="#425045"
              opacity="0.85"
            />
          ))}
        </g>

        {/* Layer 3: Progressive Lime-Green Candlesticks */}
        <g data-parallax-depth="0.65">
          {CANDLESTICKS.map((c) => (
            <g key={c.x} data-hero-candle>
              <line
                x1={c.x}
                y1={c.wt}
                x2={c.x}
                y2={c.wb}
                stroke={c.color}
                strokeWidth="2"
                opacity={c.op}
              />
              <rect
                x={c.x - 14}
                y={c.y}
                width="28"
                height={c.h}
                rx="2"
                fill={c.color}
                opacity={c.op}
              />
            </g>
          ))}
        </g>

        {/* Layer 4: Sweeping Smooth Lime Spline & Glowing Terminal Data Point */}
        <g data-parallax-depth="0.85">
          <path
            data-hero-line="primary"
            d="M -20 352 C 310 530, 620 678, 920 648 C 1135 628, 1295 512, 1460 374"
            fill="none"
            stroke="url(#tradexSweepStroke)"
            strokeWidth="2.2"
            strokeLinecap="round"
          />

          {/* Subtle glowing active point on upper-right surge */}
          <g data-hero-node>
            <circle
              data-active-pulse
              cx="1402"
              cy="92"
              r="18"
              fill="#B8FF65"
              opacity="0.2"
            />
            <circle
              cx="1402"
              cy="92"
              r="6"
              fill="#B8FF65"
              filter="url(#tradexPointGlow)"
            />
            <circle cx="1402" cy="92" r="2.2" fill="#0B0E11" />
          </g>
        </g>

        {/* Layer 5: Signature Floating × Marks */}
        <g data-parallax-depth="1">
          {X_MARKS.map((mark) => (
            <g
              key={`xm-${mark.x}-${mark.y}`}
              data-hero-label
              transform={`translate(${mark.x} ${mark.y})`}
            >
              <path
                d={`M-${mark.size} -${mark.size} L${mark.size} ${mark.size} M-${mark.size} ${mark.size} L${mark.size} -${mark.size}`}
                stroke="#A3F05A"
                strokeOpacity={mark.opacity}
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </g>
          ))}
        </g>
      </svg>

      {/* Left-to-right readability vignette so Hero headline & CTAs remain razor sharp */}
      <div
        className="absolute inset-0 hidden lg:block"
        style={{
          background:
            'linear-gradient(90deg, rgba(11, 14, 17, 0.96) 0%, rgba(11, 14, 17, 0.9) 38%, rgba(11, 14, 17, 0.48) 64%, rgba(11, 14, 17, 0.14) 100%)',
        }}
      />
      <div
        className="absolute inset-0 lg:hidden"
        style={{
          background:
            'linear-gradient(180deg, rgba(11, 14, 17, 0.92) 0%, rgba(11, 14, 17, 0.84) 55%, rgba(11, 14, 17, 0.56) 100%)',
        }}
      />
    </div>
  );
}
