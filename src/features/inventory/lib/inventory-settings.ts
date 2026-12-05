import { db } from '@/shared/db';
import type { SessionUser } from '@/shared/auth';

export const INVENTORY_CONSULTANT_SETTING_KEY = 'inventory_consultant_enabled';

/**
 * Reads whether consultants are permitted to access and conduct inventory.
 * Defaults to false until explicitly enabled by an administrator.
 */
export async function isInventoryEnabledForConsultants(): Promise<boolean> {
  try {
    const setting = await db.systemSetting.findUnique({
      where: { key: INVENTORY_CONSULTANT_SETTING_KEY },
    });
    return setting?.value === 'true';
  } catch (err) {
    console.error('[Inventory Settings] Ошибка чтения из БД:', err);
    return false;
  }
}

/**
 * Persists the consultant inventory permission toggle in PostgreSQL.
 */
export async function setInventoryEnabledForConsultants(enabled: boolean): Promise<boolean> {
  const value = enabled ? 'true' : 'false';
  await db.systemSetting.upsert({
    where: { key: INVENTORY_CONSULTANT_SETTING_KEY },
    update: { value },
    create: {
      key: INVENTORY_CONSULTANT_SETTING_KEY,
      value,
    },
  });
  return enabled;
}

/**
 * Checks whether the given user session is allowed to access inventory routes.
 */
export async function canUserAccessInventory(session: SessionUser | null): Promise<boolean> {
  if (!session) return false;
  if (session.role === 'ADMIN') return true;
  return await isInventoryEnabledForConsultants();
}
