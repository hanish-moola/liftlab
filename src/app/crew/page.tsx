import { APP_NAME } from "../../config/app";
import { SampleCrew } from "./SampleCrew";

export const metadata = { title: `Crew · ${APP_NAME}` };

export default function CrewPage() {
  return <SampleCrew />;
}
