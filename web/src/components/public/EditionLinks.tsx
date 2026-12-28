"use client";

import Link from "next/link";
import { createContext, useContext, type ReactNode } from "react";
import type { Story } from "../../domain/family";
import { formatActivityDate, localizedHref, type Locale } from "../../lib/public/content";
import { editionListings } from "../../lib/public/edition-listings";
import { Words } from "./PublicChrome";

// The preview frame supplies its latest unsaved board here. Public requests only get readEdition().
export const EditionLinks = createContext<{ stories: Story[]; select?: (story: Story) => void }>({ stories: [] });

export function EditionLink({ href, locale, children }: { href: string; locale: Locale; children: ReactNode }) {
  const { stories, select } = useContext(EditionLinks);
  const target = localizedHref(href, locale);
  const story = select && stories.find(item => href === "/khabar/" + item.id);
  if (story) {
    return <a data-edition="" href={target} onClick={event => { event.preventDefault(); select(story); }}>{children}</a>;
  }
  return <Link href={target} data-edition={href.startsWith("/khabar/") ? "" : undefined} prefetch={false}>{children}</Link>;
}

export function EditionNoticeRows({ locale }: { locale: Locale }) {
  const { stories } = useContext(EditionLinks);
  return editionListings(stories, "notice").map(({ id, date, title, href }) => (
    <li key={id} id={id}>
      {date && <time dateTime={date}>{formatActivityDate(date, locale)}</time>}
      <EditionLink href={href} locale={locale}><Words value={title} locale={locale} /></EditionLink>
    </li>
  ));
}
