import { describe, expect, it } from "vitest";
import { nextRounds, pairsLeft, type Round } from "../../src/rounds";

const group = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `P${from + i}`);
const any = (rounds: Round[]) => rounds[Math.floor(Math.random() * rounds.length)]!;
const key = (pair: string[]) => [...pair].sort().join("+");

describe("nextRounds", () => {
  it("never repeats a pair, or a break, before everybody has met everybody", () => {
    for (let run = 0; run < 300; run++) {
      const people = group(4 + (run % 6));
      const past: Round[] = [];
      const seen = new Set<string>();
      const rested = new Set<string>();
      for (let r = 0; r < (people.length % 2 ? people.length : people.length - 1); r++) {
        const round = any(nextRounds(people, past));
        for (const pair of round.pairs) {
          expect(seen.has(key(pair))).toBe(false);
          seen.add(key(pair));
        }
        if (round.rest) expect(rested.has(round.rest)).toBe(false);
        if (round.rest) rested.add(round.rest);
        past.push(round);
      }
      expect(pairsLeft(people, past)).toBe(0);
    }
  });

  it("gives a newcomer the free seat, so nobody has to repeat", () => {
    const past: Round[] = [];
    for (let r = 0; r < 2; r++) past.push(any(nextRounds(group(5), past)));
    const seen = new Set(past.flatMap((round) => round.pairs.map(key)));
    for (let r = 0; r < 3; r++) {
      const round = any(nextRounds(group(6), past));
      for (const pair of round.pairs) expect(seen.has(key(pair))).toBe(false);
      round.pairs.forEach((pair) => seen.add(key(pair)));
      past.push(round);
    }
  });

  it("begins again with the pairs that met longest ago", () => {
    const past: Round[] = [];
    for (let r = 0; r < 5; r++) past.push(any(nextRounds(group(6), past)));
    const again = any(nextRounds(group(6), past))
      .pairs.map(key)
      .sort();
    expect(again).toEqual(past[0]!.pairs.map(key).sort());
  });

  it("has nothing to do for one person", () => {
    expect(nextRounds(["P0"], [])).toEqual([]);
  });
});
