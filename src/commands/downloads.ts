import { AxiError } from "axi-sdk-js";
import { checkFlags, packageArg, parseFlags } from "../args.js";
import { fetchDownloadsPoint } from "../registry.js";

export async function downloadsCommand(args: string[]): Promise<Record<string, unknown>> {
  const parsed = parseFlags(args);
  checkFlags(parsed);
  const { positionals } = parsed;
  const pkg = packageArg(positionals, "downloads", "npm-axi downloads <pkg>");

  const [lastWeek, lastMonth] = await Promise.all([
    fetchDownloadsPoint(pkg, "last-week"),
    fetchDownloadsPoint(pkg, "last-month"),
  ]);

  if (lastWeek == null && lastMonth == null) {
    throw new AxiError(`no download stats found for "${pkg}"`, "NOT_FOUND", [
      `Run \`npm-axi search "${pkg}"\` to find the package`,
    ]);
  }

  return {
    downloads: {
      package: pkg,
      lastWeek: lastWeek ?? "unavailable",
      lastMonth: lastMonth ?? "unavailable",
    },
  };
}
