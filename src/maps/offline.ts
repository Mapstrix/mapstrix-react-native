import { requireNativeModule } from 'expo';

import type { Position } from './types';

/** States of an {@link OfflinePack}, like @rnmapbox/maps' `OfflinePackDownloadState`. */
export const OfflinePackDownloadState = { Inactive: 'inactive', Active: 'active', Complete: 'complete' } as const;
export type OfflinePackState = (typeof OfflinePackDownloadState)[keyof typeof OfflinePackDownloadState];

export type OfflineCreatePackOptions = {
  /** Unique name of the pack. */
  name: string;
  /** One style, or several (a Mapstrix addition): light and dark share their tiles, so both take barely more space than one. */
  styleURL: string | string[];
  /** `[[neLng, neLat], [swLng, swLat]]` */
  bounds: [Position, Position];
  /** Default 0. */
  minZoom?: number;
  /** Default 15, the most detailed tiles there are: closer zooms are drawn from those. */
  maxZoom?: number;
  /** Your own JSON data, kept with the pack. */
  metadata?: Record<string, unknown>;
};

export type OfflinePackStatus = {
  name: string;
  state: OfflinePackState;
  /** 0 to 100 */
  percentage: number;
  completedResourceCount: number;
  requiredResourceCount: number;
  /** Bytes on the device. */
  completedResourceSize: number;
};

export type OfflinePackError = {
  name: string;
  message: string;
  /** False when the download carries on by itself, for example after the connection comes back. */
  fatal: boolean;
};

export type OfflineProgressListener = (pack: OfflinePack, status: OfflinePackStatus) => void;
export type OfflineErrorListener = (pack: OfflinePack, error: OfflinePackError) => void;

type NativeStatus = Omit<OfflinePackStatus, 'percentage'> & { precise: boolean; metadata?: string };
type NativePack = { styleURLs: string[]; west: number; south: number; east: number; north: number; minZoom: number; maxZoom: number };
type Subscription = { remove(): void };

type NativeModule = {
  offlineLoad(name: string, pack: NativePack, metadata: string): Promise<void>;
  offlinePause(name: string): Promise<void>;
  offlineList(): Promise<NativeStatus[]>;
  offlineRemove(name: string): Promise<void>;
  offlineInvalidate(name: string): Promise<void>;
  setMaximumAmbientCacheSize(bytes: number): Promise<void>;
  clearAmbientCache(): Promise<void>;
  invalidateAmbientCache(): Promise<void>;
  addListener(event: 'onOfflineProgress', listener: (s: NativeStatus) => void): Subscription;
  addListener(event: 'onOfflineError', listener: (e: OfflinePackError) => void): Subscription;
};

const native = requireNativeModule<NativeModule>('MapstrixMaps');

function toStatus(s: NativeStatus): OfflinePackStatus {
  const { precise, metadata: _, ...rest } = s;
  const share = s.requiredResourceCount > 0 ? (100 * s.completedResourceCount) / s.requiredResourceCount : 0;
  // Until the number of tiles is known the share means nothing; 100 is kept for complete packs.
  return { ...rest, percentage: s.state === 'complete' ? 100 : precise ? Math.min(99.9, share) : 0 };
}

/** A map area kept on the device, like @rnmapbox/maps' `OfflinePack`. */
export class OfflinePack {
  constructor(private readonly options: OfflineCreatePackOptions) {}

  get name(): string {
    return this.options.name;
  }
  get bounds(): [Position, Position] {
    return this.options.bounds;
  }
  get metadata(): Record<string, unknown> {
    return this.options.metadata ?? {};
  }

  async status(): Promise<OfflinePackStatus | null> {
    const s = (await native.offlineList()).find((x) => x.name === this.name);
    if (!s) return null;
    return toStatus(s.state !== 'complete' && active.has(this.name) ? { ...s, state: 'active' } : s);
  }

  /** Starts or continues the download. Interrupted downloads do not continue by themselves at the next launch: call this. */
  async resume(): Promise<void> {
    const { name, styleURL, bounds, minZoom = 0, maxZoom = 15 } = this.options;
    const [a, b] = bounds;
    active.add(name);
    ensureListening();
    await native.offlineLoad(
      name,
      {
        styleURLs: Array.isArray(styleURL) ? styleURL : [styleURL],
        west: Math.min(a[0], b[0]),
        east: Math.max(a[0], b[0]),
        south: Math.min(a[1], b[1]),
        north: Math.max(a[1], b[1]),
        minZoom,
        maxZoom,
      },
      JSON.stringify(this.options),
    );
  }

  /** Stops the download and keeps what is there. */
  async pause(): Promise<void> {
    active.delete(this.name);
    await native.offlinePause(this.name);
  }
}

const active = new Set<string>();
const packs = new Map<string, OfflinePack>();
const progressListeners = new Map<string, Set<OfflineProgressListener>>();
const errorListeners = new Map<string, Set<OfflineErrorListener>>();
let listening = false;

function ensureListening() {
  if (listening) return;
  listening = true;
  native.addListener('onOfflineProgress', (s) => {
    const pack = packs.get(s.name);
    // Progress that was already on its way when the pack was paused or deleted.
    if (!pack || (s.state === 'active' && !active.has(s.name))) return;
    if (s.state === 'complete') active.delete(s.name);
    const status = toStatus(s);
    progressListeners.get(s.name)?.forEach((l) => l(pack, status));
  });
  native.addListener('onOfflineError', (e) => {
    const pack = packs.get(e.name);
    if (!pack) return;
    if (e.fatal) active.delete(e.name);
    errorListeners.get(e.name)?.forEach((l) => l(pack, e));
  });
}

const add = <T>(map: Map<string, Set<T>>, name: string, listener: T) => {
  if (!map.has(name)) map.set(name, new Set());
  map.get(name)!.add(listener);
};

/**
 * Downloads map areas for use without a connection, like @rnmapbox/maps' `offlineManager`. Maps use the packs by
 * themselves. Search, directions and rerouting still need a connection.
 */
export const offlineManager = {
  /** Creates a pack and starts downloading it. Resolves once the download has started; follow it with the listeners. */
  async createPack(options: OfflineCreatePackOptions, progressListener?: OfflineProgressListener, errorListener?: OfflineErrorListener): Promise<void> {
    if (await this.getPack(options.name)) throw new Error(`Offline pack with name ${options.name} already exists.`);
    const pack = new OfflinePack(options);
    packs.set(options.name, pack);
    this.subscribe(options.name, progressListener, errorListener);
    await pack.resume();
  },

  async getPacks(): Promise<OfflinePack[]> {
    for (const s of await native.offlineList()) {
      if (packs.has(s.name)) continue;
      try {
        packs.set(s.name, new OfflinePack(JSON.parse(s.metadata ?? '')));
      } catch {
        // Made with the native SDK, not by this API.
      }
    }
    return [...packs.values()];
  },

  async getPack(name: string): Promise<OfflinePack | undefined> {
    return (await this.getPacks()).find((p) => p.name === name);
  },

  async deletePack(name: string): Promise<void> {
    active.delete(name);
    packs.delete(name);
    this.unsubscribe(name);
    await native.offlineRemove(name);
  },

  /** Makes maps check the pack for newer data the next time it is shown online. Unchanged tiles are not downloaded again. */
  invalidatePack: (name: string): Promise<void> => native.offlineInvalidate(name),

  subscribe(name: string, progressListener?: OfflineProgressListener, errorListener?: OfflineErrorListener): void {
    if (progressListener) add(progressListeners, name, progressListener);
    if (errorListener) add(errorListeners, name, errorListener);
    ensureListening();
  },

  unsubscribe(name: string): void {
    progressListeners.delete(name);
    errorListeners.delete(name);
  },

  /**
   * Maps keep recently viewed data on the device by themselves, 50 MB by default. This changes the limit, in bytes; call
   * it at every launch. Packs are not part of it.
   */
  setMaximumAmbientCacheSize: (bytes: number): Promise<void> => native.setMaximumAmbientCacheSize(bytes),
  clearAmbientCache: (): Promise<void> => native.clearAmbientCache(),
  invalidateAmbientCache: (): Promise<void> => native.invalidateAmbientCache(),
};
