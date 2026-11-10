// Loaded only in local development for an explicit synthetic-media browser check.
export function testMicrophone() {
  const context = new AudioContext();
  const destination = context.createMediaStreamDestination();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = 440;
  gain.gain.value = 0.03;
  oscillator.connect(gain).connect(destination);
  oscillator.start();
  void context.resume();
  return { stream: destination.stream, release: () => { oscillator.stop(); void context.close(); } };
}
