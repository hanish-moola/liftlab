import { KG_PER_LB, WEIGHT_TOLERANCE_KG } from "./config";
import type { Unit } from "./types";

export function toKg(weight: number, unit: Unit): number {
  return unit === "lb" ? weight * KG_PER_LB : weight;
}

export function fromKg(kg: number, unit: Unit): number {
  return unit === "lb" ? kg / KG_PER_LB : kg;
}

/** Compare against a fixed reference, never as a sort comparator (ties aren't transitive). */
export function compareKg(weight: number, reference: number): -1 | 0 | 1 {
  if (!Number.isFinite(weight) || !Number.isFinite(reference)) {
    throw new RangeError("Expected finite weights");
  }
  // Allow for subtraction error at the inclusive edge of the tolerance.
  const rounding = Number.EPSILON * Math.max(Math.abs(weight), Math.abs(reference));
  if (Math.abs(weight - reference) <= WEIGHT_TOLERANCE_KG + rounding) return 0;
  return weight < reference ? -1 : 1;
}
