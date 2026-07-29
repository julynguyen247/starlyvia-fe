import type { PropsWithChildren, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '../context/ThemeContext';
import { spacing, type ThemeColors } from '../theme/tokens';
import { useThemedStyles } from '../theme/useThemedStyles';
import { DreamyBackdrop } from './DreamyBackdrop';

type Props = PropsWithChildren<{
  scroll?: boolean;
  scrollEnabled?: boolean;
  bottomInset?: boolean;
  safeTop?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  refreshEnabled?: boolean;
  footer?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}>;

export function Screen({
  children,
  scroll = true,
  scrollEnabled = true,
  bottomInset = true,
  safeTop = true,
  refreshing,
  onRefresh,
  refreshEnabled = true,
  footer,
  contentStyle,
}: Props) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const bottomPadding = bottomInset ? Math.max(insets.bottom, spacing.xl) : spacing.xl;

  const content = scroll ? (
    <ScrollView
      alwaysBounceVertical={false}
      contentContainerStyle={[
        styles.content,
        {
          paddingBottom: bottomPadding,
          paddingTop: safeTop ? Math.max(insets.top, spacing.lg) : spacing.lg,
        },
        contentStyle,
      ]}
      keyboardShouldPersistTaps="handled"
      scrollEnabled={scrollEnabled}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            colors={[colors.primary]}
            enabled={refreshEnabled}
            onRefresh={onRefresh}
            refreshing={refreshing ?? false}
            tintColor={colors.primary}
          />
        ) : undefined
      }
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    children
  );

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      <DreamyBackdrop />
      {content}
      {footer}
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
  container: { backgroundColor: colors.background, flex: 1 },
  content: { gap: spacing.lg, paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  });
}
