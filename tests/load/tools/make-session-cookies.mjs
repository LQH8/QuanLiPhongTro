#!/usr/bin/env node
/**
 * Creates REAL Supabase session cookies for Tier A load tests in DATA_MODE=supabase.
 * Uses @supabase/ssr's own createServerClient + an in-memory cookie jar, so cookie names/format/chunking come from
 * the library the web app uses — not from guesses. UNTESTED until a Supabase project exists.
 *
 * Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TEST_USERS_FILE (CSV: email,password,role[,room_id]),
 *      SESSIONS_PER_ROLE (default 50), OUT (default tests/load/results/sessions.json)
 * Usage: node tests/load/tools/make-session-cookies.mjs
 * Sessions expire (access token lifetime is set in Supabase Auth settings); the web proxy refreshes them and k6's
 * cookie jar keeps the refreshed cookies, but regenerate before every long run.
 * The output file contains live credentials-equivalent cookies: it lives in tests/load/results/ (git-ignored). Delete it after testing.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createServerClient } from "@supabase/ssr";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY;
const usersFile = process.env.TEST_USERS_FILE;
const perRole = Number(process.env.SESSIONS_PER_ROLE) || 50;
const out = process.env.OUT || "tests/load/results/sessions.json";
if (!url || !key || !usersFile) {
  console.error("Required env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TEST_USERS_FILE");
  process.exit(2);
}

const lines = readFileSync(usersFile, "utf8").split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
const header = lines.shift().split(",").map((h) => h.trim());
const users = lines.map((l) => Object.fromEntries(l.split(",").map((c, i) => [header[i], c.trim()])));

const sessions = [];
const countByRole = {};
for (const user of users) {
  if ((countByRole[user.role] ?? 0) >= perRole) continue;
  const jar = new Map();
  const client = createServerClient(url, key, {
    cookies: {
      getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  });
  const { error } = await client.auth.signInWithPassword({ email: user.email, password: user.password });
  if (error) {
    console.warn(`sign-in failed for ${user.email}: ${error.message}`);
    continue;
  }
  sessions.push({ role: user.role, email: user.email, cookies: [...jar.entries()].map(([name, value]) => ({ name, value })) });
  countByRole[user.role] = (countByRole[user.role] ?? 0) + 1;
}

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(sessions, null, 2));
console.log(`wrote ${sessions.length} sessions to ${out}:`, countByRole);
