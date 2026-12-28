const ICE_GATHER_TIMEOUT_MS = 2500;

export const WHIP_STATES = {
  idle: 'Idle',
  connecting: 'Connecting',
  live: 'Live',
  error: 'Error',
};

function waitForIceGathering(pc, timeoutMs = ICE_GATHER_TIMEOUT_MS) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pc.removeEventListener('icegatheringstatechange', onChange);
      resolve();
    }, timeoutMs);
    function onChange() {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', onChange);
        resolve();
      }
    }
    pc.addEventListener('icegatheringstatechange', onChange);
  });
}

function resolveResourceUrl(endpoint, locationHeader) {
  if (!locationHeader) return endpoint;
  try {
    return new URL(locationHeader, endpoint).href;
  } catch {
    return endpoint;
  }
}

export function createWhipClient({
  RTCPeerConnectionImpl = typeof RTCPeerConnection === 'undefined' ? null : RTCPeerConnection,
  fetchImpl = typeof fetch === 'undefined' ? null : fetch.bind(globalThis),
} = {}) {
  let pc = null;
  let resourceUrl = '';
  let state = 'idle';
  let lastError = '';
  const listeners = new Set();

  function emit() {
    const snapshot = { state, label: WHIP_STATES[state] || state, error: lastError };
    listeners.forEach((listener) => listener(snapshot));
  }

  function setState(next, error = '') {
    state = next;
    lastError = error;
    emit();
  }

  async function teardown(sendDelete) {
    const currentPc = pc;
    const currentResource = resourceUrl;
    pc = null;
    resourceUrl = '';
    if (currentPc) {
      currentPc.getSenders?.().forEach((sender) => {
        try {
          currentPc.removeTrack(sender);
        } catch {
          // Sender already gone.
        }
      });
      currentPc.close();
    }
    if (sendDelete && currentResource && fetchImpl) {
      try {
        await fetchImpl(currentResource, { method: 'DELETE' });
      } catch {
        // Relay may already be gone. Local cleanup still matters.
      }
    }
  }

  return {
    getState() {
      return { state, label: WHIP_STATES[state] || state, error: lastError };
    },
    subscribe(listener) {
      listeners.add(listener);
      listener(this.getState());
      return () => listeners.delete(listener);
    },
    async connect({ endpoint, token, stream }) {
      if (!endpoint) {
        setState('error', 'Enter a WHIP endpoint URL.');
        throw new Error('Enter a WHIP endpoint URL.');
      }
      if (!stream) {
        setState('error', 'Start the camera before going live.');
        throw new Error('Start the camera before going live.');
      }
      if (!RTCPeerConnectionImpl || !fetchImpl) {
        setState('error', 'This browser cannot open a WHIP session.');
        throw new Error('This browser cannot open a WHIP session.');
      }

      await teardown(true);
      setState('connecting');

      pc = new RTCPeerConnectionImpl({
        bundlePolicy: 'max-bundle',
      });

      const videoTrack = stream.getVideoTracks()[0];
      const audioTrack = stream.getAudioTracks()[0];
      if (videoTrack) pc.addTransceiver(videoTrack, { direction: 'sendonly' });
      if (audioTrack) pc.addTransceiver(audioTrack, { direction: 'sendonly' });

      pc.addEventListener('connectionstatechange', () => {
        if (!pc) return;
        if (pc.connectionState === 'connected') setState('live');
        if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
          setState('error', 'WHIP connection dropped. Local recording is unaffected.');
        }
      });

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await waitForIceGathering(pc);

        const headers = { 'Content-Type': 'application/sdp' };
        if (token) headers.Authorization = `Bearer ${token}`;

        const response = await fetchImpl(endpoint, {
          method: 'POST',
          headers,
          body: pc.localDescription?.sdp || offer.sdp,
        });

        if (response.status !== 201 && response.status !== 200) {
          const detail = await response.text().catch(() => '');
          throw new Error(detail || `WHIP endpoint returned ${response.status}.`);
        }

        const answer = await response.text();
        resourceUrl = resolveResourceUrl(endpoint, response.headers.get('Location'));
        await pc.setRemoteDescription({ type: 'answer', sdp: answer });
        setState('live');
        return this.getState();
      } catch (error) {
        await teardown(true);
        setState('error', error.message || 'WHIP handshake failed.');
        throw error;
      }
    },
    async disconnect() {
      await teardown(true);
      setState('idle');
    },
    async reconnect(options) {
      await this.disconnect();
      return this.connect(options);
    },
  };
}
