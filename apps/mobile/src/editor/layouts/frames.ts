import type { FrameSpec, LayoutId } from './types';

// Card composition per layout. The backdrop colour is chosen to match what the
// layout's sticker theme expects (ink-text themes need a light backdrop with a
// faint map; paper-text themes need a dark one). mapOpacity is the main lever:
// stamp/photo-forward layouts let the map lead; paper-forward layouts fade it
// so the type and decoration carry the card. 'none' is intentionally absent —
// it keeps the legacy full-bleed map for freeform editing.

const PAPER = '#f3ede2';
const PAPER_WARM = '#f5eedf';
const INK = '#14110d';
const PRUSSIAN = '#0d2b45';
const SCRIM_SOFT = 'rgba(14,13,11,0.32)';
const BLUEPRINT = '#163c63';
const KRAFT = '#b6946c';

export const FRAMES: Partial<Record<LayoutId, FrameSpec>> = {
  // Signature: full-bleed photo with a signature route drawn over an ink field.
  signature:         { backdrop: INK,   inset: 0,  radius: 0, mapStyle: 'dark',  mapOpacity: 1, scrim: 'transparent' },
  // Passport window: inset photo "window" on paper, faint map behind.
  'passport-window': { backdrop: PAPER, inset: 14, radius: 3, mapStyle: 'light', mapOpacity: 1, scrim: 'transparent' },
  // Split field: photo band over a map/route band, seam at the boundary.
  'split-field':     { backdrop: INK,   inset: 0,  radius: 0, mapStyle: 'light', mapOpacity: 1, scrim: 'transparent' },
  // Polaroid: big instant print on paper, caption stats on the paper below.
  polaroid:          { backdrop: PAPER, inset: 0,  radius: 0, mapStyle: 'light', mapOpacity: 0.3, scrim: 'transparent' },
  // Postcard: photo front over a paper "back" — divider, stamp box, address rules.
  postcard:          { backdrop: PAPER, inset: 0,  radius: 0, mapStyle: 'light', mapOpacity: 0.3, scrim: 'transparent' },
  // Ticket: near-full photo, perforated tear line, paper stub with the stat row.
  ticket:            { backdrop: PAPER, inset: 0,  radius: 0, mapStyle: 'light', mapOpacity: 0.3, scrim: 'transparent' },
  // Film: full-bleed photo between 35mm sprocket rails on ink.
  film:              { backdrop: INK,   inset: 0,  radius: 0, mapStyle: 'dark',  mapOpacity: 0.5, scrim: 'transparent' },
  // Airmail: photo contained by an air-mail striped paper border.
  airmail:           { backdrop: PAPER, inset: 18, radius: 2, mapStyle: 'dark',  mapOpacity: 1,   scrim: 'transparent' },
  // Journal: taped photo over a ruled field-notes page.
  journal:           { backdrop: PAPER, inset: 0,  radius: 0, mapStyle: 'light', mapOpacity: 0.3, scrim: 'transparent' },
  // Exhibit: gallery print in a wide paper mat, serif caption over the photo foot.
  exhibit:           { backdrop: PAPER, inset: 24, radius: 0, mapStyle: 'dark',  mapOpacity: 0.5, scrim: 'transparent' },
  // Bib: race bib panel pinned over the full-bleed photo.
  bib:               { backdrop: INK,   inset: 0,  radius: 0, mapStyle: 'dark',  mapOpacity: 0.5, scrim: 'transparent' },
  // Tag: luggage tag over the photo, route drawn like a flight path.
  tag:               { backdrop: INK,   inset: 0,  radius: 0, mapStyle: 'dark',  mapOpacity: 0.5, scrim: 'transparent' },
  // Poster: full-bleed photo, deep fade, one enormous number.
  poster:            { backdrop: INK,   inset: 0,  radius: 0, mapStyle: 'dark',  mapOpacity: 0.5, scrim: 'transparent' },
  // Silhouette: full-bleed photo + signature route over a deep bottom fade.
  silhouette:        { backdrop: INK,   inset: 0,  radius: 0, mapStyle: 'dark',  mapOpacity: 0.5, scrim: 'transparent' },
  // Vellum: translucent cream panel carries the stats over the photo.
  vellum:            { backdrop: INK,   inset: 0,  radius: 0, mapStyle: 'dark',  mapOpacity: 0.5, scrim: 'transparent' },
  // Medal: race medal disc hung over the photo; route stays visible behind.
  medal:             { backdrop: INK,   inset: 0,  radius: 0, mapStyle: 'dark',  mapOpacity: 0.5, scrim: 'transparent' },
  // Ribbon: finish-line tape stretched across the photo.
  ribbon:            { backdrop: INK,   inset: 0,  radius: 0, mapStyle: 'dark',  mapOpacity: 0.5, scrim: 'transparent' },
  // Almanac: photo upper band, ruled ephemeris page below.
  almanac:           { backdrop: PAPER, inset: 0,  radius: 0, mapStyle: 'light', mapOpacity: 0.3, scrim: 'transparent' },
  // Receipt: paper slip on ink — the scaffolding masks the ink margins and torn edges.
  receipt:           { backdrop: INK,   inset: 0,  radius: 0, mapStyle: 'light', mapOpacity: 1,   scrim: 'transparent' },
  // Contact sheet: one framed print on black photo paper.
  'contact-sheet':   { backdrop: INK,   inset: 0,  radius: 0, mapStyle: 'dark',  mapOpacity: 0.5, scrim: 'transparent' },
  // Library card: the scrim tints the paper base to manila.
  'library-card':    { backdrop: PAPER, inset: 0,  radius: 0, mapStyle: 'light', mapOpacity: 0.3, scrim: 'rgba(214,186,128,0.6)' },
  // Telegram: plain paper form, no map.
  telegram:          { backdrop: PAPER, inset: 0,  radius: 0, mapStyle: 'light', mapOpacity: 0.3, scrim: 'transparent' },
  // Blueprint: the scrim turns the ink base deep blue under the route.
  blueprint:         { backdrop: BLUEPRINT, inset: 0, radius: 0, mapStyle: 'dark', mapOpacity: 0.5, scrim: 'rgba(22,64,107,0.9)' },
  // Field notes: kraft scrim over a faint light map.
  'field-notes':     { backdrop: KRAFT, inset: 0,  radius: 0, mapStyle: 'light', mapOpacity: 0.5, scrim: 'rgba(168,128,82,0.8)' },
  // Stamp body: dark map fills the inset, paper perforations bite the edge.
  postage:   { backdrop: PAPER,      inset: 14, radius: 2,  mapStyle: 'dark',  mapOpacity: 1,    scrim: SCRIM_SOFT },
  // Postmark cancellation: faint dark map under a big ring + cream serif stats.
  postmark:  { backdrop: INK,        inset: 0,  radius: 0,  mapStyle: 'dark',  mapOpacity: 0.5,  scrim: 'rgba(14,13,11,0.35)' },
  // Boarding pass: warm-paper card, light map panel, dark stat chips.
  boarding:  { backdrop: '#ebe3d3',  inset: 12, radius: 4,  mapStyle: 'light', mapOpacity: 0.95, scrim: 'transparent' },
  // Passport page: ecru, hairline rules, faint map so ink serif type leads.
  passport:  { backdrop: PAPER_WARM, inset: 16, radius: 2,  mapStyle: 'light', mapOpacity: 0.32, scrim: 'transparent' },
  // Customs form: ecru ledger, double border, faint map.
  customs:   { backdrop: PAPER_WARM, inset: 14, radius: 0,  mapStyle: 'light', mapOpacity: 0.30, scrim: 'transparent' },
  // Engraved: monochrome paper, very faint map under concentric rules.
  engraved:  { backdrop: PAPER,      inset: 14, radius: 2,  mapStyle: 'light', mapOpacity: 0.22, scrim: 'transparent' },
  // Wax seal: dark field, mid map, cream serif + a solar wax disc.
  wax:       { backdrop: INK,        inset: 0,  radius: 0,  mapStyle: 'dark',  mapOpacity: 0.6,  scrim: 'rgba(14,13,11,0.40)' },
  // Minimal: clean paper, a quiet light map, one hairline.
  minimal:   { backdrop: PAPER,      inset: 18, radius: 6,  mapStyle: 'light', mapOpacity: 0.40, scrim: 'transparent' },
  // Date stamp: paper, faint map under a big rotated date cancel.
  datestamp: { backdrop: PAPER,      inset: 14, radius: 2,  mapStyle: 'light', mapOpacity: 0.30, scrim: 'transparent' },
  // Halftone: dark map with a dot field over it, paper chips.
  halftone:  { backdrop: INK,        inset: 10, radius: 0,  mapStyle: 'dark',  mapOpacity: 1,    scrim: 'rgba(14,13,11,0.25)' },
  // Cyanotype: Prussian-blue print, mid map, pale-blue serif.
  cyanotype: { backdrop: PRUSSIAN,   inset: 12, radius: 2,  mapStyle: 'dark',  mapOpacity: 0.5,  scrim: 'rgba(13,43,69,0.45)' },
  // Riso: paper with overprint grain, light-ish map.
  riso:      { backdrop: PAPER,      inset: 12, radius: 4,  mapStyle: 'light', mapOpacity: 0.7,  scrim: 'transparent' },
};
