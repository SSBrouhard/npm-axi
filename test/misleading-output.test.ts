import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadsCommand } from "../src/commands/downloads.js";
import { searchCommand } from "../src/commands/search.js";
import { versionsCommand } from "../src/commands/versions.js";
import { viewCommand } from "../src/commands/view.js";
import { mockFetch } from "./helpers.js";

afterEach(() => vi.unstubAllGlobals());

const doc = (manifest: Record<string, unknown> = {}) => ({
  name: "p",
  "dist-tags": { latest: "1.0.0" },
  time: { "1.0.0": "2026-01-02T00:00:00.000Z" },
  versions: { "1.0.0": manifest },
});
const view = async (args: string[]) => (await viewCommand(args)).package as Record<string, unknown>;

describe("package facts", () => {
  it("shows that the latest version is deprecated", async () => {
    mockFetch({ "registry.npmjs.org/p": { json: doc({ deprecated: "use q\ninstead" }) }, "/last-week/p": { json: { downloads: 1 } } });
    expect((await view(["p"])).deprecated).toBe("use q instead");
    mockFetch({ "registry.npmjs.org/p": { json: doc() }, "/last-week/p": { json: { downloads: 1 } } });
    expect(await view(["p"])).not.toHaveProperty("deprecated");
  });

  it("reports an unpublished package as an error, not as a package with 0 dependencies", async () => {
    mockFetch({ "registry.npmjs.org/p": { json: { name: "p", time: { created: "2026-01-01T00:00:00.000Z", unpublished: { time: "2026-02-03T00:00:00.000Z", versions: ["1.0.0"] } } } } });
    const unpublished = { code: "NOT_FOUND", message: 'package "p" was unpublished on 2026-02-03' };
    await expect(viewCommand(["p"])).rejects.toMatchObject(unpublished);
    await expect(versionsCommand(["p"])).rejects.toMatchObject(unpublished);
  });

  it.each([
    ["no latest tag", { beta: "1.0.0-beta.1" }, 'package "p" has no latest tag'],
    ["a latest tag for a missing version", { latest: "2.0.0" }, 'package "p" has a latest tag for 2.0.0, which is not published'],
  ])("reports %s instead of an unknown version with 0 dependencies", async (_, tags, message) => {
    const json = { ...doc({ dependencies: { q: "1" } }), "dist-tags": tags };
    mockFetch({ "registry.npmjs.org/p": { json }, "/last-week/p": { json: { downloads: 1 } } });
    await expect(viewCommand(["p"])).rejects.toMatchObject({
      code: "NOT_FOUND",
      message,
      suggestions: ["Run `npm-axi versions p` to list its versions"],
    });
  });

  it("says in versions that there is no latest tag", async () => {
    mockFetch({ "registry.npmjs.org/p": { json: { ...doc(), "dist-tags": {} } } });
    expect(await versionsCommand(["p"])).toMatchObject({ latest: "none (no latest tag)", count: "1 of 1 total" });
  });

  it("does not report a missing download count as 0", async () => {
    mockFetch({ "/last-week/p": { status: 404 }, "/last-month/p": { json: { downloads: 9 } } });
    expect(await downloadsCommand(["p"])).toEqual({ downloads: { package: "p", lastWeek: "unavailable", lastMonth: 9 } });
  });

  it("still shows the package when only the download service fails", async () => {
    mockFetch({ "registry.npmjs.org/p": { json: doc({ license: "MIT" }) }, "/last-week/p": { status: 429 } });
    expect(await view(["p"])).toMatchObject({ version: "1.0.0", license: "MIT", weeklyDownloads: "unavailable" });
  });

  it("names the HTTP status when the registry fails", async () => {
    mockFetch({ "/-/v1/search": { status: 503 }, "registry.npmjs.org/p": { status: 429 } });
    await expect(searchCommand(["x"])).rejects.toMatchObject({ code: "REGISTRY", message: expect.stringContaining("HTTP 503") });
    await expect(viewCommand(["p"])).rejects.toMatchObject({ code: "REGISTRY", message: expect.stringContaining("HTTP 429") });
  });
});

describe("arguments", () => {
  it.each([
    ["react@18.2.0", "react"],
    ["@babel/core@7", "@babel/core"],
  ])("explains that %s carries a version instead of saying it does not exist", async (spec, name) => {
    mockFetch({});
    for (const command of [viewCommand, versionsCommand, downloadsCommand]) {
      await expect(command([spec])).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
        message: expect.stringContaining("without a version"),
        suggestions: expect.arrayContaining([expect.stringContaining(`versions ${name}`)]),
      });
    }
  });

  it.each([
    ["a second package", () => viewCommand(["react", "vue"]), "exactly one package"],
    ["a path in place of a name", () => viewCommand([".."]), "not a package name"],
    ["an unsupported version flag", () => viewCommand(["react", "--version", "17.0.0"]), "unknown flag --version"],
    ["a misspelled limit", () => searchCommand(["react", "--limt=5"]), "unknown flag --limt"],
    ["--limit without a number", () => versionsCommand(["react", "--limit"]), "--limit needs a value"],
    ["--full with a value", () => viewCommand(["react", "--full=true"]), "--full does not take a value"],
  ])("refuses %s instead of ignoring it", async (_, run, message) => {
    mockFetch({ "registry.npmjs.org": { json: doc() }, "/last-week/": { json: { downloads: 1 } } });
    await expect(run()).rejects.toMatchObject({ code: "VALIDATION_ERROR", message: expect.stringContaining(message) });
  });

  it("sends the whole search text and at most 250 results", async () => {
    mockFetch({ "/-/v1/search": { json: { total: 0, objects: [] } } });
    await searchCommand(["a&size=1", "b", "--limit", "9999"]);
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe("https://registry.npmjs.org/-/v1/search?text=a%26size%3D1%20b&size=250");
  });

  it("reports an unreachable registry as a network error", async () => {
    mockFetch({ "registry.npmjs.org": { reject: true } });
    await expect(versionsCommand(["p"])).rejects.toMatchObject({ code: "NETWORK" });
  });

  it("exits 2 on a bad request", () => {
    const run = spawnSync(process.execPath, ["--import", "tsx", "src/bin/npm-axi.ts", "view", "react@18"], { encoding: "utf8" });
    expect([run.status, run.stdout]).toEqual([2, expect.stringContaining("code: VALIDATION_ERROR")]);
  });
});
