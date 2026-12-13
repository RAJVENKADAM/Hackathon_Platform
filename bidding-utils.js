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
const MAX_SCORE_CENTS = BigInt(Math.floor(Number.MAX_SAFE_INTEGER / 5));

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
  const result = calculate(round.currentResult, operator, operand);

  round.usedIndices.push(numberIndex);
  round.operatorCounts[operator] += 1;
  round.operations.push({ operator, numberIndex, operand, result, at: timestamp });
  round.currentResult = result;
  if (round.operations.length === 12) {
    round.finishedAt = timestamp;
    round.finishReason = "completed";
    round.score = result;
  }
  return round;
}

function calculate(current, operator, operand) {
  const currentCents = toCents(current);
  if (currentCents === null || !Number.isSafeInteger(operand))
    throw new Error("This move would exceed the supported score range.");
  const currentValue = BigInt(currentCents);
  const numberValue = BigInt(operand);
  let resultCents;
  if (operator === "add") resultCents = currentValue + numberValue * 100n;
  else if (operator === "subtract") resultCents = currentValue - numberValue * 100n;
  else if (operator === "multiply") resultCents = currentValue * numberValue;
  else if (operator === "divide") {
    if (operand === 0) throw new Error("Division by zero is not allowed.");
    const divisor = numberValue < 0n ? -numberValue : numberValue;
    const magnitude = currentValue < 0n ? -currentValue : currentValue;
    let quotient = magnitude / divisor;
    const remainder = magnitude % divisor;
    if (remainder * 2n >= divisor) quotient += 1n;
    resultCents = (currentValue < 0n) !== (numberValue < 0n)
      ? -quotient
      : quotient;
  } else throw new Error("Choose a valid operator.");
  if (resultCents > MAX_SCORE_CENTS || resultCents < -MAX_SCORE_CENTS)
    throw new Error("This move would exceed the supported score range.");
  return Number((Number(resultCents) / 100).toFixed(2));
}

function toCents(value) {
  if (!Number.isFinite(value)) return null;
  const cents = Math.round(value * 100);
  if (
    !Number.isSafeInteger(cents) ||
    Math.abs(value * 100 - cents) > 0.000001 ||
    BigInt(Math.abs(cents)) > MAX_SCORE_CENTS
  )
    return null;
  return cents;
}

function sumBiddingScores(scores) {
  const total = scores.reduce((sum, score) => {
    const cents = toCents(score);
    if (cents === null) throw new Error("A round score is invalid.");
    return sum + BigInt(cents);
  }, 0n);
  if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < -BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error("The total BITS score exceeds the supported range.");
  return Number((Number(total) / 100).toFixed(2));
}

function roundAvailability(round) {
  const used = new Set(round.usedIndices);
  const moves = round.numbers.map((number, index) => {
    if (used.has(index))
      return { index, number, used: true, validOperators: [], reasons: {} };
    const validOperators = [];
    const reasons = {};
    for (const operator of Object.keys(OPERATORS)) {
      if (round.operatorCounts[operator] >= 3) {
        reasons[operator] = "This operator has reached its three-use limit.";
        continue;
      }
      try {
        calculate(round.currentResult, operator, number);
        validOperators.push(operator);
      } catch (error) {
        reasons[operator] = error.message;
      }
    }
    return { index, number, used: false, validOperators, reasons };
  });
  const unused = moves.filter((move) => !move.used);
  const canFinishEarly =
    round.startedAt !== null &&
    round.finishedAt === null &&
    unused.length > 0 &&
    unused.every((move) => move.validOperators.length === 0);
  return {
    moves,
    canFinishEarly,
    unusableNumbers: canFinishEarly ? unused : [],
  };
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
  sumBiddingScores,
  roundAvailability,
  expireRound,
  sortRankingRows,
  pendingSelectionQueue,
};
