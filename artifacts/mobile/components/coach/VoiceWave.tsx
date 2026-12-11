import React from 'react';
import { StyleSheet, View } from 'react-native';

/** Bar heights (0…1) for a symmetric voice waveform, tallest in the middle. */
const SHAPE = [
  0.25, 0.4, 0.3, 0.55, 0.45, 0.7, 0.5, 0.85, 0.6, 1, 0.75, 0.9, 0.55, 0.8, 0.45,
  0.65, 0.35, 0.5, 0.3, 0.4, 0.2,
];

interface Props {
  /** 0…1 live level; 0 shows a flat, resting wave. */
  level: number;
  height?: number;
  bars?: number;
  color?: string;
  /** Changes every frame of metering so neighbouring bars move differently. */
  seed?: number;
}

/** A live waveform that follows the microphone level. */
export function VoiceWave({
  level,
  height = 44,
  bars = SHAPE.length,
  color = '#C4B5FD',
  seed = 0,
}: Props) {
  return (
    <View style={[styles.row, { height }]} accessible={false}>
      {Array.from({ length: bars }, (_, index) => {
        const base = SHAPE[index % SHAPE.length];
        const jitter = 0.75 + 0.25 * Math.abs(Math.sin(seed * 1.7 + index * 2.3));
        const value = Math.max(0.12, base * Math.max(level, 0.08) * jitter);
        return (
          <View
            key={index}
            style={[
              styles.bar,
              { height: height * value, backgroundColor: color },
            ]}
          />
        );
      })}
    </View>
  );
}

interface PlaybackProps {
  /** 0…1 of the reply already spoken. */
  progress: number;
  height?: number;
  bars?: number;
  playedColor: string;
  restColor: string;
}

/** A static waveform that fills in as the coach's reply is read aloud. */
export function PlaybackWave({
  progress,
  height = 22,
  bars = 34,
  playedColor,
  restColor,
}: PlaybackProps) {
  return (
    <View style={[styles.row, styles.playback, { height }]}>
      {Array.from({ length: bars }, (_, index) => {
        const base = 0.3 + 0.7 * Math.abs(Math.sin(index * 1.3) * Math.cos(index * 0.7));
        const played = index / bars < progress;
        return (
          <View
            key={index}
            style={[
              styles.thinBar,
              {
                height: height * base,
                backgroundColor: played ? playedColor : restColor,
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  bar: { width: 4, borderRadius: 2 },
  playback: { flex: 1, gap: 2.5, justifyContent: 'space-between' },
  thinBar: { width: 2.5, borderRadius: 1.5 },
});
