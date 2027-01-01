export function findTrigger(data, visible, pre, state, audioTime) {
    const last = data.length - visible + pre;
    const crest = bassCrest(data, pre, last, state);
    if (crest !== null) {
        state.time = audioTime;
        state.index = crest;
        state.energy = 0;
        return crest;
    }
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

// Track the fundamental independently of the full-band trace. Average blocks
// to ~2 kHz, then use a symmetric triangular filter to suppress hats and
// upper harmonics without introducing a time offset.
function bassCrest(data, pre, last, state) {
    state.bassHz = 0;
    const stride = Math.max(1, Math.round(state.sampleRate / 2000));
    const rate = state.sampleRate / stride;
    const count = Math.min(Math.floor(data.length / stride), Math.round(.1 * rate));
    const origin = data.length - count * stride;
    const blocks = state.blocks ??= new Float32Array(count);
    const bass = state.bass ??= new Float32Array(count);
    const scores = state.scores ??= new Float32Array(count);
    for (let i = 0; i < count; i++) {
        let sum = 0;
        for (let j = 0; j < stride; j++) sum += data[origin + i * stride + j];
        blocks[i] = sum / stride;
    }
    const radius = Math.round(.0025 * rate);
    for (let i = radius; i < count - radius; i++) {
        let sum = blocks[i] * radius;
        for (let j = 1; j < radius; j++) {
            sum += (blocks[i - j] + blocks[i + j]) * (radius - j);
        }
        bass[i] = sum / (radius * radius);
    }

    // Compare the most recent 38 ms against earlier cycles (25–125 Hz).
    // Prefer the first strong local maximum to avoid octave drops.
    const end = count - radius;
    const start = end - Math.round(.038 * rate);
    const min = Math.floor(rate / 125);
    const max = Math.min(start - radius - 1, Math.ceil(rate / 25));
    let strongest = .68;
    for (let lag = min - 1; lag <= max + 1; lag++) {
        let dot = 0, power = 0;
        for (let i = start; i < end; i++) {
            const a = bass[i], b = bass[i - lag];
            dot += a * b;
            power += a * a + b * b;
        }
        scores[lag] = 2 * dot / (power + 1e-10);
        if (lag >= min && lag <= max) strongest = Math.max(strongest, scores[lag]);
    }
    let period = 0;
    for (let i = min; i <= max; i++) {
        const a = scores[i - 1], b = scores[i], c = scores[i + 1];
        if (b < strongest - .06 || b <= a || b < c) continue;
        period = i + .5 * (a - c) / (a - 2 * b + c);
        break;
    }
    if (!period) return null;

    // Project one cycle onto sine and cosine. The fundamental's crest is
    // stable even when distortion or percussion adds extra zero crossings.
    const offset = origin + (stride - 1) / 2;
    const limit = Math.min((last - offset) / stride, end - Math.ceil(period / 2));
    const omega = 2 * Math.PI / period;
    let center = limit - period / 2;
    for (let pass = 0; pass < 3; pass++) {
        let x = 0, y = 0, energy = 0;
        const begin = Math.round(center - period / 2);
        const stop = begin + Math.round(period);
        if (begin < radius || stop > end) return null;
        for (let i = begin; i < stop; i++) {
            const angle = omega * (i - center);
            x += bass[i] * Math.cos(angle);
            y += bass[i] * Math.sin(angle);
            energy += bass[i] * bass[i];
        }
        if (energy < .0001 * period || 2 * (x*x + y*y) < .45 * energy * period) return null;
        center += Math.atan2(y, x) / omega;
        if (center > limit) center -= period;
    }
    const index = offset + center * stride;
    if (index < pre || index > last) return null;
    state.bassHz = rate / period;
    return index;
}
