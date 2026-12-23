import { APP_NAME } from "../config/app";

export default function Home() {
  return (
    <main>
      <h1>{APP_NAME}</h1>
      <p>Over/under calls on your own workouts. Play points only.</p>
    </main>
  );
}
