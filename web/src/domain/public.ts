import type { Locale, Localized } from "./content";

export type { Locale, Localized } from "./content";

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

export type PublicShortcut = { label: Localized; href: string };

export type PublicNavigationItem = {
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
