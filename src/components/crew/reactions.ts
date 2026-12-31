// Stable ids keep the copy out of reaction state.
export const reactions = {
  receipts: "Keep the receipts.",
  bold: "Bold call.",
  ink: "In permanent ink?",
  replay: "Roll the tape.",
  weather: "Forecast looks shaky.",
  minute: "Put that in the minutes.",
  aged: "Aged like a banana.",
  plot: "Plot twist!",
  silence: "The booth goes quiet.",
  math: "Show your math.",
  cinema: "Absolute cinema.",
  guess: "Source: a hunch.",
  quote: "Can I quote that?",
  ruler: "Get the ruler.",
  rerun: "I’ve seen this episode.",
  science: "Peer review pending.",
  record: "For the record, wow.",
  chalk: "Chalk it up.",
  close: "By a pixel.",
  chef: "Perfectly called.",
} as const;

export type ReactionId = keyof typeof reactions;
