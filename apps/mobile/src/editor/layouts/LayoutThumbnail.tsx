import React, { memo, useEffect, useRef } from 'react';
import { Image, InteractionManager, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { Canvas } from '../canvas/Canvas';
import type { LayerStack } from '../layers';
import type { Activity, Layout, LiveStreams, StickerInstance } from './types';

const W = 44;
const H = 62;
// The canvas renders at editor size and is scaled down, so stickers and
// scaffolding keep their real proportions in the thumbnail.
const REF_W = 360;
const REF_H = REF_W * (H / W);
const SCALE = W / REF_W;
// Gives the photo and map tiles a beat to decode before the snapshot.
const SETTLE_MS = 180;
const FAILED = '';

const cache = new Map<string, string>();

export function thumbnailKey(runId: string, layoutId: string, photoUri: string | null, hasRoute: boolean) {
  return `${runId}::${layoutId}::${photoUri ?? ''}::${hasRoute ? 'r' : '-'}`;
}

export function hasThumbnail(key: string) {
  return cache.has(key);
}

const noop = () => {};

interface Props {
  run: Activity;
  layout: Layout;
  layers: LayerStack;
  photoUri: string | null;
  live: LiveStreams;
  cacheKey: string;
  // Only one thumbnail renders a live canvas at a time; the shelf hands the turn on.
  capture: boolean;
  onCaptured: () => void;
}

export const LayoutThumbnail = memo(function LayoutThumbnail({
  run, layout, layers, photoUri, live, cacheKey, capture, onCaptured,
}: Props) {
  const ref = useRef<View>(null);
  const uri = cache.get(cacheKey);

  useEffect(() => {
    if (!capture || cache.has(cacheKey)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const handle = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => {
        captureRef(ref, { format: 'png', quality: 0.6, result: 'tmpfile' })
          .then((file) => cache.set(cacheKey, file))
          .catch(() => cache.set(cacheKey, FAILED))
          .finally(onCaptured);
      }, SETTLE_MS);
    });
    return () => {
      handle.cancel();
      if (timer) clearTimeout(timer);
    };
  }, [capture, cacheKey, onCaptured]);

  if (uri) {
    return <Image source={{ uri }} style={{ width: W, height: H, borderRadius: 6 }} />;
  }

  if (!capture || uri === FAILED) {
    return <View style={{ width: W, height: H, borderRadius: 6, backgroundColor: layout.frame?.backdrop ?? '#14110d' }} />;
  }

  const seed: StickerInstance[] = (layout.seed ?? []).map((s, i) => ({
    id: `thumb-${layout.id}-${i}`,
    key: s.key,
    x: s.x,
    y: s.y,
    scale: s.scale ?? 1,
  }));

  return (
    <View ref={ref} collapsable={false} style={{ width: W, height: H, borderRadius: 6, overflow: 'hidden' }}>
      <View style={{ width: REF_W, height: REF_H, transform: [{ scale: SCALE }], transformOrigin: 'top left' }}>
        <Canvas
          run={run}
          layout={layout}
          width={REF_W}
          height={REF_H}
          layers={layers}
          photoUri={photoUri}
          stickers={seed}
          live={live}
          selected={null}
          onSelect={noop}
          onMove={noop}
          onScale={noop}
          onRemove={noop}
          frozen
          hideWatermark
        />
      </View>
    </View>
  );
});
