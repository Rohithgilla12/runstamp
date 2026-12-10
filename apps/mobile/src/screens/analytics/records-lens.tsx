import React from 'react';
import { View } from 'react-native';
import { SectionHeader } from '../../design/atoms';
import { useBestEfforts } from '../../state/useBestEfforts';
import { BestEffortRow } from './best-effort-row';

export function RecordsLens() {
  const { efforts } = useBestEfforts();
  return (
    <View style={{ paddingHorizontal: 20 }}>
      {efforts.length > 0 && (
        <>
          <SectionHeader title="Personal bests" />
          <View style={{ gap: 6 }}>
            {efforts.map((e) => <BestEffortRow key={e.label} effort={e} />)}
          </View>
        </>
      )}
    </View>
  );
}
