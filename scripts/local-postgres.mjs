import fs from 'fs';
import os from 'os';
import path from 'path';
import EmbeddedPostgres from 'embedded-postgres';

// Local PostgreSQL without Docker. Matches DATABASE_URL in .env:
// postgresql://goodvibes:goodvibes_dev@localhost:5433/good_vibes_cafe
const databaseDir = path.join(os.homedir(), '.good-vibes-pg');
const port = 5433;

const pg = new EmbeddedPostgres({
  databaseDir,
  user: 'goodvibes',
  password: 'goodvibes_dev',
  port,
  persistent: true,
});

const versionFile = path.join(databaseDir, 'PG_VERSION');
if (fs.existsSync(versionFile)) {
  console.log('using existing database cluster');
} else {
  await pg.initialise();
}
await pg.start();

try {
  await pg.createDatabase('good_vibes_cafe');
  console.log('created database good_vibes_cafe');
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  if (!/already exists/i.test(message)) throw err;
  console.log('database good_vibes_cafe already exists');
}

console.log(`local postgres listening on localhost:${port}`);
await new Promise(() => {});
