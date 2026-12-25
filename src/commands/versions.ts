import { checkFlags, packageArg, parseFlags, parseLimit } from "../args.js";
import { isoDate } from "../format.js";
import { fetchPackument } from "../registry.js";

const DEFAULT_LIMIT = 15;
const MAX_LIMIT = 100;

export async function versionsCommand(args: string[]): Promise<Record<string, unknown>> {
  const parsed = parseFlags(args);
  checkFlags(parsed, ["limit"]);
  const { positionals, flags } = parsed;
  const pkg = packageArg(positionals, "versions", "npm-axi versions <pkg> [--limit 15]");

  const limit = parseLimit(flags.limit, DEFAULT_LIMIT, MAX_LIMIT);
  const doc = await fetchPackument(pkg);
  const time = doc.time ?? {};
  const latest = doc["dist-tags"]?.latest;

  const sorted = Object.keys(doc.versions ?? {})
    .filter((version) => time[version])
    .sort((a, b) => new Date(time[b]).getTime() - new Date(time[a]).getTime());

  const versions = sorted.slice(0, limit).map((version) => ({
    version,
    published: isoDate(time[version]),
  }));

  const out: Record<string, unknown> = {};
  if (latest) out.latest = latest;
  out.count = `${versions.length} of ${sorted.length} total`;
  out.versions = versions;
  return out;
}
