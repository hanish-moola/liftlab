import { boardMode } from "../server/live/mode";
import { APP_NAME } from "../config/app";
import { Board } from "./board/Board";
import { makeFriends } from "./board/data";

export const metadata = { title: `Friends · ${APP_NAME}` };

// Only invented data is shared across requests.
const friends = makeFriends();

export default async function BoardPage() {
  return (
    <Board mode={await boardMode()} friends={friends}>
      <svg viewBox="0 0 280 160" fill="none" aria-hidden="true">
        <defs>
          <pattern id="dots" width="6" height="6" patternUnits="userSpaceOnUse">
            <circle cx="3" cy="3" r="1" fill="#a986ff" opacity=".42" />
          </pattern>
          <linearGradient id="steel" x2="0" y2="1">
            <stop stopColor="#342d67" />
            <stop offset=".27" stopColor="#e4e0ff" />
            <stop offset=".4" stopColor="#aba1fa" />
            <stop offset=".52" stopColor="#4d4091" />
            <stop offset=".83" stopColor="#1f1750" />
            <stop offset="1" stopColor="#836afc" />
          </linearGradient>
          <linearGradient id="edge" x2="0" y2="1">
            <stop stopColor="#d6caff" />
            <stop offset=".13" stopColor="#8c72ff" />
            <stop offset=".4" stopColor="#5943e2" />
            <stop offset=".53" stopColor="#39269a" />
            <stop offset=".85" stopColor="#1a134b" />
            <stop offset="1" stopColor="#5947c4" />
          </linearGradient>
          <linearGradient id="face" x2=".7" y2="1">
            <stop stopColor="#7256ec" />
            <stop offset=".5" stopColor="#322290" />
            <stop offset="1" stopColor="#151139" />
          </linearGradient>
          <g id="plate" strokeWidth="1.5">
            <path d="M0 -54H19A29 54 0 0 1 19 54H0Z" fill="url(#edge)" stroke="#100f2a" />
            <ellipse rx="30" ry="54" fill="url(#face)" stroke="#9279ff" />
            <ellipse rx="25" ry="46" fill="#21175e" stroke="#170e42" strokeWidth="3" />
            <ellipse rx="23" ry="43" fill="url(#face)" stroke="#785bff" />
            <path d="M-18 -25Q-10 -48 4 -40M-7 39Q6 49 16 29" stroke="#c3ff52" strokeWidth="3" />
            <ellipse rx="13" ry="22" fill="#100d2f" stroke="#6852d8" />
          </g>
        </defs>
        <path fill="url(#dots)" d="M6 160 129 0H280V160Z" />
        <path d="M20 158 187 0H257L90 158ZM107 160 280 0V26L134 160Z" fill="#7254fa" opacity=".38" />
        <path d="M48 113 181 -16M170 170 295 49" stroke="#a587ff" strokeWidth="2" />
        <g transform="translate(157 79) rotate(-28)">
          <use href="#plate" x="64" />
          <use href="#plate" x="43" />
          <path d="M-64 -10H43A6 10 0 0 1 43 10H-64Z" fill="url(#steel)" />
          <use href="#plate" x="-55" />
          <use href="#plate" x="-76" />
          <path d="M-91 -12H-76A7 12 0 0 1 -76 12H-91Z" fill="url(#steel)" />
          <ellipse cx="-91" rx="7" ry="12" fill="#241a57" stroke="#c4baff" strokeWidth="2" />
          <path d="M-120 -22H-84M-128 -15H-99M15 35H67M38 42H76" stroke="#c3ff52" strokeWidth="2" />
        </g>
      </svg>
    </Board>
  );
}
