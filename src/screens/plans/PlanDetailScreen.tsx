import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '../../components/AppButton';
import { Chip } from '../../components/Chip';
import { PlanReminderCard } from '../../components/PlanReminderCard';
import { PlayfulHero } from '../../components/PlayfulHero';
import { Screen } from '../../components/Screen';
import { SectionHeader } from '../../components/SectionHeader';
import { StateView } from '../../components/StateView';
import { useLanguage } from '../../context/LanguageContext';
import { useAppTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import type { MessageKey } from '../../i18n/messages';
import { ApiError, getErrorMessage } from '../../services/apiClient';
import { DeviceLocationError, deviceLocationService } from '../../services/deviceLocationService';
import { deviceNavigationService } from '../../services/deviceNavigationService';
import { planService } from '../../services/planService';
import {
  TripReminderError,
  tripReminderService,
  type ReminderContentFactory,
  type ReminderLeadMinutes,
} from '../../services/tripReminderService';
import { radius, shadows, spacing, typography, type ThemeColors } from '../../theme/tokens';
import { useThemedStyles } from '../../theme/useThemedStyles';
import type { Plan, PlanRoute, PlanStop, RouteCoordinate, RouteStep, TravelMode } from '../../types/api';
import type { RootScreenProps } from '../../types/navigation';
import { formatClockTime, formatDateRange, formatDistance, formatDuration, formatTime } from '../../utils/format';
import { RouteMap } from './RouteMap';

const modeIcons: Record<TravelMode, keyof typeof Ionicons.glyphMap> = {
  DRIVE: 'car-outline',
  WALK: 'walk-outline',
  BICYCLE: 'bicycle-outline',
};

function instructionIcon(step: RouteStep): keyof typeof Ionicons.glyphMap {
  if ([0, 2, 4, 12].includes(step.instructionType)) return 'arrow-back';
  if ([1, 3, 5, 13].includes(step.instructionType)) return 'arrow-forward';
  if ([7, 8].includes(step.instructionType)) return 'sync-outline';
  if (step.instructionType === 9) return 'return-up-back';
  if (step.instructionType === 10) return 'flag';
  if (step.instructionType === 11) return 'navigate';
  return 'arrow-up';
}

type RouteIssue = {
  icon: keyof typeof Ionicons.glyphMap;
  message: string;
  settingsRequired?: boolean;
  title: string;
};

function hasRouteCoordinate(stop: PlanStop): stop is PlanStop & RouteCoordinate {
  return typeof stop.latitude === 'number'
    && typeof stop.longitude === 'number'
    && Number.isFinite(stop.latitude)
    && Number.isFinite(stop.longitude);
}

function getRouteIssue(error: unknown, t: (key: MessageKey) => string): RouteIssue {
  if (error instanceof DeviceLocationError) {
    if (error.code === 'location-denied') {
      return {
        icon: 'location-outline',
        message: t('plan.locationDeniedMessage'),
        settingsRequired: true,
        title: t('plan.locationDeniedTitle'),
      };
    }
    return {
      icon: 'navigate-circle-outline',
      message: t('plan.locationUnavailableMessage'),
      title: t('plan.locationUnavailableTitle'),
    };
  }

  if (error instanceof ApiError) {
    if (error.status === 422) {
      return {
        icon: 'trail-sign-outline',
        message: t('plan.routeUnmatchedMessage'),
        title: t('plan.routeUnmatchedTitle'),
      };
    }
    if (error.status === 429) {
      return {
        icon: 'hourglass-outline',
        message: t('plan.routeLimitMessage'),
        title: t('plan.routeLimitTitle'),
      };
    }
    if (error.status === 503) {
      return {
        icon: 'cloud-offline-outline',
        message: t('plan.routeUnavailableMessage'),
        title: t('plan.routeUnavailableTitle'),
      };
    }
  }

  return {
    icon: 'alert-circle-outline',
    message: getErrorMessage(error),
    title: t('plan.routeErrorTitle'),
  };
}

export function PlanDetailScreen({ navigation, route }: RootScreenProps<'PlanDetail'>) {
  const { colors } = useAppTheme();
  const { locale, t } = useLanguage();
  const { showToast } = useToast();
  const styles = useThemedStyles(createStyles);
  const { planId } = route.params;
  const loadRequestId = useRef(0);
  const routeRequestId = useRef(0);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [routeSummary, setRouteSummary] = useState<PlanRoute | null>(null);
  const [routeOrigin, setRouteOrigin] = useState<RouteCoordinate | null>(null);
  const [mode, setMode] = useState<TravelMode>('DRIVE');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [routing, setRouting] = useState(false);
  const [deletingPlan, setDeletingPlan] = useState(false);
  const [deletingStopId, setDeletingStopId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [routeIssue, setRouteIssue] = useState<RouteIssue | null>(null);
  const [mapInteracting, setMapInteracting] = useState(false);
  const [reminderLead, setReminderLead] = useState<ReminderLeadMinutes>(10);
  const [remindersEnabled, setRemindersEnabled] = useState(false);
  const [scheduledReminderCount, setScheduledReminderCount] = useState(0);
  const [reminderBusy, setReminderBusy] = useState(false);
  const [reminderIssue, setReminderIssue] = useState<string>();
  const [reminderSettingsRequired, setReminderSettingsRequired] = useState(false);

  const reminderChannelCopy = useMemo(() => ({
    description: t('reminders.channelDescription'),
    name: t('reminders.channelName'),
  }), [t]);

  const createReminderContent = useCallback<ReminderContentFactory>(({ leadMinutes, stop }) => ({
    body: t('reminders.notificationBody', {
      name: stop.name,
      time: formatTime(stop.arrivalTime, locale),
    }),
    title: t('reminders.notificationTitle', { minutes: leadMinutes }),
  }), [locale, t]);

  const refreshReminders = useCallback(async (currentPlan: Plan, requestId: number) => {
    if (!tripReminderService.isSupported) return;

    const preference = await tripReminderService.getPreference(currentPlan.id);
    if (requestId !== loadRequestId.current) return;
    if (!preference) {
      setRemindersEnabled(false);
      setScheduledReminderCount(0);
      setReminderIssue(undefined);
      setReminderSettingsRequired(false);
      return;
    }

    setReminderBusy(true);
    setReminderLead(preference.leadMinutes);
    setRemindersEnabled(true);
    setReminderIssue(undefined);
    setReminderSettingsRequired(false);
    try {
      const synced = await tripReminderService.sync(
        currentPlan,
        createReminderContent,
        reminderChannelCopy,
      );
      if (requestId !== loadRequestId.current) return;
      if (synced) {
        setReminderLead(synced.leadMinutes);
        setScheduledReminderCount(synced.result.scheduledCount);
      } else {
        setRemindersEnabled(false);
        setScheduledReminderCount(0);
        setReminderIssue(t('reminders.noFuture'));
      }
    } catch (reminderError) {
      if (requestId !== loadRequestId.current) return;
      const permissionDenied = reminderError instanceof TripReminderError
        && reminderError.code === 'notifications-denied';
      setScheduledReminderCount(0);
      setReminderSettingsRequired(permissionDenied);
      setReminderIssue(t(permissionDenied ? 'reminders.permissionDenied' : 'reminders.syncError'));
    } finally {
      if (requestId === loadRequestId.current) setReminderBusy(false);
    }
  }, [createReminderContent, reminderChannelCopy, t]);

  const load = useCallback(async (asRefresh = false) => {
    const requestId = ++loadRequestId.current;
    routeRequestId.current += 1;
    setRouting(false);
    asRefresh ? setRefreshing(true) : setLoading(true);
    setError(null);
    try {
      const result = await planService.get(planId);
      if (requestId !== loadRequestId.current) return;
      setPlan(result);
      setRouteSummary(null);
      setRouteOrigin(null);
      setRouteIssue(null);
      void refreshReminders(result, requestId);
    } catch (loadError) {
      if (requestId !== loadRequestId.current) return;
      setError(getErrorMessage(loadError));
    } finally {
      if (requestId === loadRequestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [planId, refreshReminders]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => {
      loadRequestId.current += 1;
      routeRequestId.current += 1;
    };
  }, [load]));

  function chooseMode(selectedMode: TravelMode) {
    if (routing || refreshing) return;
    setMode(selectedMode);
    setRouteSummary(null);
    setRouteOrigin(null);
    setRouteIssue(null);
  }

  async function computeRoute() {
    if (!plan || routing || refreshing) return;
    const requestId = ++routeRequestId.current;
    setRouting(true);
    setRouteIssue(null);
    try {
      const orderedRouteStops = [...plan.stops].sort(
        (left, right) => (left.orderIndex ?? 0) - (right.orderIndex ?? 0),
      );
      const locatedRouteStops = orderedRouteStops.filter(hasRouteCoordinate);
      if (locatedRouteStops.length !== orderedRouteStops.length) {
        setRouteSummary(null);
        setRouteOrigin(null);
        setRouteIssue({
          icon: 'trail-sign-outline',
          message: t('plan.routeUnmatchedMessage'),
          title: t('plan.routeUnmatchedTitle'),
        });
        return;
      }

      const origin = await deviceLocationService.getCurrentRouteOrigin();
      if (requestId !== routeRequestId.current) return;
      const result = await planService.computeRoute({
        stops: [
          origin,
          ...locatedRouteStops.map((stop) => ({
            latitude: stop.latitude,
            longitude: stop.longitude,
            stopId: stop.id,
          })),
        ],
        travelMode: mode,
      });
      if (requestId !== routeRequestId.current) return;
      setRouteOrigin(origin);
      setRouteSummary(result);
    } catch (computeError) {
      if (requestId !== routeRequestId.current) return;
      setRouteSummary(null);
      setRouteOrigin(null);
      setRouteIssue(getRouteIssue(computeError, t));
    } finally {
      if (requestId === routeRequestId.current) setRouting(false);
    }
  }

  async function startNavigation(destination: PlanStop) {
    if (typeof destination.latitude !== 'number' || typeof destination.longitude !== 'number') return;
    try {
      await deviceNavigationService.openGoogleMaps({
        latitude: destination.latitude,
        longitude: destination.longitude,
      }, mode);
    } catch {
      showToast(t('plan.googleMapsError'), { tone: 'error' });
    }
  }

  async function enableReminders() {
    if (!plan || reminderBusy || deletingPlan || deletingStopId) return;

    setReminderBusy(true);
    setReminderIssue(undefined);
    setReminderSettingsRequired(false);
    try {
      const result = await tripReminderService.enable(
        plan,
        reminderLead,
        createReminderContent,
        reminderChannelCopy,
      );
      if (result.scheduledCount === 0) {
        setRemindersEnabled(false);
        setScheduledReminderCount(0);
        setReminderIssue(t('reminders.noFuture'));
        showToast(t('reminders.noFuture'), { tone: 'error' });
        return;
      }

      setRemindersEnabled(true);
      setScheduledReminderCount(result.scheduledCount);
      showToast(t('reminders.enabledToast', { count: result.scheduledCount }), { tone: 'success' });
    } catch (reminderError) {
      const permissionDenied = reminderError instanceof TripReminderError
        && reminderError.code === 'notifications-denied';
      const message = t(permissionDenied ? 'reminders.permissionDenied' : 'reminders.scheduleError');
      setReminderSettingsRequired(permissionDenied);
      setReminderIssue(message);
      showToast(message, { tone: 'error' });
    } finally {
      setReminderBusy(false);
    }
  }

  async function disableReminders() {
    if (reminderBusy) return;

    setReminderBusy(true);
    setReminderIssue(undefined);
    try {
      await tripReminderService.disable(planId);
      setRemindersEnabled(false);
      setScheduledReminderCount(0);
      setReminderSettingsRequired(false);
      showToast(t('reminders.disabledToast'), { tone: 'success' });
    } catch {
      const message = t('reminders.scheduleError');
      setReminderIssue(message);
      showToast(message, { tone: 'error' });
    } finally {
      setReminderBusy(false);
    }
  }

  function openNotificationSettings() {
    void Linking.openSettings().catch(() => {
      showToast(t('reminders.scheduleError'), { tone: 'error' });
    });
  }

  function confirmDeleteStop(stop: PlanStop) {
    if (!plan || routing || refreshing || deletingStopId || deletingPlan || reminderBusy) return;
    const currentPlan = plan;
    Alert.alert(t('plan.removeStopTitle'), stop.name, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('plan.remove'),
        style: 'destructive',
        onPress: async () => {
          setDeletingStopId(stop.id);
          try {
            await planService.deleteStop(stop.id);
            const nextLoadRequestId = ++loadRequestId.current;
            routeRequestId.current += 1;
            const nextPlan = { ...currentPlan, stops: currentPlan.stops.filter((item) => item.id !== stop.id) };
            setPlan(nextPlan);
            setRouteSummary(null);
            setRouteOrigin(null);
            setRouteIssue(null);
            if (remindersEnabled) void refreshReminders(nextPlan, nextLoadRequestId);
            showToast(t('plan.stopRemoved', { name: stop.name }), { tone: 'success' });
          } catch (deleteError) {
            showToast(`${t('plan.removeStopError')}: ${getErrorMessage(deleteError)}`, { tone: 'error' });
          } finally {
            setDeletingStopId(null);
          }
        },
      },
    ]);
  }

  function confirmDeletePlan() {
    if (routing || refreshing || deletingPlan || deletingStopId || reminderBusy) return;
    Alert.alert(t('plan.deleteTitle'), t('plan.deleteMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('plan.delete'),
        style: 'destructive',
        onPress: async () => {
          setDeletingPlan(true);
          try {
            await planService.delete(planId);
            try {
              await tripReminderService.disable(planId);
            } catch {
              showToast(t('reminders.cleanupError'), { tone: 'error' });
              navigation.goBack();
              return;
            }
            showToast(t('plan.deleted'), { tone: 'success' });
            navigation.goBack();
          } catch (deleteError) {
            showToast(`${t('plan.deleteError')}: ${getErrorMessage(deleteError)}`, { tone: 'error' });
            setDeletingPlan(false);
          }
        },
      },
    ]);
  }

  if (loading) return <StateView loading presentation="screen" scene="itinerary" title={t('plan.opening')} />;
  if (!plan) {
    return (
      <StateView
        actionLabel={t('common.tryAgain')}
        kind="error"
        message={error ?? undefined}
        onAction={() => void load()}
        presentation="screen"
        scene="itinerary"
        title={t('plan.openError')}
      />
    );
  }

  const orderedStops = [...plan.stops].sort((left, right) => (left.orderIndex ?? 0) - (right.orderIndex ?? 0));
  const nextOrderIndex = orderedStops.reduce(
    (maximum, stop) => Math.max(maximum, stop.orderIndex ?? -1),
    -1,
  ) + 1;
  const firstStop = orderedStops[0];
  const routePointName = (index: number): string => {
    if (routeOrigin) {
      if (index === 0) return t('plan.currentLocation');
      return orderedStops[index - 1]?.name ?? String(index);
    }
    return orderedStops[index]?.name ?? String(index + 1);
  };

  return (
    <Screen
      onRefresh={() => void load(true)}
      refreshEnabled={!routing && deletingStopId === null && !deletingPlan && !reminderBusy}
      refreshing={refreshing}
      safeTop={false}
      scrollEnabled={!mapInteracting}
    >
      <PlayfulHero
        badge={<Chip label={t(`status.${plan.status}`)} tone={plan.status === 'COMPLETED' ? 'success' : plan.status === 'CANCELLED' ? 'danger' : 'warning'} />}
        compact
        description={plan.planDescription}
        scene="itinerary"
        title={plan.planName}
      >
        <View style={styles.heroDetails}>
          <View style={styles.heroMeta}>
            <Ionicons color={colors.heroTextSubtle} name="calendar-outline" size={18} />
            <Text style={styles.heroMetaText}>{formatDateRange(plan.planStartDate, plan.planEndDate, locale)}</Text>
          </View>
          <View style={styles.heroMeta}>
            <Ionicons color={colors.heroTextSubtle} name="time-outline" size={18} />
            <Text style={styles.heroMetaText}>{formatTime(plan.planStartTime, locale)} – {formatTime(plan.planEndTime, locale)}</Text>
          </View>
        </View>
      </PlayfulHero>

      {error ? (
        <View accessibilityLiveRegion="polite" style={styles.refreshWarning}>
          <Ionicons color={colors.warning} name="refresh-circle-outline" size={22} />
          <View style={styles.warningCopy}>
            <Text style={styles.warningTitle}>{t('plan.showingSaved')}</Text>
            <Text style={styles.warningText}>{error}</Text>
          </View>
          <AppButton
            compact
            disabled={routing || refreshing || deletingStopId !== null || deletingPlan}
            label={t('plan.retry')}
            onPress={() => void load(true)}
            variant="ghost"
          />
        </View>
      ) : null}

      <View style={styles.section}>
        <SectionHeader title={t('plan.routeCount', { count: orderedStops.length })} />
        {orderedStops.map((stop, index) => (
          <View key={stop.id} style={styles.stopRow}>
            <View style={styles.timelineColumn}>
              <View style={styles.stopNumber}>
                <Text style={styles.stopNumberText}>{index + 1}</Text>
              </View>
              {index < orderedStops.length - 1 ? <View style={styles.timelineLine} /> : null}
            </View>
            <View style={styles.stopCard}>
              <View style={styles.stopTop}>
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.stopIcon}>
                  <Ionicons color={colors.primaryText} name="location" size={18} />
                </View>
                <View style={styles.stopCopy}>
                  <Text style={styles.stopTime}>{formatClockTime(stop.arrivalTime)} – {formatClockTime(stop.departureTime)}</Text>
                  <Text style={styles.stopName}>{stop.name}</Text>
                </View>
                <Pressable
                  accessibilityLabel={t('plan.removeStopLabel', { name: stop.name })}
                  accessibilityRole="button"
                  accessibilityState={{ busy: deletingStopId === stop.id, disabled: routing || refreshing || deletingStopId !== null || deletingPlan || reminderBusy }}
                  disabled={routing || refreshing || deletingStopId !== null || deletingPlan || reminderBusy}
                  onPress={() => confirmDeleteStop(stop)}
                  style={({ pressed }) => [styles.stopAction, pressed && styles.pressed]}
                >
                  {deletingStopId === stop.id ? (
                    <ActivityIndicator color={colors.danger} size="small" />
                  ) : (
                    <Ionicons color={colors.danger} name="trash-outline" size={20} />
                  )}
                </Pressable>
              </View>
              {stop.address ? <Text style={styles.stopAddress}>{stop.address}</Text> : null}
              {stop.note ? <Text style={styles.stopNote}>{stop.note}</Text> : null}
              {stop.rating ? (
                <View style={styles.ratingRow}>
                  <Ionicons color={colors.warning} name="star" size={14} />
                  <Text style={styles.rating}>{stop.rating} {stop.ratingCount ? `(${stop.ratingCount})` : ''}</Text>
                </View>
              ) : null}
            </View>
          </View>
        ))}
        {!orderedStops.length ? (
          <StateView
            kind="empty"
            message={t('plan.emptyRouteMessage')}
            scene="itinerary"
            title={t('plan.emptyRouteTitle')}
          />
        ) : null}
        <AppButton
          disabled={routing || refreshing || deletingPlan || deletingStopId !== null || reminderBusy}
          icon="add"
          label={t('plan.addPlace')}
          onPress={() => navigation.navigate('AddStop', { planId, nextOrderIndex })}
          variant="secondary"
        />
      </View>

      {tripReminderService.isSupported ? (
        <PlanReminderCard
          busy={reminderBusy}
          enabled={remindersEnabled}
          issue={reminderIssue}
          noStops={orderedStops.length === 0}
          onDisable={() => void disableReminders()}
          onEnable={() => void enableReminders()}
          onOpenSettings={reminderSettingsRequired ? openNotificationSettings : undefined}
          onSelectLead={setReminderLead}
          scheduledCount={scheduledReminderCount}
          selectedLead={reminderLead}
        />
      ) : null}

      {orderedStops.length >= 1 ? (
        <View style={styles.routeCard}>
          <View style={styles.routeHeading}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.routeIcon}>
              <Ionicons color={colors.primaryText} name="navigate" size={22} />
            </View>
            <View style={styles.routeHeadingCopy}>
              <SectionHeader title={t('plan.routeTitle')} />
              <Text style={styles.routeIntro}>{t('plan.routeIntro')}</Text>
            </View>
          </View>
          <View accessibilityLabel={t('plan.travelMode')} style={styles.modes}>
            {(['DRIVE', 'WALK', 'BICYCLE'] as TravelMode[]).map((travelMode) => (
              <Pressable
                accessibilityLabel={t('plan.modeRoute', { mode: t(`plan.mode.${travelMode}`) })}
                accessibilityRole="button"
                accessibilityState={{ disabled: routing || refreshing || deletingStopId !== null || deletingPlan, selected: mode === travelMode }}
                disabled={routing || refreshing || deletingStopId !== null || deletingPlan}
                key={travelMode}
                onPress={() => chooseMode(travelMode)}
                style={({ pressed }) => [
                  styles.mode,
                  mode === travelMode && styles.modeSelected,
                  (routing || refreshing || deletingStopId !== null || deletingPlan) && styles.modeDisabled,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons color={mode === travelMode ? colors.onPrimary : colors.textMuted} name={modeIcons[travelMode]} size={20} />
                <Text style={[styles.modeText, mode === travelMode && styles.modeTextSelected]}>{t(`plan.mode.${travelMode}`)}</Text>
                {mode === travelMode ? <Ionicons color={colors.onPrimary} name="checkmark-circle" size={17} /> : null}
              </Pressable>
            ))}
          </View>

          {!routeSummary && !routeIssue ? (
            <AppButton
              disabled={refreshing || deletingStopId !== null || deletingPlan}
              label={t(routing ? 'plan.locatingRoute' : 'plan.calculateRoute')}
              loading={routing}
              onPress={() => void computeRoute()}
            />
          ) : null}

          {routeIssue ? (
            <View accessibilityLiveRegion="polite" style={styles.routeError}>
              <View style={styles.routeErrorIcon}>
                <Ionicons color={colors.warning} name={routeIssue.icon} size={24} />
              </View>
              <View style={styles.routeErrorCopy}>
                <Text style={styles.routeErrorTitle}>{routeIssue.title}</Text>
                <Text style={styles.routeErrorText}>{routeIssue.message}</Text>
              </View>
              <AppButton
                compact
                disabled={refreshing || deletingStopId !== null || deletingPlan}
                label={t(routeIssue.settingsRequired ? 'plan.openLocationSettings' : 'common.tryAgain')}
                loading={routing}
                onPress={() => {
                  if (routeIssue.settingsRequired) {
                    void Linking.openSettings()
                      .then(() => setRouteIssue(null))
                      .catch(() => {
                        showToast(t('plan.locationSettingsError'), { tone: 'error' });
                      });
                  } else {
                    void computeRoute();
                  }
                }}
                variant="ghost"
              />
            </View>
          ) : null}

          {routeSummary ? (
            <View style={styles.routeResult}>
              <View
                accessibilityLabel={t('plan.routeReadyLabel', { distance: formatDistance(routeSummary.distanceMeters), duration: formatDuration(routeSummary.durationSeconds, locale) })}
                accessibilityLiveRegion="polite"
                style={styles.routeSummary}
              >
                <View style={styles.routeReady}>
                  <Ionicons color={colors.success} name="checkmark-circle" size={22} />
                  <Text style={styles.routeReadyText}>{t('plan.routeReady', { mode: t(`plan.mode.${routeSummary.travelMode}`) })}</Text>
                </View>
                <View style={styles.routeMetrics}>
                  <View style={styles.routeMetric}>
                    <Text style={styles.routeMetricValue}>{formatDistance(routeSummary.distanceMeters)}</Text>
                    <Text style={styles.routeMetricLabel}>{t('plan.totalDistance')}</Text>
                  </View>
                  <View style={styles.routeMetric}>
                    <Text style={styles.routeMetricValue}>{formatDuration(routeSummary.durationSeconds, locale)}</Text>
                    <Text style={styles.routeMetricLabel}>{t('plan.travelTime')}</Text>
                  </View>
                </View>
              </View>

              <RouteMap
                geometry={routeSummary.geometry}
                onInteractionChange={setMapInteracting}
                showUserLocation={routeOrigin !== null}
                stops={orderedStops}
              />

              <View style={styles.navigationCard}>
                <View style={styles.navigationCopy}>
                  <Text style={styles.navigationTitle}>{t('plan.liveNavigationTitle')}</Text>
                  <Text style={styles.navigationText}>{t('plan.liveNavigationMessage', { name: firstStop?.name ?? '' })}</Text>
                </View>
                {firstStop ? (
                  <AppButton
                    compact
                    icon="navigate"
                    label={t('plan.startNavigation')}
                    onPress={() => void startNavigation(firstStop)}
                  />
                ) : null}
              </View>

              <View style={styles.directions}>
                <View style={styles.directionsHeading}>
                  <Ionicons color={colors.primary} name="navigate-circle-outline" size={24} />
                  <View style={styles.directionsHeadingCopy}>
                    <Text style={styles.directionsTitle}>{t('plan.directionsTitle')}</Text>
                    <Text style={styles.directionsSubtitle}>{t('plan.directionsSubtitle')}</Text>
                  </View>
                </View>
                {routeSummary.legs.map((leg, legIndex) => (
                  <View key={`${leg.fromStopIndex}-${leg.toStopIndex}`} style={styles.leg}>
                    <View style={styles.legHeading}>
                      <Text style={styles.legTitle}>{t('plan.legTitle', {
                        from: routePointName(leg.fromStopIndex),
                        to: routePointName(leg.toStopIndex),
                      })}</Text>
                      <Text style={styles.legMeta}>{formatDistance(leg.distanceMeters)} · {formatDuration(leg.durationSeconds, locale)}</Text>
                    </View>
                    {leg.steps.map((step, stepIndex) => (
                      <View key={`${legIndex}-${stepIndex}-${step.geometryStartIndex}`} style={styles.directionStep}>
                        <View style={styles.directionIcon}>
                          <Ionicons color={colors.primaryText} name={instructionIcon(step)} size={20} />
                        </View>
                        <View style={styles.directionCopy}>
                          <Text style={styles.directionInstruction}>{step.instruction}</Text>
                          {step.roadName && !step.instruction.toLocaleLowerCase().includes(step.roadName.toLocaleLowerCase()) ? (
                            <Text style={styles.directionRoad}>{step.roadName}</Text>
                          ) : null}
                        </View>
                        <Text style={styles.directionDistance}>{formatDistance(step.distanceMeters)}</Text>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      <AppButton
        disabled={routing || refreshing || deletingStopId !== null || reminderBusy}
        label={t('plan.deleteAction')}
        loading={deletingPlan}
        onPress={confirmDeletePlan}
        variant="danger"
      />
    </Screen>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
  directionCopy: { flex: 1, gap: 2 },
  directionDistance: { color: colors.textMuted, fontSize: typography.caption, fontWeight: '800' },
  directionIcon: { alignItems: 'center', backgroundColor: colors.primarySoft, borderRadius: radius.pill, height: 38, justifyContent: 'center', width: 38 },
  directionInstruction: { color: colors.text, fontSize: typography.small, fontWeight: '800', lineHeight: 20 },
  directionRoad: { color: colors.textMuted, fontSize: typography.caption },
  directions: { gap: spacing.md },
  directionsHeading: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  directionsHeadingCopy: { flex: 1, gap: 2 },
  directionsSubtitle: { color: colors.textMuted, fontSize: typography.caption },
  directionsTitle: { color: colors.text, fontSize: typography.body, fontWeight: '900' },
  directionStep: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm },
  heroDetails: { gap: spacing.sm },
  heroMeta: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  heroMetaText: { color: colors.heroTextSubtle, flexShrink: 1, fontSize: typography.small, fontWeight: '700' },
  mode: { alignItems: 'center', backgroundColor: colors.surfaceMuted, borderColor: colors.border, borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: spacing.xs, minHeight: 44, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  modeDisabled: { opacity: 0.6 },
  modeSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  modeText: { color: colors.textMuted, fontSize: typography.caption, fontWeight: '900' },
  modeTextSelected: { color: colors.onPrimary },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  pressed: { opacity: 0.76 },
  rating: { color: colors.warningText, fontSize: typography.caption, fontWeight: '800' },
  ratingRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.xs },
  refreshWarning: { alignItems: 'center', backgroundColor: colors.warningSoft, borderRadius: radius.md, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, padding: spacing.md },
  routeCard: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg, borderWidth: 1, gap: spacing.lg, padding: spacing.lg, ...shadows },
  routeError: { alignItems: 'center', backgroundColor: colors.warningSoft, borderRadius: radius.md, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, padding: spacing.md },
  routeErrorCopy: { flex: 1, gap: spacing.xs, minWidth: 180 },
  routeErrorIcon: { alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.md, height: 46, justifyContent: 'center', width: 46 },
  routeErrorText: { color: colors.warningText, fontSize: typography.small, lineHeight: 20 },
  routeErrorTitle: { color: colors.text, fontSize: typography.small, fontWeight: '900' },
  routeHeading: { alignItems: 'center', flexDirection: 'row', gap: spacing.md },
  routeHeadingCopy: { flex: 1, gap: spacing.xs },
  routeIcon: { alignItems: 'center', backgroundColor: colors.primarySoft, borderColor: colors.border, borderRadius: radius.md, borderWidth: 1, height: 50, justifyContent: 'center', width: 50 },
  routeIntro: { color: colors.textMuted, fontSize: typography.small, lineHeight: 20 },
  routeMetric: { alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.md, flex: 1, gap: spacing.xs, minWidth: 120, padding: spacing.md },
  routeMetricLabel: { color: colors.textMuted, fontSize: typography.caption },
  routeMetricValue: { color: colors.primaryText, fontSize: typography.heading, fontWeight: '900' },
  routeMetrics: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  routeReady: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  routeReadyText: { color: colors.successText, fontSize: typography.small, fontWeight: '900' },
  routeResult: { gap: spacing.lg },
  routeSummary: { backgroundColor: colors.successSoft, borderRadius: radius.md, gap: spacing.md, padding: spacing.md },
  leg: { backgroundColor: colors.surfaceMuted, borderColor: colors.border, borderRadius: radius.md, borderWidth: 1, gap: spacing.sm, padding: spacing.md },
  legHeading: { borderBottomColor: colors.border, borderBottomWidth: 1, gap: 3, paddingBottom: spacing.sm },
  legMeta: { color: colors.primaryText, fontSize: typography.caption, fontWeight: '800' },
  legTitle: { color: colors.text, fontSize: typography.small, fontWeight: '900' },
  navigationCard: { alignItems: 'center', backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder, borderRadius: radius.md, borderWidth: 1, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, padding: spacing.md },
  navigationCopy: { flex: 1, gap: spacing.xs, minWidth: 180 },
  navigationText: { color: colors.textMuted, fontSize: typography.caption, lineHeight: 18 },
  navigationTitle: { color: colors.text, fontSize: typography.small, fontWeight: '900' },
  section: { gap: spacing.md },
  stopAction: { alignItems: 'center', borderRadius: radius.pill, height: 44, justifyContent: 'center', width: 44 },
  stopAddress: { color: colors.textMuted, fontSize: typography.small, lineHeight: 20 },
  stopCard: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg, borderWidth: 1, flex: 1, gap: spacing.sm, marginBottom: spacing.md, padding: spacing.lg },
  stopCopy: { flex: 1, gap: spacing.xs },
  stopIcon: { alignItems: 'center', backgroundColor: colors.primarySoft, borderRadius: radius.sm, height: 34, justifyContent: 'center', width: 34 },
  stopName: { color: colors.text, fontSize: typography.body, fontWeight: '900' },
  stopNote: { backgroundColor: colors.surfaceMuted, borderRadius: radius.sm, color: colors.textMuted, fontSize: typography.small, lineHeight: 20, padding: spacing.sm },
  stopNumber: { alignItems: 'center', backgroundColor: colors.accent, borderColor: colors.surface, borderRadius: radius.pill, borderWidth: 1, height: 36, justifyContent: 'center', width: 36, ...shadows },
  stopNumberText: { color: colors.onAccent, fontSize: typography.small, fontWeight: '900' },
  stopRow: { alignItems: 'stretch', flexDirection: 'row', gap: spacing.md },
  stopTime: { color: colors.primaryText, fontSize: typography.caption, fontWeight: '900' },
  stopTop: { alignItems: 'flex-start', flexDirection: 'row', gap: spacing.sm },
  timelineColumn: { alignItems: 'center', width: 36 },
  timelineLine: { borderLeftColor: colors.primaryBorder, borderLeftWidth: 2, borderStyle: 'dashed', flex: 1, marginVertical: spacing.xs },
  warningCopy: { flex: 1, gap: spacing.xs, minWidth: 160 },
  warningText: { color: colors.warningText, fontSize: typography.small, lineHeight: 20 },
  warningTitle: { color: colors.text, fontSize: typography.small, fontWeight: '900' },
  });
}
