import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { lightColors } from '../theme/tokens';
import type { Plan, PlanStop } from '../types/api';

export const REMINDER_LEAD_OPTIONS = [10, 30, 60] as const;
export type ReminderLeadMinutes = (typeof REMINDER_LEAD_OPTIONS)[number];

type ReminderChannelCopy = {
  description: string;
  name: string;
};

export type ReminderContentFactory = (input: {
  arrivalDate: Date;
  leadMinutes: ReminderLeadMinutes;
  plan: Plan;
  stop: PlanStop;
}) => {
  body: string;
  title: string;
};

type ReminderPreference = {
  leadMinutes: ReminderLeadMinutes;
};

export type ReminderScheduleResult = {
  scheduledCount: number;
  skippedCount: number;
};

export type TripReminderErrorCode = 'notifications-denied' | 'notifications-unsupported';

export class TripReminderError extends Error {
  constructor(public readonly code: TripReminderErrorCode) {
    super(code);
    this.name = 'TripReminderError';
  }
}

const CHANNEL_ID = 'trip-reminders';
const DATA_KIND = 'PLAN_STOP_REMINDER';
const PREFERENCE_KEY_PREFIX = 'starlyvia.plan-reminder.v1';

function preferenceKey(planId: string): string {
  return `${PREFERENCE_KEY_PREFIX}.${planId}`;
}

function isLeadMinutes(value: unknown): value is ReminderLeadMinutes {
  return typeof value === 'number'
    && REMINDER_LEAD_OPTIONS.some((option) => option === value);
}

function parseDateParts(value: string): { day: number; monthIndex: number; year: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, monthIndex, day);
  return date.getFullYear() === year && date.getMonth() === monthIndex && date.getDate() === day
    ? { day, monthIndex, year }
    : null;
}

function parseTimeMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(value);
  if (!match) return null;

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59
    ? hour * 60 + minute
    : null;
}

function reminderMoments(plan: Plan, leadMinutes: ReminderLeadMinutes) {
  const start = parseDateParts(plan.planStartDate);
  const end = parseDateParts(plan.planEndDate);
  if (!start || !end) return [];

  const endOfPlan = new Date(end.year, end.monthIndex, end.day, 23, 59, 59, 999);
  const orderedStops = [...plan.stops].sort(
    (left, right) => (left.orderIndex ?? 0) - (right.orderIndex ?? 0),
  );
  const dayCursor = new Date(start.year, start.monthIndex, start.day);
  let previousArrivalMinutes: number | null = null;

  return orderedStops.flatMap((stop) => {
    const arrivalMinutes = parseTimeMinutes(stop.arrivalTime);
    if (arrivalMinutes === null) return [];

    if (previousArrivalMinutes !== null && arrivalMinutes < previousArrivalMinutes) {
      dayCursor.setDate(dayCursor.getDate() + 1);
    }
    previousArrivalMinutes = arrivalMinutes;

    const arrivalDate = new Date(dayCursor);
    arrivalDate.setHours(Math.floor(arrivalMinutes / 60), arrivalMinutes % 60, 0, 0);
    if (arrivalDate > endOfPlan) return [];

    return [{
      arrivalDate,
      reminderDate: new Date(arrivalDate.getTime() - leadMinutes * 60_000),
      stop,
    }];
  });
}

function notificationsAllowed(settings: Notifications.NotificationPermissionsStatus): boolean {
  if (settings.granted) return true;
  const iosStatus = settings.ios?.status;
  return iosStatus === Notifications.IosAuthorizationStatus.AUTHORIZED
    || iosStatus === Notifications.IosAuthorizationStatus.PROVISIONAL
    || iosStatus === Notifications.IosAuthorizationStatus.EPHEMERAL;
}

async function prepareChannel(copy: ReminderChannelCopy): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    description: copy.description,
    enableLights: true,
    enableVibrate: true,
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: lightColors.primary,
    name: copy.name,
    sound: 'default',
    vibrationPattern: [0, 250, 180, 250],
  });
}

async function ensurePermission(copy: ReminderChannelCopy, requestIfNeeded: boolean): Promise<void> {
  if (Platform.OS === 'web') throw new TripReminderError('notifications-unsupported');
  await prepareChannel(copy);

  let settings = await Notifications.getPermissionsAsync();
  if (!notificationsAllowed(settings) && requestIfNeeded && settings.canAskAgain) {
    settings = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: false, allowSound: true },
    });
  }

  if (!notificationsAllowed(settings)) {
    throw new TripReminderError('notifications-denied');
  }
}

async function scheduledForPlan(planId: string) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  return scheduled.filter((request) => (
    request.content.data?.kind === DATA_KIND
      && request.content.data.planId === planId
  ));
}

async function cancelScheduledForPlan(planId: string): Promise<void> {
  const scheduled = await scheduledForPlan(planId);
  await Promise.all(
    scheduled.map((request) => Notifications.cancelScheduledNotificationAsync(request.identifier)),
  );
}

async function readPreference(planId: string): Promise<ReminderPreference | null> {
  try {
    const value = await SecureStore.getItemAsync(preferenceKey(planId));
    if (!value) return null;
    const parsed: unknown = JSON.parse(value);
    if (
      typeof parsed === 'object'
      && parsed !== null
      && 'leadMinutes' in parsed
      && isLeadMinutes(parsed.leadMinutes)
    ) {
      return { leadMinutes: parsed.leadMinutes };
    }
  } catch {
    return null;
  }
  return null;
}

async function writePreference(planId: string, leadMinutes: ReminderLeadMinutes): Promise<void> {
  await SecureStore.setItemAsync(
    preferenceKey(planId),
    JSON.stringify({ leadMinutes } satisfies ReminderPreference),
  );
}

async function schedule(
  plan: Plan,
  leadMinutes: ReminderLeadMinutes,
  createContent: ReminderContentFactory,
): Promise<ReminderScheduleResult> {
  await cancelScheduledForPlan(plan.id);
  const moments = reminderMoments(plan, leadMinutes);
  const futureMoments = moments.filter(({ reminderDate }) => reminderDate.getTime() > Date.now() + 1_000);
  const scheduledIds: string[] = [];

  try {
    for (const { arrivalDate, reminderDate, stop } of futureMoments) {
      const content = createContent({ arrivalDate, leadMinutes, plan, stop });
      scheduledIds.push(await Notifications.scheduleNotificationAsync({
        content: {
          body: content.body,
          color: lightColors.primary,
          data: {
            kind: DATA_KIND,
            planId: plan.id,
            stopId: stop.id,
          },
          interruptionLevel: 'active',
          priority: Notifications.AndroidNotificationPriority.HIGH,
          sound: 'default',
          subtitle: plan.planName,
          title: content.title,
        },
        trigger: {
          channelId: CHANNEL_ID,
          date: reminderDate,
          type: Notifications.SchedulableTriggerInputTypes.DATE,
        },
      }));
    }
  } catch (error) {
    await Promise.all(
      scheduledIds.map((identifier) => Notifications.cancelScheduledNotificationAsync(identifier)),
    );
    throw error;
  }

  return {
    scheduledCount: scheduledIds.length,
    skippedCount: moments.length - futureMoments.length,
  };
}

export const tripReminderService = {
  isSupported: Platform.OS === 'android' || Platform.OS === 'ios',

  async getPreference(planId: string): Promise<ReminderPreference | null> {
    if (!this.isSupported) return null;
    return readPreference(planId);
  },

  async getScheduledCount(planId: string): Promise<number> {
    if (!this.isSupported) return 0;
    return (await scheduledForPlan(planId)).length;
  },

  async enable(
    plan: Plan,
    leadMinutes: ReminderLeadMinutes,
    createContent: ReminderContentFactory,
    channelCopy: ReminderChannelCopy,
  ): Promise<ReminderScheduleResult> {
    await ensurePermission(channelCopy, true);
    const result = await schedule(plan, leadMinutes, createContent);
    if (result.scheduledCount > 0) {
      try {
        await writePreference(plan.id, leadMinutes);
      } catch (error) {
        await cancelScheduledForPlan(plan.id);
        throw error;
      }
    } else {
      await SecureStore.deleteItemAsync(preferenceKey(plan.id));
    }
    return result;
  },

  async sync(
    plan: Plan,
    createContent: ReminderContentFactory,
    channelCopy: ReminderChannelCopy,
  ): Promise<{ leadMinutes: ReminderLeadMinutes; result: ReminderScheduleResult } | null> {
    const preference = await readPreference(plan.id);
    if (!preference) return null;

    await ensurePermission(channelCopy, false);
    const result = await schedule(plan, preference.leadMinutes, createContent);
    if (result.scheduledCount === 0) {
      await SecureStore.deleteItemAsync(preferenceKey(plan.id));
      return null;
    }
    return { leadMinutes: preference.leadMinutes, result };
  },

  async disable(planId: string): Promise<void> {
    if (this.isSupported) await cancelScheduledForPlan(planId);
    await SecureStore.deleteItemAsync(preferenceKey(planId));
  },
};
