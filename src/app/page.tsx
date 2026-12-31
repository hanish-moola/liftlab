import { crewAccounts } from "../server/auth/crew";
import { generateHistory } from "../sample/generate";
import { weeklyProgress } from "./board/week";
import { boardMode } from "../server/live/mode";
import { APP_NAME } from "../config/app";
import { Board } from "./board/Board";
import { makeFriends } from "./board/data";

export async function generateMetadata({ searchParams }: PageProps) {
  return { title: `${(await searchParams).tab === "you" ? "You" : "Today"} · ${APP_NAME}` };
}

type PageProps = { searchParams: Promise<{ tab?: string }> };

// Only invented data is shared across requests.
const friends = makeFriends();
const sample = generateHistory("steady");
const sampleWeek = weeklyProgress(sample.workouts, sample.asOf, sample.timeZone, sample.weeklyGoal);

export default async function BoardPage() {
  const [mode, accounts] = await Promise.all([boardMode(), crewAccounts()]);
  const viewer = accounts?.[0];
  const circle = viewer ? { account: viewer.account, crewId: viewer.crews[0] } : null;
  return <Board mode={mode} friends={friends} circle={circle} sampleWeek={sampleWeek} />;
}
