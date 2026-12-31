import { APP_NAME } from "../../config/app";
import { crewAccounts } from "../../server/auth/crew";
import { LiveCrew } from "./LiveCrew";
import { SampleCrew } from "./SampleCrew";

export const metadata = { title: `Circle · ${APP_NAME}` };

export default async function CrewPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const accounts = await crewAccounts();
  if (!accounts?.length) return <SampleCrew />;
  const params = await searchParams;
  const initial = accounts.find(a => a.account === params.account) ?? accounts[0]!;
  const crewId = initial.crews.find(id => id === params.crewId) ?? initial.crews[0];
  return <LiveCrew key={initial.account} accounts={accounts} initial={initial} crewId={crewId} />;
}
