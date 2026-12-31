import { boardMode } from "../server/live/mode";
import { APP_NAME } from "../config/app";
import { Board } from "./board/Board";
import { makeFriends } from "./board/data";

export const metadata = { title: `Today · ${APP_NAME}` };

// Only invented data is shared across requests.
const friends = makeFriends();

export default async function BoardPage() {
  return <Board mode={await boardMode()} friends={friends} />;
}
