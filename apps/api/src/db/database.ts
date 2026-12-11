import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type SqlParam = string | number | null;

export interface AppDatabase {
  readonly dialect: 'sqlite' | 'postgres';
  all<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | undefined>;
  run(sql: string, params?: SqlParam[]): Promise<{ changes: number }>;
  execRaw(sql: string): Promise<void>;
  close(): Promise<void>;
}

function convertQuestionMarksToPgParams(sql: string): string {
  let index = 0;
  return sql.replace(/\?/g, () => {
    index += 1;
    return `$${index}`;
  });
}

class SqliteAppDatabase implements AppDatabase {
  public readonly dialect = 'sqlite' as const;
  private db: DatabaseSync;

  constructor(sqlitePath: string) {
    if (sqlitePath !== ':memory:') {
      const dir = path.dirname(sqlitePath);
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new DatabaseSync(sqlitePath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA journal_mode = WAL;');
  }

  async all<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    return stmt.all(...params) as unknown as T[];
  }

  async get<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T | undefined> {
    const stmt = this.db.prepare(sql);
    const row = stmt.get(...params);
    return (row as unknown as T) ?? undefined;
  }

  async run(sql: string, params: SqlParam[] = []): Promise<{ changes: number }> {
    const stmt = this.db.prepare(sql);
    const res = stmt.run(...params);
    return { changes: Number(res.changes ?? 0) };
  }

  async execRaw(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

class PostgresAppDatabase implements AppDatabase {
  public readonly dialect = 'postgres' as const;
  private pool: pg.Pool;

  constructor(connectionString: string) {
    this.pool = new pg.Pool({ connectionString });
  }

  async all<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const pgSql = convertQuestionMarksToPgParams(sql);
    const result = await this.pool.query(pgSql, params);
    return result.rows as T[];
  }

  async get<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T | undefined> {
    const rows = await this.all<T>(sql, params);
    return rows[0];
  }

  async run(sql: string, params: SqlParam[] = []): Promise<{ changes: number }> {
    const pgSql = convertQuestionMarksToPgParams(sql);
    const result = await this.pool.query(pgSql, params);
    return { changes: result.rowCount ?? 0 };
  }

  async execRaw(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export async function createDatabase(options?: {
  databaseUrl?: string;
  sqlitePath?: string;
}): Promise<AppDatabase> {
  const databaseUrl = options?.databaseUrl ?? process.env.DATABASE_URL;
  let db: AppDatabase;

  if (databaseUrl && /^postgres(ql)?:\/\//i.test(databaseUrl)) {
    db = new PostgresAppDatabase(databaseUrl);
  } else {
    const defaultSqlitePath = path.resolve(__dirname, '../../data/hanzigo.sqlite');
    const sqlitePath = options?.sqlitePath ?? process.env.SQLITE_PATH ?? defaultSqlitePath;
    db = new SqliteAppDatabase(sqlitePath);
  }

  const migrationFolder = db.dialect === 'postgres' ? 'postgres' : 'sqlite';
  const migrationPath = path.resolve(
    __dirname,
    `../../migrations/${migrationFolder}/001_initial_schema.sql`
  );
  const migrationSql = fs.readFileSync(migrationPath, 'utf8');
  await db.execRaw(migrationSql);

  return db;
}
