import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getCountries } from "@countrystatecity/countries";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function normalizeDialCode(rawCode) {
  const primary = String(rawCode || "")
    .split(/[,/]|and/i)[0]
    .replace(/[^\d]/g, "");
  return primary ? `+${primary}` : "";
}

function normalizeCountryName(rawName) {
  return String(rawName || "")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export async function buildDialCodes(
  targetFiles = [path.join(rootDir, "data", "dial-codes.json")],
) {
  const countries = await getCountries();
  const seenIso2 = new Set();
  const entries = [];

  for (const country of countries) {
    const iso2 = String(country?.iso2 || "").trim().toUpperCase();
    const name = normalizeCountryName(country?.name);
    const dial = normalizeDialCode(country?.phonecode);
    if (!iso2 || !name || !dial || seenIso2.has(iso2)) continue;
    seenIso2.add(iso2);
    entries.push({ iso2, name, dial });
  }

  const collator = new Intl.Collator("en", { sensitivity: "base" });
  entries.sort(
    (a, b) => collator.compare(a.name, b.name) || a.iso2.localeCompare(b.iso2),
  );

  const payload = JSON.stringify(entries);
  await Promise.all(
    targetFiles.map(async (filePath) => {
      await mkdir(path.dirname(filePath), { recursive: true });
      await writeFile(filePath, payload, "utf8");
    }),
  );

  return {
    count: entries.length,
    bytes: Buffer.byteLength(payload, "utf8"),
  };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const outFiles = [path.join(rootDir, "data", "dial-codes.json")];
  if (existsSync(path.join(rootDir, "dist"))) {
    outFiles.push(path.join(rootDir, "dist", "data", "dial-codes.json"));
  }

  buildDialCodes(outFiles)
    .then((summary) => {
      console.log(
        `Built dial-codes.json (${summary.count} countries, ${summary.bytes} bytes).`,
      );
    })
    .catch((error) => {
      console.error("Dial-code dataset build failed:", error);
      process.exit(1);
    });
}
