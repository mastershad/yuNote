import type { OpSqliteExecutor } from '../db/connection';

const ADS_REMOVED_KEY = 'ads_removed';

/** Cached "remove ads" entitlement; false until a purchase was ever recorded. */
export async function getAdsRemoved(db: OpSqliteExecutor): Promise<boolean> {
  const { rows } = await db.execute('SELECT value FROM app_settings WHERE key = ?', [ADS_REMOVED_KEY]);
  return rows?.[0]?.value === '1';
}

export async function setAdsRemoved(db: OpSqliteExecutor, value: boolean, checkedAt: string): Promise<void> {
  await db.execute(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [ADS_REMOVED_KEY, value ? '1' : '0', checkedAt],
  );
}
