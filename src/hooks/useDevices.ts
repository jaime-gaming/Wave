import { subscribeOnlineFeatures, onlineFeaturesEnabled } from '../ui/network';
import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { DeviceLink, type LinkStatus, type PeerLibrary } from '../sync/link';
import { createTransport, type Transport } from '../sync/transport';
import { decodeSignal } from '../sync/signal';
import { createRoom, joinRoom, answerRoom, pollRoom, cancelRoom, delay } from '../sync/rendezvous';
import { loadIdentity } from '../sync/identity';
import {
  deleteDeviceLoans,
  deleteLoan,
  forgetDevice,
  getDevices,
  getLoans,
  getSyncUsage,
  type SyncDevice,
} from '../sync/store';
import type { DeviceSummary, LoanRecord } from '../sync/loan';
import type { LibraryEntry } from '../sync/protocol';
import type { Track } from '../domain/types';

const DEVICE_ID_KEY = 'wave-device-id';
const DEVICE_NAME_KEY = 'wave-device-name';

function urlSafeId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/gu, '');
}

function deviceId() {
  try {
    const saved = localStorage.getItem(DEVICE_ID_KEY);
    if (saved && /^[A-Za-z0-9_-]{8,72}$/u.test(saved)) return saved;
    const created = urlSafeId();
    localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return urlSafeId();
  }
}

export function defaultDeviceName() {
  try {
    const saved = localStorage.getItem(DEVICE_NAME_KEY);
    if (saved) return saved;
  } catch {}
  const agent = navigator.userAgent;
  const platform = /Android/u.test(agent)
    ? 'Android'
    : /iPhone|iPad/u.test(agent)
      ? 'iPhone / iPad'
      : /Windows/u.test(agent)
        ? 'Windows'
        : /Macintosh/u.test(agent)
          ? 'Mac'
          : /Linux/u.test(agent)
            ? 'Linux'
            : 'Wave';
  return `${platform} · ${location.hostname || 'browser'}`.slice(0, 64);
}

export function pairingLink(payload: string) {
  const base = `${location.origin}${location.pathname}`;
  return `${base}#${/^\d{6}$/u.test(payload) ? 'wave-pair-code' : 'wave-pair'}=${encodeURIComponent(payload)}`;
}

export function readPairingLink(text: string): string | null {
  const value = text.trim();
  if (!value) return null;
  if (/^\d{3}[ -]\d{3}$/u.test(value)) return value.replace(/[ -]/gu, '');
  const match = /(?:^|[#&?])wave-pair(?:-code)?=([^&\s]+)/u.exec(value);
  if (match) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return null;
    }
  }
  return value.startsWith('wave1.') || /^\d{6}$/u.test(value) ? value : null;
}

const PAIRING_MESSAGES = new Set([
  'That does not look like a Wave code.',
  'Invalid connection code. Ask the other device for a new one.',
  'This is the first link. Use the reply from the other device instead.',
  'Open the first device where you started, then paste this reply there.',
  'The devices could not use this link. Start again on both devices.',
  'Please wait while the connection is being prepared.',
  'Online features are off in Privacy.',
  'That code is no longer available. Ask for a new one.',
]);
function pairingError(reason: unknown): string {
  return reason instanceof Error && PAIRING_MESSAGES.has(reason.message)
    ? reason.message
    : 'That link could not be read. Copy it again or start over on both devices.';
}

export type LinkStage =
  'idle' | 'show-code' | 'scan-reply' | 'scan-invite' | 'show-reply' | 'confirm' | 'connected';

export function useDevices(tracks: Track[]) {
  const tracksRef = useRef(tracks);
  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

  const [status, setStatus] = useState<LinkStatus>({ kind: 'idle' });
  const [stage, setStage] = useState<LinkStage>('idle');
  const [qr, setQr] = useState('');
  const [link, setLink] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [peerLibrary, setPeerLibrary] = useState<PeerLibrary | null>(null);
  const [devices, setDevices] = useState<SyncDevice[]>([]);
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [summaries, setSummaries] = useState<DeviceSummary[]>([]);
  const [usedBytes, setUsedBytes] = useState(0);
  const [capacityBytes, setCapacityBytes] = useState(0);
  const [progress, setProgress] = useState<{ received: number; total: number } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const linkRef = useRef<DeviceLink | null>(null);
  const transportRef = useRef<Transport | null>(null);
  const generation = useRef(0);
  const operation = useRef(false);
  const relayAbort = useRef<AbortController | null>(null);
  const roomRef = useRef<{ code: string; host: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [saved, borrowed, usage] = await Promise.all([
        getDevices(),
        getLoans(),
        getSyncUsage(),
      ]);
      setDevices(saved);
      setLoans(borrowed);
      setSummaries(usage.devices);
      setUsedBytes(usage.usage.bytes);
      setCapacityBytes(usage.usage.capacityBytes);
    } catch {}
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [saved, borrowed, usage] = await Promise.all([
          getDevices(),
          getLoans(),
          getSyncUsage(),
        ]);
        if (!active) return;
        setDevices(saved);
        setLoans(borrowed);
        setSummaries(usage.devices);
        setUsedBytes(usage.usage.bytes);
        setCapacityBytes(usage.usage.capacityBytes);
      } catch {}
    })();
    return () => {
      active = false;
    };
  }, []);

  const reset = useCallback(() => {
    generation.current += 1;
    relayAbort.current?.abort();
    relayAbort.current = null;
    if (roomRef.current) void cancelRoom(roomRef.current.code, roomRef.current.host);
    roomRef.current = null;
    operation.current = false;
    setBusy(false);
    setError('');
    linkRef.current?.close();
    transportRef.current?.close();
    linkRef.current = null;
    transportRef.current = null;
    setStatus({ kind: 'idle' });
    setStage('idle');
    setQr('');
    setLink('');
    setShortCode('');
    setPeerLibrary(null);
    setProgress(null);
  }, []);

  useEffect(() => () => reset(), [reset]);
  useEffect(
    () =>
      subscribeOnlineFeatures(() => {
        if (!onlineFeaturesEnabled()) reset();
      }),
    [reset],
  );

  const makeLink = useCallback(
    async (polite: boolean, token: number) => {
      if (!onlineFeaturesEnabled()) throw new Error('Online features are off in Privacy.');
      if (typeof RTCPeerConnection === 'undefined')
        throw new Error('This browser cannot link devices. Try Chrome, Edge or Safari.');
      const identity = await loadIdentity(deviceId(), defaultDeviceName());
      if (generation.current !== token) throw new Error('The connection closed.');
      if (!onlineFeaturesEnabled()) throw new Error('Online features are off in Privacy.');
      const device = DeviceLink.create(
        {
          tracks: () =>
            tracksRef.current.map((track) => ({
              id: track.id,
              title: track.title,
              artist: track.artist,
              album: track.album,
              duration: track.duration,
              size: track.blob?.size ?? 0,
              blob: track.blob ?? new Blob(),
            })),
          name: defaultDeviceName(),
          deviceId: identity.deviceId,
          onStatus: (next) => {
            if (generation.current !== token) return;
            setStatus(next);
            if (next.kind === 'connected') setStage('connected');
            if (next.kind === 'confirm') setStage('confirm');
            if (next.kind === 'failed') {
              setStage('idle');
              setPeerLibrary(null);
              setProgress(null);
            }
          },
          onLibrary: (value) => {
            if (generation.current === token) setPeerLibrary(value);
          },
          onProgress: (value) => {
            if (generation.current === token)
              setProgress(value ? { received: value.received, total: value.total } : null);
          },
          onLoaned: () => {
            if (generation.current === token) void refresh();
          },
          onDeviceSaved: () => {
            if (generation.current === token) void refresh();
          },
          onError: (message) => {
            if (generation.current === token) setError(message);
          },
        },
        identity,
      );
      const wire = createTransport(
        { polite },
        { onMessage: () => undefined, onState: () => undefined },
      );
      linkRef.current = device;
      transportRef.current = wire;
      return { device, wire };
    },
    [refresh],
  );

  const show = useCallback(async (payload: string, token: number) => {
    const value = pairingLink(payload);
    // A full pairing link routinely exceeds what fits in a QR symbol (an SDP
    // is several kilobytes; QR version 40 holds under 3 KB). The link itself
    // always works by copy, share or paste, so a QR failure must never
    // destroy the manual-exchange path.
    let image = '';
    try {
      image = await QRCode.toDataURL(value, {
        errorCorrectionLevel: 'L',
        margin: 1,
        width: 640,
        color: { dark: '#0b0e15', light: '#ffffff' },
      });
    } catch {}
    if (generation.current !== token) return;
    setLink(value);
    setQr(image);
  }, []);

  const invite = useCallback(async () => {
    if (operation.current) return;
    reset();
    operation.current = true;
    const token = generation.current;
    setBusy(true);
    try {
      const { device, wire } = await makeLink(false, token);
      const offer = await device.invite(wire);
      const controller = new AbortController();
      relayAbort.current = controller;
      let room: { code: string; host: string } | null = null;
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        room = await createRoom(offer, controller.signal);
      } catch {
      } finally {
        clearTimeout(timeout);
      }
      if (generation.current !== token) return;
      if (room) {
        roomRef.current = room;
        setShortCode(room.code);
        await show(room.code, token);
        if (generation.current !== token) return;
        setStage('show-code');
        const { code, host } = room;
        void (async () => {
          try {
            while (!controller.signal.aborted && generation.current === token) {
              await delay(1500, controller.signal);
              const answer = await pollRoom(code, host, controller.signal);
              if (answer) {
                roomRef.current = null;
                await wire.acceptCode(answer);
                if (generation.current === token)
                  setStage((current) => (current === 'show-code' ? 'confirm' : current));
                return;
              }
            }
          } catch {
            if (!controller.signal.aborted && generation.current === token) {
              setError('That code is no longer available. Ask for a new one.');
              setStage('idle');
            }
          }
        })();
      } else {
        relayAbort.current = null;
        await show(offer, token);
        if (generation.current === token) setStage('show-code');
      }
    } catch {
      if (generation.current === token)
        setError('The link could not be created. Please try again.');
    } finally {
      if (generation.current === token) {
        operation.current = false;
        setBusy(false);
      }
    }
  }, [makeLink, reset, show]);

  const acceptReply = useCallback(async (raw: string) => {
    if (operation.current) return;
    operation.current = true;
    const token = generation.current;
    setError('');
    setBusy(true);
    try {
      const payload = readPairingLink(raw);
      if (!payload) throw new Error('That does not look like a Wave code.');
      const wire = transportRef.current;
      if (!wire)
        throw new Error('Open the first device where you started, then paste this reply there.');
      await wire.acceptCode(payload);
      if (generation.current === token)
        setStage((current) => (current === 'show-code' ? 'confirm' : current));
    } catch (reason) {
      if (generation.current === token) setError(pairingError(reason));
    } finally {
      if (generation.current === token) {
        operation.current = false;
        setBusy(false);
      }
    }
  }, []);

  const join = useCallback(
    async (raw: string) => {
      if (operation.current) return;
      reset();
      operation.current = true;
      const token = generation.current;
      setBusy(true);
      try {
        const payload = readPairingLink(raw);
        if (!payload) throw new Error('That does not look like a Wave code.');
        const controller = new AbortController();
        relayAbort.current = controller;
        const numeric = /^\d{6}$/u.test(payload);
        const room = numeric ? await joinRoom(payload, controller.signal) : null;
        const offer = room?.offer ?? payload;
        const signal = await decodeSignal<{ mode?: string }>(offer);
        if (generation.current !== token) return;
        if (signal?.mode === 'answer')
          throw new Error('Open the first device where you started, then paste this reply there.');
        const { device, wire } = await makeLink(true, token);
        const reply = await device.join(wire, offer);
        if (generation.current !== token) return;
        if (reply && room) {
          await answerRoom(payload, room.guest, reply, controller.signal);
          if (generation.current === token)
            setStage((current) => (current === 'idle' ? 'confirm' : current));
        } else if (reply) {
          await show(reply, token);
          if (generation.current === token) setStage('show-reply');
        }
      } catch (reason) {
        if (generation.current === token) setError(pairingError(reason));
      } finally {
        if (generation.current === token) {
          operation.current = false;
          setBusy(false);
        }
      }
    },
    [makeLink, reset, show],
  );

  const confirm = useCallback(() => {
    linkRef.current?.confirm();
  }, []);

  const request = useCallback(async (entries: LibraryEntry[]) => {
    setError('');
    try {
      await linkRef.current?.request(entries);
      setProgress({ received: 0, total: 0 });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The songs could not be requested.');
    }
  }, []);

  const removeLoan = useCallback(
    async (loanId: string) => {
      await deleteLoan(loanId);
      await refresh();
    },
    [refresh],
  );

  const removeDevice = useCallback(
    async (id: string) => {
      await deleteDeviceLoans(id);
      await forgetDevice(id);
      await refresh();
    },
    [refresh],
  );

  return {
    status,
    stage,
    qr,
    link,
    shortCode,
    peerLibrary,
    devices,
    loans,
    summaries,
    usedBytes,
    capacityBytes,
    progress,
    error,
    busy,
    connected: status.kind === 'connected',
    confirmCode: status.kind === 'confirm' ? status.code : '',
    peerName: status.kind === 'confirm' || status.kind === 'connected' ? status.peerName : '',
    peerId: status.kind === 'connected' ? status.peerId : '',
    thisDevice: defaultDeviceName(),
    invite,
    join,
    acceptReply,
    confirm,
    request,
    removeLoan,
    removeDevice,
    reset,
    refresh,
  };
}
