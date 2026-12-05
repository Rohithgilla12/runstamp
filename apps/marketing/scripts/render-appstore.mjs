// Render the App Store asset set:
//   • 6 framed screenshots via `remotion still`, at 1320×2868 for the large
//     Dynamic Island slot and resized to 1206×2622 for the medium slot, which
//     App Store Connect requires
//   • the 1024×1024 app icon, flattened opaque (App Store rejects alpha)
// Run from the package: `pnpm -F @runstamp/marketing render:appstore`.

import { execSync } from "node:child_process";
import { mkdirSync } from "node:fs";

// Order mirrors SHOT_LIST in src/appstore/shots.tsx — keep in sync.
const SHOTS = ["hero", "editor", "places", "stamps", "analytics", "year"];

const OUT = "out/appstore";
// The two aspect ratios differ by 0.07%, so a straight resize distorts nothing visible.
const SIZES = [
  { dir: `${OUT}/1320x2868`, w: 1320, h: 2868 },
  { dir: `${OUT}/1206x2622`, w: 1206, h: 2622 },
];
for (const { dir } of SIZES) mkdirSync(dir, { recursive: true });

const run = (cmd) => execSync(cmd, { stdio: "inherit" });

console.log(`\n▸ Rendering ${SHOTS.length} App Store screenshots → ${OUT}/`);
// `remotion` is on PATH because pnpm injects node_modules/.bin when running
// the package script; child processes inherit it. (Avoids npx flakiness.)
SHOTS.forEach((id, i) => {
  const n = String(i + 1).padStart(2, "0");
  const [large, medium] = SIZES.map(({ dir }) => `${dir}/${n}-${id}.png`);
  run(`remotion still AppStore-${id} ${large}`);
  run(
    `ffmpeg -y -loglevel error -i ${large} ` +
      `-vf "scale=${SIZES[1].w}:${SIZES[1].h}:flags=lanczos,format=rgb24" ${medium}`
  );
});

console.log(`\n▸ Flattening app icon → ${OUT}/app-icon-1024.png`);
// Scale the source icon to 1024² and composite it over solid paper, so any
// size or transparency lands as an opaque 1024×1024 store icon.
run(
  `ffmpeg -y -f lavfi -i color=c=0xF3EDE2:s=1024x1024 -i ../mobile/assets/icon.png ` +
    `-filter_complex "[1]scale=1024:1024[ic];[0][ic]overlay,format=rgb24" -frames:v 1 ${OUT}/app-icon-1024.png`
);

console.log(`\n✓ Done. App Store assets in apps/marketing/${OUT}/`);
console.log("  → 1206x2622/: the required iPhone slot (Dynamic Island, medium display).");
console.log("  → 1320x2868/: the iPhone slot for large Dynamic Island displays.");
console.log("  → app-icon-1024.png: the store icon (1024×1024, opaque, no rounding).");
console.log("  → app preview VIDEO is a separate, screen-recorded asset — see APPSTORE.md.\n");
