import React from 'react';
import Svg, { Circle, Text as SvgText } from 'react-native-svg';
import { SLOTS, type PunchCard } from '../../analytics/punchcard';
import { FONT } from '../fonts';
import { ShareableChartCard } from '../ShareableChartCard';
import { useColors } from '../theme';
import { TText } from '../typography';

interface Props {
  card: PunchCard;
  periodLabel: string;
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const W = 300;
const X0 = 34;
const HEAD = 14;
const ROW = 17;
const H = HEAD + DAYS.length * ROW;
const MAX_R = 7;

export function PunchCardCard({ card, periodLabel }: Props) {
  const c = useColors();
  const { peak } = card;
  if (!peak) return null;

  const max = peak.count;
  const col = (W - X0) / SLOTS.length;
  const slotLabel = SLOTS.find((s) => s.id === peak.slot)?.label ?? '';

  return (
    <ShareableChartCard
      title="When you run"
      subtitle={`${periodLabel} · dot size = runs in that slot`}
      explanation="Each row is a weekday, each column a start-time slot. Bigger, darker dots mean more runs started there."
    >
      <Svg width={W} height={H}>
        {SLOTS.map((s, j) => (
          <SvgText key={s.id} x={X0 + j * col + col / 2} y={9} fontSize={8} fill={c.ink3} textAnchor="middle" fontFamily={FONT.mono}>
            {s.label}
          </SvgText>
        ))}
        {card.grid.map((row, i) => {
          const cy = HEAD + i * ROW + ROW / 2;
          return (
            <React.Fragment key={DAYS[i]}>
              <SvgText x={0} y={cy + 3} fontSize={8.5} fill={c.ink3} fontFamily={FONT.mono}>{DAYS[i]}</SvgText>
              {row.map((count, j) => {
                const cx = X0 + j * col + col / 2;
                if (count === 0) return <Circle key={j} cx={cx} cy={cy} r={1} fill={c.ink3} opacity={0.4} />;
                const t = count / max;
                return <Circle key={j} cx={cx} cy={cy} r={1.8 + Math.sqrt(t) * (MAX_R - 1.8)} fill={c.ink} opacity={0.35 + 0.65 * t} />;
              })}
            </React.Fragment>
          );
        })}
      </Svg>
      <TText style={{ fontSize: 11, lineHeight: 15, color: c.ink2, marginTop: 6 }}>
        Most often {DAYS[peak.weekday]} around <TText variant="mono" style={{ fontSize: 11, color: c.ink2 }}>{slotLabel}</TText>
        {' · '}
        <TText variant="mono" style={{ fontSize: 11, color: c.ink2 }}>{peak.count}</TText> of{' '}
        <TText variant="mono" style={{ fontSize: 11, color: c.ink2 }}>{card.total}</TText> runs.
      </TText>
    </ShareableChartCard>
  );
}
