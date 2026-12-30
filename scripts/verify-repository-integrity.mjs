import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const statePath = fileURLToPath(new URL("../.som-state", import.meta.url));
const expected = Buffer.from("JOSH\n", "utf8");

try {
  const actual = readFileSync(statePath);
  if (actual.length !== expected.length || !actual.equals(expected)) {
    throw new Error();
  }
} catch {
  process.stderr.write("Repository integrity validation failed.\n");
  process.exit(1);
}
