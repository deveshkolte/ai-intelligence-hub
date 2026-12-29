import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as Updates from 'expo-updates';
import { isOtaSupported, reloadForOtaUpdate } from '@/lib/updater';
import { DS } from '@/lib/theme';

/**
 * Listens to Expo's native OTA state machine (driven by checkAutomatically: ON_LOAD
 * and manual checks in Library → Stats). Shows a flat restart bar ONLY when a
 * downloaded update is pending.
 */
export function UpdateBanner() {
  const insets = useSafeAreaInsets();
  const { isUpdatePending } = Updates.useUpdates();

  if (!isOtaSupported() || !isUpdatePending) return null;

  return (
    <Pressable
      onPress={() => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        void reloadForOtaUpdate();
      }}
      style={[styles.banner, { bottom: 68 + insets.bottom }]}
      accessibilityRole="button"
      accessibilityLabel="Update ready, tap to restart app"
    >
      <View style={styles.left}>
        <Ionicons name="download-outline" size={16} color={DS.canvas} />
        <Text style={styles.text}>APP UPDATE READY · TAP TO RESTART</Text>
      </View>
      <Ionicons name="refresh" size={16} color={DS.canvas} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: DS.lilac,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: DS.canvas,
    zIndex: 50,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  text: {
    color: DS.canvas,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
});
