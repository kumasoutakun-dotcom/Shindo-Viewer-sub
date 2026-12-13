import type {
  AppState,
  EewEvent,
  QuakeEvent,
  SourceId,
  SourceStatus,
  TsunamiSnapshot,
  UserquakeEvaluation,
} from './types';

const initialState: AppState = {
  eew: null,
  earthquakes: [],
  tsunami: null,
  userquakeEvaluation: null,
  sources: {
    wolfx: { id: 'wolfx', label: 'Wolfx API', state: 'connecting' },
    p2pquake: { id: 'p2pquake', label: 'P2P地震情報', state: 'connecting' },
  },
};

function mergeQuakes(wolfx: QuakeEvent[], p2p: QuakeEvent[]): QuakeEvent[] {
  const merged = new Map<string, QuakeEvent>();
  for (const item of [...p2p, ...wolfx]) merged.set(item.canonicalKey, item);
  return [...merged.values()]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 30);
}

export class AppStore {
  private state: AppState = structuredClone(initialState);
  private listeners = new Set<(state: AppState) => void>();
  private wolfxQuakes: QuakeEvent[] = [];
  private p2pQuakes: QuakeEvent[] = [];

  getState(): AppState {
    return this.state;
  }

  subscribe(listener: (state: AppState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  private publish(patch: Partial<AppState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener(this.state);
  }

  setSource(status: SourceStatus): void {
    this.publish({
      sources: {
        ...this.state.sources,
        [status.id]: status,
      },
    });
  }

  setEew(eew: EewEvent | null): void {
    this.publish({ eew });
  }

  setTsunami(tsunami: TsunamiSnapshot): void {
    this.publish({ tsunami });
  }

  setUserquakeEvaluation(userquakeEvaluation: UserquakeEvaluation): void {
    this.publish({ userquakeEvaluation });
  }

  setWolfxQuakes(quakes: QuakeEvent[]): void {
    this.wolfxQuakes = quakes;
    this.publish({ earthquakes: mergeQuakes(this.wolfxQuakes, this.p2pQuakes) });
  }

  addP2PQuake(quake: QuakeEvent): void {
    this.p2pQuakes = [quake, ...this.p2pQuakes.filter((item) => item.canonicalKey !== quake.canonicalKey)]
      .slice(0, 30);
    this.publish({ earthquakes: mergeQuakes(this.wolfxQuakes, this.p2pQuakes) });
  }

  seedP2PQuakes(quakes: QuakeEvent[]): void {
    this.p2pQuakes = quakes;
    this.publish({ earthquakes: mergeQuakes(this.wolfxQuakes, this.p2pQuakes) });
  }
}
