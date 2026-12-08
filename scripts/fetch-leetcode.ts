/**
 * Fetches the full LeetCode problem catalog into data/problems.snapshot.json.
 * Run by hand on a machine that can reach leetcode.com: `pnpm data:fetch`. Never runs in the app.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const ENDPOINT = "https://leetcode.com/graphql/";
const PAGE = 100;
const HEADERS = {
  "content-type": "application/json",
  referer: "https://leetcode.com/problemset/",
  "user-agent": "Mozilla/5.0 (offerbound catalog snapshot)",
};

const QUERY = `query list($skip: Int!, $limit: Int!) {
  problemsetQuestionList: questionList(categorySlug: "", limit: $limit, skip: $skip, filters: {}) {
    total: totalNum
    questions: data {
      questionFrontendId
      titleSlug
      title
      difficulty
      isPaidOnly
      acRate
      topicTags { slug }
    }
  }
}`;

const Question = z.object({
  questionFrontendId: z.string().regex(/^\d+$/),
  titleSlug: z.string().min(1),
  title: z.string().min(1),
  difficulty: z.enum(["Easy", "Medium", "Hard"]),
  isPaidOnly: z.boolean(),
  acRate: z.number().nullable().optional(),
  topicTags: z.array(z.object({ slug: z.string() })),
});
const Page = z.object({
  data: z.object({
    problemsetQuestionList: z.object({ total: z.number(), questions: z.array(z.unknown()) }),
  }),
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function post(skip: number) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: HEADERS,
        body: JSON.stringify({ query: QUERY, variables: { skip, limit: PAGE } }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      const parsed = Page.safeParse(body);
      if (!parsed.success) {
        throw new Error(
          `Unexpected response shape; LeetCode may have changed its schema:\n${JSON.stringify(body).slice(0, 500)}`,
        );
      }
      return parsed.data.data.problemsetQuestionList;
    } catch (err) {
      if (attempt >= 3) throw err;
      await sleep(1000 * 2 ** attempt);
    }
  }
}

async function main() {
  const out: z.infer<typeof Question>[] = [];
  let total = Infinity;
  for (let skip = 0; skip < total; skip += PAGE) {
    const page = await post(skip);
    total = page.total;
    for (const q of page.questions) out.push(Question.parse(q));
    process.stdout.write(`\r${out.length}/${total}`);
    await sleep(1000 + Math.random() * 1000);
  }
  const rows = out
    .map((q) => ({
      id: Number(q.questionFrontendId),
      slug: q.titleSlug,
      title: q.title,
      difficulty: q.difficulty,
      isPremium: q.isPaidOnly,
      acRate: q.acRate ?? null,
      topicTags: q.topicTags.map((t) => t.slug),
    }))
    .sort((a, b) => a.id - b.id);
  writeFileSync(
    join(import.meta.dirname, "../data/problems.snapshot.json"),
    `${JSON.stringify(rows, null, 2)}\n`,
  );
  console.log(`\nwrote ${rows.length} problems`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
