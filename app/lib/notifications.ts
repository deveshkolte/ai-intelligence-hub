import { Platform } from 'react-native';

const CHANNEL_ID = 'daily-brief';

export interface ReminderResult {
  ok: boolean;
  message: string;
}

/**
 * Schedule or cancel a local daily morning reminder (default 07:00 local time).
 * Wrapped defensively so Expo Go / emulators without notification support fail gracefully.
 */
export async function setDailyMorningReminder(
  enabled: boolean,
  hour = 7,
  minute = 0,
): Promise<ReminderResult> {
  try {
    const Notifications = await import('expo-notifications');
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: false,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });

    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!enabled) {
      return { ok: true, message: 'Morning reminder turned off.' };
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Daily AI Brief',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      status = requested.status;
    }
    if (status !== 'granted') {
      return {
        ok: false,
        message: 'Notification permission denied in Android settings.',
      };
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'AI Hub — Today is ready',
        body: "Your 7 curated AI updates and today's concept card are waiting.",
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        channelId: Platform.OS === 'android' ? CHANNEL_ID : undefined,
      },
    });

    const hh = String(hour).padStart(2, '0');
    const mm = String(minute).padStart(2, '0');
    return { ok: true, message: `Daily reminder set for ${hh}:${mm}.` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unavailable on this runtime';
    return {
      ok: false,
      message: `Local reminders require the standalone APK (${msg}).`,
    };
  }
}
