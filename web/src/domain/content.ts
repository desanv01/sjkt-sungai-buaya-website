export type Locale = "ms" | "ta";

// Presentation strings have a Malay default. Stored originals can be Tamil-only.
export type Localized = { ms: string; ta?: string };
export type LocalizedText = Partial<Record<Locale, {
  text: string;
  origin: "source" | "staff";
}>>;

export type CalendarDate =
  | { precision: "day"; value: string }
  | { precision: "year"; value: number }
  | { precision: "unknown" };

export type EventTiming =
  | { kind: "historical"; date: CalendarDate }
  | { kind: "all-day"; startsOn: string; endsBefore: string }
  | { kind: "timed"; startsAt: string; endsAt?: string };

export type MediaBinary = {
  id: string;
  sha256: string;
  bytes: number;
  mimeType: string;
  originalObjectKey: string;
};

export type MediaAsset = {
  id: string;
  binaryId: string;
  rights: "restricted" | "cleared";
  delivery:
    | { visibility: "private" }
    | { visibility: "public"; approvedDerivativeId: string };
};

export type MediaPlacement = {
  id: string;
  assetId: string;
  visibility: "private" | "public";
  role: "gallery-slide" | "inline" | "background" | "video" | "download";
  caption?: LocalizedText;
  alt?: LocalizedText;
  crop?: { x: number; y: number; width: number; height: number };
};

export type ContentLink =
  | { kind: "internal"; pathname: string }
  | { kind: "external"; url: string };

export type Block = {
  id: string;
  background?: MediaPlacement;
} & (
  | { kind: "rich-text"; paragraphs: LocalizedText[] }
  | { kind: "image" | "video"; placement: MediaPlacement; transcript?: LocalizedText }
  | { kind: "gallery" | "downloads"; placements: MediaPlacement[] }
  | { kind: "links"; items: Array<{ label: LocalizedText; target: ContentLink }> }
  | { kind: "countdown"; eventId: string }
  | { kind: "divider" }
);

type DatedContent = {
  date: CalendarDate;
  category?: string;
};

export type Content = {
  title: LocalizedText;
  summary?: LocalizedText;
} & (
  | { kind: "page"; blocks: Block[] }
  | ({ kind: "activity"; category: string; blocks: Block[] } & DatedContent)
  | ({ kind: "notice"; blocks: Block[]; expiresAt?: string; pinOrder?: number } & DatedContent)
  | { kind: "event"; timing: EventTiming; venue?: LocalizedText; blocks: Block[] }
  | ({ kind: "publication"; downloads: MediaPlacement[] } & DatedContent)
  | { kind: "directory"; profileIds: string[] }
  | {
      kind: "profile";
      role?: LocalizedText;
      biography?: LocalizedText;
      education?: LocalizedText;
      experience?: LocalizedText;
      skills?: LocalizedText[];
      portrait?: MediaPlacement;
      publicContact?: ContentLink;
      authoredContentIds?: string[];
    }
);

export type NavigationItem = {
  id: string;
  label: LocalizedText;
  target?: ContentLink;
  children: NavigationItem[];
};

export type RevisionBody =
  | (Content & { pathname: string; parentId: string | null })
  | { kind: "navigation"; items: NavigationItem[] };

export type ContentRevision = {
  id: string;
  recordId: string;
  savedAt: string;
  savedBy: string;
  body: RevisionBody;
};

export type ContentRelease = {
  revisionId: string;
  startsAt: string;
  endsAt?: string;
};

export type ContentRecord = {
  id: string;
  draftRevisionId: string;
  published?: ContentRelease;
  scheduled?: ContentRelease;
};
