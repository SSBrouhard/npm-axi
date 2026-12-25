import { AxiError } from "axi-sdk-js";

export interface ParsedArgs {
  positionals: string[];
  flags: Record<string, string | boolean>;
}

/**
 * Minimal flag parser for AXI commands.
 * Supports `--key value`, `--key=value`, and boolean `--flag`.
 * Names in `booleans` are always treated as boolean even when followed by a non-flag token.
 * Everything else is a positional.
 */
export function parseFlags(args: string[], booleans: string[] = []): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (!token.startsWith("--")) {
      positionals.push(token);
      continue;
    }

    const body = token.slice(2);
    const eq = body.indexOf("=");
    if (eq !== -1) {
      flags[body.slice(0, eq)] = body.slice(eq + 1);
      continue;
    }

    const next = args[i + 1];
    if (next !== undefined && !next.startsWith("--") && !booleans.includes(body)) {
      flags[body] = next;
      i++;
    } else {
      flags[body] = true;
    }
  }

  return { positionals, flags };
}

/** Refuse flags a command does not have, so what the caller asked for is never dropped silently. */
export function checkFlags(
  flags: ParsedArgs["flags"],
  valueFlags: string[] = [],
  booleans: string[] = [],
): void {
  for (const [name, value] of Object.entries(flags)) {
    let problem: string | undefined;
    if (booleans.includes(name)) {
      if (value !== true) problem = `--${name} does not take a value`;
    } else if (!valueFlags.includes(name)) {
      problem = `unknown flag --${name}`;
    } else if (value === true || value === "") {
      problem = `--${name} needs a value`;
    }
    if (problem) {
      const known = [...valueFlags.map((flag) => `--${flag} <value>`), ...booleans.map((flag) => `--${flag}`)];
      throw new AxiError(problem, "VALIDATION_ERROR", [
        known.length ? `Flags for this command: ${known.join(", ")}` : "This command takes no flags",
      ]);
    }
  }
}

/** The one package name a command works on. `usage` is shown when it is missing. */
export function packageArg(positionals: string[], command: string, usage: string): string {
  const pkg = positionals[0];
  if (!pkg) throw new AxiError("a package name is required", "VALIDATION_ERROR", [usage]);
  if (positionals.length > 1) {
    throw new AxiError(`${command} accepts exactly one package`, "VALIDATION_ERROR", [usage]);
  }
  if (/^\.*$/.test(pkg)) {
    throw new AxiError(`"${pkg}" is not a package name`, "VALIDATION_ERROR", [usage]);
  }
  const at = pkg.indexOf("@", 1);
  if (at !== -1) {
    const name = pkg.slice(0, at);
    throw new AxiError(`give the package name without a version: ${name}`, "VALIDATION_ERROR", [
      `Run \`npm-axi ${command} ${name}\``,
      `Run \`npm-axi versions ${name}\` to list its versions`,
    ]);
  }
  return pkg;
}

/** Parse a `--limit` flag into a clamped positive integer. */
export function parseLimit(
  value: string | boolean | undefined,
  fallback: number,
  max: number,
): number {
  if (typeof value !== "string") return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}
