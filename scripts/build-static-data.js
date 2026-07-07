import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { productArchive } from "../src/archive-data.js";
import { assertArchiveData } from "../src/archive-validation.js";

const currentFile = fileURLToPath(import.meta.url);
const repositoryRoot = path.resolve(path.dirname(currentFile), "..");
const outputFile = path.join(repositoryRoot, "public", "archive-data.js");

assertArchiveData(productArchive);

const bundle = `window.AUTHNEST_ARCHIVE = ${JSON.stringify(
  productArchive,
  null,
  2
)};\n`;

await writeFile(outputFile, bundle, "utf8");
