// Learn more: https://docs.expo.dev/guides/monorepos/
const path = require("path");
const fs = require("fs");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

/**
 * Resolve the monorepo's own packages (@smarthost/*) directly from packages/<name>.
 *
 * Why: on Windows, npm links workspace packages with junctions whose target keeps the drive-letter
 * casing of the shell that ran `npm install` (e.g. "d:\..."), while Metro's file map uses "D:\...".
 * Metro then fails to find the symlinked package. Mapping the names to real directories (computed
 * the same way as Expo's watchFolders) avoids the junction entirely. Package `exports` still apply.
 */
const workspaceRoot = path.resolve(__dirname, "../..");
/** Shared packages live in packages/*; the data/API layer lives in backend/api. Names come from package.json. */
const packageDirs = [
  ...fs
    .readdirSync(path.join(workspaceRoot, "packages"), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => path.join(workspaceRoot, "packages", d.name)),
  path.join(workspaceRoot, "backend", "api"),
].filter((dir) => fs.existsSync(path.join(dir, "package.json")));
const smarthostPackages = Object.fromEntries(
  packageDirs.map((dir) => [JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).name, dir]),
);

config.resolver.extraNodeModules = { ...(config.resolver.extraNodeModules ?? {}), ...smarthostPackages };

module.exports = config;
