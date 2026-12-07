import React, { memo, useReducer } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useColors } from '../../design/theme';
import { TText } from '../../design/typography';
import { LAYOUTS } from '../layouts/registry';
import { LayoutThumbnail, hasThumbnail, thumbnailKey } from '../layouts/LayoutThumbnail';
import { LAYER_PRESETS } from '../layers';
import type { Activity, LayoutId, LiveStreams } from '../layouts/types';

interface Props {
  run: Activity;
  live: LiveStreams;
  photoUri: string | null;
  activeId: LayoutId;
  onSelect: (id: LayoutId) => void;
  // False while the run's streams are still loading, so thumbnails aren't snapshotted twice.
  ready: boolean;
}

export const LayoutShelf = memo(function LayoutShelf({ run, live, photoUri, activeId, onSelect, ready }: Props) {
  const c = useColors();
  const [, handOn] = useReducer((n: number) => n + 1, 0);
  const hasRoute = live.rawLatLng != null && live.rawLatLng.length > 1;
  const keyOf = (id: LayoutId) => thumbnailKey(run.id, id, photoUri, hasRoute);
  const capturing = ready ? LAYOUTS.find((l) => !hasThumbnail(keyOf(l.id)))?.id : undefined;
  const activeName = LAYOUTS.find((l) => l.id === activeId)?.name ?? '';
  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 14 }}>
        <TText variant="mono" style={{ fontSize: 10, letterSpacing: 1.5, color: c.ink3 }}>LAYOUT</TText>
        <TText variant="mono" style={{ fontSize: 9, color: c.ink3 }}>{activeName.toLowerCase()}</TText>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 6, gap: 8, paddingBottom: 4 }}>
        {LAYOUTS.map((l) => {
          const active = l.id === activeId;
          return (
            <Pressable key={l.id} onPress={() => onSelect(l.id)}>
              <View style={{
                borderRadius: 7,
                padding: 1.5,
                borderWidth: 1.5,
                borderColor: active ? c.accent : c.line,
              }}>
                <LayoutThumbnail
                  run={run}
                  layout={l}
                  layers={LAYER_PRESETS[l.id]}
                  photoUri={photoUri}
                  live={live}
                  cacheKey={keyOf(l.id)}
                  capture={l.id === capturing}
                  onCaptured={handOn}
                />
              </View>
              <TText style={{ fontSize: 9, color: active ? c.ink : c.ink3, textAlign: 'center', marginTop: 2 }}>{l.name}</TText>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
});
