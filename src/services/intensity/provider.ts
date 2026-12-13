import type {
  RealtimeIntensityObservation,
  RealtimeIntensityProvider,
} from './types';

/**
 * Base class for a documented numerical realtime-intensity feed.
 *
 * A concrete provider must be added only after its endpoint, payload schema,
 * refresh limits, and access method are verified. This prevents the UI from
 * depending on a particular transport or undocumented image representation.
 */
export abstract class BaseRealtimeIntensityProvider
implements RealtimeIntensityProvider {
  abstract readonly id: string;
  abstract readonly label: string;

  private listeners = new Set<
    (observations: RealtimeIntensityObservation[]) => void
  >();

  abstract connect(): Promise<void>;
  abstract disconnect(): void;

  subscribe(
    listener: (observations: RealtimeIntensityObservation[]) => void,
  ): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  protected publish(observations: RealtimeIntensityObservation[]): void {
    const valid = observations.filter((item) =>
      item.stationId.length > 0 &&
      Number.isFinite(item.latitude) &&
      item.latitude >= -90 &&
      item.latitude <= 90 &&
      Number.isFinite(item.longitude) &&
      item.longitude >= -180 &&
      item.longitude <= 180 &&
      Number.isFinite(item.intensity) &&
      Number.isFinite(item.observedAt)
    );

    for (const listener of this.listeners) listener(valid);
  }
}
