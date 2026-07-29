import { Ionicons } from '@expo/vector-icons';
import type { PropsWithChildren } from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReducedMotion } from '../hooks/useReducedMotion';
import { radius, shadows, spacing, typography, type ThemeColors } from '../theme/tokens';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useLanguage } from './LanguageContext';
import { useAppTheme } from './ThemeContext';

export type ToastTone = 'success' | 'error' | 'info';

type ToastOptions = {
  duration?: number;
  tone?: ToastTone;
};

type ToastItem = {
  duration: number;
  id: number;
  message: string;
  tone: ToastTone;
};

type ToastContextValue = {
  dismissToast: () => void;
  showToast: (message: string, options?: ToastOptions) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);
const DEFAULT_DURATION = 3200;

const toneIcons: Record<ToastTone, keyof typeof Ionicons.glyphMap> = {
  error: 'alert-circle',
  info: 'information-circle',
  success: 'checkmark-circle',
};

export function ToastProvider({ children }: PropsWithChildren) {
  const { colors } = useAppTheme();
  const { t } = useLanguage();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const reveal = useRef(new Animated.Value(0)).current;
  const nextId = useRef(0);
  const [toast, setToast] = useState<ToastItem | null>(null);

  const dismissToast = useCallback((toastId?: number) => {
    const remove = () => {
      setToast((current) => (
        toastId === undefined || current?.id === toastId ? null : current
      ));
    };

    reveal.stopAnimation();
    if (reducedMotion !== false) {
      reveal.setValue(0);
      remove();
      return;
    }

    Animated.timing(reveal, {
      duration: 160,
      toValue: 0,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) remove();
    });
  }, [reducedMotion, reveal]);

  const showToast = useCallback((message: string, options: ToastOptions = {}) => {
    const trimmedMessage = message.trim();
    if (!trimmedMessage) return;

    reveal.stopAnimation();
    reveal.setValue(reducedMotion === false ? 0 : 1);
    nextId.current += 1;
    setToast({
      duration: options.duration ?? DEFAULT_DURATION,
      id: nextId.current,
      message: trimmedMessage,
      tone: options.tone ?? 'info',
    });
  }, [reducedMotion, reveal]);

  useEffect(() => {
    if (!toast) return;

    if (reducedMotion === false) {
      Animated.spring(reveal, {
        damping: 16,
        mass: 0.7,
        stiffness: 190,
        toValue: 1,
        useNativeDriver: true,
      }).start();
    } else {
      reveal.setValue(1);
    }

    const timer = setTimeout(() => dismissToast(toast.id), toast.duration);
    return () => clearTimeout(timer);
  }, [dismissToast, reducedMotion, reveal, toast]);

  const value = useMemo<ToastContextValue>(() => ({
    dismissToast: () => dismissToast(),
    showToast,
  }), [dismissToast, showToast]);

  const tone = toast?.tone ?? 'info';
  const toneStyle = tone === 'success'
    ? styles.success
    : tone === 'error'
      ? styles.error
      : styles.info;
  const toneTextStyle = tone === 'success'
    ? styles.successText
    : tone === 'error'
      ? styles.errorText
      : styles.infoText;

  return (
    <ToastContext.Provider value={value}>
      <View style={styles.root}>
        {children}
        {toast ? (
          <View
            pointerEvents="box-none"
            style={[styles.layer, { top: Math.max(insets.top, spacing.sm) }]}
          >
            <Animated.View
              accessibilityLiveRegion={tone === 'error' ? 'assertive' : 'polite'}
              accessibilityRole="alert"
              style={[
                styles.toast,
                toneStyle,
                {
                  opacity: reveal,
                  transform: [{
                    translateY: reveal.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-18, 0],
                    }),
                  }],
                },
              ]}
            >
              <View style={[styles.icon, toneStyle]}>
                <Ionicons color={toneTextStyle.color} name={toneIcons[tone]} size={23} />
              </View>
              <Text style={[styles.message, toneTextStyle]}>{toast.message}</Text>
              <Pressable
                accessibilityLabel={t('toast.dismiss')}
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => dismissToast(toast.id)}
                style={({ pressed }) => [styles.dismiss, pressed && styles.pressed]}
              >
                <Ionicons color={toneTextStyle.color} name="close" size={20} />
              </Pressable>
            </Animated.View>
          </View>
        ) : null}
      </View>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within ToastProvider');
  return context;
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    dismiss: { alignItems: 'center', borderRadius: radius.pill, height: 36, justifyContent: 'center', width: 36 },
    error: { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
    errorText: { color: colors.dangerText },
    icon: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, height: 40, justifyContent: 'center', width: 40 },
    info: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
    infoText: { color: colors.primaryText },
    layer: { alignItems: 'center', left: 0, paddingHorizontal: spacing.lg, position: 'absolute', right: 0, zIndex: 1000 },
    message: { flex: 1, fontSize: typography.small, fontWeight: '800', lineHeight: 20 },
    pressed: { opacity: 0.65 },
    root: { flex: 1 },
    success: { backgroundColor: colors.successSoft, borderColor: colors.success },
    successText: { color: colors.successText },
    toast: {
      alignItems: 'center',
      borderRadius: radius.lg,
      borderWidth: 1,
      flexDirection: 'row',
      gap: spacing.sm,
      maxWidth: 520,
      minHeight: 64,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      width: '100%',
      ...shadows,
    },
  });
}
