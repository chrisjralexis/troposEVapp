import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';

const CONNECTORS = ['CCS2', 'Type 2', 'CHAdeMO'];

const DETAILS: [string, string][] = [
  ['Make', 'Hyundai'],
  ['Model', 'Kona Electric'],
  ['Year', '2023'],
];

export default function VehicleScreen() {
  const { goHome } = useApp();
  const insets = useSafeAreaInsets();
  const [connector, setConnector] = useState('CCS2');

  return (
    <View style={[styles.container, { paddingTop: insets.top + 30, paddingBottom: insets.bottom + 40 }]}>
      <View style={styles.headerRow}>
        <Text style={styles.step}>STEP 2 OF 3 — VEHICLE</Text>
        <Pressable onPress={goHome} hitSlop={8}>
          <Text style={styles.skip}>Skip</Text>
        </Pressable>
      </View>
      <View style={styles.progressTrack}>
        <View style={styles.progressFill} />
      </View>

      <Text style={styles.title}>Add your vehicle</Text>
      <Text style={styles.subtitle}>Used to match connectors and estimate charging time. You can add it later.</Text>

      <View style={styles.card}>
        {DETAILS.map(([label, value]) => (
          <View key={label} style={[styles.row, styles.rowBorder]}>
            <Text style={styles.rowLabel}>{label}</Text>
            <Text style={styles.rowValue}>{value}</Text>
          </View>
        ))}
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Battery</Text>
          <Text style={styles.rowValueMono}>64 kWh</Text>
        </View>
        <View style={[styles.row, { borderBottomWidth: 0 }]}>
          <Text style={styles.rowLabel}>Registration</Text>
          <Text style={styles.rowValueMono}>G 4182</Text>
        </View>
      </View>

      <Text style={styles.connectorLabel}>CONNECTOR</Text>
      <View style={styles.connectorRow}>
        {CONNECTORS.map((c) => {
          const selected = c === connector;
          return (
            <Pressable
              key={c}
              style={[styles.connectorChip, selected && styles.connectorChipSelected]}
              onPress={() => setConnector(c)}
            >
              <Text style={[styles.connectorText, selected && styles.connectorTextSelected]}>{c}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.spacer} />
      <Pressable style={styles.saveBtn} onPress={goHome}>
        <Text style={styles.saveBtnText}>Save vehicle</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.screenBg,
    paddingHorizontal: 24,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  step: { fontFamily: fonts.mono.medium, fontSize: 10.5, letterSpacing: 1.5, color: colors.textFaint },
  skip: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.textMuted },
  progressTrack: { marginTop: 8, height: 3, borderRadius: 2, backgroundColor: colors.border },
  progressFill: { width: '66%', height: 3, borderRadius: 2, backgroundColor: colors.teal },
  title: {
    marginTop: 24,
    fontFamily: fonts.archivo.semibold,
    fontSize: 29,
    letterSpacing: -0.6,
    color: colors.textPrimary,
  },
  subtitle: {
    marginTop: 8,
    fontFamily: fonts.archivo.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
  },
  card: {
    marginTop: 24,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  rowLabel: { fontFamily: fonts.archivo.medium, fontSize: 15, color: colors.textMuted },
  rowValue: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary },
  rowValueMono: { fontFamily: fonts.mono.semibold, fontSize: 15, color: colors.textPrimary },
  connectorLabel: {
    marginTop: 20,
    fontFamily: fonts.mono.medium,
    fontSize: 11,
    letterSpacing: 1.2,
    color: colors.textMuted,
  },
  connectorRow: { marginTop: 10, flexDirection: 'row', gap: 8 },
  connectorChip: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    borderRadius: radii.md,
    alignItems: 'center',
  },
  connectorChipSelected: {
    borderWidth: 1.5,
    borderColor: colors.teal,
    backgroundColor: colors.tealTint,
  },
  connectorText: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.textMuted },
  connectorTextSelected: { color: colors.teal },
  spacer: { flex: 1 },
  saveBtn: {
    height: 54,
    borderRadius: radii.md,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 16, color: '#fff' },
});
