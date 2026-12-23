import { Replay } from "../../components/replay/Replay";
import { buildReplayPool } from "../../core/replay/replay";
import { generateHistory } from "../../sample/generate";

export default function ReplayPage() {
  const pool = buildReplayPool(generateHistory("steady"));
  return <Replay pool={pool} />;
}
