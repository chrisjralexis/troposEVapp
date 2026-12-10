// C.9.4.6: the driver's MANUAL home-charging log. Everything shown here was typed by the driver: it carries a MANUAL
// tag, is never merged into the measured public-charging figures, and costs are listed per currency. Tropos has no
// home charger connection; that remains a separate, future source.
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { Card, SectionLabel } from './ui';
import { parseHomeChargingForm, type HomeChargingForm } from '../state/liveMapping';

// Most home charging is overnight: until 22:00 the default is last night's charge, so the default is never in the future.
const defaultDate = () => { const d = new Date(); if (d.getHours() < 22) d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const money = (minor: number) => (minor / 100).toFixed(2);

export default function HomeChargingLog({ defaultCurrency }: { defaultCurrency: string | null }) {
  const { homeCharging, homeChargingUnavailable, addHomeCharging, deleteHomeCharging } = useApp();
  const blank: HomeChargingForm = { date: defaultDate(), start: '22:00', end: '', kwh: '', cost: '', currency: defaultCurrency ?? '', note: '' };
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<HomeChargingForm>(blank);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof HomeChargingForm) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    const r = parseHomeChargingForm(f);
    if ('error' in r) { setErr(r.error); return; }
    setBusy(true); setErr(null);
    const e = await addHomeCharging(r.entry);
    setBusy(false);
    if (e) { setErr(e); return; }
    setF(blank); setOpen(false);
  };

  const t = homeCharging?.totals;
  return (
    <View accessibilityLabel="Your home charging log, entered by you">
      <View style={styles.head}>
        <SectionLabel>MY HOME CHARGING LOG</SectionLabel>
        <View style={styles.tag}><Text style={styles.tagText}>MANUAL</Text></View>
      </View>
      <Card>
        <View style={styles.pad}>
          <Text style={styles.lead}>Keep your own record of charging at home. Tropos does not measure home charging; these entries are yours and are never added to your public-charging figures.</Text>
          {homeChargingUnavailable ? <Text style={styles.error}>Your log could not be loaded. Pull to refresh or try again later.</Text> : null}
          {t && t.entries > 0 ? (
            <View style={styles.totals}>
              <Text style={styles.total}>{t.entries} {t.entries === 1 ? 'entry' : 'entries'} · {t.energyKwh == null ? '—' : `${t.energyKwh.toFixed(1)} kWh`}</Text>
              <Text style={styles.totalSub}>
                {t.costByCurrency.length ? t.costByCurrency.map((c) => `${c.currency} ${money(c.costMinor)}`).join(' · ') : 'No costs recorded'}
                {t.uncostedEntries ? ` · ${t.uncostedEntries} without a cost` : ''}
              </Text>
            </View>
          ) : homeCharging ? <Text style={styles.empty}>No entries yet.</Text> : null}
        </View>
        {(homeCharging?.data ?? []).slice(0, 10).map((e) => (
          <View key={e.id} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{new Date(e.startedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · {e.energyKwh.toFixed(1)} kWh</Text>
              <Text style={styles.rowSub}>{e.costMinor != null && e.currency ? `${e.currency} ${money(e.costMinor)}` : 'No cost recorded'}{e.note ? ` · ${e.note}` : ''}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Delete the entry of ${e.energyKwh} kWh`} hitSlop={8}
              onPress={async () => { const m = await deleteHomeCharging(e.id); if (m) setErr(m); }}>
              <Text style={styles.delete}>Delete</Text>
            </Pressable>
          </View>
        ))}
        <View style={styles.pad}>
          {open ? (
            <View>
              <View style={styles.twoCol}>
                <Field label="Date" value={f.date} onChange={set('date')} placeholder="YYYY-MM-DD" />
                <Field label="Energy (kWh)" value={f.kwh} onChange={set('kwh')} placeholder="e.g. 18.5" numeric />
              </View>
              <View style={styles.twoCol}>
                <Field label="Start" value={f.start} onChange={set('start')} placeholder="HH:MM" />
                <Field label="End (optional)" value={f.end} onChange={set('end')} placeholder="HH:MM" />
              </View>
              <View style={styles.twoCol}>
                <Field label="Cost (optional)" value={f.cost} onChange={set('cost')} placeholder="e.g. 17.60" numeric />
                <Field label="Currency" value={f.currency} onChange={set('currency')} placeholder="XCD" />
              </View>
              <Field label="Note (optional)" value={f.note} onChange={set('note')} placeholder="e.g. overnight, off-peak" />
              {err ? <Text style={styles.error} accessibilityLiveRegion="polite">{err}</Text> : null}
              <View style={styles.actions}>
                <Pressable style={styles.secondary} onPress={() => { setOpen(false); setErr(null); }}><Text style={styles.secondaryText}>Cancel</Text></Pressable>
                <Pressable style={styles.primary} onPress={save} disabled={busy} accessibilityRole="button">
                  {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Save entry</Text>}
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable style={styles.primary} onPress={() => setOpen(true)} accessibilityRole="button"><Text style={styles.primaryText}>Add a home charge</Text></Pressable>
          )}
          {!open && err ? <Text style={styles.error}>{err}</Text> : null}
        </View>
      </Card>
    </View>
  );
}

function Field({ label, value, onChange, placeholder, numeric }: { label: string; value: string; onChange: (v: string) => void; placeholder: string; numeric?: boolean }) {
  return (
    <View style={{ marginTop: 12, flex: 1 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.textFaint} accessibilityLabel={label}
        keyboardType={numeric ? 'decimal-pad' : 'default'} autoCapitalize="none" style={styles.input} />
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.border },
  tagText: { fontFamily: fonts.mono.medium, fontSize: 9.5, letterSpacing: 1, color: colors.textMuted },
  pad: { padding: 16 },
  lead: { fontFamily: fonts.archivo.regular, fontSize: 13, lineHeight: 19, color: colors.textMuted },
  totals: { marginTop: 12 },
  total: { fontFamily: fonts.archivo.semibold, fontSize: 16, color: colors.textPrimary },
  totalSub: { marginTop: 2, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textMuted },
  empty: { marginTop: 12, fontFamily: fonts.archivo.regular, fontSize: 13, color: colors.textFaint },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border, gap: 12 },
  rowTitle: { fontFamily: fonts.archivo.medium, fontSize: 14.5, color: colors.textPrimary },
  rowSub: { marginTop: 2, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textMuted },
  delete: { fontFamily: fonts.archivo.semibold, fontSize: 13, color: colors.dangerInk },
  twoCol: { flexDirection: 'row', gap: 10 },
  fieldLabel: { fontFamily: fonts.archivo.medium, fontSize: 12.5, color: colors.textMuted, marginBottom: 6 },
  input: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardBg, paddingHorizontal: 12, fontFamily: fonts.archivo.regular, fontSize: 15, color: colors.textPrimary },
  error: { marginTop: 12, fontFamily: fonts.archivo.medium, fontSize: 13, lineHeight: 18, color: colors.dangerInk },
  actions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  primary: { flex: 1, height: 48, borderRadius: radii.md, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: '#fff' },
  secondary: { flex: 1, height: 48, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary },
});
