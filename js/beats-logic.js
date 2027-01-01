import { findTrigger } from './trigger.js';
const CONFIG = {
    FOLDER_ID: '1LCxTPh6hYsNyXZ5dvnokackviwAKHvLi',
    API_KEY: 'AIzaSyCpy-rEO1nopWSSWFuvrWDpelidsV2gpl4',
    PAYPAL_EMAIL: 'cyrozv@gmail.com',
    DEFAULT_PRICE: 30,
    CURRENCY: 'USD',
};

const LINK_ICON = `<svg class="copy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07L11.5 4.43"/><path d="M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 0 0 7.07 7.07l1.33-1.33"/></svg>`;
const OSCILLOSCOPE_FPS = 60;
const OSCILLOSCOPE_FRAME_MS = 1000 / OSCILLOSCOPE_FPS;
const OSCILLOSCOPE_ANALYSER_FFT_SIZE = 4096;
const OSCILLOSCOPE_VISIBLE_SECONDS = 0.04;
const OSCILLOSCOPE_TARGET_PEAK = 0.36;
const OSCILLOSCOPE_MIN_PEAK = 0.025;
const OSCILLOSCOPE_MIN_GAIN = 0.2;
const OSCILLOSCOPE_MAX_GAIN = 5;
const OSCILLOSCOPE_GAIN_SMOOTHING = 0.08;

function beatNameFromFile(filename) {
    return filename.replace(/\.[^.]+$/, '').replace(/[_-]/g, ' ').replace(/\s+/g, ' ').trim();
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    }[char]));
}

function paypalUrl(beatName, price) {
    const params = new URLSearchParams({
        cmd: '_xclick',
        business: CONFIG.PAYPAL_EMAIL,
        item_name: `${beatName} (Beat Lease)`,
        amount: price,
        currency_code: CONFIG.CURRENCY,
        no_shipping: '1',
    });
    return `https://www.paypal.com/cgi-bin/webscr?${params}`;
}

function driveMediaUrl(fileId) {
    const safeId = String(fileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    return `https://www.googleapis.com/drive/v3/files/${safeId}?alt=media&key=${CONFIG.API_KEY}`;
}

function beatAnchorId(file) {
    return `beat-${String(file.id || '').replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

function showBeatToast(message) {
    let toast = document.querySelector('.beat-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.className = 'beat-toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        document.body.appendChild(toast);
    }

    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(showBeatToast.timeoutId);
    showBeatToast.timeoutId = window.setTimeout(() => {
        toast.classList.remove('is-visible');
    }, 1700);
}

function copyBeatLink(anchorId, button) {
    const url = `${window.location.origin}/beats/#${anchorId}`;
    const setCopiedState = () => {
        const original = button.dataset.originalLabel || 'Copy beat link';
        button.setAttribute('aria-label', 'Copied beat link');
        button.title = 'Copied';
        button.classList.add('is-copied');
        showBeatToast('Beat link copied');
        window.setTimeout(() => {
            button.setAttribute('aria-label', original);
            button.title = original;
            button.classList.remove('is-copied');
        }, 1400);
    };

    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(url).then(setCopiedState).catch(() => {
            window.prompt('Copy this beat link:', url);
        });
        return;
    }

    window.prompt('Copy this beat link:', url);
}

function scrollToBeatFromHash() {
    const hash = decodeURIComponent(window.location.hash || '').replace(/^#/, '');
    document.querySelectorAll('.beat-card.is-shared').forEach(card => card.classList.remove('is-shared'));
    if (!hash) return;
    const target = document.getElementById(hash);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.classList.add('is-shared');
    target.classList.add('is-highlighted');
    window.setTimeout(() => target.classList.remove('is-highlighted'), 1800);
}

function createBeatCard(file, index) {
    const name = beatNameFromFile(file.name);
    const match = name.match(/^(.*?)\s+(\d{2,3})\s*bpm(?:\s+(.+))?$/i);
    const title = escapeHtml(match?.[1] || name);
    const bpm = match?.[2] || '';
    const key = escapeHtml(match?.[3]?.replace(/^([a-g])/i, note => note.toUpperCase())
        .replace(/(min|maj)$/i, ' $1').trim() || '');
    const card = document.createElement('div');
    card.className = 'beat-card';
    card.id = beatAnchorId(file);
    card.dataset.src = driveMediaUrl(file.id);
    card.dataset.bpm = bpm;
    card.dataset.search = name.toLowerCase();
    card.dataset.index = index;
    card.dataset.art = index % 3;
    card.style.setProperty('--tint', [0, 0, 0, 62, 95, 115][index % 6] + 'deg');
    card.innerHTML = `
        <button class="player-button" type="button" aria-label="Play ${title}">
            <span class="play-icon"></span>
        </button>
        <div class="art" aria-hidden="true"></div>
        <strong class="beat-name">${title}</strong>
        <span class="tempo">${bpm ? bpm + ' BPM' : ''}</span>
        <span class="key">${key}</span>
        <a class="btn-buy" aria-label="Lease ${title} for $${CONFIG.DEFAULT_PRICE}" href="${paypalUrl(name, CONFIG.DEFAULT_PRICE)}" target="_blank" rel="noopener noreferrer">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h14l2 14H3zM9 10V6a3 3 0 0 1 6 0v4"/></svg>
            $${CONFIG.DEFAULT_PRICE}
        </a>
        <button class="btn-copy" type="button" data-anchor-id="${card.id}" aria-label="Copy beat link" title="Copy beat link">${LINK_ICON}</button>
    `;
    return card;
}

function bindFilters(grid, tracks) {
    const search = document.querySelector('#search');
    const sort = document.querySelector('#sort');
    if (!search) return;

    function update() {
        const terms = search.value.trim().toLowerCase().replace(/\s/g, '');
        tracks.sort((a, b) => {
            const order = a.dataset.index - b.dataset.index;
            if (sort.value === 'new') return order;
            if (sort.value === 'old') return -order;
            if (!a.dataset.bpm || !b.dataset.bpm) return Number(!a.dataset.bpm) - Number(!b.dataset.bpm);
            return (a.dataset.bpm - b.dataset.bpm) * (sort.value === 'slow' ? 1 : -1);
        });
        for (const [index, track] of tracks.entries()) {
            track.hidden = !track.dataset.search.replace(/\s/g, '').includes(terms);
            if (grid.children[index] !== track) grid.insertBefore(track, grid.children[index]);
        }
        document.querySelector('#empty').hidden = tracks.some(track => !track.hidden);
    }
    search.addEventListener('input', update);
    sort.addEventListener('change', update);
    window.addEventListener('hashchange', () => {
        search.value = '';
        update();
        scrollToBeatFromHash();
    });
    update();
}

async function loadBeats() {
    const grid = document.getElementById('beatsGrid');
    const loading = document.getElementById('beatsLoading');
    try {
        const apiUrl = `https://www.googleapis.com/drive/v3/files?` +
            `q='${CONFIG.FOLDER_ID}'+in+parents+and+trashed=false` +
            `&key=${CONFIG.API_KEY}&fields=files(id,name,mimeType,modifiedTime)` +
            `&orderBy=modifiedTime+desc&pageSize=100`;
        const res = await fetch(apiUrl);
        if (!res.ok) throw new Error(`API returned ${res.status}`);
        const data = await res.json();
        const audioFiles = (data.files || []).filter(f =>
            f.mimeType && (f.mimeType.startsWith('audio/') || f.name.match(/\.(mp3|wav|flac|ogg|m4a|aac)$/i))
        );

        if (audioFiles.length === 0) {
            updateDeckTitle("No tracks");
            grid.innerHTML = `<div class="beats-empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg><p>No beats available right now. Check back soon!</p></div>`;
            return;
        }
        const fragment = document.createDocumentFragment();
        if (grid.dataset.limit) audioFiles.splice(Number(grid.dataset.limit));
        audioFiles.forEach((file, i) => fragment.appendChild(createBeatCard(file, i)));
        grid.replaceChildren(fragment);
        const tracks = [...grid.children];
        bindFilters(grid, tracks);
        initPlayers(tracks);
        bindCopyButtons();
        scrollToBeatFromHash();
    } catch (err) {
        console.error('Failed to load beats:', err);
        updateDeckTitle('Unavailable');
        loading.innerHTML = '<p>Couldn’t load the beats. <button type="button">Retry</button></p>';
        loading.querySelector('button').onclick = () => {
            loading.textContent = 'Loading beats…';
            loadBeats();
        };
    }
}


function bindCopyButtons() {
    const copyButtons = document.querySelectorAll('.btn-copy');
    copyButtons.forEach(button => {
        button.dataset.originalLabel = button.getAttribute('aria-label') || 'Copy beat link';
        button.addEventListener('click', () => {
            const anchorId = button.dataset.anchorId;
            if (!anchorId) return;
            copyBeatLink(anchorId, button);
        });
    });
}

function updateDeckTitle(title) {
    const label = document.querySelector('#track');
    if (label) label.textContent = title;
}

function initPlayers(tracks) {
    let current = tracks[0];
    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    const player = document.createElement('aside');
    player.hidden = true;
    player.className = 'player';
    player.setAttribute('aria-label', 'Beat preview');
    player.innerHTML = `
        <button class="play-current" aria-label="Play"><span class="play-icon"></span></button>
        <strong class="beat-name"></strong>
        <div class="player-main">
            <canvas class="visualizer" aria-hidden="true"></canvas>
            <input type="range" min="0" max="100" value="0" step=".01" aria-label="Track position" class="player-progress">
        </div>
        <span class="player-time">0:00</span>
        <button class="skip" aria-label="Next beat"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 5v14l11-7zM17 5h2v14h-2z"/></svg></button>
        <button class="close" aria-label="Close player">×</button>`;
    document.body.append(player);
    const canvas = player.querySelector('canvas');
    const progress = player.querySelector('input');
    const time = player.querySelector('.player-time');
    const controls = document.querySelectorAll('.play-current');
    const status = document.querySelector('#status');
    let audioContext = null;
    let analyser = null;
    let animationFrame = null;
    let waveformData = new Float32Array(2048);
    let oscilloscopeState = null;

    function formatTime(seconds) {
        if (!Number.isFinite(seconds)) return '0:00';
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
        return `${mins}:${secs}`;
    }

    function prepareVisualizerCanvas(canvas, highResolution = false) {
        const ctx = canvas && canvas.getContext('2d');
        if (!ctx) return null;

        const ratio = highResolution ? Math.max(1, Math.min(window.devicePixelRatio || 1, 2)) : 1;
        const width = Math.max(1, Math.round(canvas.clientWidth || canvas.width));
        const height = Math.max(1, Math.round(canvas.clientHeight || canvas.height));
        const scaledWidth = Math.round(width * ratio);
        const scaledHeight = Math.round(height * ratio);

        if (canvas.width !== scaledWidth || canvas.height !== scaledHeight) {
            canvas.width = scaledWidth;
            canvas.height = scaledHeight;
        }

        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        return { ctx, width, height };
    }

    function drawOscilloscopeGrid(ctx, width, height) {
        const centerY = height / 2;
        ctx.clearRect(0, 0, width, height);

        ctx.fillStyle = 'rgba(2, 2, 2, 0.2)';
        ctx.fillRect(0, 0, width, height);

        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(240, 192, 64, 0.08)';
        ctx.beginPath();
        for (let x = 0; x <= width; x += width / 8) {
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
        }
        for (let y = height / 4; y <= height; y += height / 4) {
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
        }
        ctx.stroke();

        ctx.strokeStyle = 'rgba(240, 192, 64, 0.2)';
        ctx.beginPath();
        ctx.moveTo(0, centerY);
        ctx.lineTo(width, centerY);
        ctx.stroke();
    }

    function createOscilloscopeState(sampleRate) {
        return {
            sampleRate,
            gain: 1,
            gainPrimed: false,
        };
    }

    function resetOscilloscopeState(sampleRate) {
        oscilloscopeState = createOscilloscopeState(sampleRate);
        return oscilloscopeState;
    }

    function normalizeOscilloscopeSample(data, sourceIndex) {
        if (!data || data.length < 1) return 0;

        const clampedIndex = Math.max(0, Math.min(data.length - 1, sourceIndex));
        const leftIndex = Math.floor(clampedIndex);
        const rightIndex = Math.min(data.length - 1, leftIndex + 1);
        const blend = clampedIndex - leftIndex;
        const value = data[leftIndex] + (data[rightIndex] - data[leftIndex]) * blend;
        return value;
    }

    function measureOscilloscopePeak(data, startIndex, visibleSamples, points) {
        let peak = 0;
        const sampleStep = (visibleSamples - 1) / Math.max(1, points - 1);

        for (let i = 0; i < points; i++) {
            const sample = normalizeOscilloscopeSample(data, startIndex + i * sampleStep);
            peak = Math.max(peak, Math.abs(sample));
        }

        return peak;
    }

    function updateOscilloscopeGain(state, peak) {
        if (!state) return 1;
        if (peak <= OSCILLOSCOPE_MIN_PEAK) return state.gain;

        const targetGain = Math.max(
            OSCILLOSCOPE_MIN_GAIN,
            Math.min(OSCILLOSCOPE_MAX_GAIN, OSCILLOSCOPE_TARGET_PEAK / peak)
        );

        if (!state.gainPrimed) {
            state.gain = targetGain;
            state.gainPrimed = true;
        } else {
            state.gain += (targetGain - state.gain) * OSCILLOSCOPE_GAIN_SMOOTHING;
        }

        // Leave headroom on sudden attacks while the smoother catches up.
        state.gain = Math.min(state.gain, .43 / peak);
        return state.gain;
    }

    function drawOscilloscopeTrace(ctx, width, height, state, data = null) {
        const centerY = height / 2;

        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = 'rgba(240, 192, 64, 0.52)';
        ctx.shadowBlur = 7;
        ctx.strokeStyle = 'rgba(255, 219, 92, 0.92)';
        ctx.beginPath();

        if (!state || !data || data.length < 2) {
            const points = 80;
            for (let i = 0; i < points; i++) {
                const x = (i / (points - 1)) * width;
                const y = centerY + Math.sin(i * 0.42) * height * 0.06;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
        } else {
            const visibleSamples = Math.min(
                data.length,
                Math.max(2, Math.round(state.sampleRate * OSCILLOSCOPE_VISIBLE_SECONDS))
            );
            const pretriggerSamples = Math.floor(visibleSamples / 2);
            const points = Math.max(2, Math.round(width * 1.25));
            const triggerIndex = findTrigger(data, visibleSamples, pretriggerSamples, state, audioContext.currentTime);
            const startIndex = Math.max(
                0,
                Math.min(data.length - visibleSamples, triggerIndex - pretriggerSamples)
            );
            const sampleStep = (visibleSamples - 1) / (points - 1);
            const peak = measureOscilloscopePeak(data, startIndex, visibleSamples, points);
            const gain = updateOscilloscopeGain(state, peak);

            for (let i = 0; i < points; i++) {
                const sample = normalizeOscilloscopeSample(data, startIndex + i * sampleStep);
                const x = (i / (points - 1)) * width;
                const y = Math.max(2, Math.min(height - 2, centerY - sample * gain * height));
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
        }

        ctx.stroke();
        ctx.shadowBlur = 0;
    }

    function drawOscilloscope(canvas, state = null, data = null, highResolution = false) {
        const prepared = prepareVisualizerCanvas(canvas, highResolution);
        if (!prepared) return;
        const { ctx, width, height } = prepared;
        drawOscilloscopeGrid(ctx, width, height);
        drawOscilloscopeTrace(ctx, width, height, state, data);
    }

    function drawIdleVisualizer(canvas) {
        drawOscilloscope(canvas);
    }

    function stopVisualizer() {
        if (!animationFrame) return;
        cancelAnimationFrame(animationFrame);
        animationFrame = null;
    }

    function startVisualizer() {
        if (!canvas) return;

        if (!analyser) {
            try {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;
                audioContext = audioContext || new AudioCtx();
                analyser = audioContext.createAnalyser();
                analyser.fftSize = Math.min(32768, Math.max(OSCILLOSCOPE_ANALYSER_FFT_SIZE,
                    2 ** Math.ceil(Math.log2(audioContext.sampleRate * .09))));
                analyser.smoothingTimeConstant = 0;
                waveformData = new Float32Array(analyser.fftSize);
                audioContext.createMediaElementSource(audio).connect(analyser);
                analyser.connect(audioContext.destination);
                resetOscilloscopeState(audioContext.sampleRate);
            } catch (err) {
                analyser = null;
                console.warn('Visualizer unavailable for this audio source:', err);
                drawIdleVisualizer(canvas);
                return;
            }
        }

        if (audioContext.state === 'suspended') audioContext.resume();
        if (!oscilloscopeState || oscilloscopeState.sampleRate !== audioContext.sampleRate) {
            resetOscilloscopeState(audioContext.sampleRate);
        }

        let lastFrameTime = 0;

        function render(now = 0) {
            if (now - lastFrameTime >= OSCILLOSCOPE_FRAME_MS) {
                lastFrameTime = now - ((now - lastFrameTime) % OSCILLOSCOPE_FRAME_MS);
                analyser.getFloatTimeDomainData(waveformData);
                drawOscilloscope(canvas, oscilloscopeState, waveformData, true);
            }
            animationFrame = requestAnimationFrame(render);
        }

        stopVisualizer();
        animationFrame = requestAnimationFrame(render);
    }

    function refresh() {
        const playing = !audio.paused;
        const title = current.querySelector('.beat-name').textContent;
        const label = (playing ? 'Pause ' : 'Play ') + title;
        updateDeckTitle(title);
        if (status) status.textContent = playing ? 'Now playing' : audio.src ? 'Selected beat' : 'Latest beat';
        current.classList.toggle('is-playing', playing);
        current.querySelector('button').setAttribute('aria-label', label);
        player.querySelector('.beat-name').textContent = title;
        controls.forEach(button => {
            button.disabled = false;
            button.classList.toggle('is-playing', playing);
            button.setAttribute('aria-label', label);
        });
    }

    function syncProgress() {
        progress.value = audio.duration ? 100 * audio.currentTime / audio.duration : 0;
        time.textContent = formatTime(audio.currentTime);
        progress.setAttribute('aria-valuetext', time.textContent);
    }

    function toggle(track) {
        if (current === track && !audio.paused) {
            audio.pause();
            return;
        }
        if (track !== current || !audio.src || audio.error) {
            audio.pause();
            refresh();
            current = track;
            oscilloscopeState = null;
            audio.src = track.dataset.src;
            syncProgress();
        }
        player.hidden = false;
        document.body.classList.add('listening');
        startVisualizer();
        audio.play().catch(error => {
            if (error.name === 'AbortError') return;
            stopVisualizer();
            refresh();
            showBeatToast('Preview unavailable. Please try again.');
        });
    }

    tracks.forEach(track => track.querySelector('button').onclick = () => toggle(track));
    controls.forEach(button => button.onclick = () => toggle(current));
    document.querySelectorAll('.skip').forEach(button => {
        button.disabled = false;
        button.onclick = () => {
            const visible = tracks.filter(track => !track.hidden);
            if (visible.length) toggle(visible[(visible.indexOf(current) + 1) % visible.length]);
        };
    });
    player.querySelector('.close').onclick = () => {
        audio.pause();
        player.hidden = true;
        document.body.classList.remove('listening');
    };
    progress.oninput = () => {
        if (audio.duration) audio.currentTime = audio.duration * progress.value / 100;
    };
    audio.onseeking = () => {
        if (audioContext) resetOscilloscopeState(audioContext.sampleRate);
    };
    audio.ontimeupdate = syncProgress;
    audio.onloadedmetadata = syncProgress;
    audio.onplay = refresh;
    audio.onpause = () => {
        if (!audio.paused) return;
        stopVisualizer();
        refresh();
    };
    audio.onerror = () => {
        stopVisualizer();
        audio.pause();
        refresh();
        showBeatToast('Preview unavailable. Please try again.');
    };
    window.addEventListener('pagehide', () => audio.pause());
    refresh();
}

document.addEventListener('DOMContentLoaded', loadBeats);
