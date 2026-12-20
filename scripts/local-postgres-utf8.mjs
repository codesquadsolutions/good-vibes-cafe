import { execFileSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

// One-off: convert the local good_vibes_cafe database (created as WIN1252 on
// Windows) to UTF8, keeping its data. Run while `npm run db:local` is running.
// The old copy is kept as good_vibes_cafe_win1252.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = 'postgresql://goodvibes:goodvibes_dev@localhost:5433';
const dbName = 'good_vibes_cafe';
const tmpName = `${dbName}_utf8`;
const oldName = `${dbName}_win1252`;

const connect = async (db) => {
  const client = new pg.Client({ connectionString: `${base}/${db}`, client_encoding: 'UTF8' });
  await client.connect();
  return client;
};

const admin = await connect('postgres');
const id = (name) => admin.escapeIdentifier(name);

const { rows: dbs } = await admin.query(
  'SELECT datname, pg_encoding_to_char(encoding) AS enc FROM pg_database',
);
const current = dbs.find((d) => d.datname === dbName);
if (!current) throw new Error(`database ${dbName} not found`);
if (current.enc === 'UTF8') {
  console.log(`${dbName} is already UTF8, nothing to do`);
  await admin.end();
  process.exit(0);
}
if (dbs.some((d) => d.datname === oldName)) {
  throw new Error(`${oldName} already exists; drop or rename it first`);
}

await admin.query(`DROP DATABASE IF EXISTS ${id(tmpName)}`);
await admin.query(`CREATE DATABASE ${id(tmpName)} ENCODING 'UTF8' TEMPLATE template0`);
console.log(`created ${tmpName}`);

execFileSync(
  process.execPath,
  [
    path.join(root, 'node_modules/prisma/build/index.js'),
    'db', 'push', '--skip-generate',
    `--schema=${path.join(root, 'apps/api/prisma/schema.prisma')}`,
  ],
  { stdio: 'inherit', env: { ...process.env, DATABASE_URL: `${base}/${tmpName}?schema=public` } },
);

const src = await connect(dbName);
const dst = await connect(tmpName);
// Skip FK checks while copying so table order doesn't matter.
await dst.query('SET session_replication_role = replica');

const columnsOf = async (client) => {
  const { rows } = await client.query(
    `SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`,
  );
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.table_name)) map.set(r.table_name, []);
    map.get(r.table_name).push(r.column_name);
  }
  return map;
};

const srcCols = await columnsOf(src);
const dstCols = await columnsOf(dst);
const { rows: jsonCols } = await dst.query(
  `SELECT table_name, column_name FROM information_schema.columns
   WHERE table_schema = 'public' AND data_type IN ('json', 'jsonb')`,
);
const isJson = new Set(jsonCols.map((r) => `${r.table_name}.${r.column_name}`));

for (const [table, cols] of dstCols) {
  const from = srcCols.get(table);
  if (!from) continue;
  const shared = cols.filter((c) => from.includes(c));
  const list = shared.map((c) => dst.escapeIdentifier(c)).join(', ');
  const { rows } = await src.query(`SELECT ${list} FROM ${src.escapeIdentifier(table)}`);
  for (let i = 0; i < rows.length; i += 200) {
    const batch = rows.slice(i, i + 200);
    const values = [];
    const tuples = batch.map((row) => {
      const ph = shared.map((c) => {
        const v = row[c];
        values.push(v !== null && isJson.has(`${table}.${c}`) ? JSON.stringify(v) : v);
        return `$${values.length}`;
      });
      return `(${ph.join(', ')})`;
    });
    await dst.query(`INSERT INTO ${dst.escapeIdentifier(table)} (${list}) VALUES ${tuples.join(', ')}`, values);
  }
  console.log(`copied ${rows.length} rows into ${table}`);
}

// Reset serial / identity sequences to the copied data.
const { rows: seqs } = await dst.query(
  `SELECT table_name, column_name, pg_get_serial_sequence(quote_ident(table_name), column_name) AS seq
   FROM information_schema.columns
   WHERE table_schema = 'public' AND pg_get_serial_sequence(quote_ident(table_name), column_name) IS NOT NULL`,
);
for (const s of seqs) {
  await dst.query(
    `SELECT setval($1, COALESCE((SELECT MAX(${dst.escapeIdentifier(s.column_name)}) FROM ${dst.escapeIdentifier(s.table_name)}), 0) + 1, false)`,
    [s.seq],
  );
}

await src.end();
await dst.end();

// The running API holds connections; Prisma reconnects after the swap.
for (const name of [dbName, tmpName]) {
  await admin.query(
    'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
    [name],
  );
}
await admin.query(`ALTER DATABASE ${id(dbName)} RENAME TO ${id(oldName)}`);
await admin.query(`ALTER DATABASE ${id(tmpName)} RENAME TO ${id(dbName)}`);
await admin.end();

console.log(`${dbName} is now UTF8; the old copy is ${oldName}`);
