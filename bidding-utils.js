"use strict";

const OPERATORS = Object.freeze({
  add: "+",
  subtract: "−",
  multiply: "×",
  divide: "÷",
});

const ROUND_SETS = Object.freeze(
  Array.from({ length: 5 }, (_, round) =>
    Object.freeze(Array.from({ length: 13 }, (_, index) => round * 13 + index)),
  ),
);

function shuffled(values, random = Math.random) {
  const result = values.slice();
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

function newRound(numberSet, random = Math.random) {
  return {
    numbers: shuffled(numberSet, random),
    usedIndices: [],
    startIndex: null,
    currentResult: null,
    operations: [],
    operatorCounts: { add: 0, subtract: 0, multiply: 0, divide: 0 },
    startedAt: null,
    expiresAt: null,
    finishedAt: null,
    finishReason: null,
    score: null,
  };
}

function chooseStartingNumber(round, numberIndex, timestamp) {
  if (round.startIndex !== null) throw new Error("Starting number is already chosen.");
  if (!Number.isInteger(numberIndex) || numberIndex < 0 || numberIndex >= round.numbers.length) {
    throw new Error("Choose a valid starting number.");
  }
  round.startIndex = numberIndex;
  round.usedIndices.push(numberIndex);
  round.currentResult = round.numbers[numberIndex];
  round.startedAt = timestamp;
  round.expiresAt = timestamp + 120000;
}

function applyMove(round, operator, numberIndex, timestamp) {
  if (!Object.hasOwn(OPERATORS, operator)) throw new Error("Choose a valid operator.");
  if (round.startIndex === null) throw new Error("Choose a starting number first.");
  if (round.finishedAt !== null) throw new Error("This round has ended.");
  if (!Number.isInteger(numberIndex) || numberIndex < 0 || numberIndex >= round.numbers.length) {
    throw new Error("Choose a valid number.");
  }
  if (round.usedIndices.includes(numberIndex)) throw new Error("That number was already used.");
  if (round.operatorCounts[operator] >= 3) throw new Error("That operator has already been used three times.");

  const operand = round.numbers[numberIndex];
  if (operator === "divide" && operand === 0) throw new Error("Division by zero is not allowed.");
  const result = calculate(round.currentResult, operator, operand);
  if (!Number.isSafeInteger(result)) throw new Error("This move would not produce a safe integer result.");

  round.usedIndices.push(numberIndex);
  round.operatorCounts[operator] += 1;
  round.operations.push({ operator, numberIndex, operand, result, at: timestamp });
  round.currentResult = result;
  if (round.operations.length === 12) {
    if (Object.values(round.operatorCounts).some((count) => count !== 3)) {
      throw new Error("Each operator must be used exactly three times.");
    }
    round.finishedAt = timestamp;
    round.finishReason = "completed";
    round.score = result;
  }
  return round;
}

function calculate(current, operator, operand) {
  if (operator === "add") return current + operand;
  if (operator === "subtract") return current - operand;
  if (operator === "multiply") return current * operand;
  if (operator === "divide") {
    if (operand === 0) throw new Error("Division by zero is not allowed.");
    const result = current / operand;
    if (!Number.isInteger(result)) throw new Error("Division must produce an integer.");
    return result;
  }
  throw new Error("Choose a valid operator.");
}

function expireRound(round, timestamp) {
  if (round.startedAt === null || round.finishedAt !== null || round.expiresAt > timestamp) {
    return false;
  }
  round.finishedAt = round.expiresAt;
  round.finishReason = "timeout";
  round.score = round.currentResult;
  return true;
}

function sortRankingRows(rows) {
  return rows.slice().sort((a, b) => {
    if (a.started !== b.started) return a.started ? -1 : 1;
    if (a.totalBits !== b.totalBits) return b.totalBits - a.totalBits;
    const aTime = a.achievedAt ? new Date(a.achievedAt).getTime() : Infinity;
    const bTime = b.achievedAt ? new Date(b.achievedAt).getTime() : Infinity;
    return aTime - bTime || a.name.localeCompare(b.name);
  });
}

function pendingSelectionQueue(rows) {
  return rows.filter(
    (row) => row.allocationStatus === "pending" && !row.problemId,
  );
}

module.exports = {
  OPERATORS,
  ROUND_SETS,
  shuffled,
  newRound,
  chooseStartingNumber,
  applyMove,
  calculate,
  expireRound,
  sortRankingRows,
  pendingSelectionQueue,
};
