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
