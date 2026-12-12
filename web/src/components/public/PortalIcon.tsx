const paths: Record<string, string> = {
  home:'M2 11L12 2l10 9M5 9v12h5v-7h4v7h5V9',
  school: 'M2 21h20M3 10l9-6 9 6M5 9v12m14-12v12M10 21v-6h4v6M12 4V1h6v3h-6|M8 12h.1m8 0h.1M12 8a1.5 1.5 0 1 0 .01 0',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  book: 'M12 6Q7 3 2 4v15q5-1 10 2 5-3 10-2V4q-5-1-10 2v15|M5 8l4 1m-4 3 4 1m6-4 4-1m-4 5 4-1',
  people: 'M15 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M5 21v-2q0-6 7-6t7 6v2z|M18 5q4 3 0 6m1 3q4 0 4 5M6 5q-4 3 0 6m-1 3q-4 0-4 5',
  photo: 'M5 5h14a2 2 0 0 1 2 2v13H3V7q0-2 2-2zM6 2h12|M3 17l5-5 4 4 4-5 5 6M12 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  bell: 'M3 18h18l-2-3V9a7 7 0 0 0-14 0v6zM10 21q2 3 4 0M12 2V1',
  search: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0m-2 6 6 6',
  tree: 'M5 2h14v7H5zM7 5h10m-10 2h10M12 9v8M4 17v-4h16v4M1 17h6v5H1zM10 17h4v5h-4zM17 17h6v5h-6z',
  tel: 'M5 2l5 5-3 3q3 5 7 7l3-3 5 5c-2 5-8 2-13-2S-1 4 5 2z',
  chat: 'M2 4h17v13h-9l-5 4v-4H2zM20 9h2v11l-4-2M8 8q2-4 5-1t-3 4m0 3v-.5',
  mail: 'M2 6h19v14H2zM2 6l10 8 9-8',
  world: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20M4 7h16M4 17h16',
  file: 'M4 2h16v20H4zM7 7h10M7 10h10M7 13h10M7 16h7',
  arrow: 'M2 12h19m-6-6 6 6-6 6',
  next: 'M8 4l8 8-8 8',
  down: 'M5 9l7 7 7-7',
  menu: 'M2 6h20M2 12h20M2 18h20',
  close: 'M4 4l16 16M4 20L20 4',
  expand: 'M3 9V3h6M15 3h6v6M21 15v6h-6m-6 0H3v-6',
  calendar: 'M3 5h18v16H3zM3 10h18M7 2v5m10-5v5|M7 14h2m2 0h2m2 0h2M7 17h2m2 0h2',
  contact: 'M5 2h14q2 0 2 2v16q0 2-2 2H5zM3 6h4m-4 6h4m-4 6h4|M16 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0M8 17q1-5 5-5t5 5z',
  pin: 'M12 22Q-4 3 12 2q16 1 0 20M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  access: 'M12 2v1m-2 3 2 8h7l2 5 2-1M11 10h6M9 10a6 6 0 1 0 7 7',
  palette: 'M12 2a10 10 0 1 0 1 20c5-1-5-8 4-8 8 0 5-12-5-12M7 9h.4m3-3h.4m5 1h.4m1.5 3h.4'
};

export function PortalIcon({ name, size = 19 }: { name: string; size?: number }) {
  const path = Object.hasOwn(paths, name) ? paths[name] : paths.file;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={size > 40 ? 1.1 : 1.5}>
      {path.split("|").map((part, index) =>
        <path key={part} d={part} stroke={index ? "var(--accent)" : "currentColor"} />
      )}
    </svg>
  );
}
