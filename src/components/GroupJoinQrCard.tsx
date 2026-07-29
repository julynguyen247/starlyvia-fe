import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { useLanguage } from '../context/LanguageContext';
import { useAppTheme } from '../context/ThemeContext';
import { radius, spacing, stickerShadows, typography, type ThemeColors } from '../theme/tokens';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { GroupJoinCode } from '../types/api';
import { formatDate } from '../utils/format';
import { buildGroupJoinQrValue } from '../utils/groupJoinCode';
import { AppButton } from './AppButton';

type Props = {
  error?: string;
  joinCode: GroupJoinCode | null;
  loading: boolean;
  onRetry: () => void;
};

export function GroupJoinQrCard({ error, joinCode, loading, onRetry }: Props) {
  const { colors } = useAppTheme();
  const { locale, t } = useLanguage();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.icon}>
          <Ionicons color={colors.primaryText} name="qr-code-outline" size={28} />
        </View>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>{t('groupDetail.qrEyebrow')}</Text>
          <Text style={styles.title}>{t('groupDetail.qrTitle')}</Text>
          <Text style={styles.copy}>{t('groupDetail.qrCopy')}</Text>
        </View>
      </View>

      {loading ? (
        <View accessibilityLiveRegion="polite" accessibilityState={{ busy: true }} style={styles.state}>
          <ActivityIndicator color={colors.primary} size="large" />
          <Text style={styles.stateText}>{t('groupDetail.qrLoading')}</Text>
        </View>
      ) : null}

      {!loading && error ? (
        <View accessibilityLiveRegion="polite" style={styles.state}>
          <Ionicons color={colors.dangerText} name="alert-circle-outline" size={30} />
          <Text style={styles.errorText}>{error}</Text>
          <AppButton compact icon="refresh" label={t('groupDetail.qrRetry')} onPress={onRetry} variant="ghost" />
        </View>
      ) : null}

      {!loading && joinCode ? (
        <>
          <View
            accessible
            accessibilityLabel={t('groupDetail.qrAccessibility', { name: joinCode.groupName })}
            style={styles.qrFrame}
          >
            <QRCode
              backgroundColor={colors.white}
              color={colors.black}
              ecl="H"
              quietZone={12}
              size={196}
              value={buildGroupJoinQrValue(joinCode.token)}
            />
          </View>
          <View style={styles.expiry}>
            <Ionicons color={colors.textMuted} name="time-outline" size={18} />
            <Text style={styles.expiryText}>
              {t('groupDetail.qrExpires', {
                date: formatDate(joinCode.expiresAt.slice(0, 10), locale),
              })}
            </Text>
          </View>
        </>
      ) : null}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    card: {
      alignItems: 'stretch',
      backgroundColor: colors.surfaceWarm,
      borderColor: colors.primaryBorder,
      borderRadius: radius.lg,
      borderWidth: 2,
      gap: spacing.lg,
      padding: spacing.lg,
      ...stickerShadows,
    },
    copy: { color: colors.textMuted, fontSize: typography.small, lineHeight: 20 },
    errorText: { color: colors.dangerText, fontSize: typography.small, lineHeight: 20, textAlign: 'center' },
    eyebrow: {
      color: colors.primaryText,
      fontSize: typography.caption,
      fontWeight: '900',
      letterSpacing: 1,
    },
    expiry: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, justifyContent: 'center' },
    expiryText: { color: colors.textMuted, fontSize: typography.caption, fontWeight: '700' },
    header: { alignItems: 'center', flexDirection: 'row', gap: spacing.md },
    headerCopy: { flex: 1, gap: spacing.xs },
    icon: {
      alignItems: 'center',
      backgroundColor: colors.primarySoft,
      borderRadius: radius.md,
      height: 52,
      justifyContent: 'center',
      width: 52,
    },
    qrFrame: {
      alignItems: 'center',
      alignSelf: 'center',
      backgroundColor: colors.white,
      borderRadius: radius.lg,
      padding: spacing.sm,
    },
    state: { alignItems: 'center', gap: spacing.md, minHeight: 150, justifyContent: 'center' },
    stateText: { color: colors.textMuted, fontSize: typography.small, textAlign: 'center' },
    title: { color: colors.text, fontSize: typography.heading, fontWeight: '900' },
  });
}
