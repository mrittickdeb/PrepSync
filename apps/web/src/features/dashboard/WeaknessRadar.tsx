import { useEffect, useState } from 'react';
import type { Domain } from '@prepsync/shared';
import { DOMAIN_LABELS } from '@prepsync/shared';

interface WeaknessRadarProps {
  data: Record<Domain, number>;
  size?: number;
  animated?: boolean;
  className?: string;
}

const DOMAINS: Domain[] = ['dsa', 'systemDesign', 'backend', 'conceptual', 'behavioural'];

const DOMAIN_COLORS: Record<Domain, string> = {
  dsa: '#7C3AED',
  systemDesign: '#0EA5E9',
  backend: '#10B981',
  conceptual: '#F59E0B',
  behavioural: '#EC4899',
};

const VIEW_W = 520;
const VIEW_H = 370;
const CX = VIEW_W / 2;
const CY = VIEW_H / 2 + 8;
const MAX_RADIUS = 124;

export default function WeaknessRadar({
  data,
  animated = true,
  className,
}: WeaknessRadarProps) {
  const [progress, setProgress] = useState(animated ? 0 : 1);
  const [hoveredDomain, setHoveredDomain] = useState<Domain | null>(null);

  useEffect(() => {
    if (!animated) {
      setProgress(1);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const duration = 650;

    function tick(now: number) {
      const t = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      setProgress(eased);
      if (t < 1) rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [animated, data]);

  const numAxes = DOMAINS.length;
  const angleStep = (2 * Math.PI) / numAxes;
  const startAngle = -Math.PI / 2;

  const getPoint = (index: number, radius: number) => {
    const angle = startAngle + index * angleStep;
    return {
      x: CX + radius * Math.cos(angle),
      y: CY + radius * Math.sin(angle),
      angle,
    };
  };

  const hasAnyScore = DOMAINS.some((d) => (data[d] || 0) > 0);
  const activeCount = DOMAINS.filter((d) => (data[d] || 0) > 0).length;

  // Use a 14% visual floor when scores exist so 1-2 active domains still form a clear 2D radar polygon instead of a thin line
  const dataPoints = DOMAINS.map((domain, i) => {
    const raw = Math.max(0, Math.min(100, data[domain] || 0));
    const effective = raw > 0 ? Math.max(raw, 14) : hasAnyScore ? 14 : 0;
    const r = (effective / 100) * MAX_RADIUS * progress;
    return { domain, raw, ...getPoint(i, r) };
  });

  const polygonPoints = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  // Rank strongest & weakest among all domains
  const sorted = [...DOMAINS].sort((a, b) => (data[b] || 0) - (data[a] || 0));
  const strongest = sorted[0];
  const weakest = sorted[sorted.length - 1];

  return (
    <div className={`w-full flex flex-col xl:flex-row items-center justify-between gap-6 ${className || ''}`}>
      <div className="flex-1 w-full flex flex-col items-center">
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="w-full max-w-[480px] h-auto overflow-visible select-none"
          role="img"
          aria-label="Weakness Radar Chart"
        >
          <defs>
            <radialGradient id="ps-radar-fill" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.42" />
              <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0.12" />
            </radialGradient>
            <filter id="ps-radar-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Concentric pentagonal rings */}
          {[0.25, 0.5, 0.75, 1].map((fraction, ringIdx) => {
            const r = MAX_RADIUS * fraction;
            const pts = DOMAINS.map((_, i) => {
              const pt = getPoint(i, r);
              return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
            }).join(' ');
            // Place ring numbers cleanly along the upper-right midpoint so they never collide with DSA axis
            const tickAngle = startAngle + angleStep * 0.5;
            const tx = CX + r * Math.cos(tickAngle);
            const ty = CY + r * Math.sin(tickAngle);

            return (
              <g key={fraction}>
                <polygon
                  points={pts}
                  fill={ringIdx % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'none'}
                  stroke="var(--color-border-strong)"
                  strokeOpacity={fraction === 1 ? '0.75' : '0.45'}
                  strokeWidth={fraction === 1 ? '1.3' : '1'}
                  strokeDasharray={fraction < 1 ? '3 3' : undefined}
                />
                <text
                  x={tx + 4}
                  y={ty + 2}
                  fill="var(--color-text-muted)"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {Math.round(fraction * 100)}
                </text>
              </g>
            );
          })}

          {/* Radial axes & non-clipped labels */}
          {DOMAINS.map((domain, i) => {
            const edge = getPoint(i, MAX_RADIUS);
            const labelPt = getPoint(i, MAX_RADIUS + 26);
            const cos = Math.cos(labelPt.angle);
            const sin = Math.sin(labelPt.angle);

            const textAnchor: 'start' | 'middle' | 'end' =
              Math.abs(cos) < 0.25 ? 'middle' : cos > 0 ? 'start' : 'end';
            const labelYOffset = sin < -0.5 ? -8 : sin > 0.5 ? 2 : -4;
            const score = Math.round(data[domain] || 0);
            const isHovered = hoveredDomain === domain;

            return (
              <g
                key={domain}
                onMouseEnter={() => setHoveredDomain(domain)}
                onMouseLeave={() => setHoveredDomain(null)}
                className="cursor-default"
              >
                <line
                  x1={CX}
                  y1={CY}
                  x2={edge.x}
                  y2={edge.y}
                  stroke={isHovered ? DOMAIN_COLORS[domain] : 'var(--color-border-strong)'}
                  strokeOpacity={isHovered ? '1' : '0.55'}
                  strokeWidth={isHovered ? '1.8' : '1'}
                />
                <text
                  x={labelPt.x}
                  y={labelPt.y + labelYOffset}
                  textAnchor={textAnchor}
                  fill={isHovered ? 'var(--color-text-primary)' : 'var(--color-text-secondary)'}
                  fontSize="12.5"
                  fontWeight={isHovered ? '700' : '600'}
                  fontFamily="DM Sans, sans-serif"
                >
                  {DOMAIN_LABELS[domain]}
                </text>
                <text
                  x={labelPt.x}
                  y={labelPt.y + labelYOffset + 14}
                  textAnchor={textAnchor}
                  fill={DOMAIN_COLORS[domain]}
                  fontSize="11"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {score}/100
                </text>
              </g>
            );
          })}

          {/* Data Polygon */}
          {hasAnyScore && (
            <polygon
              points={polygonPoints}
              fill="url(#ps-radar-fill)"
              stroke="var(--color-accent)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              filter="url(#ps-radar-glow)"
            />
          )}

          {/* Vertices */}
          {dataPoints.map((pt) => {
            const isHovered = hoveredDomain === pt.domain;
            return (
              <g
                key={pt.domain}
                onMouseEnter={() => setHoveredDomain(pt.domain)}
                onMouseLeave={() => setHoveredDomain(null)}
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 6.5 : 5}
                  fill={DOMAIN_COLORS[pt.domain]}
                  stroke="var(--color-bg-surface)"
                  strokeWidth="2"
                />
              </g>
            );
          })}
        </svg>

        {!hasAnyScore && (
          <p className="text-[11px] font-mono text-text-muted mt-1">
            Complete an AI interview to plot your readiness polygon
          </p>
        )}
      </div>

      {/* Right Summary Insights */}
      <div className="w-full xl:w-52 shrink-0 flex flex-col gap-2.5 text-left">
        <div className="p-3 rounded-xl bg-bg-elevated/60 border border-border-subtle">
          <p className="text-[10px] font-mono uppercase tracking-wider text-text-muted mb-1">
            Strongest Domain
          </p>
          <p className="text-caption font-sans font-semibold text-text-primary flex items-center justify-between">
            <span>{DOMAIN_LABELS[strongest]}</span>
            <span className="font-mono text-success">{Math.round(data[strongest] || 0)}</span>
          </p>
        </div>

        <div className="p-3 rounded-xl bg-bg-elevated/60 border border-border-subtle">
          <p className="text-[10px] font-mono uppercase tracking-wider text-text-muted mb-1">
            Needs Focus
          </p>
          <p className="text-caption font-sans font-semibold text-text-primary flex items-center justify-between">
            <span>{DOMAIN_LABELS[weakest]}</span>
            <span className="font-mono text-warning">{Math.round(data[weakest] || 0)}</span>
          </p>
        </div>

        <div className="p-3 rounded-xl bg-bg-elevated/40 border border-border-subtle">
          <p className="text-[10px] font-mono uppercase tracking-wider text-text-muted mb-1">
            Coverage
          </p>
          <p className="text-caption font-mono text-text-secondary">
            {activeCount} / {DOMAINS.length} domains tested
          </p>
          {activeCount > 0 && activeCount < 3 && (
            <p className="text-[10px] text-text-muted font-sans mt-1 leading-snug">
              Try a {DOMAIN_LABELS[weakest]} session to expand your radar shape.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
