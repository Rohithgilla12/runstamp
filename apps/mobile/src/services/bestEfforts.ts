import { z } from 'zod';
import { apiGet } from './api';

export interface BestEffort {
  distanceM: number;
  label: string;
  timeSeconds: number;
  achievedAt: string;
  activityId: string;
}

export interface BestEffortsResponse {
  efforts: BestEffort[];
}

export function listBestEfforts(idToken: string | null): Promise<BestEffortsResponse> {
  return apiGet<BestEffortsResponse>('/v1/best-efforts', { idToken });
}

const BestEffortHistoryEntrySchema = z.object({
  distanceM: z.number(),
  label: z.string(),
  timeSeconds: z.number(),
  achievedAt: z.string(),
  activityId: z.string(),
  city: z.string(),
  country: z.string(),
});

const BestEffortHistoryResponseSchema = z.object({
  efforts: z.array(BestEffortHistoryEntrySchema),
});

export type BestEffortHistoryEntry = z.infer<typeof BestEffortHistoryEntrySchema>;
export type BestEffortHistoryResponse = z.infer<typeof BestEffortHistoryResponseSchema>;

/** Every per-activity best effort at the PR distances, oldest first. */
export async function listBestEffortHistory(idToken: string | null, signal?: AbortSignal): Promise<BestEffortHistoryResponse> {
  const raw = await apiGet<unknown>('/v1/best-efforts/history', { idToken, signal });
  // Strict, unlike parseOrWarn: Records has a fallback, so a bad payload should land there instead of crashing the lens.
  return BestEffortHistoryResponseSchema.parse(raw);
}
