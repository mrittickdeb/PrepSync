import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Polygon, Text as SvgText } from 'react-native-svg';
import type { Domain, ReadinessIndex } from '@prepsync/shared';
import { COLORS } from '@/theme/tokens';

const AXES: Array<{ key: Domain; label: string; color: string }> = [
  { key: 'dsa', label: 'DSA', color: '#A78BFA' },
  { key: 'systemDesign', label: 'Sys Design', color: '#38BDF8' },
  { key: 'backend', label: 'Backend', color: '#34D399' },
  { key: 'conceptual', label: 'Conceptual', color: '#FCD34D' },
  { key: 'behavioural', label: 'Behavioural', color: '#F9A8D4' },
];

export default function WeaknessRadar({ readiness }: { readiness?: ReadinessIndex }) {
  const size = 290;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 84;
  const levels = [0.25, 0.5, 0.75, 1];

  const getPoint = (index: number, factor: number) => {
    const angle = (Math.PI * 2 * index) / AXES.length - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * radius * factor,
      y: cy + Math.sin(angle) * radius * factor,
    };
  };

  const dataPoints = AXES.map((axis, idx) => {
    const raw = readiness ? (readiness[axis.key] ?? 0) : 0;
    const norm = Math.max(0.06, Math.min(1, raw / 100));
    return { ...getPoint(idx, norm), score: raw, axis };
  });

  const dataPolygon = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <View style={styles.wrap}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {levels.map((lvl) => {
          const pts = AXES.map((_, idx) => {
            const p = getPoint(idx, lvl);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          }).join(' ');
          return (
            <Polygon
              key={lvl}
              points={pts}
              fill="none"
              stroke="rgba(255,255,255,0.1)"
              strokeWidth={1}
              strokeDasharray="3,3"
            />
          );
        })}

        {AXES.map((_, idx) => {
          const end = getPoint(idx, 1);
          return (
            <Line
              key={idx}
              x1={cx}
              y1={cy}
              x2={end.x}
              y2={end.y}
              stroke="rgba(255,255,255,0.1)"
              strokeWidth={1}
            />
          );
        })}

        <Polygon
          points={dataPolygon}
          fill="rgba(0,212,255,0.18)"
          stroke={COLORS.accent}
          strokeWidth={2}
        />

        {dataPoints.map((p, idx) => {
          const labelPos = getPoint(idx, 1.32);
          return (
            <SvgText
              key={`lbl-${p.axis.key}`}
              x={labelPos.x}
              y={labelPos.y - 4}
              fill={COLORS.textSecondary}
              fontSize={10.5}
              fontWeight="600"
              textAnchor="middle"
            >
              {p.axis.label}
            </SvgText>
          );
        })}

        {dataPoints.map((p, idx) => {
          const labelPos = getPoint(idx, 1.32);
          return (
            <SvgText
              key={`val-${p.axis.key}`}
              x={labelPos.x}
              y={labelPos.y + 10}
              fill={p.axis.color}
              fontSize={10.5}
              fontWeight="700"
              textAnchor="middle"
            >
              {`${p.score}/100`}
            </SvgText>
          );
        })}

        {dataPoints.map((p) => (
          <Circle
            key={`dot-${p.axis.key}`}
            cx={p.x}
            cy={p.y}
            r={4}
            fill={p.axis.color}
            stroke={COLORS.bgSurface}
            strokeWidth={1.5}
          />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
});
