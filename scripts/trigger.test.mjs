import assert from 'node:assert/strict';
import { findTrigger } from '../js/trigger.js';

for (const sampleRate of [44100, 48000, 96000, 192000]) {
    const visible = Math.round(.04 * sampleRate);
    const pre = Math.round(.006 * sampleRate);
    const data = new Float32Array(2 ** Math.ceil(Math.log2(sampleRate * .09)));
    for (const frequency of [30, 55, 110, 440]) {
        const state = { sampleRate };
        for (let frame = 0; frame < 50; frame++) {
            for (let i = 0; i < data.length; i++) {
                const phase = 2 * Math.PI * frequency * (i / sampleRate + frame / 60);
                data[i] = .08 * Math.sin(phase) + .02 * Math.sin(phase * 3);
            }
            const index = findTrigger(data, visible, pre, state);
            assert(index >= pre && index + visible - pre <= data.length);
            const cycles = frequency * (index / sampleRate + frame / 60);
            assert(Math.abs(cycles - Math.round(cycles)) < .0001);
        }
    }
    data.fill(0);
    assert.equal(findTrigger(data, visible, pre, { sampleRate }), data.length - visible + pre);
}
