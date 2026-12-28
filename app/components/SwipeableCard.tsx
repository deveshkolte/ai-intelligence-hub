import React, { useRef } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { DS } from '@/lib/theme';

const SWIPE_THRESHOLD = 92;

export function SwipeableCard({
  children,
  onSwipeRight,
  onSwipeLeft,
  rightLabel = 'SAVE',
  leftLabel = 'READ',
  rightIcon = 'bookmark',
  leftIcon = 'checkmark',
}: {
  children: React.ReactNode;
  onSwipeRight: () => void;
  onSwipeLeft: () => void;
  rightLabel?: string;
  leftLabel?: string;
  rightIcon?: React.ComponentProps<typeof Ionicons>['name'];
  leftIcon?: React.ComponentProps<typeof Ionicons>['name'];
}) {
  const translateX = useRef(new Animated.Value(0)).current;
  const triggeredRef = useRef(false);

  const onSwipeRightRef = useRef(onSwipeRight);
  const onSwipeLeftRef = useRef(onSwipeLeft);
  onSwipeRightRef.current = onSwipeRight;
  onSwipeLeftRef.current = onSwipeLeft;

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) =>
        Math.abs(gs.dx) > 16 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.6,
      onPanResponderGrant: () => {
        triggeredRef.current = false;
      },
      onPanResponderMove: (_, gs) => {
        const clamped = Math.max(-132, Math.min(132, gs.dx));
        translateX.setValue(clamped);
        if (!triggeredRef.current && Math.abs(gs.dx) >= SWIPE_THRESHOLD) {
          triggeredRef.current = true;
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dx >= SWIPE_THRESHOLD) {
          onSwipeRightRef.current();
        } else if (gs.dx <= -SWIPE_THRESHOLD) {
          onSwipeLeftRef.current();
        }
        Animated.spring(translateX, {
          toValue: 0,
          useNativeDriver: true,
          bounciness: 6,
          speed: 20,
        }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(translateX, {
          toValue: 0,
          useNativeDriver: true,
          speed: 20,
        }).start();
      },
    }),
  ).current;

  return (
    <View style={styles.wrap}>
      <View style={styles.underlay} accessible={false}>
        <View style={[styles.side, styles.sideLeft]}>
          <Ionicons name={rightIcon} size={18} color={DS.ink} />
          <Text style={styles.sideText}>{rightLabel}</Text>
        </View>
        <View style={[styles.side, styles.sideRight]}>
          <Text style={styles.sideText}>{leftLabel}</Text>
          <Ionicons name={leftIcon} size={18} color={DS.ink} />
        </View>
      </View>

      <Animated.View
        style={{ transform: [{ translateX }] }}
        {...panResponder.panHandlers}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: DS.canvas,
  },
  underlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  side: {
    width: '50%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 22,
  },
  sideLeft: {
    backgroundColor: DS.violet,
    justifyContent: 'flex-start',
  },
  sideRight: {
    backgroundColor: DS.fuchsia,
    justifyContent: 'flex-end',
  },
  sideText: {
    color: DS.ink,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.2,
  },
});
