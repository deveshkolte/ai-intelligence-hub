import * as Updates from 'expo-updates';

export interface UpdateCheckResult {
  status: 'updated' | 'up_to_date' | 'unavailable';
  message: string;
}

export function isOtaSupported(): boolean {
  return !__DEV__ && Updates.isEnabled;
}

export async function checkAndFetchOtaUpdate(): Promise<UpdateCheckResult> {
  if (!isOtaSupported()) {
    return {
      status: 'unavailable',
      message: 'Over-the-air updates only run inside the installed APK (not Expo Go/dev).',
    };
  }
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) {
      return {
        status: 'up_to_date',
        message: 'You are on the latest app version.',
      };
    }
    const fetched = await Updates.fetchUpdateAsync();
    if (fetched.isNew) {
      return {
        status: 'updated',
        message: 'Update downloaded. Restart to apply changes.',
      };
    }
    return {
      status: 'up_to_date',
      message: 'You are on the latest app version.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Update check failed';
    return {
      status: 'unavailable',
      message: msg,
    };
  }
}

export async function reloadForOtaUpdate(): Promise<void> {
  if (!isOtaSupported()) return;
  await Updates.reloadAsync();
}
