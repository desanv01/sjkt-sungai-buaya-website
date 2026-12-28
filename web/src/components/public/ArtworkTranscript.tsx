type ArtworkLanguage = "ms" | "ta" | "ta-Latn";

export type ArtworkTranscriptData = {
  partial: boolean;
  passages: ReadonlyArray<{
    lang: ArtworkLanguage;
    role: "heading" | "text";
    text: string;
  }>;
};

const transcriptLabels = {
  en: { summary: "Text in the image", partial: "Excerpt from the image." },
  ms: {
    summary: "Teks dalam imej",
    partial: "Petikan daripada imej.",
  },
  ta: {
    summary: "படத்திலுள்ள உரை",
    partial: "படத்திலிருந்து சில பகுதிகள்.",
  },
} as const;

export function ArtworkTranscript({
  transcript,
  locale,
}: {
  transcript?: ArtworkTranscriptData | null;
  locale: "ms" | "ta" | "en";
}) {
  if (!transcript?.passages.length) return null;

  const labels = transcriptLabels[locale];

  return (
    <details className="school-artwork-transcript" lang={locale} style={{ maxInlineSize: "100%", minInlineSize: 0 }}>
      <summary style={{ minBlockSize: "2.75rem", paddingBlock: "0.625rem", boxSizing: "border-box", cursor: "pointer" }}>
        {labels.summary}
      </summary>
      {transcript.partial && <p>{labels.partial}</p>}
      {transcript.passages.map(({ lang, role, text }, index) => {
        const Passage = role === "heading" ? "h3" : "p";
        return (
          <Passage key={index} lang={lang} style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
            {text}
          </Passage>
        );
      })}
    </details>
  );
}
