import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { LiveDeferred } from '../components/live';

export default function DevicesScreen() {
  const { goPrivacy, devices, logOut } = useApp();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100 }]}
      showsVerticalScrollIndicator={false}
    >
      <LiveDeferred what="The devices and sign-ins list" />
      <View style={styles.headerRow}>
        <Pressable style={styles.backBtn} onPress={goPrivacy} hitSlop={6}>
          <Text style={styles.backChevron}>‹</Text>
        </Pressable>
        <Text style={styles.title}>Devices &amp; sign-ins</Text>
      </View>

      <View style={styles.list}>
        {devices.map((d) => (
          <View
            key={d.name}
            style={[
              styles.deviceCard,
              d.current && styles.deviceCardCurrent,
              d.unrecognised && styles.deviceCardUnrecognised,
            ]}
          >
            <View style={styles.deviceRow}>
              <View style={{ flex: 1 }}>
                <View style={styles.deviceNameRow}>
                  <Text style={styles.deviceName}>{d.name}</Text>
                  {!!d.tag && (
                    <Text
                      style={[
                        styles.deviceTag,
                        { color: d.unrecognised ? colors.dangerInk : d.current ? colors.teal : colors.textFaint },
                      ]}
                    >
                      {d.tag}
                    </Text>
                  )}
                </View>
                <Text style={styles.deviceMeta}>
                  {d.where} · {d.when}
                </Text>
              </View>
              {!!d.action && (
                <Text style={[styles.deviceAction, { color: d.unrecognised ? colors.danger : colors.teal }]}>
                  {d.action}
                </Text>
              )}
            </View>
          </View>
        ))}
      </View>

      <View style={styles.notice}>
        <View style={styles.noticeLabelRow}>
          <View style={styles.noticeDot} />
          <Text style={styles.noticeLabel}>NEW SIGN-IN 11 SEP</Text>
        </View>
        <Text style={styles.noticeBody}>
          A browser in Bridgetown signed in to your account. If that was not you, sign out everywhere and change your
          password.
        </Text>
      </View>

      <Pressable style={styles.signOutBtn} onPress={logOut}>
        <Text style={styles.signOutText}>Sign out of all devices</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.screenBg },
  content: { paddingHorizontal: 20, gap: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 44,
    height: 44,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backChevron: { fontSize: 20, lineHeight: 22, color: colors.textPrimary },
  title: { fontFamily: fonts.archivo.semibold, fontSize: 22, letterSpacing: -0.44, color: colors.textPrimary, flexShrink: 1 },
  list: { gap: 8 },
  deviceCard: {
    paddingVertical: 15,
    paddingHorizontal: 16,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
  },
  deviceCardCurrent: { borderWidth: 1.5, borderColor: colors.teal },
  deviceCardUnrecognised: { borderColor: colors.dangerBorder },
  deviceRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  deviceNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  deviceName: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textPrimary },
  deviceTag: { fontFamily: fonts.mono.semibold, fontSize: 9.5, letterSpacing: 1 },
  deviceMeta: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textFaint },
  deviceAction: { fontFamily: fonts.archivo.semibold, fontSize: 12.5 },
  notice: {
    paddingVertical: 14,
    paddingHorizontal: 15,
    backgroundColor: colors.amberTint,
    borderWidth: 1,
    borderColor: colors.amberBorder,
    borderRadius: 13,
  },
  noticeLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noticeDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: colors.amberDot },
  noticeLabel: { fontFamily: fonts.mono.semibold, fontSize: 10.5, letterSpacing: 1.3, color: colors.amberInk },
  noticeBody: { marginTop: 7, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18.5, color: colors.amberInk2 },
  signOutBtn: {
    height: 50,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.danger },
});
