import fs from 'fs';
import os from 'os';
import path from 'path';
import EmbeddedPostgres from 'embedded-postgres';

// Local PostgreSQL without Docker. Matches DATABASE_URL in .env:
// postgresql://goodvibes:goodvibes_dev@localhost:5433/good_vibes_cafe
const databaseDir = path.join(os.homedir(), '.good-vibes-pg');
const port = 5433;
const dbName = 'good_vibes_cafe';

const pg = new EmbeddedPostgres({
  databaseDir,
  user: 'goodvibes',
  password: 'goodvibes_dev',
  port,
  persistent: true,
  // Windows defaults to WIN1252, which can't store emoji or ₹ in order lines.
  initdbFlags: ['--encoding=UTF8'],
});

const versionFile = path.join(databaseDir, 'PG_VERSION');
if (fs.existsSync(versionFile)) {
  console.log('using existing database cluster');
} else {
  await pg.initialise();
}
await pg.start();

const client = pg.getPgClient();
await client.connect();
try {
  const { rows } = await client.query(
    'SELECT pg_encoding_to_char(encoding) AS enc FROM pg_database WHERE datname = $1',
    [dbName],
  );
  if (!rows.length) {
    await client.query(`CREATE DATABASE ${client.escapeIdentifier(dbName)} ENCODING 'UTF8' TEMPLATE template0`);
    console.log(`created database ${dbName}`);
  } else if (rows[0].enc !== 'UTF8') {
    console.warn(
      `database ${dbName} is ${rows[0].enc}, so orders with emoji will fail. ` +
        'Run "npm run db:local:utf8" while this is running to convert it.',
    );
  } else {
    console.log(`database ${dbName} already exists`);
  }
} finally {
  await client.end();
}

console.log(`local postgres listening on localhost:${port}`);
await new Promise(() => {});
