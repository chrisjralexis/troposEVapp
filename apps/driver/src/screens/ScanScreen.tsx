import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { CodeEntry } from '../components/live';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../theme';
import { useApp } from '../state/AppState';

export default function ScanScreen() {
  const { live } = useApp();
  return live ? <LiveScan /> : <DemoScan />;
}

interface Resolved { siteId: string; siteName: string; chargerId: string; ocppId: string; connectorNo: number; standard: string; powerKw: number | null; status: string; startable: boolean }

/** Live: scan the charger's QR (native camera) or type its code (web / no camera), resolve it with
 *  Tropos Core, then start on exactly that charger and connector. */
function LiveScan() {
  const { goStation, liveDriver, startScanned, startSession, selectedSite, priceKwh, currencyLabel } = useApp();
  const insets = useSafeAreaInsets();
  const [perm, requestPerm] = useCameraPermissions();
  const [found, setFound] = useState<Resolved | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const native = Platform.OS !== 'web';

  const resolve = async (code: string) => {
    if (lock.current || !code.trim()) return;
    lock.current = true;
    const r = await liveDriver.resolveCode(code.trim());
    setFound(r);
    lock.current = false;
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 30 }]}>
      <View style={styles.topRow}>
        <Pressable style={styles.backBtn} onPress={goStation} accessibilityLabel="Back">
          <Text style={styles.backChevron}>‹</Text>
        </Pressable>
        <Text style={styles.topLabel}>SCAN CHARGER QR</Text>
        <View style={{ width: 44 }} />
      </View>
      <View style={styles.middle}>
        {native && perm?.granted && !found ? (
          <View style={styles.qrBox}>
            <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={(r) => void resolve(r.data)} />
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />
          </View>
        ) : null}
        {native && !perm?.granted && !found ? (
          <Pressable style={[styles.startBtn, { paddingHorizontal: 22 }]} onPress={() => void requestPerm()} accessibilityRole="button">
            <Text style={styles.startBtnText}>Allow camera to scan</Text>
          </Pressable>
        ) : null}
        {!found ? <CodeEntry onSubmit={(c) => void resolve(c)} /> : null}
        {found ? (
          <Text style={styles.caption}>{found.siteName} · {found.ocppId} · connector {found.connectorNo}</Text>
        ) : (
          <Text style={styles.caption}>The code is on the charger's label, e.g. a QR code or "GND-REAP-GRANDA-01".</Text>
        )}
      </View>
      {found ? (
        <View style={styles.bottom}>
          <View style={styles.infoCard}>
            <InfoRow label="Charger" value={`${found.ocppId} · ${found.standard}`} />
            <InfoRow label="Power" value={found.powerKw == null ? '—' : `${found.powerKw} kW`} />
            <InfoRow label="Tariff" value={`${priceKwh} ${currencyLabel}/kWh`} />
            <InfoRow label="Status" value={found.status.toUpperCase()} last />
          </View>
          <Pressable
            style={[styles.startBtn, (!found.startable || busy) && { opacity: 0.5 }]}
            disabled={!found.startable || busy}
            accessibilityRole="button"
            onPress={async () => {
              setBusy(true);
              await startScanned(found);
              setBusy(false);
            }}
          >
            <Text style={styles.startBtnText}>{found.startable ? 'Start charging' : 'This connector is not available'}</Text>
          </Pressable>
          <Pressable onPress={() => setFound(null)} accessibilityRole="button"><Text style={styles.holdCaption}>Scan a different charger</Text></Pressable>
        </View>
      ) : (
        <View style={styles.bottom}>
          <View style={styles.infoCard}>
            <InfoRow label="Selected station" value={selectedSite.name} />
            <InfoRow label="Tariff" value={`${priceKwh} ${currencyLabel}/kWh`} last />
          </View>
          <Pressable style={styles.startBtn} onPress={startSession} accessibilityRole="button">
            <Text style={styles.startBtnText}>Start charging</Text>
          </Pressable>
          <Text style={styles.holdCaption}>Without a code, Tropos picks a free compatible connector at the selected station.</Text>
        </View>
      )}
    </View>
  );
}

function DemoScan() {
  const { goStation, startSession, priceKwh, currencyLabel, hold } = useApp();
  const insets = useSafeAreaInsets();
  const sweep = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(sweep, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(sweep, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [sweep]);

  const translateY = sweep.interpolate({ inputRange: [0, 1], outputRange: [-120, 120] });

  return (
    <View style={[styles.container, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 30 }]}>
      <View style={styles.topRow}>
        <Pressable style={styles.backBtn} onPress={goStation}>
          <Text style={styles.backChevron}>‹</Text>
        </Pressable>
        <Text style={styles.topLabel}>SCAN CHARGER QR</Text>
        <View style={{ width: 44 }} />
      </View>

      <View style={styles.middle}>
        <View style={styles.qrBox}>
          <Animated.View style={[styles.sweep, { transform: [{ translateY }] }]}>
            <LinearGradient
              colors={['transparent', 'rgba(227,229,44,0.28)', 'transparent']}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
          <View style={[styles.corner, styles.cornerTL]} />
          <View style={[styles.corner, styles.cornerTR]} />
          <View style={[styles.corner, styles.cornerBL]} />
          <View style={[styles.corner, styles.cornerBR]} />
        </View>
        <Text style={styles.caption}>
          Point at the QR code on the charger. Works offline — the session syncs when signal returns.
        </Text>
      </View>

      <View style={styles.bottom}>
        <View style={styles.infoCard}>
          <InfoRow label="Charger" value="GND-GA-01 · CCS2" />
          <InfoRow label="Tariff" value={`${priceKwh} ${currencyLabel}/kWh`} />
          <InfoRow label="Pay with" value="Visa ···· 4417" last />
        </View>
        <Pressable style={styles.startBtn} onPress={startSession}>
          <Text style={styles.startBtnText}>Start charging</Text>
        </Pressable>
        <Text style={styles.holdCaption}>
          An authorisation hold of {hold} {currencyLabel} is placed, then adjusted to the final amount.
        </Text>
      </View>
    </View>
  );
}

function InfoRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.infoRow, !last && { marginBottom: 11 }]}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.tealDeepest },
  topRow: { paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: { width: 44, height: 44, borderWidth: 1, borderColor: colors.tealBorderDark, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  backChevron: { fontSize: 20, color: colors.textOnDark },
  topLabel: { fontFamily: fonts.mono.medium, fontSize: 10.5, letterSpacing: 1.5, color: colors.textOnDarkMuted },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 22, paddingHorizontal: 28 },
  qrBox: { width: 236, height: 236, borderRadius: 22, backgroundColor: colors.tealSurfaceDark, overflow: 'hidden' },
  sweep: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 236,
  },
  corner: { position: 'absolute', width: 30, height: 30, borderColor: colors.lime },
  cornerTL: { top: 14, left: 14, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 8 },
  cornerTR: { top: 14, right: 14, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 8 },
  cornerBL: { bottom: 14, left: 14, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 8 },
  cornerBR: { bottom: 14, right: 14, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 8 },
  caption: { textAlign: 'center', fontFamily: fonts.archivo.regular, fontSize: 14.5, lineHeight: 21, color: colors.textOnDarkMuted, maxWidth: 250 },
  bottom: { paddingHorizontal: 20, gap: 10 },
  infoCard: { backgroundColor: colors.tealSurfaceDark, borderWidth: 1, borderColor: colors.tealBorderDarker, borderRadius: 14, padding: 16 },
  infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  infoLabel: { fontFamily: fonts.archivo.medium, fontSize: 13.5, color: colors.textOnDarkMuted },
  infoValue: { fontFamily: fonts.mono.semibold, fontSize: 13.5, color: colors.textOnDark },
  startBtn: { height: 56, borderRadius: 13, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  startBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 16.5, color: colors.teal },
  holdCaption: { textAlign: 'center', fontFamily: fonts.archivo.regular, fontSize: 12, color: colors.textFaintDark },
});
