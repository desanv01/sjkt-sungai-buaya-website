import Link from "next/link";
import type { ReactNode } from "react";
import { labels, localizedHref, type Locale } from "../../lib/public/content";
import type { ArchiveGallery, ArchiveImage, ArchiveItem, ArchivePage, ArchivePlacement, ArchiveSection, ArchiveText, ArchiveWidget } from "../../lib/public/published-archive";
import { artworkFor, readPublishedArtwork, type ArtworkIndex } from "../../lib/public/published-artwork";
import { imageAlternativeKey, readImageAlternatives } from "../../lib/public/image-alternatives";
import { ArtworkTranscript } from "./ArtworkTranscript";
import { Words } from "./PublicChrome";
import { SchoolCountdown } from "./SchoolCountdown";
import "./archive.css";
import { archiveDateNote, countdownAnchor, galleryAnchor, hasArchivedContact } from "../../lib/public/archive-links";
import { PhotoViewer } from "./PhotoViewer";

type ArchiveMediaText = {
  stagedGallery: boolean;
  artwork: ArtworkIndex;
  imageAlternatives: ReadonlyMap<string, string>;
};

function BilingualText({ text, lang }: { text: string; lang: string }) {
  if (lang !== "ms" || !/[\u0B80-\u0BFF]/u.test(text)) return <span lang={lang}>{text}</span>;
  const scripts = text.split(/([^\S\r\n]*[\u0B80-\u0BFF][\u0B80-\u0BFF\s.,'"()‌‍-]*)/u).filter(Boolean);
  return scripts.map((part, index) => (
    <span key={index} lang={/[\u0B80-\u0BFF]/u.test(part) ? "ta" : "ms"}>{part}</span>
  ));
}

function SourceText({ block, contact }: { block: ArchiveText; contact?: boolean }) {
  const { id, tag, text, lang } = block;
  const words = <BilingualText text={text} lang={lang} />;
  if (/^h[1-6]$/u.test(tag)) return <h2 data-source-id={id}>{words}</h2>;
  if (tag === "small") return <small data-source-id={id}>{words}</small>;
  if (tag === "blockquote") return <blockquote data-source-id={id}>{words}</blockquote>;
  return <p id={contact ? "hubungi-arkib" : undefined} data-source-id={id}>{words}</p>;
}

function ResponsiveArchiveImage({ image, alt, sizes, lang, crop, staged }: {
  staged?: boolean;
  crop?: ArchivePlacement["crop"]; image: ArchiveImage; alt: string; sizes: string; lang?: string;
}) {
  const srcSet = image.variants.map(({ src, width }) => src + " " + width + "w").join(", ");
  // Stage only the network request. Both views must use the same gallery CSS
  // for thumbnail geometry, including portrait and panoramic originals.
  const sources = staged ? { "data-frame-src": image.src, "data-frame-set": srcSet } : { src: image.src, srcSet };
  // The importer has already generated and verified the responsive variants for this image.
  // eslint-disable-next-line @next/next/no-img-element
  return <img style={crop ? {aspectRatio:"4 / 3",objectFit:"cover",objectPosition:crop.x+"% "+crop.y+"%",width:"100%",height:"auto"} : undefined} {...sources} alt={alt} lang={lang} width={image.width} height={image.height} sizes={sizes} loading="lazy" decoding="async" />;
}

function SourceImage({ placement, label, sizes, children, background = false, slide = false, mediaText, locale }: {
  placement: ArchivePlacement; label: string; sizes: string; children?: ReactNode; background?: boolean; slide?: boolean;
  mediaText: ArchiveMediaText; locale: Locale;
}) {
  const { image, alt, id } = placement;
  const sourceAlt = alt?.trim() || undefined;
  const describedAlt = !background && !sourceAlt && image ? mediaText.imageAlternatives.get(imageAlternativeKey(placement.id, image.src)) : undefined;
  const imageAlt = sourceAlt ?? describedAlt ?? (background ? "" : label);
  const lang = describedAlt ? "ms" : undefined;
  const transcript = artworkFor(mediaText.artwork, placement);
  return (
    <figure className={background ? "school-source-image school-source-background" : "school-source-image"} data-source-id={id}
      data-placement-kind={slide ? "slide" : background ? "background" : "inline"} data-slide-position={slide ? placement.position : undefined}>
      {image && (background
        ? <ResponsiveArchiveImage crop={placement.crop} image={image} alt={imageAlt} sizes={sizes} />
        : <a href={image.src} aria-label={imageAlt} lang={lang}><ResponsiveArchiveImage staged={mediaText.stagedGallery && slide} crop={placement.crop} image={image} alt={imageAlt} lang={lang} sizes={sizes} /></a>)}
      {!image && !background && <div className="school-source-image-missing"><span>{locale === "en" ? "Photo unavailable" : locale === "ta" ? "படம் கிடைக்கவில்லை" : "Foto belum tersedia"}</span></div>}
      {(placement.caption || children || transcript) && (
        <figcaption>{placement.caption && <p data-source-caption={placement.id}>{placement.caption}</p>}{children}<ArtworkTranscript transcript={transcript} locale={locale} /></figcaption>
      )}
    </figure>
  );
}

function OrderedGallery({ gallery, captions, locale, open, mediaText }: {
  gallery: ArchiveGallery; captions: ArchiveText[]; locale: Locale; open: boolean; mediaText: ArchiveMediaText;
}) {
  const accessibleTitle = captions.map(({ text }) => text).join(" ").replace(/\s+/gu, " ").trim();
  return (
    <details id={galleryAnchor(gallery.id)} className="school-source-gallery" data-source-id={gallery.id} data-gallery-id={gallery.id} open={open || undefined}>
      <summary>
        <span>
          {captions.length
            ? captions.map(({ id, lang, text }) => <span key={id} className="school-source-gallery-title" data-source-id={id}><BilingualText text={text} lang={lang} /></span>)
            : <Words value={labels.gallery} locale={locale} />}
        </span>
        <span className="school-source-gallery-count">{gallery.slides.length} {locale === "ta" ? "படங்கள்" : locale === "en" ? (gallery.slides.length === 1 ? "photo" : "photos") : "foto"}</span>
      </summary>
      <ol aria-label={accessibleTitle || labels.gallery[locale]}>
        {gallery.slides.map((slide) => (
          <li key={slide.id}>
            <SourceImage placement={slide} mediaText={mediaText} locale={locale} label={locale === "ta" ? "புகைப்படம் " + slide.position : (locale === "en" ? "Photo " : "Foto ") + slide.position}
              sizes="(max-width: 650px) 47vw, (max-width: 960px) 31vw, 22vw" slide />
          </li>
        ))}
      </ol>
    </details>
  );
}

function SourceWidget({ widget, locale }: { widget: ArchiveWidget; locale: Locale }) {
  if (widget.kind === "marquee") return (
    <p className="school-source-marquee" data-source-id={widget.id} data-widget="marquee"><BilingualText text={widget.text} lang="ms" /></p>
  );
  return <div id={countdownAnchor(widget.id)} className="school-source-countdown" data-source-id={widget.id} data-widget="countdown">
    <strong lang="ms">{widget.text}</strong>
    {widget.at && <SchoolCountdown at={widget.at} sourceTime={widget.sourceTime} locale={locale} />}
  </div>;
}

function renderItem(item: ArchiveItem, locale: Locale, page: ArchivePage, mediaText: ArchiveMediaText) {
  if (item.kind === "text") {
    const note = archiveDateNote(page, item);
    if (!note) return <SourceText key={item.id} block={item} />;
    return <div key={item.id}>
      <SourceText block={item} />
      <p className="school-date-note" role="note"><Words value={note} locale={locale} /></p>
    </div>;
  }
  if (item.kind === "link") return <p key={item.id} data-source-id={item.id}><Link href={localizedHref(item.href, locale)}>{item.text}</Link></p>;
  if (item.kind === "background" || item.kind === "inline") {
    const label = locale === "ta" ? "பள்ளியின் வெளியிடப்பட்ட படம்" : locale === "en" ? "School image" : "Imej terbitan sekolah";
    return <SourceImage key={item.id} placement={item} mediaText={mediaText} locale={locale} label={label} background={item.kind === "background"}
      sizes="(max-width: 680px) 96vw, 65vw" />;
  }
  if (item.kind === "gallery") return <OrderedGallery key={item.id} gallery={item} mediaText={mediaText} captions={[]} locale={locale} open={page.pathname !== "/"} />;
  if (item.kind === "marquee" || item.kind === "countdown") {
    return <SourceWidget key={item.id} widget={item} locale={locale} />;
  }
}

function ArchiveSectionContent({ section, page, locale, mediaText }: {
  section: ArchiveSection; page: ArchivePage; locale: Locale; mediaText: ArchiveMediaText;
}) {
  const items: ReactNode[] = [];
  const captionsFollowGalleries = page.pathname === "/" && section.items.some(({ kind }) => kind === "gallery");
  const portraitGroup = page.pathname === "/" && [16, 18, 20, 22].includes(section.position);
  for (let index = 0; index < section.items.length; index++) {
    const item = section.items[index];
    if ((captionsFollowGalleries && item.kind === "gallery") || (portraitGroup && item.kind === "inline")) {
      const captions = [];
      while (section.items[index + 1]?.kind === "text") {
        captions.push(section.items[++index] as ArchiveText);
      }
      items.push(item.kind === "gallery"
        ? <OrderedGallery key={item.id} gallery={item} mediaText={mediaText} captions={captions} locale={locale} open={false} />
        : <SourceImage key={item.id} placement={item} mediaText={mediaText} locale={locale} label={captions.map(({ text }) => text).join(" ").replace(/\s+/gu, " ")}
          sizes="(max-width: 650px) 45vw, 24vw">
            {captions.map((caption) => <SourceText key={caption.id} block={caption} contact={section.position === 22 && hasArchivedContact([caption])} />)}
          </SourceImage>);
    } else {
      items.push(renderItem(item, locale, page, mediaText));
    }
  }
  const sectionLayout = portraitGroup ? "school-source-portraits" : "";
  return (
    <div className={"school-source-section " + sectionLayout}
      id={portraitGroup && section.position === 16 ? "warga-sekolah" : undefined} data-source-id={section.id} data-section-position={section.position}>
      {section.anchors.map(({ id, anchor, href }) => <a className="school-source-permalink" key={id} id={anchor} href={"#" + anchor} data-source-id={id} data-source-href={href} aria-label={locale === "ta" ? "பகுதி இணைப்பு" : locale === "en" ? "Section link" : "Pautan bahagian"}>#</a>)}
      {items}
    </div>
  );
}

export async function PublishedArchive({ page, locale, stagedGallery = false }: { page: ArchivePage; locale: Locale; stagedGallery?: boolean }) {
  const [artwork, imageAlternatives] = await Promise.all([readPublishedArtwork(), readImageAlternatives()]);
  const mediaText = { artwork, imageAlternatives, stagedGallery };
  return (
    <PhotoViewer locale={locale}><div className="school-source-archive" data-source-page={page.id}>
      {page.sections.map((section) => <ArchiveSectionContent key={section.id} page={page} section={section} locale={locale} mediaText={mediaText} />)}
    </div></PhotoViewer>
  );
}
