export type SourceId = 'wolfx' | 'p2pquake';
export type ConnectionState = 'connecting' | 'connected' | 'disconnected' | 'error';

export interface SourceStatus {
  id: SourceId;
  label: string;
  state: ConnectionState;
  lastMessageAt?: number;
  detail?: string;
}

export interface QuakeEvent {
  id: string;
  canonicalKey: string;
  time: string;
  timestamp: number;
  location: string;
  magnitude: string;
  depth: string;
  intensity: string;
  latitude?: number;
  longitude?: number;
  source: 'Wolfx' | 'P2P';
}

export interface EewArea {
  name: string;
  upperIntensity: string;
  lowerIntensity: string;
  arrival: string;
  type: string;
}

export interface EewEvent {
  eventId: string;
  serial: number | null;
  issuedAt: string;
  originTime: string;
  hypocenter: string;
  magnitude: string;
  depth: string;
  maxIntensity: string;
  isWarning: boolean;
  isFinal: boolean;
  isCancel: boolean;
  isTraining: boolean;
  isAssumption: boolean;
  areas: EewArea[];
}

export type TsunamiState =
  | 'uninitialized'
  | 'unknown'
  | 'active'
  | 'forecast_only'
  | 'cleared'
  | 'expired'
  | 'none_reported';

export interface TsunamiArea {
  name: string;
  level: string;
  firstWave: string;
  maxWave: string;
}

export interface TsunamiSnapshot {
  status: TsunamiState;
  trusted: boolean;
  validUntil: string;
  issuedAt: string;
  areas: TsunamiArea[];
}

export interface UserquakeEvaluation {
  count: number;
  confidence: number;
  startedAt: string;
  updatedAt: string;
  evaluatedAt: string;
}

export interface AppState {
  eew: EewEvent | null;
  earthquakes: QuakeEvent[];
  tsunami: TsunamiSnapshot | null;
  userquakeEvaluation: UserquakeEvaluation | null;
  sources: Record<SourceId, SourceStatus>;
}
