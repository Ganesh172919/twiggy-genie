import { CITIES, DEFAULT_CITY, type City } from './constants';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Locality extends LatLng {
  name: string;
}

/**
 * Preset delivery localities per city (approximate coordinates). We have no geocoder,
 * so a user's address is a free-text line plus one of these points. The first entry is
 * the city centre and the default for new and eval users.
 */
export const LOCALITIES: Record<City, Locality[]> = {
  Bengaluru: [
    { name: 'MG Road', lat: 12.9756, lng: 77.605 },
    { name: 'Indiranagar', lat: 12.9719, lng: 77.6412 },
    { name: 'Koramangala', lat: 12.9352, lng: 77.6245 },
    { name: 'Jayanagar', lat: 12.925, lng: 77.5938 },
    { name: 'Malleshwaram', lat: 13.0035, lng: 77.571 },
  ],
  Mumbai: [
    { name: 'Bandra Kurla Complex', lat: 19.066, lng: 72.868 },
    { name: 'Bandra West', lat: 19.0596, lng: 72.8295 },
    { name: 'Andheri East', lat: 19.1136, lng: 72.8697 },
    { name: 'Powai', lat: 19.1176, lng: 72.906 },
    { name: 'Lower Parel', lat: 18.9986, lng: 72.8302 },
  ],
  Delhi: [
    { name: 'Connaught Place', lat: 28.6315, lng: 77.2167 },
    { name: 'Karol Bagh', lat: 28.6519, lng: 77.1909 },
    { name: 'Lajpat Nagar', lat: 28.5677, lng: 77.2433 },
    { name: 'Hauz Khas', lat: 28.5494, lng: 77.2001 },
  ],
  Hyderabad: [
    { name: 'Abids', lat: 17.385, lng: 78.4867 },
    { name: 'Banjara Hills', lat: 17.4156, lng: 78.4347 },
    { name: 'Ameerpet', lat: 17.4375, lng: 78.4482 },
    { name: 'Secunderabad', lat: 17.4399, lng: 78.4983 },
    { name: 'Charminar', lat: 17.3616, lng: 78.4747 },
  ],
  Chennai: [
    { name: 'Egmore', lat: 13.0827, lng: 80.2707 },
    { name: 'T. Nagar', lat: 13.0418, lng: 80.2341 },
    { name: 'Anna Nagar', lat: 13.085, lng: 80.2101 },
    { name: 'Mylapore', lat: 13.0368, lng: 80.2676 },
    { name: 'Adyar', lat: 13.0012, lng: 80.2565 },
  ],
  Pune: [
    { name: 'Shivajinagar', lat: 18.5308, lng: 73.8475 },
    { name: 'Koregaon Park', lat: 18.5362, lng: 73.894 },
    { name: 'Kothrud', lat: 18.5074, lng: 73.8077 },
    { name: 'Viman Nagar', lat: 18.5679, lng: 73.9143 },
    { name: 'Hadapsar', lat: 18.5089, lng: 73.926 },
  ],
};

const CITY_ALIASES: Record<string, City> = {
  bengaluru: 'Bengaluru',
  bangalore: 'Bengaluru',
  blr: 'Bengaluru',
  mumbai: 'Mumbai',
  bombay: 'Mumbai',
  delhi: 'Delhi',
  'new delhi': 'Delhi',
  ncr: 'Delhi',
  hyderabad: 'Hyderabad',
  hyd: 'Hyderabad',
  secunderabad: 'Hyderabad',
  chennai: 'Chennai',
  madras: 'Chennai',
  pune: 'Pune',
  poona: 'Pune',
};

export function normalizeCity(value: unknown): City | null {
  if (typeof value !== 'string') return null;
  const key = value.trim().toLowerCase().replace(/\s+/g, ' ');
  if (CITY_ALIASES[key]) return CITY_ALIASES[key];
  const exact = CITIES.find((c) => c.toLowerCase() === key);
  return exact ?? null;
}

export function defaultLocality(city: City = DEFAULT_CITY): Locality {
  return LOCALITIES[city][0];
}

export function findLocality(city: City, name: string | null | undefined): Locality {
  const wanted = name?.trim().toLowerCase();
  return LOCALITIES[city].find((l) => l.name.toLowerCase() === wanted) ?? defaultLocality(city);
}

const EARTH_RADIUS_KM = 6371;

export function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** Roads are longer than the straight line between two points. */
export const ROAD_FACTOR = 1.3;
/** Average rider speed in city traffic. */
export const RIDER_SPEED_KMPH = 25;
export const MIN_TRAVEL_MINUTES = 3;

/** Distance-based travel time: straight-line km x road factor at the average rider speed. */
export function travelMinutes(distanceKm: number): number {
  const minutes = ((distanceKm * ROAD_FACTOR) / RIDER_SPEED_KMPH) * 60;
  return Math.max(MIN_TRAVEL_MINUTES, Math.ceil(minutes));
}

/** Delivery ETA = prep time + distance-based travel time (dataset README). */
export function deliveryEta(prepMinutes: number, from: LatLng, to: LatLng) {
  const distanceKm = haversineKm(from, to);
  const travel = travelMinutes(distanceKm);
  return {
    distanceKm: Math.round(distanceKm * 10) / 10,
    travelMinutes: travel,
    etaMinutes: prepMinutes + travel,
  };
}
