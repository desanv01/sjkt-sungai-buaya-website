import "server-only";

import { connection } from "next/server";
import { cache } from "react";

export const readCalendarRequestTime = cache(async () => {
  await connection();
  return Date.now();
});
