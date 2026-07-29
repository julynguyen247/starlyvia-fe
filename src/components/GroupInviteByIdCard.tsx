import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { useLanguage } from '../context/LanguageContext';
import { useAppTheme } from '../context/ThemeContext';
import { radius, shadows, spacing, typography, type ThemeColors } from '../theme/tokens';
import { useThemedStyles } from '../theme/useThemedStyles';
import { AppButton } from './AppButton';
import { AppInput } from './AppInput';

type Props = {
  disabled: boolean;
  error?: string;
  loading: boolean;
  onChangeValue: (value: string) => void;
  onSubmit: () => void;
  success?: string;
  value: string;
};

export function GroupInviteByIdCard({
  disabled,
  error,
  loading,
  onChangeValue,
  onSubmit,
  success,
  value,
}: Props) {
  const { colors } = useAppTheme();
  const { t } = useLanguage();
  const styles = useThemedStyles(createStyles);
  const interactionDisabled = disabled || loading;

  return (
    <View style={styles.card}>
      <View style={styles.copy}>
        <Text style={styles.eyebrow}>{t('groupDetail.passItOn')}</Text>
        <Text style={styles.title}>{t('groupDetail.inviteTitle')}</Text>
        <Text style={styles.message}>{t('groupDetail.inviteCopy')}</Text>
      </View>
      <AppInput
        autoCapitalize="none"
        autoCorrect={false}
        editable={!interactionDisabled}
        error={error}
        icon="person-add-outline"
        label={t('groupDetail.userId')}
        onChangeText={onChangeValue}
        onSubmitEditing={onSubmit}
        placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
        returnKeyType="send"
        value={value}
      />
      {success ? (
        <View accessibilityLiveRegion="polite" style={styles.success}>
          <Ionicons color={colors.successText} name="checkmark-circle" size={20} />
          <Text style={styles.successText}>{success}</Text>
        </View>
      ) : null}
      <AppButton
        disabled={disabled}
        icon="paper-plane-outline"
        label={t('groupDetail.send')}
        loading={loading}
        onPress={onSubmit}
        variant="secondary"
      />
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    card: {
      backgroundColor: colors.surfaceWarm,
      borderColor: colors.primaryBorder,
      borderRadius: radius.lg,
      borderWidth: 2,
      gap: spacing.md,
      padding: spacing.lg,
      ...shadows,
    },
    copy: { gap: spacing.xs },
    eyebrow: {
      color: colors.primaryText,
      fontSize: typography.caption,
      fontWeight: '900',
      letterSpacing: 1,
    },
    message: { color: colors.textMuted, fontSize: typography.small, lineHeight: 20 },
    success: {
      alignItems: 'center',
      backgroundColor: colors.successSoft,
      borderRadius: radius.sm,
      flexDirection: 'row',
      gap: spacing.sm,
      padding: spacing.md,
    },
    successText: { color: colors.successText, flex: 1, fontSize: typography.small },
    title: { color: colors.text, fontSize: typography.heading, fontWeight: '900' },
  });
}
