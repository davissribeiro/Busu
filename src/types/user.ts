/** User data persistence & JSON backup schema contract (implemented in Etapa 4). */

export type ThemePreference = 'system' | 'light' | 'dark';
export type MapStylePreference = 'minimal' | 'detailed';

export interface SavedPlace {
  id: string;
  label: string;
  kind: 'home' | 'work' | 'favorite';
  lat: number;
  lon: number;
  address?: string;
  createdAtIso: string;
}

export interface FrequentTrip {
  id: string;
  label: string;
  origin: { label: string; lat: number; lon: number };
  destination: { label: string; lat: number; lon: number };
  createdAtIso: string;
}

export interface UserPreferences {
  /** Minimum total time saved (minutes) to recommend a 1-transfer option over a direct bus. */
  minTransferGainMin: number;
  /** Maximum walking distance (meters) to reach boarding/alighting stops. */
  maxWalkMeters: number;
  theme: ThemePreference;
  /** Base map visual style: 'minimal' (Carto Voyager) or 'detailed' (OpenStreetMap). */
  mapStyle: MapStylePreference;
}

export interface UserStoreData {
  schemaVersion: 1;
  updatedAtIso: string;
  savedPlaces: SavedPlace[];
  frequentTrips: FrequentTrip[];
  favoriteLines: string[];
  favoriteStopIds: number[];
  preferences: UserPreferences;
}

export interface UserBackupEnvelope {
  app: 'busu';
  schemaVersion: 1;
  exportedAtIso: string;
  data: UserStoreData;
}
