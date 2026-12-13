import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { QuakeEvent } from '../services/types';
import type { RealtimeIntensityObservation } from '../services/intensity/types';
import type { KmoniObservationPoint } from '../services/kmoni/observation-points';

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const replacements: Record<string, string> = {
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    };
    return replacements[character] ?? character;
  });
}

function observationPointColor(type: string): string {
  if (type === 'k_NET') return '#c87536';
  if (type === 'kiK_net') return '#3979b8';
  return '#858995';
}

function intensityColor(value: string): string {
  const colors: Record<string, string> = {
    '0': '#91a9bd',
    '1': '#6fa9d2',
    '2': '#56b7a5',
    '3': '#75ad59',
    '4': '#e6c44d',
    '5弱': '#e99943',
    '5強': '#dc6948',
    '6弱': '#c94c50',
    '6強': '#a34f83',
    '7': '#70418b',
  };
  return colors[value] ?? '#888b96';
}

function realtimeIntensityColor(value: number): string {
  if (value < 0) return '#8aa7c7';
  if (value < 1) return '#70b9d2';
  if (value < 2) return '#61b9a0';
  if (value < 3) return '#83b65b';
  if (value < 4) return '#d2c64e';
  if (value < 5) return '#e9a044';
  if (value < 5.5) return '#e17b43';
  if (value < 6) return '#d95c50';
  if (value < 6.5) return '#c74b65';
  if (value < 7) return '#a44b87';
  return '#70418b';
}

function magnitudeRadius(value: string): number {
  const magnitude = Number.parseFloat(value.replace(/[^\d.]/g, ''));
  if (!Number.isFinite(magnitude)) return 6;
  return Math.max(5, Math.min(13, 4 + magnitude * 1.15));
}

export class EarthquakeMap {
  private map: L.Map | null = null;
  private markers = L.layerGroup();
  private intensityMarkers = L.layerGroup();
  private kmoniObservationMarkers = L.layerGroup();
  private kmoniObservationPoints: KmoniObservationPoint[] = [];
  private kmoniSampledColors = new Map<string, string>();
  private kmoniMarkerByCode = new Map<string, L.CircleMarker>();
  private markerByKey = new Map<string, L.CircleMarker>();

  constructor(private readonly elementId: string) {}

  initialize(): void {
    if (this.map) return;
    const element = document.getElementById(this.elementId);
    if (!element) return;

    this.map = L.map(element, {
      center: [36.2, 137.5],
      zoom: 5,
      minZoom: 3,
      maxZoom: 18,
      scrollWheelZoom: false,
      zoomControl: true,
    });

    const stationPane = this.map.createPane('kmoniObservationPointPane');
    stationPane.style.zIndex = '390';

    L.tileLayer(TILE_URL, {
      maxZoom: 18,
      attribution: TILE_ATTRIBUTION,
    }).addTo(this.map);

    this.markers.addTo(this.map);
    this.intensityMarkers.addTo(this.map);
    window.setTimeout(() => this.map?.invalidateSize(), 120);
    window.addEventListener('resize', () => this.map?.invalidateSize());
  }

  update(events: QuakeEvent[]): void {
    if (!this.map) return;
    this.markers.clearLayers();
    this.markerByKey.clear();

    for (const event of events) {
      const latitude = event.latitude;
      const longitude = event.longitude;
      if (
        latitude === undefined ||
        longitude === undefined ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180 ||
        latitude <= -100 ||
        longitude <= -100
      ) continue;

      const color = intensityColor(event.intensity);
      const marker = L.circleMarker([latitude, longitude], {
        radius: magnitudeRadius(event.magnitude),
        color,
        weight: 1.5,
        opacity: 0.95,
        fillColor: color,
        fillOpacity: 0.72,
      });

      marker.bindPopup(
        `<div class="quake-popup">
          <strong>${escapeHtml(event.location)}</strong>
          <span>${escapeHtml(event.time)}</span>
          <span>M ${escapeHtml(event.magnitude)} · 深さ ${escapeHtml(event.depth)}</span>
          <span>最大震度 ${escapeHtml(event.intensity)} · ${event.source}</span>
        </div>`,
      );

      marker.addTo(this.markers);
      this.markerByKey.set(event.canonicalKey, marker);
    }
  }

  updateKmoniObservationPoints(points: KmoniObservationPoint[]): number {
    this.kmoniObservationPoints = points;
    if (!this.map) return 0;
    this.renderKmoniObservationPoints();
    return points.filter((point) => !point.isSuspended).length;
  }

  updateKmoniObservationColors(colors: ReadonlyMap<string, string>): number {
    this.kmoniSampledColors.clear();
    for (const [code, color] of colors) {
      const values = color.match(/^rgb\((\d{1,3}), (\d{1,3}), (\d{1,3})\)$/);
      if (!values || values.slice(1).some((value) => Number(value) > 255)) continue;
      this.kmoniSampledColors.set(code, color);
    }

    for (const point of this.kmoniObservationPoints) {
      const marker = this.kmoniMarkerByCode.get(point.code);
      if (!marker) continue;
      const sampledColor = this.kmoniSampledColors.get(point.code);
      marker.setStyle({
        fillColor: sampledColor ?? observationPointColor(point.type),
      });
      marker.setPopupContent(this.kmoniObservationPopup(point, sampledColor));
    }
    return this.kmoniSampledColors.size;
  }

  private renderKmoniObservationPoints(): void {
    if (!this.map) return;
    this.kmoniObservationMarkers.clearLayers();
    this.kmoniMarkerByCode.clear();

    for (const point of this.kmoniObservationPoints) {
      if (point.isSuspended) continue;

      const sampledColor = this.kmoniSampledColors.get(point.code);
      const markerColor = sampledColor ?? observationPointColor(point.type);
      const marker = L.circleMarker([point.latitude, point.longitude], {
        pane: 'kmoniObservationPointPane',
        radius: 2.8,
        color: '#ffffff',
        weight: 0.7,
        opacity: 0.9,
        fillColor: markerColor,
        fillOpacity: 0.9,
      });

      marker.bindPopup(this.kmoniObservationPopup(point, sampledColor));
      marker.addTo(this.kmoniObservationMarkers);
      this.kmoniMarkerByCode.set(point.code, marker);
    }
  }

  private kmoniObservationPopup(point: KmoniObservationPoint, sampledColor?: string): string {
    const network = point.type === 'kiK_net'
      ? 'KiK-net'
      : point.type === 'k_NET'
        ? 'K-NET'
        : '種別不明';
    const imageCoordinate = point.imagePoint
      ? `画像上の座標 ${point.imagePoint.x}, ${point.imagePoint.y}`
      : '画像上の座標 未割当';
    const sampledColorInfo = sampledColor
      ? `<span>KMONI画像色（参考） ${escapeHtml(sampledColor)}</span>`
      : '<span>画像色未取得（種別色で表示）</span>';

    return `<div class="quake-popup">
      <strong>${escapeHtml(point.name)}</strong>
      <span>${escapeHtml(network)} · ${escapeHtml(point.code)}</span>
      <span>${escapeHtml(point.region)}${point.subRegion ? ` · ${escapeHtml(point.subRegion)}` : ''}</span>
      <span>位置 ${point.latitude.toFixed(4)}, ${point.longitude.toFixed(4)}</span>
      <span>${escapeHtml(imageCoordinate)}</span>
      ${sampledColorInfo}
      <span>画像から読み取った参考色です。公式の震度数値ではありません。</span>
    </div>`;
  }

  updateIntensityObservations(observations: RealtimeIntensityObservation[]): void {
    if (!this.map) return;
    this.intensityMarkers.clearLayers();

    for (const observation of observations) {
      if (
        !Number.isFinite(observation.latitude) ||
        observation.latitude < -90 ||
        observation.latitude > 90 ||
        !Number.isFinite(observation.longitude) ||
        observation.longitude < -180 ||
        observation.longitude > 180 ||
        !Number.isFinite(observation.intensity)
      ) continue;

      const color = realtimeIntensityColor(observation.intensity);
      const marker = L.circleMarker(
        [observation.latitude, observation.longitude],
        {
          radius: 4,
          color,
          weight: 1,
          opacity: 0.95,
          fillColor: color,
          fillOpacity: 0.9,
        },
      );

      const time = new Date(observation.observedAt).toLocaleTimeString('ja-JP');
      marker.bindPopup(
        `<div class="quake-popup">
          <strong>${escapeHtml(observation.stationId)}</strong>
          <span>リアルタイム震度 ${observation.intensity.toFixed(1)}</span>
          <span>${observation.sensorType === 'surface' ? '地表' : observation.sensorType === 'borehole' ? '地中' : '種別不明'}</span>
          <span>観測時刻 ${escapeHtml(time)}</span>
        </div>`,
      );
      marker.addTo(this.intensityMarkers);
    }
  }

  setKmoniStationsVisible(visible: boolean): void {
    if (!this.map) return;
    if (visible) this.kmoniObservationMarkers.addTo(this.map);
    else this.map.removeLayer(this.kmoniObservationMarkers);
  }

  setIntensityLayerVisible(visible: boolean): void {
    if (!this.map) return;
    if (visible) this.intensityMarkers.addTo(this.map);
    else this.map.removeLayer(this.intensityMarkers);
  }

  focus(event: QuakeEvent): void {
    if (!this.map || event.latitude === undefined || event.longitude === undefined) return;
    const marker = this.markerByKey.get(event.canonicalKey);
    this.map.setView([event.latitude, event.longitude], Math.max(this.map.getZoom(), 7), {
      animate: true,
    });
    marker?.openPopup();
  }
}
