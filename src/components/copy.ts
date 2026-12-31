import { APP_NAME } from "../config/app";

export const APP_TAGLINE = "Call the next set. More or fewer?";
export const sides = { over: "More", under: "Fewer" };

// Keep API wording stable while translating errors shown to players.
export function playerMessage(message: string) {
  return message.replace(/\bCrew(?=s?\b)/g, "Circle").replace(/\bcrew(?=s?\b)/g, "circle")
    .replace(/\bLine(?=s?\b)/g, "Mark").replace(/\bline(?=s?\b)/g, "mark").replace("call under", "call Fewer");
}

export const SAFETY_NOTICE = `${APP_NAME} can't see your form or how you feel. Skip any lift that hurts, and follow your clinician's advice after an injury or illness.`;
