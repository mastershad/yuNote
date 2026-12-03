import { open } from '@op-engineering/op-sqlite';

// The subset of the db surface a migration body (or anything running inside
// a transaction callback) needs -- deliberately excludes `close`/`transaction`
// so a migration can't accidentally nest a transaction or close the handle
// it was handed.
export interface OpSqliteExecutor {
  execute(sql: string, params?: unknown[]): Promise<{ rows?: Record<string, unknown>[] }>;
}

export interface OpSqliteDb extends OpSqliteExecutor {
  // Wraps `fn` in a real BEGIN/COMMIT/ROLLBACK: op-sqlite's native binding and
  // its Node/Jest façade (node/dist/database.js, backed by better-sqlite3)
  // both implement this with the same contract -- if `fn` throws, everything
  // it did via `tx.execute` is rolled back and the throw propagates; if `fn`
  // resolves, the transaction commits automatically (no explicit tx.commit()
  // needed). See node_modules/@op-engineering/op-sqlite/lib/module/functions.js
  // and node_modules/@op-engineering/op-sqlite/node/dist/database.js.
  transaction(fn: (tx: OpSqliteExecutor) => Promise<void>): Promise<void>;
  close(): void;
}

export async function openDatabase(options: { name: string; location: string }): Promise<OpSqliteDb> {
  const db = open(options) as unknown as OpSqliteDb;
  // Off by default both in SQLite's own compile-time default and in the real
  // op-sqlite native build on-device; only the Node/Jest façade (better-sqlite3)
  // defaults it ON. Without this, notes.class_id -> classes(id) and
  // list_items.list_id -> lists(id) would be silently unenforced on a real
  // device while appearing enforced under every test.
  await db.execute('PRAGMA foreign_keys = ON');
  return db;
}

interface Migration {
  version: number;
  up: (db: OpSqliteExecutor) => Promise<void>;
}

// classes deliberately has no synced_at column -- this is the schema-level
// enforcement of "Classes are never transmitted to Key Fob/AI" (design spec
// §3): the sync code path this plan's later tasks build can only ever act
// on tables that have the column, so a class row structurally cannot enter
// it, rather than being filtered out of it.
const migrations: Migration[] = [
  {
    version: 1,
    up: async (db) => {
      await db.execute(`
        CREATE TABLE classes (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
      `);
      await db.execute(`
        CREATE TABLE notes (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          content TEXT NOT NULL,
          class_id TEXT REFERENCES classes(id),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          synced_at TEXT
        )
      `);
      await db.execute(`
        CREATE TABLE lists (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          synced_at TEXT
        )
      `);
      await db.execute(`
        CREATE TABLE list_items (
          id TEXT PRIMARY KEY,
          list_id TEXT NOT NULL REFERENCES lists(id),
          text TEXT NOT NULL,
          checked INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          synced_at TEXT
        )
      `);
    },
  },
  {
    version: 2,
    up: async (db) => {
      // rev: bumped on every local mutation, whether user-initiated or an
      // applied Structured Action (design spec §5.1/§5.3) -- used for
      // sync idempotency/ordering, not merge conflicts (yuNote's local
      // domain layer is the single writer, so there's nothing to merge).
      // classes deliberately excluded, same rule as synced_at above: a
      // class row structurally cannot participate in sync.
      await db.execute('ALTER TABLE notes ADD COLUMN rev INTEGER NOT NULL DEFAULT 1');
      await db.execute('ALTER TABLE lists ADD COLUMN rev INTEGER NOT NULL DEFAULT 1');
      await db.execute('ALTER TABLE list_items ADD COLUMN rev INTEGER NOT NULL DEFAULT 1');

      // Dirty-row tracking for the sync outbox (design spec §5.6). `deleted`
      // is a tombstone: once a note/list/list_item is deleted locally, the
      // row itself is gone, but the outbox still needs to tell Key Fob to
      // relay a DELETE to the cloud replica -- this table is the only place
      // that fact survives the deletion.
      await db.execute(`
        CREATE TABLE sync_outbox (
          entity_type TEXT NOT NULL,
          entity_id TEXT NOT NULL,
          deleted INTEGER NOT NULL DEFAULT 0,
          transfer_id TEXT,
          created_at TEXT NOT NULL,
          PRIMARY KEY (entity_type, entity_id)
        )
      `);
    },
  },
  {
    version: 3,
    up: async (db) => {
      // Additive columns preserve every v2 row. updated_at needs a constant
      // default for SQLite's ALTER TABLE, then is backfilled from created_at.
      await db.execute('ALTER TABLE classes ADD COLUMN rev INTEGER NOT NULL DEFAULT 1');
      await db.execute("ALTER TABLE classes ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''");
      await db.execute('UPDATE classes SET updated_at = created_at WHERE updated_at = ?',['']);
      await db.execute('ALTER TABLE classes ADD COLUMN position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0)');
      await db.execute('ALTER TABLE notes ADD COLUMN position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0)');
      await db.execute('ALTER TABLE lists ADD COLUMN class_id TEXT REFERENCES classes(id)');
      await db.execute('ALTER TABLE lists ADD COLUMN position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0)');
      await db.execute('ALTER TABLE list_items ADD COLUMN position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0)');

      await db.execute(`CREATE TABLE dataset_state (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
        replica_id TEXT NOT NULL,
        generation INTEGER NOT NULL CHECK (generation >= 1),
        revision INTEGER NOT NULL CHECK (revision >= 0)
      )`);
      await db.execute("INSERT INTO dataset_state (singleton,replica_id,generation,revision) VALUES (1,lower(hex(randomblob(16))),1,0)");

      await db.execute(`CREATE TABLE mutation_journal (
        dataset_revision INTEGER NOT NULL CHECK (dataset_revision >= 1),
        sequence INTEGER NOT NULL CHECK (sequence >= 0),
        operation_id TEXT NOT NULL,
        entity_type TEXT NOT NULL CHECK (entity_type IN ('class','note','list','listItem')),
        entity_id TEXT NOT NULL,
        mutation TEXT NOT NULL CHECK (mutation IN ('upsert','delete')),
        payload_json TEXT,
        created_at TEXT NOT NULL,
        PRIMARY KEY (dataset_revision,sequence),
        FOREIGN KEY (dataset_revision) REFERENCES applied_operations(dataset_revision)
      )`);
      await db.execute(`CREATE TABLE applied_operations (
        operation_id TEXT PRIMARY KEY,
        request_json TEXT NOT NULL,
        result_json TEXT NOT NULL,
        dataset_revision INTEGER NOT NULL UNIQUE CHECK (dataset_revision >= 1),
        created_at TEXT NOT NULL
      )`);
      await db.execute('CREATE INDEX mutation_journal_operation_idx ON mutation_journal(operation_id)');
    },
  },
  {
    version: 4,
    up: async (db) => {
      // Only installation metadata is stored in SQLite. The corresponding
      // private key is generated and retained by Android Keystore.
      await db.execute(`CREATE TABLE installation_identity (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
        status TEXT NOT NULL CHECK (status IN ('pending','enrolled')),
        installation_id TEXT NOT NULL UNIQUE,
        key_alias TEXT NOT NULL UNIQUE,
        key_version INTEGER NOT NULL CHECK (key_version >= 1),
        binding_id TEXT,
        replica_id TEXT NOT NULL,
        generation INTEGER NOT NULL CHECK (generation >= 1),
        applied_revision INTEGER NOT NULL DEFAULT 0 CHECK (applied_revision >= 0),
        created_at TEXT NOT NULL,
        enrolled_at TEXT,
        CHECK ((status = 'pending' AND binding_id IS NULL AND enrolled_at IS NULL) OR
               (status = 'enrolled' AND binding_id IS NOT NULL AND enrolled_at IS NOT NULL))
      )`);
    },
  },
  {
    version: 5,
    up: async (db) => {
      // Persist the origin selected by the authenticated Key Fob handoff so
      // background uploads after a process restart cannot depend on JS
      // memory or on Key Fob still being open.
      await db.execute('ALTER TABLE installation_identity ADD COLUMN cloud_base_url TEXT');
    },
  },
  {
    version: 6,
    up: async (db) => {
      await db.execute("ALTER TABLE lists ADD COLUMN purpose TEXT NOT NULL DEFAULT 'generic' CHECK (purpose IN ('generic','shopping'))");
      await db.execute("ALTER TABLE lists ADD COLUMN sharing_mode TEXT NOT NULL DEFAULT 'personal' CHECK (sharing_mode IN ('personal','shared','partner'))");
      await db.execute('ALTER TABLE lists ADD COLUMN shared_revision INTEGER CHECK (shared_revision >= 0)');
      await db.execute("ALTER TABLE lists ADD COLUMN collaboration_role TEXT CHECK (collaboration_role IN ('owner','admin','editor','viewer','partner'))");
      await db.execute('ALTER TABLE list_items ADD COLUMN completed_by_public_client_id TEXT');
      await db.execute('ALTER TABLE list_items ADD COLUMN completed_by_display_name TEXT');
      await db.execute('ALTER TABLE list_items ADD COLUMN completed_by_has_avatar INTEGER CHECK (completed_by_has_avatar IN (0,1))');
      await db.execute('ALTER TABLE list_items ADD COLUMN completed_by_avatar_version INTEGER CHECK (completed_by_avatar_version >= 0)');
      await db.execute(`CREATE TABLE collaboration_members (
        list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
        public_client_id TEXT NOT NULL,
        display_name TEXT,
        has_avatar INTEGER NOT NULL DEFAULT 0 CHECK (has_avatar IN (0,1)),
        avatar_version INTEGER NOT NULL DEFAULT 0 CHECK (avatar_version >= 0),
        avatar_mime_type TEXT,
        avatar_base64 TEXT,
        role TEXT NOT NULL CHECK (role IN ('owner','admin','editor','viewer','partner')),
        is_current_user INTEGER NOT NULL DEFAULT 0 CHECK (is_current_user IN (0,1)),
        PRIMARY KEY (list_id,public_client_id)
        ,CHECK ((avatar_mime_type IS NULL) = (avatar_base64 IS NULL))
      )`);
      await db.execute(`CREATE TABLE collaboration_inbox_state (
        singleton INTEGER PRIMARY KEY CHECK (singleton=1),
        acknowledged_sequence INTEGER NOT NULL DEFAULT 0 CHECK (acknowledged_sequence >= 0)
      )`);
      await db.execute('INSERT INTO collaboration_inbox_state (singleton,acknowledged_sequence) VALUES (1,0)');
      await db.execute(`CREATE TABLE collaboration_outbox (
        operation_id TEXT PRIMARY KEY,
        list_id TEXT NOT NULL,
        expected_revision INTEGER NOT NULL CHECK (expected_revision >= 0),
        operation_type TEXT NOT NULL CHECK (operation_type IN ('add_item','update_item','set_checked','delete_item')),
        payload_json TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent')),
        server_revision INTEGER,
        created_at TEXT NOT NULL
      )`);
      await db.execute(`CREATE TRIGGER lists_collaboration_insert_guard BEFORE INSERT ON lists BEGIN
        SELECT CASE WHEN NEW.sharing_mode='partner' AND NEW.purpose!='shopping' THEN RAISE(ABORT,'partner requires shopping purpose') END;
        SELECT CASE WHEN NEW.sharing_mode='personal' AND (NEW.shared_revision IS NOT NULL OR NEW.collaboration_role IS NOT NULL) THEN RAISE(ABORT,'personal list has collaboration metadata') END;
        SELECT CASE WHEN NEW.sharing_mode!='personal' AND (NEW.shared_revision IS NULL OR NEW.collaboration_role IS NULL) THEN RAISE(ABORT,'collaborative list metadata required') END;
      END`);
      await db.execute(`CREATE TRIGGER lists_collaboration_update_guard BEFORE UPDATE OF purpose,sharing_mode,shared_revision,collaboration_role ON lists BEGIN
        SELECT CASE WHEN NEW.sharing_mode='partner' AND NEW.purpose!='shopping' THEN RAISE(ABORT,'partner requires shopping purpose') END;
        SELECT CASE WHEN NEW.sharing_mode='personal' AND (NEW.shared_revision IS NOT NULL OR NEW.collaboration_role IS NOT NULL) THEN RAISE(ABORT,'personal list has collaboration metadata') END;
        SELECT CASE WHEN NEW.sharing_mode!='personal' AND (NEW.shared_revision IS NULL OR NEW.collaboration_role IS NULL) THEN RAISE(ABORT,'collaborative list metadata required') END;
      END`);
      await db.execute(`CREATE TRIGGER shared_item_completion_insert_guard BEFORE INSERT ON list_items BEGIN
        SELECT CASE WHEN NEW.checked=1 AND (SELECT sharing_mode FROM lists WHERE id=NEW.list_id)='shared' AND NEW.completed_by_public_client_id IS NULL THEN RAISE(ABORT,'shared completion actor required') END;
        SELECT CASE WHEN NEW.checked=0 AND NEW.completed_by_public_client_id IS NOT NULL THEN RAISE(ABORT,'active item cannot have completion actor') END;
      END`);
      await db.execute(`CREATE TRIGGER shared_item_completion_update_guard BEFORE UPDATE OF checked,completed_by_public_client_id ON list_items BEGIN
        SELECT CASE WHEN NEW.checked=1 AND (SELECT sharing_mode FROM lists WHERE id=NEW.list_id)='shared' AND NEW.completed_by_public_client_id IS NULL THEN RAISE(ABORT,'shared completion actor required') END;
        SELECT CASE WHEN NEW.checked=0 AND NEW.completed_by_public_client_id IS NOT NULL THEN RAISE(ABORT,'active item cannot have completion actor') END;
      END`);
    },
  },
  {
    version: 7,
    up: async (db) => {
      // Device-local app state (e.g. the cached remove-ads entitlement). Not
      // part of the mutation journal and never synced: the source of truth
      // for purchases is Google Play, this is only a cache for offline starts.
      await db.execute(`CREATE TABLE app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`);
    },
  },
];

export async function openMigratedDatabase(options: { name: string; location: string }): Promise<OpSqliteDb> {
  const db = await openDatabase(options);

  // Read via the pragma_user_version() table-valued function rather than the
  // bare `PRAGMA user_version` statement form: op-sqlite's Node/Jest façade
  // (node/dist/database.js) decides whether to populate `rows` by checking
  // `query.trim().toUpperCase().startsWith("SELECT")` -- a bare PRAGMA never
  // matches that check, so `rows` always comes back empty even though the
  // pragma itself executes correctly. The table-valued function form is
  // standard SQLite (available since 3.16) and works identically against the
  // real op-sqlite native binding, so this isn't a Node-only workaround.
  const versionResult = await db.execute('SELECT * FROM pragma_user_version()');
  const currentVersion = (versionResult.rows?.[0]?.user_version as number) ?? 0;

  for (const migration of migrations) {
    if (migration.version > currentVersion) {
      // Migration DDL and the PRAGMA user_version write both participate in
      // this transaction, so a throw anywhere in `migration.up` rolls back
      // every statement it issued *and* leaves user_version untouched --
      // the file is left exactly as it was before this attempt, safe to
      // retry on next launch. Without this, a process death between the
      // tables being created and the version bump would leave tables
      // present but user_version stale, and every later open would re-run
      // `CREATE TABLE ...` and fail forever with "table already exists".
      await db.transaction(async (tx) => {
        await migration.up(tx);
        await tx.execute(`PRAGMA user_version = ${migration.version}`);
      });
    }
  }

  return db;
}
