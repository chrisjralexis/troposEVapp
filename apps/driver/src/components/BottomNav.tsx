import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../theme';
import { Screen, useApp } from '../state/AppState';

const ON = colors.textPrimary;
const OFF = colors.navOff;

/** Account tab reads active across all of its sub-pages. */
const ACCOUNT_SCREENS: Screen[] = [
  'account',
  'wallet',
  'topup',
  'rewards',
  'garage',
  'homecharge',
  'ev',
  'analytics',
  'permissions',
  'privacy',
  'sessions',
  'connect',
  'consent',
];

export default function BottomNav() {
  const { screen, goHome, goMap, goScan, goSession, goHistory, goAccount, sessionOpen } = useApp();
  const insets = useSafeAreaInsets();

  const homeColor = screen === 'home' ? ON : OFF;
  const mapColor = screen === 'map' || screen === 'station' ? ON : OFF;
  const historyColor = screen === 'history' ? ON : OFF;
  const accountColor = ACCOUNT_SCREENS.includes(screen) ? ON : OFF;

  return (
    <View style={[styles.bar, { height: 68 + insets.bottom, paddingBottom: insets.bottom }]}>
      <Pressable style={styles.item} onPress={goHome}>
        <View style={[styles.squareIcon, { borderColor: homeColor }]} />
        <Text style={[styles.label, { color: homeColor }]}>Home</Text>
      </Pressable>
      <Pressable style={styles.item} onPress={goMap}>
        <View style={[styles.circleIcon, { borderColor: mapColor }]} />
        <Text style={[styles.label, { color: mapColor }]}>Map</Text>
      </Pressable>
      <Pressable style={styles.item} onPress={sessionOpen ? goSession : goScan} accessibilityRole="button" accessibilityLabel={sessionOpen ? 'Open your charging session' : 'Charge: scan a charger'}>
        <View style={styles.qrButton}>
          <Text style={styles.qrText}>QR</Text>
        </View>
        <Text style={[styles.label, { color: colors.teal }]}>Charge</Text>
      </Pressable>
      <Pressable style={styles.item} onPress={goHistory}>
        <View style={styles.barsIcon}>
          <View style={[styles.bar1, { backgroundColor: historyColor }]} />
          <View style={[styles.bar1, { backgroundColor: historyColor }]} />
          <View style={[styles.bar1, { backgroundColor: historyColor }]} />
        </View>
        <Text style={[styles.label, { color: historyColor }]}>History</Text>
      </Pressable>
      <Pressable style={styles.item} onPress={goAccount}>
        <View style={[styles.circleIcon, { borderColor: accountColor }]} />
        <Text style={[styles.label, { color: accountColor }]}>Account</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(246,245,242,0.96)',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    paddingTop: 11,
    paddingHorizontal: 6,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
    minHeight: 44,
  },
  squareIcon: {
    width: 17,
    height: 17,
    borderRadius: 4,
    borderWidth: 2,
  },
  circleIcon: {
    width: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 2,
  },
  barsIcon: {
    width: 17,
    height: 17,
    justifyContent: 'space-between',
  },
  bar1: {
    width: 17,
    height: 3,
    borderRadius: 2,
  },
  qrButton: {
    width: 44,
    height: 44,
    marginTop: -6,
    borderRadius: 14,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrText: {
    fontFamily: fonts.mono.semibold,
    fontSize: 9,
    color: '#fff',
  },
  label: {
    fontFamily: fonts.archivo.semibold,
    fontSize: 10,
  },
});
