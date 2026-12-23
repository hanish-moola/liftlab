import { AppShell } from "../../components/AppShell";
import { Ring } from "../../components/ring/Ring";
import { ringView } from "../../components/ring/view";
import { SampleBadge } from "../../components/SampleBadge";
import { APP_NAME } from "../../config/app";
import { sampleRing } from "../../sample/ring";

export const metadata = { title: `Rust Ring · ${APP_NAME}` };

export default function RingPage() {
  return (
    <AppShell badge={<SampleBadge />}>
      <Ring view={ringView(sampleRing())} />
    </AppShell>
  );
}
