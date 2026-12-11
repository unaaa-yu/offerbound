import { cn } from "@/lib/utils";

const SHAPES = {
  check: ["......", "....##", "...##.", "#.##..", "###...", ".#...."],
  star: ["..##..", "..##..", "######", ".####.", ".#..#.", "#....#"],
  x: ["#....#", ".#..#.", "..##..", "..##..", ".#..#.", "#....#"],
  eye: ["......", ".####.", "#.##.#", "#.##.#", ".####.", "......"],
  heart: [".#..#.", "######", "######", ".####.", "..##..", "......"],
  flame: ["..#...", "..##..", ".####.", ".##.#.", "######", ".####."],
  book: ["######", "#.##.#", "#.##.#", "#.##.#", "#.##.#", "######"],
  sun: ["#.##.#", ".####.", "######", "######", ".####.", "#.##.#"],
  coin: [".####.", "##..##", "#.##.#", "#.##.#", "##..##", ".####."],
  fish: ["......", ".###.#", "#.####", "######", ".###.#", "......"],
} as const;

export type PixelShape = keyof typeof SHAPES;

const CELLS = Object.fromEntries(
  Object.entries(SHAPES).map(([name, rows]) => [
    name,
    rows.flatMap((row, y) => [...row].flatMap((c, x) => (c === "#" ? [[x, y] as const] : []))),
  ]),
) as Record<PixelShape, (readonly [number, number])[]>;

export function PixelIcon({
  shape,
  size = 16,
  className,
}: {
  shape: PixelShape;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 6 6"
      width={size}
      height={size}
      shapeRendering="crispEdges"
      aria-hidden
      className={cn("shrink-0 fill-current", className)}
    >
      {CELLS[shape].map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} />
      ))}
    </svg>
  );
}
