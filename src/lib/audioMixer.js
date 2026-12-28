export function createAudioMixer() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const context = new AudioCtx();
  const destination = context.createMediaStreamDestination();
  const analyser = context.createAnalyser();
  analyser.fftSize = 256;
  const master = context.createGain();
  master.gain.value = 1;
  master.connect(destination);
  master.connect(analyser);

  let micSource = null;
  let secondarySource = null;
  let secondaryElement = null;
  const timeData = new Uint8Array(analyser.fftSize);

  function disconnect(node) {
    try {
      node?.disconnect();
    } catch {
      // Already disconnected.
    }
  }

  return {
    context,
    async resume() {
      if (context.state === 'suspended') await context.resume();
    },
    connectMic(stream) {
      disconnect(micSource);
      micSource = null;
      const track = stream?.getAudioTracks?.()[0];
      if (!track) return;
      micSource = context.createMediaStreamSource(new MediaStream([track]));
      micSource.connect(master);
    },
    connectSecondaryStream(stream) {
      disconnect(secondarySource);
      secondarySource = null;
      const track = stream?.getAudioTracks?.()[0];
      if (!track) return;
      secondarySource = context.createMediaStreamSource(new MediaStream([track]));
      secondarySource.connect(master);
    },
    async connectSecondaryFile(file) {
      if (secondaryElement) {
        secondaryElement.pause();
        URL.revokeObjectURL(secondaryElement.src);
        secondaryElement = null;
      }
      disconnect(secondarySource);
      secondarySource = null;
      if (!file) return;
      const element = new Audio();
      element.src = URL.createObjectURL(file);
      element.loop = true;
      element.crossOrigin = 'anonymous';
      secondaryElement = element;
      secondarySource = context.createMediaElementSource(element);
      secondarySource.connect(master);
      await element.play();
    },
    setMuted(muted) {
      master.gain.setTargetAtTime(muted ? 0 : 1, context.currentTime, 0.01);
    },
    getLevel() {
      analyser.getByteTimeDomainData(timeData);
      let sum = 0;
      for (let i = 0; i < timeData.length; i += 1) {
        const centered = (timeData[i] - 128) / 128;
        sum += centered * centered;
      }
      return Math.min(1, Math.sqrt(sum / timeData.length) * 2.4);
    },
    getOutputStream() {
      return destination.stream;
    },
    async close() {
      disconnect(micSource);
      disconnect(secondarySource);
      if (secondaryElement) {
        secondaryElement.pause();
        URL.revokeObjectURL(secondaryElement.src);
      }
      await context.close().catch(() => {});
    },
  };
}
