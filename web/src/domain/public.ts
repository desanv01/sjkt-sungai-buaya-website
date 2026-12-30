import type { Locale as SourceLocale, Localized as SourceText } from "./content";

// The portal supports English without changing the original bilingual archive schema.
export type Locale = SourceLocale | "en";
export type Localized = SourceText & { en?: string };

export type PublicImage = {
  src: string;
  alt: string;
  width: number;
  height: number;
  caption?: Localized;
};

export type PublicNotice = {
  id: string;
  title: Localized;
  year: number;
  date?: string;
  href?: string;
};

export type PublicActivity = {
  title: Localized;
  description: Localized;
  href: string;
  date: string;
  photos: PublicImage[];
};

type LinkOptions = { icon?: import("../cms/link-options").LinkIcon; newTab?: boolean };
export type PublicShortcut = LinkOptions & { id?: string; label: Localized; href: string };

export type PublicNavigationItem = LinkOptions & {
  id: string;
  label: Localized;
  href?: string;
  children: PublicNavigationItem[];
};

export type PublicHomeData = {
  locale: Locale;
  schoolName: Localized;
  banner: PublicImage;
  greeting: Localized;
  seasonalGreeting: Localized;
  notices: PublicNotice[];
  shortcuts: PublicShortcut[];
  activity: PublicActivity;
  navigation?: PublicNavigationItem[];
};
