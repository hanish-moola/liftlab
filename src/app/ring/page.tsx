import { boardMode } from "../../server/live/mode";
import { LiveRing } from "./LiveRing";
import { AppShell } from "../../components/AppShell";
import { Ring } from "../../components/ring/Ring";
import { ringView } from "../../components/ring/view";
import { SampleBadge } from "../../components/SampleBadge";
import { APP_NAME } from "../../config/app";
import { sampleRing } from "../../sample/ring";

export const metadata = { title: `Journal · ${APP_NAME}` };

export default async function RingPage() {
  const sample = (
    <AppShell active="Journal" badge={<SampleBadge />}>
      <Ring view={ringView(sampleRing())} />
    </AppShell>
  );
  return await boardMode() === "session" ? <LiveRing>{sample}</LiveRing> : sample;
}
