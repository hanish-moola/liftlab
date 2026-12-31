import { APP_NAME } from "../../config/app";
import { crewAccounts } from "../../server/auth/crew";
import { Join } from "./Join";

export const metadata = { title: `Join a circle · ${APP_NAME}` };

export default async function JoinPage() {
  const accounts = await crewAccounts();
  return <Join accounts={accounts?.map(({ account, name, joinKey }) => ({ account, name, joinKey })) ?? null} />;
}
