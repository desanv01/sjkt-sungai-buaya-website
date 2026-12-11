import type { Metadata } from "next";
import { PublicHome } from "../../components/public/PublicHome";
import { publicSample } from "../../lib/public/content";

export const metadata: Metadata = {
  title: "SJK(T) Sungai Buaya",
  description: "Laman web SJK(T) Sungai Buaya. Pengumuman, aktiviti dan pautan sekolah.",
};

export default async function HomePage({ searchParams }: { searchParams: Promise<{ lang?: string | string[] }> }) {
  const { lang } = await searchParams;
  return <PublicHome data={publicSample} locale={lang === "ta" ? "ta" : "ms"} />;
}
