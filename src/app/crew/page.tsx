import { APP_NAME } from "../../config/app";
import { crewAccounts } from "../../server/auth/crew";
import { LiveCrew } from "./LiveCrew";
import { SampleCrew } from "./SampleCrew";

export const metadata = { title: `Crew · ${APP_NAME}` };

export default async function CrewPage({ searchParams }: PageProps<"/crew">) {
  const accounts = await crewAccounts();
  if (!accounts?.length) return <SampleCrew />;
  const params = await searchParams;
  const initial = accounts.find(a => a.account === params.account) ?? accounts[0]!;
  const crewId = initial.crews.find(id => id === params.crewId) ?? initial.crews[0];
  return <LiveCrew key={initial.account + crewId} accounts={accounts} initial={initial} crewId={crewId} />;
}
