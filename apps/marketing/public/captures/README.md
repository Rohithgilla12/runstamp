# Real simulator captures for the App Store shots

Each App Store shot renders its headline on paper with one of these captures
below it, full-bleed with no device frame.

| Shot | Filename | Screen |
|---|---|---|
| 1 | `rs-1-home.png` | Home, with the latest run's card |
| 2 | `rs-2-editor.png` | Share-card editor, Postage layout, Pace route |
| 3 | `rs-3-places.png` | Places, lifetime map and city list |
| 4 | `rs-4-stamps.png` | Stamps catalogue, All filter |
| 5 | `rs-5-analytics.png` | Stats, Year scope |
| 6 | `rs-6-year.png` | Year in Stamps, the ledger card |

## Capture

Use a 6.9" simulator (iPhone 16 Pro Max or 17 Pro Max), which captures at
native 1320×2868. Run a Release build signed in as the App Review demo
account (`appreview@gilla.fun`, password in 1Password). Its data is a copy of
a real running history.

```bash
xcrun simctl status_bar booted override --time "9:41" --batteryLevel 100 --batteryState charged --cellularBars 4 --wifiBars 3
xcrun simctl io booted screenshot apps/marketing/public/captures/rs-1-home.png
```

Then re-render:

```bash
pnpm -F @runstamp/marketing render:appstore
```
