import { TUANZI_MOODS, TUANZI_PALETTE, type TuanziMood } from "@/lib/tuanzi";
import { cn } from "@/lib/utils";

const RECTS = Object.fromEntries(
  Object.entries(TUANZI_MOODS).map(([mood, rows]) => [
    mood,
    rows.flatMap((row, y) =>
      [...row].flatMap((c, x) => (TUANZI_PALETTE[c] ? [{ x, y, fill: TUANZI_PALETTE[c] }] : [])),
    ),
  ]),
) as Record<TuanziMood, { x: number; y: number; fill: string }[]>;

const ROWS = TUANZI_MOODS.happy.length;
const COLS = TUANZI_MOODS.happy[0].length;

export function Tuanzi({
  mood = "happy",
  scale = 5,
  className,
}: {
  mood?: TuanziMood;
  scale?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${COLS} ${ROWS}`}
      width={COLS * scale}
      height={ROWS * scale}
      shapeRendering="crispEdges"
      role="img"
      aria-label="Tuanzi the cat"
      className={cn("shrink-0", className)}
    >
      {RECTS[mood].map((r) => (
        <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={1} height={1} fill={r.fill} />
      ))}
    </svg>
  );
}
