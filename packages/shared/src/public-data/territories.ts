// Caribbean territories for public-data intelligence (Phase 6.7).
//
// CARICOM membership below is from repository knowledge (Phase 6.7, 6 Dec 2026) and is marked for verification
// against https://caricom.org/member-states-and-associate-members/ : this environment could not reach the site.
// Do not present it as authoritative until `membershipVerified` is set from that page.
//
// `wbCode` is the World Bank API country code (ISO 3166-1 alpha-2 in the v2 API). Territories that are not World
// Bank members (for example Montserrat, a UK Overseas Territory) have no World Bank series: they are listed with
// wbCode null, and the absence is shown as "no source", never filled in.
// `unfcccParty`: whether the territory is itself a Party with its own NDC. Overseas territories report through their
// administering state, so they have no standalone NDC.

export type CaricomStatus = 'full' | 'associate' | null;

export interface PublicTerritory {
  iso2: string;
  iso3: string;
  name: string;
  wbCode: string | null;
  caricom: CaricomStatus;
  oecs: boolean;
  unfcccParty: boolean;
}

export const CARIBBEAN_TERRITORIES: PublicTerritory[] = [
  { iso2: 'GD', iso3: 'GRD', name: 'Grenada', wbCode: 'GD', caricom: 'full', oecs: true, unfcccParty: true },
  { iso2: 'BB', iso3: 'BRB', name: 'Barbados', wbCode: 'BB', caricom: 'full', oecs: false, unfcccParty: true },
  { iso2: 'LC', iso3: 'LCA', name: 'Saint Lucia', wbCode: 'LC', caricom: 'full', oecs: true, unfcccParty: true },
  { iso2: 'VC', iso3: 'VCT', name: 'Saint Vincent and the Grenadines', wbCode: 'VC', caricom: 'full', oecs: true, unfcccParty: true },
  { iso2: 'DM', iso3: 'DMA', name: 'Dominica', wbCode: 'DM', caricom: 'full', oecs: true, unfcccParty: true },
  { iso2: 'AG', iso3: 'ATG', name: 'Antigua and Barbuda', wbCode: 'AG', caricom: 'full', oecs: true, unfcccParty: true },
  { iso2: 'KN', iso3: 'KNA', name: 'Saint Kitts and Nevis', wbCode: 'KN', caricom: 'full', oecs: true, unfcccParty: true },
  { iso2: 'TT', iso3: 'TTO', name: 'Trinidad and Tobago', wbCode: 'TT', caricom: 'full', oecs: false, unfcccParty: true },
  { iso2: 'JM', iso3: 'JAM', name: 'Jamaica', wbCode: 'JM', caricom: 'full', oecs: false, unfcccParty: true },
  { iso2: 'GY', iso3: 'GUY', name: 'Guyana', wbCode: 'GY', caricom: 'full', oecs: false, unfcccParty: true },
  { iso2: 'SR', iso3: 'SUR', name: 'Suriname', wbCode: 'SR', caricom: 'full', oecs: false, unfcccParty: true },
  { iso2: 'BZ', iso3: 'BLZ', name: 'Belize', wbCode: 'BZ', caricom: 'full', oecs: false, unfcccParty: true },
  { iso2: 'BS', iso3: 'BHS', name: 'The Bahamas', wbCode: 'BS', caricom: 'full', oecs: false, unfcccParty: true },
  { iso2: 'HT', iso3: 'HTI', name: 'Haiti', wbCode: 'HT', caricom: 'full', oecs: false, unfcccParty: true },
  { iso2: 'MS', iso3: 'MSR', name: 'Montserrat', wbCode: null, caricom: 'full', oecs: true, unfcccParty: false },
];

export const membershipVerified = false;

export const territoryByIso2 = (code: string) => CARIBBEAN_TERRITORIES.find((t) => t.iso2 === code.toUpperCase()) ?? null;
