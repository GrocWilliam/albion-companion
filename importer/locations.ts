// The 8 AODP locations. `locationId` is the name AODP uses in its price API.
export type LocationRow = { locationId: string; names: { en: string; fr: string }; isCraftingCity: boolean };

const city = (name: string): LocationRow => ({ locationId: name, names: { en: name, fr: name }, isCraftingCity: true });

export const LOCATIONS: LocationRow[] = [
  city('Bridgewatch'),
  city('Caerleon'),
  city('Fort Sterling'),
  city('Lymhurst'),
  city('Martlock'),
  city('Thetford'),
  city('Brecilien'),
  { locationId: 'Black Market', names: { en: 'Black Market', fr: 'Marché noir' }, isCraftingCity: false },
];
