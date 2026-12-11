import { headers } from "next/headers";
import { publicIndexingOrigin, schoolRobots } from "../lib/public/public-metadata";

export default async function robots() {
  return schoolRobots(publicIndexingOrigin((await headers()).get("host")));
}
