// Return a fractional rising zero crossing with room for the entire trace.
// Only search recent history, even when the analyser holds a larger buffer.
export function findTrigger(data, visible, pre, state, audioTime) {
    const last = data.length - visible + pre;
    // Consecutive analyser buffers overlap. Reusing the identical samples
    // scores a perfect match but freezes the display until they expire.
    const advance = Math.round((audioTime - state.time) * state.sampleRate);
    const previous = state.index - advance;
    const first = Math.max(pre, last - Math.ceil(state.sampleRate * .05));
    const reference = state.reference ??= new Float32Array(64);
    const step = (visible - 2) / (reference.length - 1);
    let peak = 0;
    for (let i = first; i <= last; i++) peak = Math.max(peak, Math.abs(data[i]));
    const threshold = Math.max(.001, peak * .16);
    let armed = false;
    let best = last;
    let held = false;
    let score = -Infinity;
    for (let i = first + 1; i <= last; i++) {
        if (data[i - 1] < -threshold) armed = true;
        if (!armed || data[i] <= 0 || data[i - 1] > 0) continue;
        armed = false;
        const crossing = i - data[i] / (data[i] - data[i - 1]);
        if (crossing <= previous + 1) {
            held = true;
            continue;
        }
        // Normalized correlation favors the same phase on complex waves.
        let dot = 0;
        let energy = 0;
        for (let j = 0; j < reference.length; j++) {
            const sample = data[Math.round(crossing - pre + j * step)];
            dot += sample * reference[j];
            energy += sample * sample;
        }
        const similarity = dot / Math.sqrt(energy * (state.energy || 1) + 1e-14);
        const candidate = similarity - .05 * (last - crossing) / (last - first);
        if (candidate > score) {
            best = crossing;
            score = candidate;
        }
    }
    if (score === -Infinity) {
        // Hold a slow cycle until its next crossing. On attack or decay the
        // signal may never reach the arming threshold, so relax it once.
        if (held && previous >= first) best = previous;
        else for (let i = last; i > first; i--) {
            if (data[i - 1] <= 0 && data[i] > 0) {
                best = i - data[i] / (data[i] - data[i - 1]);
                break;
            }
        }
    }
    state.time = audioTime;
    state.index = best;
    state.energy = 0;
    for (let j = 0; j < reference.length; j++) {
        const sample = data[Math.round(best - pre + j * step)];
        reference[j] = sample;
        state.energy += sample * sample;
    }
    return best;
}
