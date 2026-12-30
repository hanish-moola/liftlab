import type { Market, Odds, Side } from "../../core/types";
import type { ReactionId } from "./reactions";

export type Reply = { name: string; reaction: ReactionId };

// Only public display fields cross into the feed. A fresh line has no caller data.
interface Summary {
  id: string;
  name: string;
  title: string;
  value: number;
  unit: string;
  stepUp?: boolean;
  timeLeft?: string;
  selfCall?: Side;
  callVoid?: boolean;
}

export type NewLine = Summary & {
  kind: "new";
  self?: boolean;
  odds: Odds;
};

export type CalledLine = Summary & {
  kind: "called";
  own: Side;
  others: { name: string; side: Side }[];
  replies: Reply[];
};

export type SettledLine = Summary & {
  kind: "settled";
  result: number;
  resultUnit?: string;
  winner: Side;
  winners: string[];
  announcement: string;
  replies: Reply[];
};

export type ClosedLine = Summary & {
  kind: "closed";
  replies: Reply[];
};

export type ShareKey = Market | "ring";
export type ShareOption = { key: ShareKey; label: string; detail: string };
export type Standing = { name: string; points: number; self?: boolean };
