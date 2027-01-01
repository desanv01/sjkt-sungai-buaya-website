import { SchoolHome } from "@/components/public/SchoolHome";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { readPublishedHome } from "../../lib/public/published-home";
import { contentLocale, releasedContent } from "../../lib/public/release-routing";
import { readReleaseIndex } from "../../lib/public/read-release-index";
import { nonIndexable, publicIndexingOrigin, publicPageMetadata, schoolPageSummary } from "../../lib/public/public-metadata";


type HomeProps = { searchParams: Promise<{ lang?: string | string[] }> };

export async function generateMetadata({ searchParams }: HomeProps): Promise<Metadata> {
  const locale = contentLocale((await searchParams).lang);
  const [states, mounted, requestHeaders] = await Promise.all([readReleaseIndex(locale), readPublishedHome(), headers()]);
  if (states.get("/")?.state === "withdrawn") return nonIndexable;
  const name = releasedContent(states, "/")?.home?.schoolName ?? mounted.home.schoolName;
  return {
    ...publicPageMetadata(publicIndexingOrigin(requestHeaders.get("host")), "/", locale),
    ...schoolPageSummary(name, locale),
  };
}

export default async function HomePage({ searchParams }: HomeProps) {
  const { lang } = await searchParams;
  return <SchoolHome lang={lang} />;
}
