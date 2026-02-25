const PALETTE = [
  "#6c5ce7",
  "#00b894",
  "#e17055",
  "#74b9ff",
  "#fdcb6e",
  "#fd79a8",
  "#a29bfe",
  "#55efc4",
  "#fab1a0",
  "#81ecec",
];

export function getInitials(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export function getColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

export function timeAgo(ts: string | number): string {
  const date = typeof ts === "string" ? new Date(ts).getTime() : ts;
  const s = Math.floor((Date.now() - date) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + "m ago";
  return Math.floor(s / 3600) + "h ago";
}
