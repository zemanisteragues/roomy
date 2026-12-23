// Decode locally and only send an explicitly selected still for inference.
export async function keyframes(file: File) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const url = URL.createObjectURL(file);
  function wait(event: string) {
    return new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(fail, 15000);
      function clear() {
        clearTimeout(timeout);
        video.removeEventListener('error', fail);
        video.removeEventListener(event, ready);
      }
      function fail() {
        clear();
        reject(Error('Export a stitched MP4 with a browser-compatible codec.'));
      }
      function ready() {
        clear();
        resolve();
      }
      video.addEventListener('error', fail);
      video.addEventListener(event, ready);
    });
  }
  try {
    const loaded = wait('loadedmetadata');
    video.src = url;
    await loaded;
    if (
      !Number.isFinite(video.duration) ||
      video.duration <= 0 ||
      Math.abs(video.videoWidth / video.videoHeight - 2) > 0.03
    )
      throw Error('Export a stitched 2:1 panoramic video first.');
    const frame = document.createElement('canvas'),
      small = document.createElement('canvas');
    frame.width = Math.min(3072, video.videoWidth);
    frame.height = Math.round(frame.width / 2);
    small.width = 192;
    small.height = 96;
    const ctx = small.getContext('2d', { willReadFrequently: true })!;
    const frames: { url: string; time: number; score: number; sample: Uint8ClampedArray }[] = [];
    for (let i = 0; i < 8; i++) {
      const seek = wait('seeked');
      video.currentTime = (video.duration * (i + 0.4)) / 8;
      await seek;
      ctx.drawImage(video, 0, 0, 192, 96);
      const sample = ctx.getImageData(0, 0, 192, 96).data;
      let score = 0;
      for (let k = 4; k < sample.length - 4; k += 4)
        score += Math.abs(sample[k - 4] + sample[k + 4] - 2 * sample[k]);
      const duplicate = frames.find(({ sample: s }) => {
        let d = 0;
        for (let k = 0; k < s.length; k += 16) d += Math.abs(s[k] - sample[k]);
        return d / (s.length / 16) < 5;
      });
      if (duplicate && duplicate.score >= score) continue;
      if (duplicate) frames.splice(frames.indexOf(duplicate), 1);
      frame.getContext('2d')!.drawImage(video, 0, 0, frame.width, frame.height);
      frames.push({ sample, score, time: video.currentTime, url: frame.toDataURL('image/jpeg', 0.94) });
    }
    return frames
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map(({ url, time }) => ({ url, time }));
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
