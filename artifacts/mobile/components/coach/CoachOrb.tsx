import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

export type OrbMood = 'happy' | 'listening' | 'thinking' | 'talking';

interface Props {
  size: number;
  mood: OrbMood;
  /** 0…1 voice level; drives the rings while listening. */
  level?: number;
  /** Rings pulse around the orb while listening or talking. */
  showRings?: boolean;
  reduceMotion?: boolean;
}

function Face({ mood, size }: { mood: OrbMood; size: number }) {
  const stroke = '#2A1260';
  const sw = 4.5;
  // Drawn on a 100×100 grid and scaled to the orb.
  return (
    <Svg width={size * 0.56} height={size * 0.56} viewBox="0 0 100 100">
      {mood === 'talking' ? (
        <>
          <Circle cx={30} cy={40} r={7} fill={stroke} />
          <Circle cx={70} cy={40} r={7} fill={stroke} />
          <Path d="M36 66 Q50 58 64 66 Q50 78 36 66 Z" fill={stroke} />
        </>
      ) : mood === 'listening' ? (
        <>
          <Path d="M18 42 Q30 52 42 42" stroke={stroke} strokeWidth={sw} strokeLinecap="round" fill="none" />
          <Path d="M58 42 Q70 52 82 42" stroke={stroke} strokeWidth={sw} strokeLinecap="round" fill="none" />
          <Path d="M40 66 Q50 74 60 66" stroke={stroke} strokeWidth={sw} strokeLinecap="round" fill="none" />
        </>
      ) : mood === 'thinking' ? (
        <>
          <Path d="M20 42 H40" stroke={stroke} strokeWidth={sw} strokeLinecap="round" />
          <Path d="M60 42 H80" stroke={stroke} strokeWidth={sw} strokeLinecap="round" />
          <Path d="M42 68 H58" stroke={stroke} strokeWidth={sw} strokeLinecap="round" />
        </>
      ) : (
        <>
          <Path d="M18 46 Q30 32 42 46" stroke={stroke} strokeWidth={sw} strokeLinecap="round" fill="none" />
          <Path d="M58 46 Q70 32 82 46" stroke={stroke} strokeWidth={sw} strokeLinecap="round" fill="none" />
          <Path d="M36 64 Q50 78 64 64" stroke={stroke} strokeWidth={sw} strokeLinecap="round" fill="none" />
        </>
      )}
    </Svg>
  );
}

/** The Bassera Coach: a glowing gradient orb with a face that follows the conversation. */
export function CoachOrb({
  size,
  mood,
  level = 0,
  showRings = false,
  reduceMotion = false,
}: Props) {
  const breath = useSharedValue(0);
  const ring = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(breath);
      breath.value = 0;
      return;
    }
    const duration = mood === 'thinking' ? 700 : 1600;
    breath.value = withRepeat(
      withSequence(
        withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
    );
    return () => cancelAnimation(breath);
  }, [breath, mood, reduceMotion]);

  useEffect(() => {
    ring.value = withTiming(level, { duration: 120 });
  }, [level, ring]);

  const orbStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + breath.value * 0.03 + ring.value * 0.04 }],
  }));
  const innerRing = useAnimatedStyle(() => ({
    opacity: 0.35 + ring.value * 0.4,
    transform: [{ scale: 1.18 + ring.value * 0.08 + breath.value * 0.02 }],
  }));
  const outerRing = useAnimatedStyle(() => ({
    opacity: 0.18 + ring.value * 0.3,
    transform: [{ scale: 1.42 + ring.value * 0.14 + breath.value * 0.04 }],
  }));

  const circle = { width: size, height: size, borderRadius: size / 2 };

  return (
    <View style={[styles.wrap, { width: size * 1.6, height: size * 1.6 }]}>
      {showRings && (
        <>
          <Animated.View style={[styles.ring, circle, outerRing]} />
          <Animated.View style={[styles.ring, circle, innerRing]} />
        </>
      )}
      <Animated.View style={[styles.glow, circle, orbStyle]}>
        <LinearGradient
          colors={['#FF9A4D', '#F0509E', '#9B4DFF', '#4B3BDB']}
          locations={[0, 0.32, 0.68, 1]}
          start={{ x: 0.15, y: 0.1 }}
          end={{ x: 0.9, y: 0.95 }}
          style={[styles.orb, circle]}
        >
          <LinearGradient
            colors={['rgba(255,255,255,0.35)', 'rgba(255,255,255,0)']}
            start={{ x: 0.3, y: 0 }}
            end={{ x: 0.5, y: 0.6 }}
            style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]}
          />
          <Face mood={mood} size={size} />
        </LinearGradient>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  ring: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: 'rgba(196,181,253,0.7)',
  },
  glow: {
    shadowColor: '#C084FC',
    shadowOpacity: 0.8,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 0 },
    elevation: 16,
  },
  orb: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
