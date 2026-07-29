import type { PlaceDetails, PlaceProvider, PlaceSuggestion } from '../types/api';
import { queryString, request } from './apiClient';

export type PlaceViewportBounds = {
  west: number;
  south: number;
  east: number;
  north: number;
};

export const placeService = {
  autocomplete(query: string, sessionToken: string) {
    return request<PlaceSuggestion[]>(
      `/api/v1/places/autocomplete${queryString({ query, limit: 8, sessionToken })}`,
    );
  },
  details(provider: PlaceProvider, providerPlaceId: string) {
    return request<PlaceDetails>(
      `/api/v1/places/details${queryString({ provider, providerPlaceId })}`,
    );
  },
  nearby(latitude: number, longitude: number, radiusMeters = 5_000) {
    return request<PlaceDetails[]>(
      `/api/v1/places/nearby${queryString({
        lat: latitude,
        limit: 10,
        lng: longitude,
        radiusMeters,
      })}`,
    );
  },
  viewport(bounds: PlaceViewportBounds, limit: number, type: string) {
    return request<PlaceDetails[]>(
      `/api/v1/places/viewport${queryString({
        east: bounds.east,
        limit,
        north: bounds.north,
        south: bounds.south,
        type,
        west: bounds.west,
      })}`,
    );
  },
};
