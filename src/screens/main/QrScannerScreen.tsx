import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import {
  CameraView,
  type BarcodeScanningResult,
  useCameraPermissions,
} from 'expo-camera';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppButton } from '../../components/AppButton';
import { Chip } from '../../components/Chip';
import { StateView } from '../../components/StateView';
import { useLanguage } from '../../context/LanguageContext';
import { useAppTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { ApiError } from '../../services/apiClient';
import { groupService } from '../../services/groupService';
import { radius, spacing, typography, type ThemeColors } from '../../theme/tokens';
import { useThemedStyles } from '../../theme/useThemedStyles';
import type { GroupJoinPreview } from '../../types/api';
import type { RootScreenProps } from '../../types/navigation';
import { parseGroupJoinQrValue } from '../../utils/groupJoinCode';
import { toTravelPartyType } from '../../utils/travelParty';

export function QrScannerScreen({ navigation }: RootScreenProps<'QrScanner'>) {
  const { colors } = useAppTheme();
  const { t } = useLanguage();
  const { showToast } = useToast();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const scanLocked = useRef(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [joining, setJoining] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [preview, setPreview] = useState<GroupJoinPreview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resetScanner = useCallback(() => {
    scanLocked.current = false;
    setError(null);
    setLoading(false);
    setPreview(null);
    setToken(null);
  }, []);

  const handleBarcode = useCallback(async ({ data }: BarcodeScanningResult) => {
    if (scanLocked.current) return;
    scanLocked.current = true;
    const parsedToken = parseGroupJoinQrValue(data);
    if (!parsedToken) {
      setError(t('qrScanner.invalidCode'));
      return;
    }

    setToken(parsedToken);
    setLoading(true);
    setError(null);
    try {
      setPreview(await groupService.previewJoinCode(parsedToken));
    } catch (previewError) {
      setError(
        previewError instanceof ApiError
          ? previewError.status === 410
            ? t('qrScanner.expiredCode')
            : previewError.status === 404
              ? t('qrScanner.invalidCode')
              : t('qrScanner.previewError')
          : t('qrScanner.previewError'),
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  async function joinTrip() {
    if (!preview || !token || joining) return;
    if (preview.alreadyMember) {
      navigation.replace('GroupDetail', { groupId: preview.groupId });
      return;
    }

    setJoining(true);
    setError(null);
    try {
      await groupService.joinByCode(token);
      showToast(t('qrScanner.joined', { name: preview.groupName }), { tone: 'success' });
      navigation.replace('GroupDetail', { groupId: preview.groupId });
    } catch (joinError) {
      setError(
        joinError instanceof ApiError && joinError.status === 410
          ? t('qrScanner.expiredCode')
          : t('qrScanner.joinError'),
      );
    } finally {
      setJoining(false);
    }
  }

  if (!permission) {
    return <StateView loading presentation="screen" title={t('qrScanner.preparing')} />;
  }

  if (!permission.granted) {
    return (
      <View style={styles.permissionScreen}>
        <StateView
          actionLabel={permission.canAskAgain ? t('qrScanner.allowCamera') : t('qrScanner.openSettings')}
          icon="camera-outline"
          kind="warning"
          message={t('qrScanner.permissionMessage')}
          onAction={() => {
            if (permission.canAskAgain) void requestPermission();
            else void Linking.openSettings();
          }}
          presentation="screen"
          title={t('qrScanner.permissionTitle')}
        />
        <Pressable
          accessibilityLabel={t('qrScanner.close')}
          accessibilityRole="button"
          onPress={() => navigation.goBack()}
          style={({ pressed }) => [
            styles.permissionClose,
            { top: Math.max(insets.top, spacing.md) },
            pressed && styles.pressed,
          ]}
        >
          <Ionicons color={colors.text} name="close" size={26} />
        </Pressable>
      </View>
    );
  }

  const scannerActive = isFocused && !scanLocked.current;
  const partyType = preview ? toTravelPartyType(preview.groupType) : null;

  return (
    <View style={styles.container}>
      <CameraView
        active={isFocused}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        enableTorch={torchEnabled}
        facing="back"
        onBarcodeScanned={scannerActive ? handleBarcode : undefined}
        onMountError={() => {
          scanLocked.current = true;
          setError(t('qrScanner.cameraError'));
        }}
        style={StyleSheet.absoluteFill}
      />

      <View pointerEvents="box-none" style={styles.overlay}>
        <View style={[styles.toolbar, { paddingTop: Math.max(insets.top, spacing.md) }]}>
          <Pressable
            accessibilityLabel={t('qrScanner.close')}
            accessibilityRole="button"
            onPress={() => navigation.goBack()}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Ionicons color={colors.white} name="close" size={26} />
          </Pressable>
          <Text style={styles.toolbarTitle}>{t('qrScanner.title')}</Text>
          <Pressable
            accessibilityLabel={t(torchEnabled ? 'qrScanner.torchOff' : 'qrScanner.torchOn')}
            accessibilityRole="button"
            accessibilityState={{ selected: torchEnabled }}
            onPress={() => setTorchEnabled((current) => !current)}
            style={({ pressed }) => [styles.iconButton, torchEnabled && styles.iconButtonActive, pressed && styles.pressed]}
          >
            <Ionicons color={colors.white} name={torchEnabled ? 'flash' : 'flash-outline'} size={24} />
          </Pressable>
        </View>

        <View style={styles.focusArea}>
          <View accessible accessibilityLabel={t('qrScanner.frameLabel')} style={styles.focusFrame}>
            <View style={[styles.corner, styles.cornerTopLeft]} />
            <View style={[styles.corner, styles.cornerTopRight]} />
            <View style={[styles.corner, styles.cornerBottomLeft]} />
            <View style={[styles.corner, styles.cornerBottomRight]} />
          </View>
        </View>

        <View style={[styles.panel, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
          {loading ? (
            <View accessibilityLiveRegion="polite" accessibilityState={{ busy: true }} style={styles.panelState}>
              <ActivityIndicator color={colors.primary} size="large" />
              <Text style={styles.panelTitle}>{t('qrScanner.checking')}</Text>
            </View>
          ) : null}

          {!loading && error ? (
            <View accessibilityLiveRegion="polite" style={styles.panelState}>
              <Ionicons color={colors.dangerText} name="alert-circle-outline" size={28} />
              <Text style={styles.errorText}>{error}</Text>
              <AppButton compact icon="scan-outline" label={t('qrScanner.scanAgain')} onPress={resetScanner} />
            </View>
          ) : null}

          {!loading && !error && preview && partyType ? (
            <View accessibilityLiveRegion="polite" style={styles.preview}>
              <View style={styles.previewHeader}>
                <View style={styles.previewIcon}>
                  <Ionicons color={colors.primaryText} name="airplane" size={24} />
                </View>
                <View style={styles.previewCopy}>
                  <Chip label={t(`travelParty.${partyType}`)} tone="success" />
                  <Text style={styles.previewTitle}>{preview.groupName}</Text>
                </View>
              </View>
              <Text numberOfLines={3} style={styles.previewDescription}>
                {preview.groupDescription || t('qrScanner.defaultDescription')}
              </Text>
              <AppButton
                icon={preview.alreadyMember ? 'open-outline' : 'people-outline'}
                label={preview.alreadyMember ? t('qrScanner.openTrip') : t('qrScanner.joinTrip')}
                loading={joining}
                onPress={() => void joinTrip()}
              />
              <AppButton compact label={t('qrScanner.scanAnother')} onPress={resetScanner} variant="ghost" />
            </View>
          ) : null}

          {!loading && !error && !preview ? (
            <View style={styles.panelState}>
              <Text style={styles.panelTitle}>{t('qrScanner.readyTitle')}</Text>
              <Text style={styles.panelMessage}>{t('qrScanner.readyMessage')}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  const cornerBase = {
    borderColor: colors.accent,
    height: 42,
    position: 'absolute' as const,
    width: 42,
  };

  return StyleSheet.create({
    container: { backgroundColor: colors.black, flex: 1 },
    corner: cornerBase,
    cornerBottomLeft: { borderBottomWidth: 5, borderLeftWidth: 5, bottom: 0, left: 0 },
    cornerBottomRight: { borderBottomWidth: 5, borderRightWidth: 5, bottom: 0, right: 0 },
    cornerTopLeft: { borderLeftWidth: 5, borderTopWidth: 5, left: 0, top: 0 },
    cornerTopRight: { borderRightWidth: 5, borderTopWidth: 5, right: 0, top: 0 },
    errorText: { color: colors.dangerText, fontSize: typography.small, lineHeight: 20, textAlign: 'center' },
    focusArea: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingVertical: spacing.lg },
    focusFrame: { height: 236, width: 236 },
    iconButton: {
      alignItems: 'center',
      backgroundColor: colors.overlay,
      borderRadius: radius.pill,
      height: 48,
      justifyContent: 'center',
      width: 48,
    },
    iconButtonActive: { backgroundColor: colors.primary },
    overlay: {
      bottom: 0,
      justifyContent: 'space-between',
      left: 0,
      position: 'absolute',
      right: 0,
      top: 0,
    },
    panel: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      gap: spacing.md,
      minHeight: 178,
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.lg,
    },
    panelMessage: { color: colors.textMuted, fontSize: typography.small, lineHeight: 20, textAlign: 'center' },
    panelState: { alignItems: 'center', gap: spacing.md, justifyContent: 'center' },
    panelTitle: { color: colors.text, fontSize: typography.heading, fontWeight: '900', textAlign: 'center' },
    permissionClose: {
      alignItems: 'center',
      backgroundColor: colors.surfaceWarm,
      borderRadius: radius.pill,
      height: 48,
      justifyContent: 'center',
      left: spacing.lg,
      position: 'absolute',
      width: 48,
    },
    permissionScreen: { backgroundColor: colors.background, flex: 1 },
    pressed: { opacity: 0.72, transform: [{ scale: 0.95 }] },
    preview: { gap: spacing.md },
    previewCopy: { flex: 1, gap: spacing.sm },
    previewDescription: { color: colors.textMuted, fontSize: typography.small, lineHeight: 20 },
    previewHeader: { alignItems: 'center', flexDirection: 'row', gap: spacing.md },
    previewIcon: {
      alignItems: 'center',
      backgroundColor: colors.primarySoft,
      borderRadius: radius.md,
      height: 52,
      justifyContent: 'center',
      width: 52,
    },
    previewTitle: { color: colors.text, fontSize: typography.heading, fontWeight: '900' },
    toolbar: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
    },
    toolbarTitle: {
      color: colors.white,
      fontSize: typography.heading,
      fontWeight: '900',
      textShadowColor: colors.overlay,
      textShadowOffset: { height: 1, width: 0 },
      textShadowRadius: 4,
    },
  });
}
