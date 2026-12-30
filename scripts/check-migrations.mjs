import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const directory = "supabase/migrations";
const files = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();

if (files.length === 0) {
  throw new Error("Nenhuma migration SQL foi encontrada.");
}

const versions = new Set();
for (const file of files) {
  const match = file.match(/^(\d{14})_[a-z0-9_]+\.sql$/);
  if (!match) throw new Error(`Nome de migration inválido: ${file}`);
  if (versions.has(match[1])) throw new Error(`Versão de migration duplicada: ${match[1]}`);
  versions.add(match[1]);

  const sql = await readFile(join(directory, file), "utf8");
  if (/\bas\s+\$(?!\$|[A-Za-z_][A-Za-z0-9_]*\$)/i.test(sql)) {
    throw new Error(`Delimitador dollar-quote incompleto em ${file}. Use $$...$$.`);
  }
  const dollarQuotes = sql.match(/\$\$/g) ?? [];
  const taggedDollarQuotes = [...sql.matchAll(/(\$[A-Za-z_][A-Za-z0-9_]*\$)/g)].map(([delimiter]) => delimiter);
  const taggedCounts = new Map();
  for (const delimiter of taggedDollarQuotes) taggedCounts.set(delimiter, (taggedCounts.get(delimiter) ?? 0) + 1);
  if ([...taggedCounts.values()].some((count) => count % 2 !== 0)) {
    throw new Error(`Quantidade ímpar de delimitadores SQL nomeados em ${file}.`);
  }
  if (dollarQuotes.length % 2 !== 0) {
    throw new Error(`Quantidade ímpar de delimitadores $$ em ${file}.`);
  }
}

console.log(`Migrations verificadas: ${files.length}. Nomes e delimitadores básicos estão consistentes.`);
