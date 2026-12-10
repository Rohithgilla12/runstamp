import React from 'react';
import { View } from 'react-native';
import type { BriefRow, BriefStatus } from '../../analytics/trainingBrief';
import { Card } from '../atoms';
import { useColors, type Palette } from '../theme';
import { TText } from '../typography';

// Solar stays reserved for PRs, so "watch" is plain ink plus the word.
function dotColor(status: BriefStatus, c: Palette): string {
  return status === 'good' ? c.moss : status === 'watch' ? c.ink : c.ink3;
}

export function TrainingBriefCard({ rows }: { rows: readonly BriefRow[] }) {
  const c = useColors();
  if (rows.length === 0) return null;
  return (
    <Card style={{ backgroundColor: c.paper2, paddingVertical: 12 }}>
      <TText variant="serifItalic" style={{ fontSize: 19, lineHeight: 22, color: c.ink, marginBottom: 4 }}>This week’s read</TText>
      {rows.map((r, i) => (
        <View
          key={r.key}
          accessible
          accessibilityLabel={`${r.label}, ${r.status}. ${r.text} ${r.value}, ${r.caption}.`}
          style={{ flexDirection: 'row', gap: 10, paddingVertical: 9, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.line }}
        >
          <View style={{ width: 7, height: 7, borderRadius: 4, marginTop: 5, backgroundColor: dotColor(r.status, c) }} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <TText style={{ fontSize: 12.5, fontWeight: '600', color: c.ink }}>{r.label}</TText>
              {r.status === 'watch' && (
                <View style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, borderWidth: 1, borderColor: c.ink }}>
                  <TText variant="mono" style={{ fontSize: 8.5, letterSpacing: 1, color: c.ink }}>WATCH</TText>
                </View>
              )}
            </View>
            <TText style={{ fontSize: 11.5, lineHeight: 15, color: c.ink2, marginTop: 2 }}>{r.text}</TText>
            <TText variant="mono" style={{ fontSize: 9.5, color: c.ink3, marginTop: 3 }}>{r.caption}</TText>
          </View>
          <TText variant="monoMedium" style={{ fontSize: 14, color: c.ink, letterSpacing: -0.3 }}>{r.value}</TText>
        </View>
      ))}
    </Card>
  );
}
