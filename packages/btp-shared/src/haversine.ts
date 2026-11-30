import type { GeoStatus, GpsCoordinates } from './schemas/common.js';

const EARTH_RADIUS_METERS = 6_371_000;
const DEG_TO_RAD = Math.PI / 180;

export interface GeofenceSite {
  latitude: number;
  longitude: number;
  geofence_radius_m: number;
}

export interface GeofenceClassification {
  distance_from_site_m: number | null;
  geo_status: GeoStatus;
  flagged: boolean;
}

/**
 * Calcule la distance géodésique en mètres entre deux coordonnées WGS84 (formule de Haversine).
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLng = (lng2 - lng1) * DEG_TO_RAD;
  const radLat1 = lat1 * DEG_TO_RAD;
  const radLat2 = lat2 * DEG_TO_RAD;

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);

  const a = sinLat * sinLat + Math.cos(radLat1) * Math.cos(radLat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));

  return Math.round(EARTH_RADIUS_METERS * c * 100) / 100;
}

/**
 * Classe une preuve terrain selon sa source (caméra vs galerie) et sa distance au périmètre geofence du chantier.
 */
export function classifyGeofence(params: {
  site: GeofenceSite;
  capture?: GpsCoordinates | null;
  source?: 'camera_capture' | 'gallery_import';
}): GeofenceClassification {
  if (params.source === 'gallery_import') {
    return {
      distance_from_site_m: null,
      geo_status: 'gallery_import',
      flagged: true,
    };
  }

  if (!params.capture) {
    return {
      distance_from_site_m: null,
      geo_status: 'no_gps',
      flagged: true,
    };
  }

  const distance = haversineDistanceMeters(
    params.site.latitude,
    params.site.longitude,
    params.capture.latitude,
    params.capture.longitude
  );

  const withinRadius = distance <= params.site.geofence_radius_m;

  return {
    distance_from_site_m: distance,
    geo_status: withinRadius ? 'verified_on_site' : 'outside_geofence',
    flagged: !withinRadius,
  };
}
