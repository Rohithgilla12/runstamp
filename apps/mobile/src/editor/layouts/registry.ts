import type { Layout, LayoutId } from './types';
import { THEMES } from './themes';
import { FRAMES } from './frames';
import { LAYOUT_META } from './registry.data';
import { NoneScaffolding } from './scaffolding/NoneScaffolding';
import { SignatureScaffolding } from './scaffolding/SignatureScaffolding';
import { PassportWindowScaffolding } from './scaffolding/PassportWindowScaffolding';
import { SplitFieldScaffolding } from './scaffolding/SplitFieldScaffolding';
import { PolaroidScaffolding } from './scaffolding/PolaroidScaffolding';
import { PostcardScaffolding } from './scaffolding/PostcardScaffolding';
import { TicketScaffolding } from './scaffolding/TicketScaffolding';
import { FilmScaffolding } from './scaffolding/FilmScaffolding';
import { AirmailScaffolding } from './scaffolding/AirmailScaffolding';
import { JournalScaffolding } from './scaffolding/JournalScaffolding';
import { ExhibitScaffolding } from './scaffolding/ExhibitScaffolding';
import { BibScaffolding } from './scaffolding/BibScaffolding';
import { TagScaffolding } from './scaffolding/TagScaffolding';
import { PosterScaffolding } from './scaffolding/PosterScaffolding';
import { SilhouetteScaffolding } from './scaffolding/SilhouetteScaffolding';
import { VellumScaffolding } from './scaffolding/VellumScaffolding';
import { MedalScaffolding } from './scaffolding/MedalScaffolding';
import { RibbonScaffolding } from './scaffolding/RibbonScaffolding';
import { AlmanacScaffolding } from './scaffolding/AlmanacScaffolding';
import { ReceiptScaffolding } from './scaffolding/ReceiptScaffolding';
import { ContactSheetScaffolding } from './scaffolding/ContactSheetScaffolding';
import { LibraryCardScaffolding } from './scaffolding/LibraryCardScaffolding';
import { TelegramScaffolding } from './scaffolding/TelegramScaffolding';
import { BlueprintScaffolding } from './scaffolding/BlueprintScaffolding';
import { FieldNotesScaffolding } from './scaffolding/FieldNotesScaffolding';
import { PostageScaffolding } from './scaffolding/PostageScaffolding';
import { PostmarkScaffolding } from './scaffolding/PostmarkScaffolding';
import { BoardingScaffolding } from './scaffolding/BoardingScaffolding';
import { PassportScaffolding } from './scaffolding/PassportScaffolding';
import { CustomsScaffolding } from './scaffolding/CustomsScaffolding';
import { EngravedScaffolding } from './scaffolding/EngravedScaffolding';
import { WaxScaffolding } from './scaffolding/WaxScaffolding';
import { MinimalScaffolding } from './scaffolding/MinimalScaffolding';
import { DateStampScaffolding } from './scaffolding/DateStampScaffolding';
import { HalftoneScaffolding } from './scaffolding/HalftoneScaffolding';
import { CyanotypeScaffolding } from './scaffolding/CyanotypeScaffolding';
import { RisoScaffolding } from './scaffolding/RisoScaffolding';

const SCAFFOLDING_BY_ID: Record<LayoutId, Layout['Scaffolding']> = {
  none: NoneScaffolding,
  signature: SignatureScaffolding,
  'passport-window': PassportWindowScaffolding,
  'split-field': SplitFieldScaffolding,
  polaroid: PolaroidScaffolding,
  postcard: PostcardScaffolding,
  ticket: TicketScaffolding,
  film: FilmScaffolding,
  airmail: AirmailScaffolding,
  journal: JournalScaffolding,
  exhibit: ExhibitScaffolding,
  bib: BibScaffolding,
  tag: TagScaffolding,
  poster: PosterScaffolding,
  silhouette: SilhouetteScaffolding,
  vellum: VellumScaffolding,
  medal: MedalScaffolding,
  ribbon: RibbonScaffolding,
  almanac: AlmanacScaffolding,
  receipt: ReceiptScaffolding,
  'contact-sheet': ContactSheetScaffolding,
  'library-card': LibraryCardScaffolding,
  telegram: TelegramScaffolding,
  blueprint: BlueprintScaffolding,
  'field-notes': FieldNotesScaffolding,
  postage: PostageScaffolding,
  postmark: PostmarkScaffolding,
  boarding: BoardingScaffolding,
  passport: PassportScaffolding,
  customs: CustomsScaffolding,
  engraved: EngravedScaffolding,
  wax: WaxScaffolding,
  minimal: MinimalScaffolding,
  datestamp: DateStampScaffolding,
  halftone: HalftoneScaffolding,
  cyanotype: CyanotypeScaffolding,
  riso: RisoScaffolding,
};

export const LAYOUTS: Layout[] = LAYOUT_META.map((m) => ({
  id: m.id,
  name: m.name,
  Scaffolding: SCAFFOLDING_BY_ID[m.id],
  theme: THEMES[m.id],
  frame: FRAMES[m.id],
  seed: m.seed,
}));

export const LAYOUT_IDS: LayoutId[] = LAYOUTS.map((l) => l.id);

export function layoutById(id: LayoutId): Layout | undefined {
  return LAYOUTS.find((l) => l.id === id);
}
