// Runs a single-row D1 query and prints/saves it as JSON. Usage: node e2e/snap.mjs <sqlfile> [outfile]
import { readFileSync, writeFileSync } from "node:fs";
import { d1 } from "./lib.mjs";
const [row] = d1(readFileSync(process.argv[2], "utf8").replace(/\s+/g, " "));
if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(row, null, 2));
console.log(JSON.stringify(row));
