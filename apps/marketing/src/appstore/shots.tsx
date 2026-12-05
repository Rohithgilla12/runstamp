// App Store screenshot set, in store order. Each shot pairs a headline with a
// real simulator capture from public/captures/ (see the README there).

import { colors } from "../theme";

export interface Shot {
  id: string;
  eyebrow: string;
  headline: React.ReactNode;
  sub: string;
  capture: string;
}

const accent = (text: string) => <span style={{ color: colors.accent }}>{text}</span>;

export const SHOT_LIST: Shot[] = [
  {
    id: "hero",
    eyebrow: "Runstamp",
    headline: (
      <>
        Collect a {accent("stamp")}
        <br />for every run.
      </>
    ),
    sub: "Your runs from Apple Health, made worth keeping.",
    capture: "captures/rs-1-home.png",
  },
  {
    id: "editor",
    eyebrow: "Share-card editor",
    headline: (
      <>
        Every run,
        <br />a {accent("keepsake")}.
      </>
    ),
    sub: "Thirty layouts. Add a photo, colour the route by pace, export to your story.",
    capture: "captures/rs-2-editor.png",
  },
  {
    id: "places",
    eyebrow: "Places",
    headline: (
      <>
        A passport for the
        <br />{accent("cities")} you've run.
      </>
    ),
    sub: "Every city and country you've run in, on one map.",
    capture: "captures/rs-3-places.png",
  },
  {
    id: "stamps",
    eyebrow: "Stamp catalogue",
    headline: (
      <>
        Earned by {accent("running")}.
        <br />Not by tapping.
      </>
    ),
    sub: "Common, Rare, and Mythic. Sub-3:45 marathon. Stamped.",
    capture: "captures/rs-4-stamps.png",
  },
  {
    id: "analytics",
    eyebrow: "Statistics",
    headline: (
      <>
        Read your training
        <br />{accent("honestly")}.
      </>
    ),
    sub: "Totals, a run heatmap, and every month at a glance. No cheerleading.",
    capture: "captures/rs-5-analytics.png",
  },
  {
    id: "year",
    eyebrow: "Year in stamps",
    headline: (
      <>
        Your year,
        <br />{accent("stamped")}.
      </>
    ),
    sub: "Every run of the year, recapped into an album worth sharing.",
    capture: "captures/rs-6-year.png",
  },
];

export const SHOTS: Record<string, Shot> = Object.fromEntries(SHOT_LIST.map((shot) => [shot.id, shot]));
