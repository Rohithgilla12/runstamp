# App Store listing for Runstamp 1.0

Everything to fill in on the App Store Connect pages, ready to paste, in page
order. Check the character counts with `pnpm -F @runstamp/marketing check:listing`.
Screenshots and the store icon come from `pnpm -F @runstamp/marketing
render:appstore` (see [APPSTORE.md](./APPSTORE.md)).

Strava is off in 1.0 (`STRAVA_ENABLED = false` in
`apps/mobile/src/config/features.ts`).
Nothing below mentions Strava, Android, or pricing, because App Review rejects
metadata that describes features or platforms the build does not have
(guideline 2.3.1). Re-add Strava to the copy and the privacy answers in the
same release that flips the flag.

## App Information

| Field | Value |
|---|---|
| Name | `Runstamp` |
| Subtitle | `Collect a stamp for every run` |
| Bundle ID | `fun.gilla.runstamp` |
| SKU | `runstamp-ios` |
| Primary category | Health & Fitness |
| Secondary category | Sports |
| Content rights | Does not contain, show, or access third-party content |
| Age rating | 4+ (answer None or No to every questionnaire item) |
| Privacy Policy URL | `https://runstamp.gilla.fun/privacy` |

## Version 1.0

### Previews and Screenshots

Render first: `pnpm -F @runstamp/marketing render:appstore`. Drag the files in
this order: `01-hero`, `02-editor`, `03-places`, `04-stamps`, `05-analytics`,
`06-year`.

| Slot in App Store Connect | Folder | Size |
|---|---|---|
| iPhone, Dynamic Island (medium display). Required. | `apps/marketing/out/appstore/1206x2622/` | 1206 × 2622 |
| iPhone, Dynamic Island (large display). Optional. | `apps/marketing/out/appstore/1320x2868/` | 1320 × 2868 |

iPad is not supported (`supportsTablet: false`), so no iPad set. No app
preview video for 1.0.

### Promotional Text

<!-- aso:promo -->
```
Your runs from Apple Health, turned into share cards, honest training numbers, a passport of every city you've run, and stamps you earn by running.
```

### Keywords

<!-- aso:keywords -->
```
running,runner,marathon,5k,10k,half,pace,route,map,share card,passport,city,streak,pb,training,story
```

The name and subtitle are indexed already, so `runstamp`, `stamp`, `run`, and
`collect` stay out of the keyword field. Trademarks (Strava, Instagram, Apple)
stay out too.

### Description

<!-- aso:description -->
```
Runstamp turns the runs you've already done into something worth keeping.

It is not a tracker. Runstamp reads your runs from Apple Health and turns each one into a share card, a set of honest numbers, and a stamp: a quiet, collectible record of where your legs have taken you.

SHARE CARDS
Thirty layouts, from postage stamps and boarding passes to polaroids and race bibs. Pin a photo from the run, colour the route by pace or heart rate, drag and resize stat stickers, and export a clean image for your story, your feed, or your camera roll. Runstamp never posts for you.

HONEST TRAINING NUMBERS
Activity heatmap, streaks, lifetime records, and cumulative distance. VO2 max trend, MAF aerobic pace, aerobic decoupling, training load with acute:chronic ratio, and lifetime climbing measured in Everests. Numbers set in a monospace face, no cheerleading.

A PASSPORT FOR THE CITIES YOU'VE RUN
Every city you've run in gets a stamp. See the streets you've actually covered and watch the map fill in as you run new ground.

STAMPS YOU EARN BY RUNNING
Distances, streaks, places, and firsts, in Common, Rare, and Mythic tiers. Earned by what you've run, never by opening the app. Your Year in Stamps comes together every December.

ON YOUR HOME SCREEN AND WRIST
Home Screen and Lock Screen widgets show your latest run and your week. The Lock Screen widgets also work in the Apple Watch Smart Stack.

PRIVATE BY DEFAULT
No analytics, no ads, no tracking. Photos are composed into share cards on your device and never uploaded. Apple Health access is read-only. Privacy zones blur the start and end of runs near home on every share card. Delete your account and all of its data from Settings in one step.

Runstamp is open source and built by one runner. Plain, runner-coded, slightly dry.

Sub-3:45 marathon. Stamped.
```

### What's New in This Version

<!-- aso:whatsnew -->
```
First release. Read your runs from Apple Health, make share cards, read your training honestly, fill your city passport, and collect a stamp for every run.
```

### URLs, version, and copyright

| Field | Value |
|---|---|
| Support URL | `https://runstamp.gilla.fun` |
| Marketing URL | `https://runstamp.gilla.fun` |
| Copyright | `2026 Rohith Gilla` |
| Version | `1.0.0` |

## App Privacy questionnaire

Answer "Yes, we collect data". Tracking is **No** for every type (no IDFA, no
ad networks, no data brokers). For each type below, linked to the user is
**Yes**, used for tracking is **No**, and the purpose is **App Functionality**
only.

| Data type | Why |
|---|---|
| Health & Fitness › Health | Heart rate and related samples read from Apple Health |
| Health & Fitness › Fitness | Workouts, distance, pace, cadence, power, VO2 max |
| Location › Precise Location | The GPS route of each run is stored on the server |
| Contact Info › Name | Display name from sign-in |
| Contact Info › Email Address | Sign-in with Apple, Google, or email |
| Identifiers › User ID | Firebase user id that ties runs to the account |
| Identifiers › Device ID | Push token for stamp-earned notifications |
| User Content › Other User Content | Handle and run titles, shown publicly only if the user turns on a public profile |

Do not declare Photos (never uploaded), Usage Data, Diagnostics, Purchases,
Browsing History, Search History, Contacts, or Sensitive Info.

## App Review Information

Sign-in: Sign in with Apple works with the reviewer's own Apple ID. The demo
account means review never stalls on sign-in or on an empty Health store.

- User name: `appreview@gilla.fun` (Firebase email/password user, signs in via
  "Continue with email").
- Password: in 1Password, never in this repo.
- Data: a copy of a real running history (605 runs, 13 stamps, 10 cities), with
  dates shifted so the current week has runs. The App Store screenshots are
  captured from this account.

Notes:

```
Runstamp reads running workouts from Apple Health (read-only). It does not record runs itself.

A fresh review device usually has no running workouts, so the app opens on an empty state that explains this. To see the full app, add a running workout in the Health app (Browse > Activity > Workouts > Add Data > Running) and reopen Runstamp. The demo account above already has runs attached.

No analytics, no ads, no tracking. Photos never leave the device. The account and all of its data can be deleted in the app: Settings > Delete account.
```

Advertising identifier: No. Export compliance is answered in the build
(`ITSAppUsesNonExemptEncryption: false`).

## Pricing and availability

Free. All territories.
