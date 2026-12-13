export type IntensitySensorType = 'surface' | 'borehole' | 'unknown';

export interface RealtimeIntensityObservation {
  stationId: string;
  latitude: number;
  longitude: number;
  intensity: number;
  observedAt: number;
  sensorType: IntensitySensorType;
}

export interface RealtimeIntensityProvider {
  readonly id: string;
  readonly label: string;
  connect(): Promise<void>;
  disconnect(): void;
  subscribe(
    listener: (observations: RealtimeIntensityObservation[]) => void,
  ): () => void;
}
