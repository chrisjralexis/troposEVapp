// Caribbean territories for public-data intelligence (Phase 6.7).
//
// VERIFICATION STATUS. Membership below could not be checked against the official pages from the development
// environment (its network policy blocks caricom.org and oecs.int). Each entry records where its membership came from:
//   'repository'  Tropos repository knowledge (Phase 6.7.1), to verify at https://caricom.org/member-states-and-associate-members/
//   'owner-brief' stated in the Phase 6.7.2 owner brief (Martinique and French Guiana admitted as CARICOM associate
//                 members in 2026), to verify on the same page, including effective dates
// `membershipVerified` stays false until someone records the check (date and page) here.
//
// Separate attributes, never inferred from one another:
//   caricom       'full' | 'associate' | null
//   oecs          'full' | 'associate' | null (OECS membership category)
//   wbCode        World Bank API country code; null = no World Bank series (e.g. Montserrat, Anguilla, overseas
//                 departments of France). Absence is shown as "no source", never filled in.
//   unfcccParty   true only for sovereign Parties with their own NDC; territories report through their administering
//                 state and have no standalone NDC.

export type CaricomStatus = 'full' | 'associate' | null;
export type OecsStatus = 'full' | 'associate' | null;

export interface PublicTerritory {
  iso2: string;
  iso3: string;
  name: string;
  wbCode: string | null;
  caricom: CaricomStatus;
  oecs: OecsStatus;
  unfcccParty: boolean;
  membershipSource: 'repository' | 'owner-brief';
}

export const CARIBBEAN_TERRITORIES: PublicTerritory[] = [
  // CARICOM full members
  { iso2: 'GD', iso3: 'GRD', name: 'Grenada', wbCode: 'GD', caricom: 'full', oecs: 'full', unfcccParty: true, membershipSource: 'repository' },
  { iso2: 'BB', iso3: 'BRB', name: 'Barbados', wbCode: 'BB', caricom: 'full', oecs: null, unfcccParty: true, membershipSource: 'repository' },
  { iso2: 'LC', iso3: 'LCA', name: 'Saint Lucia', wbCode: 'LC', caricom: 'full', oecs: 'full', unfcccParty: true, membershipSource: 'repository' },
  { iso2: 'VC', iso3: 'VCT', name: 'Saint Vincent and the Grenadines', wbCode: 'VC', caricom: 'full', oecs: 'full', unfcccParty: true, membershipSource: 'repository' },
  { iso2: 'DM', iso3: 'DMA', name: 'Dominica', wbCode: 'DM', caricom: 'full', oecs: 'full', unfcccParty: true, membershipSource: 'repository' },
  { iso2: 'AG', iso3: 'ATG', name: 'Antigua and Barbuda', wbCode: 'AG', caricom: 'full', oecs: 'full', unfcccParty: true, membershipSource: 'repository' },
  { iso2: 'KN', iso3: 'KNA', name: 'Saint Kitts and Nevis', wbCode: 'KN', caricom: 'full', oecs: 'full', unfcccParty: true, membershipSource: 'repository' },
  { iso2: 'TT', iso3: 'TTO', name: 'Trinidad and Tobago', wbCode: 'TT', caricom: 'full', oecs: null, unfcccParty: true, membershipSource: 'repository' },
  { iso2: 'JM', iso3: 'JAM', name: 'Jamaica', wbCode: 'JM', caricom: 'full', oecs: null, unfcccParty: true, membershipSource: 'repository' },
  { iso2: 'GY', iso3: 'GUY', name: 'Guyana', wbCode: 'GY', caricom: 'full', oecs: null, unfcccParty: true, membershipSource: 'repository' },
  { iso2: 'SR', iso3: 'SUR', name: 'Suriname', wbCode: 'SR', caricom: 'full', oecs: null, unfcccParty: true, membershipSource: 'repository' },
  { iso2: 'BZ', iso3: 'BLZ', name: 'Belize', wbCode: 'BZ', caricom: 'full', oecs: null, unfcccParty: true, membershipSource: 'repository' },
  { iso2: 'BS', iso3: 'BHS', name: 'The Bahamas', wbCode: 'BS', caricom: 'full', oecs: null, unfcccParty: true, membershipSource: 'repository' },
  { iso2: 'HT', iso3: 'HTI', name: 'Haiti', wbCode: 'HT', caricom: 'full', oecs: null, unfcccParty: true, membershipSource: 'repository' },
  { iso2: 'MS', iso3: 'MSR', name: 'Montserrat', wbCode: null, caricom: 'full', oecs: 'full', unfcccParty: false, membershipSource: 'repository' },
  // CARICOM associate members
  { iso2: 'AI', iso3: 'AIA', name: 'Anguilla', wbCode: null, caricom: 'associate', oecs: 'associate', unfcccParty: false, membershipSource: 'repository' },
  { iso2: 'BM', iso3: 'BMU', name: 'Bermuda', wbCode: 'BM', caricom: 'associate', oecs: null, unfcccParty: false, membershipSource: 'repository' },
  { iso2: 'VG', iso3: 'VGB', name: 'British Virgin Islands', wbCode: 'VG', caricom: 'associate', oecs: 'associate', unfcccParty: false, membershipSource: 'repository' },
  { iso2: 'KY', iso3: 'CYM', name: 'Cayman Islands', wbCode: 'KY', caricom: 'associate', oecs: null, unfcccParty: false, membershipSource: 'repository' },
  { iso2: 'TC', iso3: 'TCA', name: 'Turks and Caicos Islands', wbCode: 'TC', caricom: 'associate', oecs: null, unfcccParty: false, membershipSource: 'repository' },
  { iso2: 'MQ', iso3: 'MTQ', name: 'Martinique', wbCode: null, caricom: 'associate', oecs: 'associate', unfcccParty: false, membershipSource: 'owner-brief' },
  { iso2: 'GF', iso3: 'GUF', name: 'French Guiana', wbCode: null, caricom: 'associate', oecs: null, unfcccParty: false, membershipSource: 'owner-brief' },
];

export const membershipVerified = false;

export const territoryByIso2 = (code: string) => CARIBBEAN_TERRITORIES.find((t) => t.iso2 === code.toUpperCase()) ?? null;
