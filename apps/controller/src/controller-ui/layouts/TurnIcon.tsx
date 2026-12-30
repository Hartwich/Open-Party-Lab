const paths = {
  check: "m4 12 5 5L20 6",
  trophy: "M6 4h12v5a6 6 0 0 1-12 0zM6 6H2q0 7 5 7m11-7h4q0 7-5 7m-5 2v5m-4 1h8",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2",
  time: "M12 3a9 9 0 1 0 .01 0M12 7v5l3 2",
  play: "M7 4v16l13-8z",
  talk: "M3 11a9 8 0 1 1 5 7l-5 3 1.5-6A8 8 0 0 1 3 11M8 10h8m-8 4h4",
  eye: "M2 12Q12 -3 22 12Q12 27 2 12M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  hide: "m3 3 18 18M9 5q7-2 13 7l-2 3M5 8l-3 4q6 9 15 6",
  cards: "M7 7h13v14H7zM3 17V3h13",
  people: "M9 4a4 4 0 1 0 .01 0M2 21v-2q0-4 7-4t7 4v2M16 5q6 3 0 6m2 4q4 1 4 5",
  skip: "M4 5v14l11-7zM19 5v14",
  undo: "M9 6 3 12l6 6M3 12h11q7 0 7 7",
  clear: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  edit: "m4 16 12-12 4 4-12 12-5 1zM14 6l4 4"
};

export function TurnIcon({ name, size = 22 }: { name: keyof typeof paths; size?: number }) {
  return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
