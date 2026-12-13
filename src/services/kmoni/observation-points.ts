/**
 * KMONI observation-point metadata.
 *
 * Source: ingen084/kyoshin-monitor-observation-points
 * License: MIT (see the upstream repository's LICENSE file).
 *
 * This module loads station metadata only. It does not read or classify
 * individual station colors from KMONI images.
 */

export interface KmoniObservationPoint {
  type: string;
  code: string;
  name: string;
  region: string;
  subRegion: string | null;
  isSuspended: boolean;
  latitude: number;
  longitude: number;
  imagePoint: { x: number; y: number } | null;
}

const OBSERVATION_POINTS_URL =
  'https://raw.githubusercontent.com/ingen084/kyoshin-monitor-observation-points/master/intensity-points.json';

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readImagePoint(value: unknown): { x: number; y: number } | null {
  if (!isObject(value)) return null;

  const center = value.center_point;
  const offset = value.offset;
  if (!isObject(center) || !isObject(offset)) return null;

  const centerX = center.x;
  const centerY = center.y;
  const offsetX = offset.x;
  const offsetY = offset.y;

  if (
    typeof centerX !== 'number' ||
    typeof centerY !== 'number' ||
    typeof offsetX !== 'number' ||
    typeof offsetY !== 'number' ||
    !Number.isFinite(centerX) ||
    !Number.isFinite(centerY) ||
    !Number.isFinite(offsetX) ||
    !Number.isFinite(offsetY)
  ) {
    return null;
  }

  return {
    x: centerX + offsetX,
    y: centerY + offsetY,
  };
}

function parseObservationPoints(payload: unknown): KmoniObservationPoint[] {
  if (!Array.isArray(payload)) {
    throw new Error('観測点データの形式が配列ではありません。');
  }

  const points: KmoniObservationPoint[] = [];
  for (const item of payload) {
    if (!isObject(item) || !isObject(item.location)) continue;

    const code = item.code;
    const name = item.name;
    const region = item.region;
    const latitude = item.location.latitude;
    const longitude = item.location.longitude;

    if (
      typeof code !== 'string' ||
      typeof name !== 'string' ||
      typeof region !== 'string' ||
      typeof latitude !== 'number' ||
      typeof longitude !== 'number' ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      continue;
    }

    points.push({
      type: typeof item.type === 'string' ? item.type : 'unknown',
      code,
      name,
      region,
      subRegion: typeof item.sub_region === 'string' ? item.sub_region : null,
      isSuspended: item.is_suspended === true,
      latitude,
      longitude,
      imagePoint: readImagePoint(item.point),
    });
  }

  if (points.length === 0) {
    throw new Error('有効な観測点データがありません。');
  }

  return points;
}

export async function loadKmoniObservationPoints(
  signal?: AbortSignal,
): Promise<KmoniObservationPoint[]> {
  const response = await fetch(OBSERVATION_POINTS_URL, {
    method: 'GET',
    cache: 'no-cache',
    signal,
  });

  if (!response.ok) {
    throw new Error(`観測点データの取得に失敗しました: HTTP ${response.status}`);
  }

  const jsonText = (await response.text()).replace(/^\uFEFF/, '');
  const payload: unknown = JSON.parse(jsonText);
  return parseObservationPoints(payload);
}
