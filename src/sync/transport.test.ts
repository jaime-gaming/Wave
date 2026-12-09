import { afterEach, expect, it, vi } from 'vitest';
import { createTransport, GATHER_TIMEOUT_MS } from './transport';
import { encodeSignal } from './signal';

class Peer {
  static last: Peer;
  iceGatheringState = 'gathering';
  localDescription: { toJSON: () => RTCSessionDescriptionInit } | null = null;
  onicegatheringstatechange: (() => void) | null = null;
  onicecandidate: ((event: { candidate: { candidate: string } | null }) => void) | null = null;
  ondatachannel = null;
  onconnectionstatechange = null;
  constructor() {
    Peer.last = this;
  }
  createDataChannel() {
    return { readyState: 'connecting', close: vi.fn() };
  }
  async createOffer() {
    return { type: 'offer', sdp: 'test' };
  }
  async setLocalDescription(value: RTCSessionDescriptionInit) {
    this.localDescription = { toJSON: () => value };
  }
  setRemoteDescription = vi.fn();
  close = vi.fn();
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it('waits for ICE even when the pairing screen was opened long before the offer', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('RTCPeerConnection', Peer);
  const transport = createTransport({ polite: false }, { onMessage: vi.fn(), onState: vi.fn() });
  await vi.advanceTimersByTimeAsync(GATHER_TIMEOUT_MS * 2);
  let settled = false;
  const code = transport.localCode().then(() => {
    settled = true;
  });
  await vi.advanceTimersByTimeAsync(1);
  expect(settled).toBe(false);
  Peer.last.iceGatheringState = 'complete';
  Peer.last.onicegatheringstatechange?.();
  await code;
  expect(settled).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
  transport.close();
});
it('rejects malformed signaling before touching the remote description', async () => {
  vi.stubGlobal('RTCPeerConnection', Peer);
  const transport = createTransport({ polite: false }, { onMessage: vi.fn(), onState: vi.fn() });
  await expect(
    transport.acceptCode(
      await encodeSignal({
        mode: 'offer',
        description: { type: 'answer', sdp: 'test' },
        candidates: [],
      }),
    ),
  ).rejects.toThrow('Invalid connection code');
  expect(Peer.last.setRemoteDescription).not.toHaveBeenCalled();
  transport.close();
});

it('waits for an open channel and applies backpressure until its buffer drains', async () => {
  class Channel extends EventTarget {
    readyState = 'connecting';
    bufferedAmount = 0;
    bufferedAmountLowThreshold = 0;
    onopen?: () => void;
    onclose?: () => void;
    onerror?: () => void;
    onmessage?: () => void;
    send = vi.fn();
    close = vi.fn(() => {
      this.readyState = 'closed';
      this.onclose?.();
      this.dispatchEvent(new Event('close'));
    });
  }
  class BufferedPeer extends Peer {
    static channel: Channel;
    override createDataChannel() {
      BufferedPeer.channel = new Channel();
      return BufferedPeer.channel;
    }
  }
  vi.stubGlobal('RTCPeerConnection', BufferedPeer);
  const transport = createTransport({ polite: false }, { onMessage: vi.fn(), onState: vi.fn() });
  const code = transport.localCode();
  Peer.last.iceGatheringState = 'complete';
  Peer.last.onicegatheringstatechange?.();
  await code;
  const channel = BufferedPeer.channel;
  const first = transport.send('first');
  await Promise.resolve();
  expect(channel.send).not.toHaveBeenCalled();
  channel.readyState = 'open';
  channel.onopen?.();
  await first;
  expect(channel.send).toHaveBeenCalledWith('first');
  channel.bufferedAmount = 600 * 1024;
  const second = transport.send('second');
  await Promise.resolve();
  expect(channel.send).toHaveBeenCalledTimes(1);
  channel.bufferedAmount = 100 * 1024;
  channel.dispatchEvent(new Event('bufferedamountlow'));
  await second;
  expect(channel.send).toHaveBeenLastCalledWith('second');
  transport.close();
});

it('rejects pending sends if the connection closes before opening', async () => {
  vi.stubGlobal('RTCPeerConnection', Peer);
  const transport = createTransport({ polite: false }, { onMessage: vi.fn(), onState: vi.fn() });
  const send = transport.send('hello');
  await Promise.resolve();
  transport.close();
  await expect(send).rejects.toThrow('closed');
});

it('can finish after a public candidate settles without waiting for a stalled STUN server', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('RTCPeerConnection', Peer);
  const transport = createTransport({ polite: false }, { onMessage: vi.fn(), onState: vi.fn() });
  let settled = false;
  const code = transport.localCode().then(() => {
    settled = true;
  });
  await vi.advanceTimersByTimeAsync(1);
  Peer.last.onicecandidate?.({
    candidate: { candidate: 'candidate:1 1 udp 1 203.0.113.1 4000 typ srflx' },
  });
  await vi.advanceTimersByTimeAsync(1199);
  expect(settled).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await code;
  expect(settled).toBe(true);
  transport.close();
});

it('closes an existing device connection and refuses new ones when online features are off', async () => {
  const { setOnlineFeatures } = await import('../ui/network');
  vi.stubGlobal('RTCPeerConnection', Peer);
  const transport = createTransport({ polite: false }, { onMessage: vi.fn(), onState: vi.fn() });
  try {
    setOnlineFeatures(false);
    expect(transport.state).toBe('closed');
    expect(Peer.last.close).toHaveBeenCalled();
    expect(() =>
      createTransport({ polite: false }, { onMessage: vi.fn(), onState: vi.fn() }),
    ).toThrow('Online features are off');
  } finally {
    transport.close();
    setOnlineFeatures(true);
    localStorage.removeItem('wave-automatic-online');
  }
});

it('cancels ICE gathering immediately when the transport closes', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('RTCPeerConnection', Peer);
  const transport = createTransport({ polite: false }, { onMessage: vi.fn(), onState: vi.fn() });
  const code = transport.localCode();
  await vi.advanceTimersByTimeAsync(1);
  transport.close();
  await expect(code).rejects.toThrow('closed');
  expect(vi.getTimerCount()).toBe(0);
  await expect(transport.localCode()).rejects.toThrow('closed');
});

it('cleans up the peer when the channel closes unexpectedly', async () => {
  class ClosingPeer extends Peer {
    static channel: ReturnType<Peer['createDataChannel']> & { onclose?: () => void };
    override createDataChannel() {
      ClosingPeer.channel = { readyState: 'connecting', close: vi.fn() };
      return ClosingPeer.channel;
    }
  }
  vi.stubGlobal('RTCPeerConnection', ClosingPeer);
  const transport = createTransport({ polite: false }, { onMessage: vi.fn(), onState: vi.fn() });
  const code = transport.localCode();
  await Promise.resolve();
  const peer = Peer.last;
  peer.iceGatheringState = 'complete';
  peer.onicegatheringstatechange?.();
  await code;
  ClosingPeer.channel.onclose?.();
  expect(transport.state).toBe('closed');
  expect(peer.close).toHaveBeenCalledTimes(1);
  transport.close();
  expect(peer.close).toHaveBeenCalledTimes(1);
});

it('accepts an answer only on the original connection and ignores an exact repeat', async () => {
  vi.stubGlobal('RTCPeerConnection', Peer);
  const host = createTransport({ polite: false }, { onMessage: vi.fn(), onState: vi.fn() });
  Peer.last.iceGatheringState = 'complete';
  const offer = await host.localCode();
  const remote = Peer.last.setRemoteDescription;
  const answer = await encodeSignal({
    mode: 'answer',
    description: { type: 'answer', sdp: 'reply' },
    candidates: [],
  });
  await expect(host.acceptCode(offer)).rejects.toThrow('Use the reply');
  expect(remote).not.toHaveBeenCalled();
  await host.acceptCode(answer);
  await host.acceptCode(answer);
  expect(remote).toHaveBeenCalledTimes(1);
  const different = await encodeSignal({
    mode: 'answer',
    description: { type: 'answer', sdp: 'another' },
    candidates: [],
  });
  await expect(host.acceptCode(different)).rejects.toThrow('first device');
  expect(remote).toHaveBeenCalledTimes(1);
  host.close();
  const guest = createTransport({ polite: true }, { onMessage: vi.fn(), onState: vi.fn() });
  await expect(guest.acceptCode(answer)).rejects.toThrow('first device');
  expect(Peer.last.setRemoteDescription).not.toHaveBeenCalled();
  guest.close();
});

it('does not apply two replies concurrently', async () => {
  vi.stubGlobal('RTCPeerConnection', Peer);
  const host = createTransport({ polite: false }, { onMessage: vi.fn(), onState: vi.fn() });
  Peer.last.iceGatheringState = 'complete';
  await host.localCode();
  let finish!: () => void;
  Peer.last.setRemoteDescription.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const answer = await encodeSignal({
    mode: 'answer',
    description: { type: 'answer', sdp: 'reply' },
    candidates: [],
  });
  const first = host.acceptCode(answer);
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
  await expect(host.acceptCode(answer)).rejects.toThrow('Please wait');
  finish();
  await first;
  expect(Peer.last.setRemoteDescription).toHaveBeenCalledTimes(1);
  host.close();
});

it('replaces browser connection errors with a safe instruction to restart', async () => {
  vi.stubGlobal('RTCPeerConnection', Peer);
  const host = createTransport({ polite: false }, { onMessage: vi.fn(), onState: vi.fn() });
  Peer.last.iceGatheringState = 'complete';
  await host.localCode();
  Peer.last.setRemoteDescription.mockRejectedValue(new Error('Called in wrong state: stable'));
  const answer = await encodeSignal({
    mode: 'answer',
    description: { type: 'answer', sdp: 'reply' },
    candidates: [],
  });
  await expect(host.acceptCode(answer)).rejects.toThrow('Start again on both devices');
  expect(host.state).toBe('closed');
});
