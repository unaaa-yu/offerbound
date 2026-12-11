import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { AppError } from "@/lib/result";
import { listItems, problemLists, profiles } from "@/server/db/schema";
import { asLocalDate } from "@/server/domain/dates";
import { getListDetail, getListsOverview, searchProblems } from "@/server/queries/lists";
import * as lists from "@/server/services/list.service";

import { seedCatalog } from "../../scripts/seed";
import { testDb as db } from "./setup";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const TODAY = asLocalDate("2026-12-08");

beforeEach(async () => {
  await seedCatalog(db);
  await db.insert(profiles).values([
    { id: A, email: "a@example.com", hidePremium: false },
    { id: B, email: "b@example.com" },
  ]);
});

const notFound = (p: Promise<unknown>) =>
  expect(p).rejects.toSatisfy((e) => e instanceof AppError && e.code === "NOT_FOUND");

describe("list service", () => {
  it("creates NeetCode 150 with the golden quota", async () => {
    const { listId, itemCount } = await lists.createListFromPreset(
      db,
      A,
      { presetKey: "neetcode150", deadline: asLocalDate("2027-02-28") },
      TODAY,
    );
    expect(itemCount).toBe(150);
    const detail = await getListDetail(db, A, listId, TODAY);
    expect(detail.list.name).toBe("NeetCode 150");
    expect(detail.list.quota.totalPoints).toBe(293);
    expect(detail.list.quota.todayQuotaPoints).toBe(5);
    expect(detail.list.quota.status).toEqual({ kind: "on_track" });
    expect(detail.groups[0].pattern.slug).toBe("arrays-hashing");
    expect(detail.groups.reduce((n, g) => n + g.items.length, 0)).toBe(150);
  });

  it("drops premium problems when the profile hides them", async () => {
    const res = await lists.createListFromPreset(db, B, { presetKey: "neetcode150" }, TODAY);
    expect(res.hiddenPremium).toBe(7);
    expect(res.itemCount).toBe(143);
  });

  it("skips problems already in the list", async () => {
    const { listId } = await lists.createManualList(db, A, { name: "Mine" }, TODAY);
    expect(await lists.addProblemsToList(db, A, { listId, problemIds: [1, 217] })).toEqual({
      added: 2,
      skippedDuplicates: 0,
    });
    expect(await lists.addProblemsToList(db, A, { listId, problemIds: [1, 15, 15] })).toEqual({
      added: 1,
      skippedDuplicates: 1,
    });
    const detail = await getListDetail(db, A, listId, TODAY);
    expect(detail.items.map((i) => i.problemId)).toEqual([1, 217, 15]);
  });

  it("returns not found for another user's list and items", async () => {
    const { listId } = await lists.createManualList(db, A, { name: "Mine" }, TODAY);
    await lists.addProblemsToList(db, A, { listId, problemIds: [1] });
    const [item] = await db.select().from(listItems).where(eq(listItems.listId, listId));

    await notFound(getListDetail(db, B, listId, TODAY));
    await notFound(lists.updateList(db, B, { listId, name: "x" }));
    await notFound(lists.updateListDeadline(db, B, { listId, deadline: null }, TODAY));
    await notFound(lists.addProblemsToList(db, B, { listId, problemIds: [2] }));
    await notFound(lists.removeListItem(db, B, { itemId: item.id }));
    await notFound(lists.reorderListItem(db, B, { itemId: item.id }));
    await notFound(lists.deleteList(db, B, { listId }, TODAY));
    expect(await getListsOverview(db, B, TODAY)).toEqual([]);
  });

  it("shares a problem's status across lists", async () => {
    const one = await lists.createManualList(db, A, { name: "One" }, TODAY);
    const two = await lists.createManualList(db, A, { name: "Two" }, TODAY);
    for (const l of [one, two]) await lists.addProblemsToList(db, A, { ...l, problemIds: [217] });
    await lists.setProblemStatus(db, A, { problemId: 217, status: "solved" }, TODAY);
    for (const l of [one, two]) {
      const d = await getListDetail(db, A, l.listId, TODAY);
      expect(d.items[0].status).toBe("solved");
      expect(d.list.doneCount).toBe(1);
    }
    const otherUser = await lists.createManualList(db, B, { name: "B" }, TODAY);
    await lists.addProblemsToList(db, B, { ...otherUser, problemIds: [217] });
    expect((await getListDetail(db, B, otherUser.listId, TODAY)).items[0].status).toBe(
      "not_started",
    );
  });

  it("resets the progress baseline when the deadline changes", async () => {
    const { listId } = await lists.createListFromPreset(
      db,
      A,
      { presetKey: "neetcode150", deadline: asLocalDate("2027-02-28") },
      asLocalDate("2026-12-01"),
    );
    await lists.setProblemStatus(db, A, { problemId: 217, status: "solved" }, TODAY);
    const later = asLocalDate("2026-12-10");
    const before = await getListDetail(db, A, listId, later);
    expect(before.list.quota.status.kind).toBe("behind");

    await lists.updateListDeadline(db, A, { listId, deadline: asLocalDate("2027-01-31") }, later);
    const [row] = await db.select().from(problemLists).where(eq(problemLists.id, listId));
    expect(row.anchorDate).toBe("2026-12-10");
    expect(row.anchorDonePoints).toBe(1);
    const after = await getListDetail(db, A, listId, later);
    expect(after.list.quota.status).toEqual({ kind: "on_track" });
    expect(after.list.quota.targetDate).toBe("2027-01-24");
  });

  it("reorders within a group and moves across groups", async () => {
    const { listId } = await lists.createManualList(db, A, { name: "Mine" }, TODAY);
    await lists.addProblemsToList(db, A, { listId, problemIds: [1, 217, 242, 20] });
    const ids = async () =>
      (await getListDetail(db, A, listId, TODAY)).items.map((i) => i.problemId);
    const itemOf = async (pid: number) =>
      (await getListDetail(db, A, listId, TODAY)).items.find((i) => i.problemId === pid)!;

    // Move 242 to the front.
    await lists.reorderListItem(db, A, {
      itemId: (await itemOf(242)).id,
      afterId: (await itemOf(1)).id,
    });
    expect(await ids()).toEqual([242, 1, 217, 20]);

    // Move 20 (stack) between 1 and 217 and into the two-pointers group.
    await lists.reorderListItem(db, A, {
      itemId: (await itemOf(20)).id,
      beforeId: (await itemOf(1)).id,
      afterId: (await itemOf(217)).id,
      patternSlug: "two-pointers",
    });
    expect(await ids()).toEqual([242, 1, 20, 217]);
    expect((await itemOf(20)).patternSlug).toBe("two-pointers");

    await expect(
      lists.reorderListItem(db, A, {
        itemId: (await itemOf(20)).id,
        beforeId: (await itemOf(217)).id,
        afterId: (await itemOf(242)).id,
      }),
    ).rejects.toSatisfy((e) => e instanceof AppError && e.code === "CONFLICT");
  });

  it("archives, unarchives and deletes", async () => {
    const { listId } = await lists.createManualList(db, A, { name: "Mine" }, TODAY);
    await lists.setListArchived(db, A, { listId, archived: true });
    let [l] = await getListsOverview(db, A, TODAY);
    expect(l).toMatchObject({ archived: true, isActive: false });
    await lists.setListArchived(db, A, { listId, archived: false });
    [l] = await getListsOverview(db, A, TODAY);
    expect(l).toMatchObject({ archived: false, isActive: true });
    await lists.deleteList(db, A, { listId }, TODAY);
    expect(await getListsOverview(db, A, TODAY)).toEqual([]);
  });

  it("searches by title, typo and id, and hides premium when asked", async () => {
    const { listId } = await lists.createManualList(db, A, { name: "Mine" }, TODAY);
    await lists.addProblemsToList(db, A, { listId, problemIds: [1] });
    const hits = await searchProblems(db, A, { q: "two sum", listId });
    expect(hits[0]).toMatchObject({ id: 1, title: "Two Sum", inList: true });
    expect((await searchProblems(db, A, { q: "valid anagarm" }))[0].id).toBe(242);
    expect((await searchProblems(db, A, { q: "217" }))[0].id).toBe(217);
    expect((await searchProblems(db, A, { q: "meeting rooms" })).some((h) => h.isPremium)).toBe(
      true,
    );
    expect((await searchProblems(db, B, { q: "meeting rooms" })).some((h) => h.isPremium)).toBe(
      false,
    );
  });
});
