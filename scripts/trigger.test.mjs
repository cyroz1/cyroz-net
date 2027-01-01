import assert from 'node:assert/strict';
import { findTrigger } from '../js/trigger.js';

for (const sampleRate of [44100, 48000, 96000, 192000]) {
    const visible = Math.round(.04 * sampleRate);
    const pre = Math.floor(visible / 2);
    const data = new Float32Array(2 ** Math.ceil(Math.log2(sampleRate * .09)));
    for (const frequency of [25, 30, 55, 110, 440]) {
        const state = { sampleRate };
        for (let frame = 0; frame < 50; frame++) {
            for (let i = 0; i < data.length; i++) {
                const phase = 2 * Math.PI * frequency * (i / sampleRate + frame / 60);
                data[i] = .08 * Math.sin(phase) + .02 * Math.sin(phase * 3);
            }
            const index = findTrigger(data, visible, pre, state, frame / 60);
            assert(index >= pre && index + visible - pre <= data.length);
            if (frequency <= 110) assert(Math.abs(state.bassHz - frequency) < 1, [sampleRate,frequency,frame,state.bassHz]);
            const cycles = frequency * (index / sampleRate + frame / 60) - (state.bassHz ? .25 : 0);
            assert(Math.abs(cycles - Math.round(cycles)) < .005);
        }
    }
    data.fill(0);
    assert.equal(findTrigger(data, visible, pre, { sampleRate }), data.length - visible + pre);
}

// A non-repeating overtone makes the old buffer's trigger a perfect match.
// With several new cycles available, the trace must still move forward.
{
    const state = { sampleRate: 48000 };
    const pcm = Float32Array.from({length: 48000}, (_, i) =>
        Math.sin(i * .04) + .25 * Math.sin(i * .137));
    let previous = -1;
    for (let offset = 0; offset + 8192 < pcm.length; offset += 800) {
        const buffer = pcm.subarray(offset, offset + 8192);
        const position = offset + findTrigger(buffer, 1920, 288, state, offset / state.sampleRate);
        assert(position > previous + 1, 'reused an old trigger');
        previous = position;
    }
}

// A sliding sub with a second harmonic and an unrelated high tone must
// stay centered on the fundamental's crest, not on the mix's crossings.
for (const sampleRate of [44100, 48000, 96000]) {
    const state = { sampleRate };
    const visible = Math.round(.04 * sampleRate);
    const pre = Math.floor(visible / 2);
    const length = 2 ** Math.ceil(Math.log2(sampleRate * .09));
    const pitch = t => t < 1 ? 32 + 48 * t : 43;
    const cycles = t => t < 1 ? 32*t + 24*t*t : 56 + 43*(t-1);
    const signal = Float32Array.from({ length: 1.5 * sampleRate }, (_, i) => {
        const angle = 2 * Math.PI * cycles(i / sampleRate);
        return .5 * Math.cos(angle) + .23 * Math.sin(2 * angle) + .15 * Math.sin(i * 5900 / sampleRate);
    });
    for (let frame = 12; frame < 90; frame++) {
        const end = Math.round(frame * sampleRate / 60);
        const data = signal.subarray(end - length, end);
        const trigger = findTrigger(data, visible, pre, state, end / sampleRate);
        assert(trigger >= pre && trigger + visible - pre <= length);
        if (frame >= 60 && frame < 64) continue;
        const time = (end - length + trigger) / sampleRate;
        assert(Math.abs(state.bassHz / pitch(time) - 1) < .06, [frame,state.bassHz,pitch(time)]);
        assert(Math.abs(cycles(time) - Math.round(cycles(time))) < .03);
    }
}
