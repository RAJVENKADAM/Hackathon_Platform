import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const {
  ROUND_SETS,
  newRound,
  chooseStartingNumber,
  applyMove,
  calculate,
  expireRound,
  sortRankingRows,
  pendingSelectionQueue,
} = require("../bidding-utils");

describe("mathematical bidding round rules", () => {
  it("defines five different sets of thirteen unique numbers", () => {
    expect(ROUND_SETS).toHaveLength(5);
    expect(new Set(ROUND_SETS.flat()).size).toBe(65);
    for (const numberSet of ROUND_SETS) {
      expect(numberSet).toHaveLength(13);
      expect(new Set(numberSet).size).toBe(13);
    }
    expect(new Set(ROUND_SETS.map((numberSet) => numberSet.join(","))).size).toBe(5);
  });

  it("uses every number and each operator exactly three times, updating immediately", () => {
    const round = newRound(ROUND_SETS[0], () => 0);
    const indexOf = (number) => round.numbers.indexOf(number);
    chooseStartingNumber(round, indexOf(0), 1000);
    const moves = [
      ["add", 4], ["add", 5], ["add", 6],
      ["subtract", 7], ["subtract", 8], ["subtract", 9],
      ["multiply", 10], ["multiply", 11], ["multiply", 12],
      ["divide", 1], ["divide", 2], ["divide", 3],
    ];
    moves.forEach(([operator, number], index) => {
      applyMove(round, operator, indexOf(number), 1100 + index);
    });

    expect(round.usedIndices).toHaveLength(13);
    expect(round.operations).toHaveLength(12);
    expect(round.operatorCounts).toEqual({ add: 3, subtract: 3, multiply: 3, divide: 3 });
    expect(round.currentResult).toBe(-1980);
    expect(round.score).toBe(-1980);
    expect(round.finishReason).toBe("completed");
  });

  it("rejects reused numbers, exhausted operators, zero division, and fractional division", () => {
    const round = newRound(ROUND_SETS[0], () => 0);
    const indexOf = (number) => round.numbers.indexOf(number);
    chooseStartingNumber(round, indexOf(5), 1000);
    expect(() => applyMove(round, "add", indexOf(5), 1100)).toThrow(/already used/);

    const division = newRound([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], () => 0);
    chooseStartingNumber(division, division.numbers.indexOf(5), 1000);
    expect(() => applyMove(division, "divide", division.numbers.indexOf(2), 1100)).toThrow(/integer/);
    expect(() => calculate(5, "divide", 0)).toThrow(/zero/);

    const capped = newRound(ROUND_SETS[0], () => 0);
    chooseStartingNumber(capped, capped.numbers.indexOf(0), 1000);
    [1, 2, 3].forEach((number) =>
      applyMove(capped, "add", capped.numbers.indexOf(number), 1100),
    );
    expect(() => applyMove(capped, "add", capped.numbers.indexOf(4), 1200)).toThrow(/three times/);
  });

  it("expires at the persisted server deadline and preserves the current result", () => {
    const round = newRound(ROUND_SETS[0], () => 0);
    chooseStartingNumber(round, round.numbers.indexOf(7), 5000);
    expect(round.expiresAt).toBe(125000);
    expect(expireRound(round, 124999)).toBe(false);
    expect(expireRound(round, 125000)).toBe(true);
    expect(round.finishedAt).toBe(125000);
    expect(round.score).toBe(7);
    expect(round.finishReason).toBe("timeout");
    expect(expireRound(round, 300000)).toBe(false);
  });

  it("ranks by BITS, then trusted completion time, with never-started teams last", () => {
    const ranked = sortRankingRows([
      { id: "later", name: "Later", started: true, totalBits: 40, achievedAt: "2026-12-01T10:00:02Z" },
      { id: "never", name: "Never", started: false, totalBits: 999, achievedAt: null },
      { id: "first", name: "First", started: true, totalBits: 40, achievedAt: "2026-12-01T10:00:01Z" },
      { id: "higher", name: "Higher", started: true, totalBits: 41, achievedAt: "2026-12-01T10:00:03Z" },
    ]);
    expect(ranked.map((team) => team.id)).toEqual(["higher", "first", "later", "never"]);
  });

  it("removes assigned and handled teams from the pending selection queue", () => {
    const pending = pendingSelectionQueue([
      { id: "first", allocationStatus: "pending", problemId: "" },
      { id: "assigned", allocationStatus: "assigned", problemId: "problem-1" },
      { id: "handled", allocationStatus: "handled", problemId: "" },
      { id: "already-assigned", allocationStatus: "pending", problemId: "problem-2" },
    ]);

    expect(pending.map((team) => team.id)).toEqual(["first"]);
  });
});
