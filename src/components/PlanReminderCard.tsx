import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useLanguage } from '../context/LanguageContext';
import { useAppTheme } from '../context/ThemeContext';
import { REMINDER_LEAD_OPTIONS, type ReminderLeadMinutes } from '../services/tripReminderService';
import { radius, shadows, spacing, typography, type ThemeColors } from '../theme/tokens';
import { useThemedStyles } from '../theme/useThemedStyles';
import { AppButton } from './AppButton';

type Props = {
  busy: boolean;
  enabled: boolean;
  issue?: string;
  noStops: boolean;
  onDisable: () => void;
  onEnable: () => void;
  onOpenSettings?: () => void;
  onSelectLead: (leadMinutes: ReminderLeadMinutes) => void;
  scheduledCount: number;
  selectedLead: ReminderLeadMinutes;
};

export function PlanReminderCard({
  busy,
  enabled,
  issue,
  noStops,
  onDisable,
  onEnable,
  onOpenSettings,
  onSelectLead,
  scheduledCount,
  selectedLead,
}: Props) {
  const { colors } = useAppTheme();
  const { t } = useLanguage();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.icon}>
          <Ionicons color={colors.primaryText} name="notifications-outline" size={23} />
        </View>
        <View style={styles.headingCopy}>
          <Text accessibilityRole="header" style={styles.title}>{t('reminders.title')}</Text>
          <Text style={styles.subtitle}>{t('reminders.subtitle')}</Text>
        </View>
      </View>

      {enabled ? (
        <View accessibilityLiveRegion="polite" style={styles.status}>
          <Ionicons color={colors.successText} name="checkmark-circle" size={20} />
          <Text style={styles.statusText}>
            {t(scheduledCount === 1 ? 'reminders.scheduledOne' : 'reminders.scheduledMany', { count: scheduledCount })}
          </Text>
        </View>
      ) : null}

      <View style={styles.leadSection}>
        <Text style={styles.label}>{t('reminders.leadLabel')}</Text>
        <View accessibilityLabel={t('reminders.leadLabel')} accessibilityRole="radiogroup" style={styles.options}>
          {REMINDER_LEAD_OPTIONS.map((leadMinutes) => {
            const selected = selectedLead === leadMinutes;
            return (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, disabled: busy || noStops }}
                disabled={busy || noStops}
                key={leadMinutes}
                onPress={() => onSelectLead(leadMinutes)}
                style={({ pressed }) => [
                  styles.option,
                  selected && styles.optionSelected,
                  (busy || noStops) && styles.disabled,
                  pressed && styles.pressed,
                ]}
              >
                {selected ? <Ionicons color={colors.onPrimary} name="checkmark" size={16} /> : null}
                <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                  {t('reminders.leadOption', { minutes: leadMinutes })}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.note}>
        <Ionicons color={colors.textMuted} name="time-outline" size={18} />
        <Text style={styles.noteText}>{t(noStops ? 'reminders.noStops' : 'reminders.timezoneNote')}</Text>
      </View>

      {issue ? (
        <View accessibilityLiveRegion="assertive" accessibilityRole="alert" style={styles.issue}>
          <Ionicons color={colors.dangerText} name="alert-circle-outline" size={20} />
          <Text style={styles.issueText}>{issue}</Text>
          {onOpenSettings ? (
            <AppButton compact label={t('reminders.openSettings')} onPress={onOpenSettings} variant="ghost" />
          ) : null}
        </View>
      ) : null}

      <View style={styles.actions}>
        <AppButton
          disabled={noStops}
          icon="notifications-outline"
          label={t(enabled ? 'reminders.update' : 'reminders.enable')}
          loading={busy}
          onPress={onEnable}
          style={styles.primaryAction}
        />
        {enabled ? (
          <AppButton
            compact
            disabled={busy}
            label={t('reminders.disable')}
            onPress={onDisable}
            variant="ghost"
          />
        ) : null}
      </View>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    actions: { alignItems: 'stretch', gap: spacing.sm },
    card: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg, borderWidth: 1, gap: spacing.lg, padding: spacing.lg, ...shadows },
    disabled: { opacity: 0.5 },
    heading: { alignItems: 'center', flexDirection: 'row', gap: spacing.md },
    headingCopy: { flex: 1, gap: spacing.xs },
    icon: { alignItems: 'center', backgroundColor: colors.primarySoft, borderRadius: radius.md, height: 48, justifyContent: 'center', width: 48 },
    issue: { alignItems: 'center', backgroundColor: colors.dangerSoft, borderColor: colors.danger, borderRadius: radius.md, borderWidth: 1, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, padding: spacing.md },
    issueText: { color: colors.dangerText, flex: 1, fontSize: typography.small, lineHeight: 20, minWidth: 160 },
    label: { color: colors.text, fontSize: typography.small, fontWeight: '800' },
    leadSection: { gap: spacing.sm },
    note: { alignItems: 'flex-start', flexDirection: 'row', gap: spacing.sm },
    noteText: { color: colors.textMuted, flex: 1, fontSize: typography.caption, lineHeight: 18 },
    option: { alignItems: 'center', backgroundColor: colors.surfaceMuted, borderColor: colors.border, borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: spacing.xs, minHeight: 44, paddingHorizontal: spacing.md },
    optionSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
    optionText: { color: colors.textMuted, fontSize: typography.caption, fontWeight: '900' },
    optionTextSelected: { color: colors.onPrimary },
    options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    pressed: { opacity: 0.76, transform: [{ scale: 0.98 }] },
    primaryAction: { alignSelf: 'stretch' },
    status: { alignItems: 'center', backgroundColor: colors.successSoft, borderRadius: radius.md, flexDirection: 'row', gap: spacing.sm, padding: spacing.md },
    statusText: { color: colors.successText, flex: 1, fontSize: typography.small, fontWeight: '800' },
    subtitle: { color: colors.textMuted, fontSize: typography.small, lineHeight: 20 },
    title: { color: colors.text, fontSize: typography.body, fontWeight: '900' },
  });
}
