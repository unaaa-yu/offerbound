export const PATTERNS = [
  { slug: "arrays-hashing", name: "Arrays & Hashing" },
  { slug: "two-pointers", name: "Two Pointers" },
  { slug: "sliding-window", name: "Sliding Window" },
  { slug: "stack", name: "Stack" },
  { slug: "binary-search", name: "Binary Search" },
  { slug: "linked-list", name: "Linked List" },
  { slug: "trees", name: "Trees" },
  { slug: "tries", name: "Tries" },
  { slug: "heap-priority-queue", name: "Heap / Priority Queue" },
  { slug: "backtracking", name: "Backtracking" },
  { slug: "graphs", name: "Graphs" },
  { slug: "advanced-graphs", name: "Advanced Graphs" },
  { slug: "dp-1d", name: "1-D Dynamic Programming" },
  { slug: "dp-2d", name: "2-D Dynamic Programming" },
  { slug: "greedy", name: "Greedy" },
  { slug: "intervals", name: "Intervals" },
  { slug: "math-geometry", name: "Math & Geometry" },
  { slug: "bit-manipulation", name: "Bit Manipulation" },
] as const;

export type PatternSlug = (typeof PATTERNS)[number]["slug"];

export const ERROR_TYPES = [
  { value: "no_idea", label: "No idea where to start" },
  { value: "edge_cases", label: "Missed edge cases" },
  { value: "complexity", label: "Too slow / wrong complexity" },
  { value: "implementation_bug", label: "Implementation bug" },
  { value: "unclear_dp_state", label: "Unclear DP state" },
] as const;

export const OUTCOMES = [
  { value: "solved_alone", label: "Solved alone" },
  { value: "with_hint", label: "With hint" },
  { value: "saw_solution", label: "Saw solution" },
  { value: "failed", label: "Failed" },
] as const;

export const DEFAULT_DAILY_MINUTES = 180;
