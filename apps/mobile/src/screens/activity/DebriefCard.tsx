import React from 'react';
import { View } from 'react-native';
import { Card } from '../../design/atoms';
import { useColors } from '../../design/theme';
import { TText } from '../../design/typography';

export function DebriefCard({
  title,
  caption,
  subtitle,
  children,
}: {
  title: string;
  caption?: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const c = useColors();
  return (
    <Card style={{ backgroundColor: c.paper2, paddingHorizontal: 12, paddingVertical: 11 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <TText variant="serifItalic" style={{ fontSize: 18, lineHeight: 20, color: c.ink, flexShrink: 1 }}>{title}</TText>
        {caption ? <TText variant="mono" style={{ fontSize: 10, color: c.ink3 }}>{caption}</TText> : null}
      </View>
      {subtitle ? <TText style={{ fontSize: 10.5, color: c.ink3, marginTop: 2 }}>{subtitle}</TText> : null}
      {children}
    </Card>
  );
}
