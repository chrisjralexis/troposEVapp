import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';

export default function DeclinedSheet() {
  const { declinedOpen, closeDeclined, payFromBalance, goWallet, hold, balance, currencyLabel } = useApp();

  return (
    <Modal visible={declinedOpen} transparent animationType="fade" onRequestClose={closeDeclined}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={closeDeclined} />
        <View style={styles.sheet}>
          <View style={styles.grabber} />

          <View style={styles.statusRow}>
            <View style={styles.statusDot} />
            <Text style={styles.statusText}>AUTHORISATION DECLINED</Text>
          </View>

          <Text style={styles.heading}>
            We couldn&rsquo;t hold {hold} {currencyLabel} on your card
          </Text>
          <Text style={styles.body}>
            Your bank declined the pre-authorisation for Visa ···· 4417. Nothing has been charged and the charger is
            still reserved for you for 4 minutes.
          </Text>

          <View style={styles.actions}>
            <Pressable style={styles.primaryBtn} onPress={payFromBalance}>
              <Text style={styles.primaryBtnText}>
                Use wallet balance ({balance} {currencyLabel})
              </Text>
            </Pressable>
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => {
                closeDeclined();
                goWallet();
              }}
            >
              <Text style={styles.secondaryBtnText}>Choose another card</Text>
            </Pressable>
            <Pressable style={styles.cancelBtn} onPress={closeDeclined}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(10,37,39,0.6)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.screenBg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 40,
  },
  grabber: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
    alignSelf: 'center',
    marginBottom: 18,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: colors.danger },
  statusText: { fontFamily: fonts.mono.semibold, fontSize: 10.5, letterSpacing: 1.35, color: colors.dangerInk },
  heading: {
    marginTop: 13,
    fontFamily: fonts.archivo.semibold,
    fontSize: 25,
    lineHeight: 29,
    letterSpacing: -0.5,
    color: colors.textPrimary,
  },
  body: { marginTop: 10, fontFamily: fonts.archivo.regular, fontSize: 14, lineHeight: 21, color: colors.textMuted },
  actions: { marginTop: 18, gap: 9 },
  primaryBtn: {
    height: 54,
    borderRadius: radii.md,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 15.5, color: '#fff' },
  secondaryBtn: {
    height: 54,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 15.5, color: colors.textPrimary },
  cancelBtn: { height: 48, alignItems: 'center', justifyContent: 'center' },
  cancelBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textMuted },
});
