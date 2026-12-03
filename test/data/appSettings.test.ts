import { openMigratedDatabase, type OpSqliteDb } from '../../src/db/connection';
import { getAdsRemoved, setAdsRemoved } from '../../src/data/appSettings';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

describe('app settings repository', () => {
  let dir: string;
  let db: OpSqliteDb;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'yunote-settings-'));
    db = await openMigratedDatabase({ name: 'test.sqlite', location: dir });
  });

  afterEach(() => {
    try {
      db?.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns false before anything is stored', async () => {
    expect(await getAdsRemoved(db)).toBe(false);
  });

  it('round-trips true and false', async () => {
    await setAdsRemoved(db, true, '2026-12-03T10:00:00.000Z');
    expect(await getAdsRemoved(db)).toBe(true);
    await setAdsRemoved(db, false, '2026-12-03T11:00:00.000Z');
    expect(await getAdsRemoved(db)).toBe(false);
  });

  it('stores the check time', async () => {
    await setAdsRemoved(db, true, '2026-12-03T10:00:00.000Z');
    const { rows } = await db.execute("SELECT updated_at FROM app_settings WHERE key = 'ads_removed'");
    expect(rows?.[0]?.updated_at).toBe('2026-12-03T10:00:00.000Z');
  });
});
