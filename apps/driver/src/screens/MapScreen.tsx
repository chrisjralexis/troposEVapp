import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { DerivedSite, NETWORKS } from '../data/sites';
import TroposMapView from '../components/TroposMapView';
import { StaleSitesBanner } from '../components/live';

function statusLabel(s: DerivedSite) {
  if (s.status === 'planned') return { text: 'Planned', color: colors.textFaint, dot: colors.chipMuted };
  if (s.state === 'offline') return { text: 'Offline', color: colors.danger, dot: colors.danger };
  if (s.state === 'unknown') return { text: 'Status unknown', color: colors.textMuted, dot: colors.chipMuted };
  if (s.state === 'busy') return { text: `All ${s.connectors.length} in use`, color: NETWORKS[s.network].deep, dot: NETWORKS[s.network].color };
  return { text: `${s.avail} of ${s.connectors.length} free`, color: colors.successText, dot: colors.success };
}

function NetworkRow({ site }: { site: DerivedSite }) {
  const net = NETWORKS[site.network];
  return (
    <View style={styles.netRow}>
      <View style={[styles.netDot, { backgroundColor: net.color }]} />
      <Text style={[styles.netName, { color: net.deep }]}>{net.name.toUpperCase()}</Text>
      {site.access === 'restricted' && (
        <View style={styles.fleetChip}>
          <Text style={styles.fleetChipText}>FLEET</Text>
        </View>
      )}
    </View>
  );
}

export default function MapScreen() {
  const {
    filteredSites,
    selectedId,
    selectedSite,
    nearestSite,
    query,
    setQuery,
    netFilter,
    setNetFilter,
    onlyAvail,
    toggleOnlyAvail,
    dcOnly,
    toggleDcOnly,
    publicOnly,
    togglePublicOnly,
    clearFilters,
    mapMode,
    setMapMode,
    selectSite,
    openStation,
    goDirections,
    currencyLabel,
    formatMoney,
  } = useApp();
  const insets = useSafeAreaInsets();

  const sheetSite = selectedId ? selectedSite : nearestSite;
  const publicCount = filteredSites.filter((s) => s.access === 'public').length;
  const fleetCount = filteredSites.length - publicCount;

  return (
    <View style={styles.container}>
      <TroposMapView
        ids={filteredSites.map((s) => s.id)}
        selectedId={selectedId}
        onSelectSite={openStation}
        onHoverSite={selectSite}
        onDirections={goDirections}
      />

      <View style={[styles.topOverlay, { top: insets.top + 18 }]} pointerEvents="box-none">
        <View style={styles.staleWrap}><StaleSitesBanner /></View>
        <View style={styles.searchBar}>
          <View style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder="Charger, town or parish"
            placeholderTextColor={colors.textFaint}
          />
          {!!query && (
            <Pressable style={styles.clearBtn} onPress={() => setQuery('')} hitSlop={6}>
              <Text style={styles.clearBtnText}>×</Text>
            </Pressable>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {(['reap', 'green', 'gog'] as const).map((n) => {
            const active = netFilter === n;
            return (
              <Pressable
                key={n}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setNetFilter(n)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {n === 'gog' ? 'Government' : NETWORKS[n].name}
                </Text>
              </Pressable>
            );
          })}
          <Pressable style={[styles.chip, onlyAvail && styles.chipActive]} onPress={toggleOnlyAvail}>
            <Text style={[styles.chipText, onlyAvail && styles.chipTextActive]}>Free now</Text>
          </Pressable>
          <Pressable style={[styles.chip, dcOnly && styles.chipActive]} onPress={toggleDcOnly}>
            <Text style={[styles.chipText, dcOnly && styles.chipTextActive]}>DC fast</Text>
          </Pressable>
          <Pressable style={[styles.chip, publicOnly && styles.chipActive]} onPress={togglePublicOnly}>
            <Text style={[styles.chipText, publicOnly && styles.chipTextActive]}>Public only</Text>
          </Pressable>
        </ScrollView>
      </View>

      {mapMode === 'list' && (
        <View style={[styles.listPanel, { top: insets.top + 126 }]}>
          <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
            <Text style={styles.resultLine}>
              {filteredSites.length} CHARGERS · {publicCount} PUBLIC · {fleetCount} FLEET ONLY
            </Text>
            {filteredSites.map((s) => {
              const st = statusLabel(s);
              return (
                <Pressable key={s.id} style={styles.listCard} onPress={() => openStation(s.id)}>
                  <NetworkRow site={s} />
                  <View style={styles.listTop}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <Text style={styles.listName}>{s.name}</Text>
                      <Text style={styles.listAddress}>{s.address}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.listKm}>{s.crow.toFixed(1)} km away</Text>
                      <Text style={styles.listParish}>{s.parish}</Text>
                    </View>
                  </View>
                  <View style={styles.listFooter}>
                    <View style={styles.listStatus}>
                      <View style={[styles.statusDot, { backgroundColor: st.dot }]} />
                      <Text style={[styles.statusText, { color: st.color }]}>{st.text}</Text>
                      <Text style={styles.listKw}>· {s.maxKw} kW</Text>
                    </View>
                    <Pressable
                      style={styles.listDirBtn}
                      onPress={(e) => {
                        e.stopPropagation();
                        goDirections(s.id);
                      }}
                    >
                      <Text style={styles.listDirText}>Directions</Text>
                    </Pressable>
                  </View>
                </Pressable>
              );
            })}

            {filteredSites.length === 0 && (
              <View style={styles.empty}>
                <Text style={styles.emptyTitle}>No chargers match those filters</Text>
                <Text style={styles.emptyBody}>
                  Try a different network, or clear the filters to see the whole island.
                </Text>
                <Pressable style={styles.clearFiltersBtn} onPress={clearFilters}>
                  <Text style={styles.clearFiltersText}>Clear all filters</Text>
                </Pressable>
              </View>
            )}
          </ScrollView>
        </View>
      )}

      <View style={[styles.sideControls, { bottom: 302 + insets.bottom }]}>
        {/* Recentring is meaningless while the list covers the map. */}
        {mapMode === 'map' && (
          <Pressable style={styles.sideBtn} onPress={() => selectSite('')}>
            <View style={styles.locateDot} />
          </Pressable>
        )}
        <Pressable
          style={[styles.sideBtn, mapMode === 'list' && styles.sideBtnActive]}
          onPress={() => setMapMode(mapMode === 'list' ? 'map' : 'list')}
        >
          <Text style={[styles.listText, mapMode === 'list' && styles.listTextActive]}>
            {mapMode === 'list' ? 'MAP' : 'LIST'}
          </Text>
        </Pressable>
      </View>

      {mapMode === 'map' && filteredSites.length > 0 && (
        <View style={[styles.bottomCardWrap, { bottom: 92 + insets.bottom }]}>
          <Pressable style={styles.bottomCard} onPress={() => openStation(sheetSite.id)}>
            <View style={styles.grabber} />
            <NetworkRow site={sheetSite} />
            <Text style={styles.cardTitle}>{sheetSite.name}</Text>
            <Text style={styles.cardSub}>
              {sheetSite.address} · {sheetSite.crow.toFixed(1)} km away
            </Text>
            <View style={styles.cardStatusRow}>
              <View style={[styles.statusDot, { backgroundColor: statusLabel(sheetSite).dot }]} />
              <Text style={[styles.statusText, { color: statusLabel(sheetSite).color }]}>
                {statusLabel(sheetSite).text}
              </Text>
            </View>
            <View style={styles.cardBottomRow}>
              <View style={styles.statsGroup}>
                <View>
                  <Text style={styles.statValue}>{sheetSite.maxKw} kW</Text>
                  <Text style={styles.statLabel}>{sheetSite.types.join(' / ')}</Text>
                </View>
                <View>
                  <Text style={styles.statValue}>
                    {sheetSite.price == null ? '—' : formatMoney(sheetSite.price)}
                  </Text>
                  <Text style={styles.statLabel}>
                    {sheetSite.price == null ? 'Fleet card' : `${currencyLabel}/kWh`}
                  </Text>
                </View>
              </View>
              <View style={styles.cardBtns}>
                <Pressable
                  style={styles.outlineBtn}
                  onPress={(e) => {
                    e.stopPropagation();
                    goDirections(sheetSite.id);
                  }}
                >
                  <Text style={styles.outlineBtnText}>Directions</Text>
                </Pressable>
                <Pressable style={styles.detailsBtn} onPress={() => openStation(sheetSite.id)}>
                  <Text style={styles.detailsBtnText}>Details</Text>
                </Pressable>
              </View>
            </View>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  staleWrap: { borderRadius: 10, overflow: 'hidden', marginBottom: 8 },
  container: { flex: 1, backgroundColor: '#E8E6E1' },
  topOverlay: { position: 'absolute', left: 0, right: 0, gap: 9 },
  searchBar: {
    marginHorizontal: 16,
    height: 48,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 10,
    shadowColor: '#14151A',
    shadowOpacity: 0.1,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  searchIcon: { width: 13, height: 13, borderRadius: 8, borderWidth: 2, borderColor: colors.textFaint },
  searchInput: { flex: 1, fontFamily: fonts.archivo.regular, fontSize: 15, color: colors.textPrimary },
  clearBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.noticeBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearBtnText: { fontSize: 17, lineHeight: 19, color: colors.textSecondary },
  filterRow: { flexDirection: 'row', gap: 7, paddingHorizontal: 16 },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
  },
  chipActive: { backgroundColor: colors.tealDeep, borderColor: colors.tealDeep },
  chipText: { fontFamily: fonts.archivo.semibold, fontSize: 12.5, color: colors.textPrimary },
  chipTextActive: { color: colors.textOnDark },
  listPanel: { position: 'absolute', left: 0, right: 0, bottom: 84, backgroundColor: colors.canvasHarness },
  listContent: { padding: 14, gap: 8 },
  resultLine: {
    fontFamily: fonts.mono.medium,
    fontSize: 10,
    letterSpacing: 1.1,
    color: colors.textFaint,
    marginBottom: 2,
  },
  listCard: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    padding: 14,
  },
  netRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  netDot: { width: 6, height: 6, borderRadius: 3 },
  netName: { fontFamily: fonts.mono.semibold, fontSize: 9, letterSpacing: 0.9 },
  fleetChip: { paddingVertical: 2, paddingHorizontal: 6, backgroundColor: colors.tagNeutralBg, borderRadius: 5 },
  fleetChipText: { fontFamily: fonts.mono.semibold, fontSize: 8.5, color: colors.textSecondary },
  listTop: { marginTop: 7, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  listName: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary },
  listAddress: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textFaint },
  listKm: { fontFamily: fonts.mono.semibold, fontSize: 13, color: colors.textPrimary },
  listParish: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 11, color: colors.textFaint },
  listFooter: {
    marginTop: 11,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  listStatus: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontFamily: fonts.archivo.semibold, fontSize: 11.5 },
  listKw: { fontFamily: fonts.mono.medium, fontSize: 11, color: colors.textFaint },
  listDirBtn: {
    height: 36,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listDirText: { fontFamily: fonts.archivo.semibold, fontSize: 12.5, color: colors.textPrimary },
  empty: { marginTop: 60, alignItems: 'center', gap: 10, paddingHorizontal: 24 },
  emptyTitle: { fontFamily: fonts.archivo.semibold, fontSize: 17, color: colors.textPrimary },
  emptyBody: {
    textAlign: 'center',
    fontFamily: fonts.archivo.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textFaint,
  },
  clearFiltersBtn: {
    marginTop: 4,
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 11,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearFiltersText: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: '#fff' },
  sideControls: { position: 'absolute', right: 16, gap: 8 },
  sideBtn: {
    width: 44,
    height: 44,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideBtnActive: { backgroundColor: colors.tealDeep, borderColor: colors.tealDeep },
  locateDot: { width: 11, height: 11, borderRadius: 7, borderWidth: 2.5, borderColor: colors.teal },
  listText: { fontFamily: fonts.mono.semibold, fontSize: 9.5, color: colors.textPrimary },
  listTextActive: { color: colors.textOnDark },
  bottomCardWrap: { position: 'absolute', left: 0, right: 0, paddingHorizontal: 14 },
  bottomCard: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: 16,
    shadowColor: '#14151A',
    shadowOpacity: 0.14,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: -4 },
    elevation: 8,
  },
  grabber: { width: 38, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: 'center', marginTop: -6, marginBottom: 12 },
  cardTitle: { marginTop: 7, fontFamily: fonts.archivo.semibold, fontSize: 17, color: colors.textPrimary },
  cardSub: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 13, color: colors.textMuted },
  cardStatusRow: { marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardBottomRow: {
    marginTop: 14,
    paddingTop: 13,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  statsGroup: { flexDirection: 'row', gap: 14 },
  statValue: { fontFamily: fonts.mono.semibold, fontSize: 15, color: colors.textPrimary },
  statLabel: { marginTop: 2, fontFamily: fonts.archivo.regular, fontSize: 10.5, color: colors.textFaint },
  cardBtns: { flexDirection: 'row', gap: 7, marginLeft: 'auto' },
  outlineBtn: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
  },
  outlineBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 12.5, color: colors.textPrimary },
  detailsBtn: { paddingVertical: 10, paddingHorizontal: 14, backgroundColor: colors.teal, borderRadius: 10 },
  detailsBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 12.5, color: '#fff' },
});
