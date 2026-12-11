import { createDatabase } from './db/database.js';
import { seedFoundationMetadata } from './db/seedFoundation.js';
import { seedHsk1 } from './db/seedCurriculum.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT ?? 4000);

async function bootstrap() {
  const db = await createDatabase();
  await seedFoundationMetadata(db);
  await seedHsk1(db);

  const app = createApp(db);
  app.listen(PORT, () => {
    console.log(`HanziGo API running on http://localhost:${PORT} [db=${db.dialect}]`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start HanziGo API:', err);
  process.exit(1);
});
