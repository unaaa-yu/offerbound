import { describe, expect, it } from "vitest";

import { placeItem } from "@/components/lists/placement";

const order = ["a1", "b1", "a2", "b2", "a3"];

describe("placeItem", () => {
  it("moves within the flat order", () => {
    expect(placeItem(order, "a3", order, 0)).toEqual({
      beforeId: null,
      afterId: "a1",
      order: ["a3", "a1", "b1", "a2", "b2"],
    });
    expect(placeItem(order, "a1", order.slice(1), 4)).toMatchObject({
      beforeId: "a3",
      afterId: null,
    });
  });

  it("places after the previous group item using global neighbours", () => {
    const groupA = ["a1", "a2", "a3"];
    // Move a3 between a1 and a2 inside group A.
    expect(placeItem(order, "a3", ["a1", "a2"], 1)).toEqual({
      beforeId: "a1",
      afterId: "b1",
      order: ["a1", "a3", "b1", "a2", "b2"],
    });
    // Move b2 into group A at the top.
    expect(placeItem(order, "b2", groupA, 0)).toMatchObject({ beforeId: null, afterId: "a1" });
  });

  it("appends when the target view is empty", () => {
    expect(placeItem(order, "a1", [], 0)).toMatchObject({ beforeId: "a3", afterId: null });
  });

  it("keeps every item exactly once", () => {
    for (let i = 0; i <= 3; i++) {
      const { order: next } = placeItem(order, "b1", ["a1", "a2", "a3"], i);
      expect([...next].sort()).toEqual([...order].sort());
    }
  });
});
