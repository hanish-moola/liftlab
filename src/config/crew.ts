// A server-side opt-in. Read at request time so a disabled deployment fails closed.
export function crewEnabled() {
  return process.env.CREW_ENABLED === "true";
}

export const CREW_CAPACITY = 10;
