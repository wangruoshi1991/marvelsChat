import type { ChatLocation } from '../../models/api';
import { isChatLocation } from '../chatLocation';
import { buildApiUrl, request } from './http';

export type ChatMapAvailability = {
  map: boolean;
  search: boolean;
  attribution: string;
};

export type ChatPlace = ChatLocation & { id: string; label: string };

function isChatPlace(value: unknown): value is ChatPlace {
  return (
    isChatLocation(value) &&
    typeof value.label === 'string' &&
    typeof (value as ChatPlace).id === 'string' &&
    (value as ChatPlace).id.length > 0
  );
}

export const chatLocationApi = {
  async availability(token: string) {
    const result = await request<ChatMapAvailability>(
      '/api/location/chat-map',
      {
        token,
      },
    );
    if (
      typeof result?.map !== 'boolean' ||
      typeof result?.search !== 'boolean' ||
      typeof result?.attribution !== 'string' ||
      (result.map && !result.attribution.trim())
    ) {
      throw new Error('Invalid chat map configuration response.');
    }
    return result;
  },

  async search(token: string, location: ChatLocation, query: string) {
    const places = await request<unknown>('/api/location/chat-map/places', {
      method: 'POST',
      token,
      body: {
        latitude: location.latitude,
        longitude: location.longitude,
        query,
      },
    });
    if (
      !Array.isArray(places) ||
      places.length > 12 ||
      !places.every(isChatPlace)
    ) {
      throw new Error('Invalid nearby place search response.');
    }
    return places;
  },

  tile(token: string, zoom: number, x: number, y: number) {
    return {
      uri: buildApiUrl(`/api/location/chat-map/tiles/${zoom}/${x}/${y}`),
      headers: { Authorization: `Bearer ${token}` },
    };
  },
};
