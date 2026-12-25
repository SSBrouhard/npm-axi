import { AxiError } from "axi-sdk-js";
import { isoDate } from "./format.js";

const REGISTRY = "https://registry.npmjs.org";
const DOWNLOADS = "https://api.npmjs.org/downloads";

export interface SearchObject {
  package: {
    name: string;
    version: string;
    description?: string;
  };
}

export interface SearchResult {
  total: number;
  objects: SearchObject[];
}

export interface Packument {
  name?: string;
  description?: string;
  license?: unknown;
  homepage?: string;
  repository?: unknown;
  readme?: string;
  "dist-tags"?: Record<string, string>;
  versions?: Record<string, PackageManifest>;
  time?: Record<string, string> & { unpublished?: { time?: string } };
}

export interface PackageManifest {
  description?: string;
  license?: unknown;
  homepage?: string;
  repository?: unknown;
  dependencies?: Record<string, string>;
  deprecated?: unknown;
}

function notFound(pkg: string, what: string): AxiError {
  return new AxiError(`${what} "${pkg}" not found in the npm registry`, "NOT_FOUND", [
    `Run \`npm-axi search "${pkg}"\` to find similar packages`,
  ]);
}

function encodePkg(pkg: string): string {
  return pkg.startsWith("@") ? `@${encodeURIComponent(pkg.slice(1))}` : encodeURIComponent(pkg);
}

async function getJson(url: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { accept: "application/json" } });
  } catch {
    throw new AxiError("could not reach the npm registry", "NETWORK", [
      "Check your network connection and try again",
    ]);
  }
  // Only callers know whether a missing resource is an error.
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new AxiError(`the npm registry returned HTTP ${response.status}`, "REGISTRY", [
      "Try again in a moment",
    ]);
  }
  try {
    return await response.json();
  } catch {
    throw new AxiError("the npm registry returned an unexpected response", "REGISTRY", [
      "Try again in a moment",
    ]);
  }
}

/** Search the registry. Returns total match count plus this page of results. */
export async function searchPackages(query: string, limit: number): Promise<SearchResult> {
  const url = `${REGISTRY}/-/v1/search?text=${encodeURIComponent(query)}&size=${limit}`;
  const data = (await getJson(url)) as { total?: number; objects?: SearchObject[] } | null;
  if (!data) throw new AxiError("the npm registry returned HTTP 404", "REGISTRY", ["Try again in a moment"]);
  return { total: data.total ?? 0, objects: data.objects ?? [] };
}

/** Fetch the full packument; a missing, unpublished or empty package is a NOT_FOUND AxiError. */
export async function fetchPackument(pkg: string): Promise<Packument> {
  const doc = (await getJson(`${REGISTRY}/${encodePkg(pkg)}`)) as Packument | null;
  if (!doc) throw notFound(pkg, "package");
  if (Object.keys(doc.versions ?? {}).length === 0) {
    const removed = doc.time?.unpublished;
    const when = isoDate(removed?.time);
    const state = removed ? `was unpublished${when ? ` on ${when}` : ""}` : "has no published versions";
    throw new AxiError(`package "${pkg}" ${state}`, "NOT_FOUND", [
      `Run \`npm-axi search "${pkg}"\` to find similar packages`,
    ]);
  }
  return doc;
}

/**
 * Fetch a download-count point (e.g. "last-week"). Returns null when the package
 * has no stats yet, so callers can decide whether absence is an error.
 */
export async function fetchDownloadsPoint(
  pkg: string,
  period: "last-week" | "last-month",
): Promise<number | null> {
  const data = (await getJson(`${DOWNLOADS}/point/${period}/${encodePkg(pkg)}`)) as {
    downloads?: number;
  } | null;
  return typeof data?.downloads === "number" ? data.downloads : null;
}
