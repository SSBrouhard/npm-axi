import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadsCommand } from "../src/commands/downloads.js";
import { searchCommand } from "../src/commands/search.js";
import { versionsCommand } from "../src/commands/versions.js";
import { viewCommand } from "../src/commands/view.js";
import { mockFetch } from "./helpers.js";

afterEach(() => vi.unstubAllGlobals());

const doc = { name: "p", "dist-tags": { latest: "1.0.0" }, versions: { "1.0.0": {} } };

describe("argument parsing", () => {
  it("treats everything after a bare -- as text", async () => {
    mockFetch({ "/-/v1/search": { json: { total: 0, objects: [] } }, "registry.npmjs.org/p": { json: doc } });
    expect(await searchCommand(["--limit", "5", "--", "--term", "--limit"])).toEqual({
      packages: '0 packages found for "--term --limit"',
    });
    expect((await viewCommand(["p", "--"])).package).toMatchObject({ version: "1.0.0" });
  });

  it.each([
    ["a flag named like an object property", () => viewCommand(["p", "--__proto__=x"]), "unknown flag --__proto__"],
    ["a bad flag followed by a good one", () => viewCommand(["p", "--full=false", "--full"]), "--full does not take a value"],
    ["an empty limit followed by a good one", () => versionsCommand(["p", "--limit=", "--limit=2"]), "--limit needs a value"],
    ["any flag on downloads", () => downloadsCommand(["p", "--constructor"]), "unknown flag --constructor"],
  ])("refuses %s", async (_, run, message) => {
    mockFetch({ "registry.npmjs.org/p": { json: doc }, "/downloads/": { json: { downloads: 1 } } });
    await expect(run()).rejects.toMatchObject({ code: "VALIDATION_ERROR", message });
  });
});
