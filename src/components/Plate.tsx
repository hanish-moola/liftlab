import s from "./energy.module.css";

export function Plate() {
  return <svg className={s.plate} aria-hidden="true" viewBox="0 0 200 200" fill="none" stroke="currentColor">
    <circle cx="100" cy="100" r="96" opacity=".55" />
    <circle cx="100" cy="100" r="82" strokeWidth="10" opacity=".18" />
    <circle cx="100" cy="100" r="64" opacity=".5" />
    <circle cx="100" cy="100" r="48" strokeWidth="16" opacity=".14" />
    <circle cx="100" cy="100" r="26" opacity=".6" />
    <circle cx="100" cy="100" r="8" strokeWidth="3" opacity=".7" />
    <path d="M100 4a96 96 0 0 1 68 28" strokeWidth="3" />
  </svg>;
}
