import type { Metadata } from "next";
import { PublicHome } from "../../components/public/PublicHome";
import { localize } from "../../lib/public/content";
import { readPublishedHome } from "../../lib/public/published-home";

type HomeProps = { searchParams: Promise<{ lang?: string | string[] }> };

export async function generateMetadata({ searchParams }: HomeProps): Promise<Metadata> {
  const [{ lang }, { home }] = await Promise.all([searchParams, readPublishedHome()]);
  const locale = lang === "ta" ? "ta" : "ms";
  return {
    title: localize(home.schoolName, locale).text,
    description: localize(home.greeting, locale).text,
  };
}

export default async function HomePage({ searchParams }: HomeProps) {
  const [{ lang }, { home, motto }] = await Promise.all([searchParams, readPublishedHome()]);
  return <PublicHome data={home} motto={motto} locale={lang === "ta" ? "ta" : "ms"} />;
}
