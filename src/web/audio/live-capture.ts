import workletUrl from './pcm-worklet.js?url';

export async function capturePcm(stream: MediaStream, onFrame: (frame: ArrayBuffer) => void, onFailure: () => void) {
  const context = new AudioContext();
  try {
    if (!context.audioWorklet || context.sampleRate < 16000) throw new Error('AUDIO_UNSUPPORTED');
    await context.audioWorklet.addModule(workletUrl);
    await context.resume();
    if (context.state !== 'running') throw new Error('AUDIO_SUSPENDED');
    const source = context.createMediaStreamSource(stream);
    const processor = new AudioWorkletNode(context, 'meeting-pcm');
    const silent = context.createGain();
    silent.gain.value = 0;
    source.connect(processor).connect(silent).connect(context.destination);
    processor.port.onmessage = event => onFrame(event.data as ArrayBuffer);
    processor.onprocessorerror = onFailure;
    let stopped = false;
    context.onstatechange = () => { if (!stopped && context.state !== 'running') onFailure(); };
    return () => {
      if (stopped) return;
      stopped = true;
      context.onstatechange = null;
      processor.onprocessorerror = null;
      processor.port.onmessage = null;
      processor.port.close();
      source.disconnect(); processor.disconnect(); silent.disconnect();
      void context.close().catch(() => {});
    };
  } catch (error) { await context.close().catch(() => {}); throw error; }
}
