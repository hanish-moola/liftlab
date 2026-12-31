import { boardMode } from "../../server/live/mode";
import { Journal } from "./Journal";
import { APP_NAME } from "../../config/app";

export const metadata = { title: `Journal · ${APP_NAME}` };

export default async function RingPage() {
  return <Journal mode={await boardMode()} />;
}
