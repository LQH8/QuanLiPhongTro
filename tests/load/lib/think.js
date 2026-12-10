import { sleep } from "k6";
import { THINK_MAX, THINK_MIN } from "./config.js";

/** Random think time between user actions (THINK_MIN..THINK_MAX seconds). */
export function think(min = THINK_MIN, max = THINK_MAX) {
  sleep(min + Math.random() * Math.max(0, max - min));
}
