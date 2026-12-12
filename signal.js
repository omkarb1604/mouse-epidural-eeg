'use strict';

const bandLimits = [
  ['Delta', 0.5, 4], ['Theta', 4, 8], ['Alpha', 8, 13],
  ['Beta', 13, 30], ['Low gamma', 30, 55], ['High gamma', 65, 100]
];

function parseEDF(buffer) {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('latin1');
  const field = (offset, length) => decoder.decode(bytes.subarray(offset, offset + length)).trim();
  const number = (offset, width) => field(offset, width) ? Number(field(offset, width)) : NaN;
  if (!bytes.length) throw Error('This file is empty. Choose a complete EDF recording.');
  if (!bytes.subarray(0, 256).some(Boolean)) throw Error('The file header contains only zeros. If this is a cloud placeholder, download the original recording from OneDrive or restore it from backup, then choose the downloaded EDF.');
  if (bytes.length < 256 || field(0, 8) !== '0') throw Error('Choose a 16-bit EDF or continuous EDF+ file.');
  if (field(192, 44).startsWith('EDF+D')) throw Error('Discontinuous EDF+ recordings are unsupported.');
  const count = number(252, 4);
  const headerSize = number(184, 8);
  const duration = number(244, 8);
  if (!Number.isInteger(count) || count < 1 || headerSize !== 256 * (count + 1) ||
      bytes.length < headerSize || !(duration > 0) || !Number.isFinite(duration)) throw Error('Invalid EDF header.');
  let recordSamples = 0;
  const channels = [];
  for (let i = 0; i < count; i++) {
    const value = (column, width) => number(256 + count * column + i * width, width);
    const label = field(256 + i * 16, 16);
    const samples = value(216, 8);
    if (!Number.isInteger(samples) || samples <= 0) throw Error('Invalid channel sample count.');
    const offset = recordSamples;
    recordSamples += samples;
    if (label === 'EDF Annotations') continue;
    const unit = field(256 + count * 96 + i * 8, 8) || 'physical units';
    const physicalMin = value(104, 8), physicalMax = value(112, 8);
    const digitalMin = value(120, 8), digitalMax = value(128, 8);
    const scale = (physicalMax - physicalMin) / (digitalMax - digitalMin);
    const rate = samples / duration;
    if (!Number.isFinite(scale) || !scale || digitalMax <= digitalMin || rate < 2 || rate > 16384) continue;
    channels.push({label: label || 'Channel ' + (i + 1), unit, samples, offset, physicalMin, digitalMin, scale, rate});
  }
  const records = (bytes.length - headerSize) / (2 * recordSamples);
  const declared = number(236, 8);
  if (!Number.isInteger(records) || records < 1 || (declared !== -1 && declared !== records)) throw Error('EDF record count does not match the file size.');
  if (!channels.length) throw Error('No supported signal channels found.');
  const view = new DataView(buffer);
  return {channels, duration:records*duration, read(channel, start=0, seconds=60) {
    const first = Math.ceil(start * channel.rate);
    const last = Math.min(records*channel.samples, Math.ceil((start+seconds)*channel.rate));
    const size = Math.max(0,last-first);
    return Float64Array.from({length:size}, (_, i) => {
      const sample = first+i;
      const index = Math.floor(sample / channel.samples) * recordSamples + channel.offset + sample % channel.samples;
      return channel.physicalMin + (view.getInt16(headerSize + 2 * index, true) - channel.digitalMin) * channel.scale;
    });
  }};
}

function powerSpectrum(samples, rate, spectrogram = false) {
  const width = Math.min(samples.length, spectrogram ? 256 : Math.round(rate));
  if (width < 4) throw Error('The preview needs at least four samples per window.');
  const length = 2 ** Math.ceil(Math.log2(width));
  const window = Float64Array.from({length:width}, (_, i) => {
    if (!spectrogram) return 0.5 - 0.5 * Math.cos(2 * Math.PI * i / width);
    const edge = Math.min(i, width-i) / width;
    return edge >= 0.125 ? 1 : (1-Math.cos(8*Math.PI*edge))/2;
  });
  const energy = window.reduce((sum, x) => sum + x*x, 0);
  const real = new Float64Array(length), imag = new Float64Array(length);
  const density = new Float64Array(length / 2 + 1);
  const frames = [];
  const hop = spectrogram ? width - Math.floor(width/8) : Math.max(1,Math.floor(width/2));
  const bins = Math.min(density.length, Math.floor(100*length/rate)+1);
  let windows = 0;
  for (let start = 0; start + width <= samples.length; start += hop) {
    real.fill(0); imag.fill(0);
    let mean = 0;
    for (let i = 0; i < width; i++) mean += samples[start+i] / width;
    for (let i = 0; i < width; i++) real[i] = (samples[start+i] - mean) * window[i];
    // Radix-2 decimation in time, with bit-reversed input.
    for (let i = 1, j = 0; i < length; i++) {
      let bit = length >> 1;
      while (j & bit) { j ^= bit; bit >>= 1; }
      j ^= bit;
      if (i < j) [real[i], real[j]] = [real[j], real[i]];
    }
    for (let span = 2; span <= length; span *= 2) {
      const half = span / 2;
      for (let j = 0; j < half; j++) {
        const angle = -2 * Math.PI * j / span;
        const c = Math.cos(angle), s = Math.sin(angle);
        for (let a = j; a < length; a += span) {
          const b = a + half, re = c*real[b] - s*imag[b], im = c*imag[b] + s*real[b];
          real[b] = real[a]-re; imag[b] = imag[a]-im;
          real[a] += re; imag[a] += im;
        }
      }
    }
    const frame = spectrogram ? new Float32Array(bins) : null;
    for (let k = 0; k < density.length; k++) {
      const factor = k === 0 || k === length/2 ? 1 : 2;
      const power = factor*(real[k]**2 + imag[k]**2)/(energy*rate);
      density[k] += power;
      if (frame && k < bins) frame[k] = power;
    }
    if (frame) frames.push(frame);
    windows++;
  }
  return {density: density.map(x => x/windows), step:rate/length, frames, hop, width};
}

function integrateBand(density, step, low, high) {
  if (high > (density.length - 1) * step) return null;
  let sum = 0;
  for (let i = Math.floor(low/step); i < Math.ceil(high/step); i++) {
    const left = Math.max(low, i*step), right = Math.min(high, (i+1)*step);
    const slope = (density[i+1]-density[i])/step;
    const middle = (left+right)/2 - i*step;
    sum += (right-left)*(density[i] + middle*slope);
  }
  return sum;
}

if (typeof module !== 'undefined') module.exports = {parseEDF, powerSpectrum, integrateBand, bandLimits};
