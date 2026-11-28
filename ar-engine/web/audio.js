// Web Audio API → WASM engine bridge.
// Exports: initAudio, loadFile, connectStream, play, pause, resume,
//          isPlaying, isEnded, setLoop, isLoop, getCurrentTime, getAudioFrame, setOnTrackEnded.
// connectStream() uses getDisplayMedia to capture a browser tab's audio —
// used for Yandex Music / Spotify / any tab playing music.

// AudioFrame layout (must match engine.h):
//   [0] energy  [1] sub  [2] bass  [3] mid  [4] high
//   [5] beat_pulse  [6-9] onset[4]  [10] tempo_bpm
//   [11] centroid (0..1)  [12] tonal (0..1)
const FRAME_FLOATS = 13;

let _eng = null;       // { init, reset, pushSamples, getFrame, mod }
let _framePtr = 0;     // pointer into WASM heap for AudioFrame output
let _samplePtr = 0;    // reusable WASM heap buffer for PCM input
let _sampleLen = 0;

let _audioCtx = null;
let _workletReady = false;
let _captureNode = null;
let _source = null;
let _audioBuffer = null;

let _playing = false;
let _ended   = false;
let _loop     = false;
let _startOffset = 0;
let _startTime = 0;
let _liveNode = null;   // MediaStreamAudioSourceNode when in tab-capture mode
let _micStream = null;  // getUserMedia stream — tracks are stopped on every source switch
let _silentGain = null; // muted sink that keeps the capture worklet pulled
let _safari = null;
let _recordDest = null; // MediaStreamAudioDestinationNode — audio tap for recording

let _currentFrame = _emptyFrame();
let _beatTimestamps = [];
let _prevBeatPulse = 0;
let _onEnded = null;    // fired when a track finishes naturally (not on manual stop)

function _emptyFrame() {
    return {
        energy: 0, sub: 0, bass: 0, mid: 0, high: 0,
        beat_pulse: 0, onset: [0, 0, 0, 0], tempo_bpm: 0,
        centroid: 0, tonal: 0,
    };
}

// Safari refuses to start audio for a context created or resumed outside the click
// handler, and the demo/fetch path awaits before it touches the context. Call this
// synchronously from the gesture, before any await.
export function isSafari() {
    if (_safari === null) {
        const ua = navigator.userAgent || '';
        _safari = /Safari/.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|Android/i.test(ua);
    }
    return _safari;
}

export function unlockAudio() {
    _createContext();
    if (_audioCtx.state !== 'running') _audioCtx.resume().catch(() => {});
}

// Call once after WASM is loaded. engine = { init, reset, pushSamples, getFrame, mod }.
export async function initAudio(engine) {
    _eng = engine;
    _framePtr = engine.mod._malloc(FRAME_FLOATS * 4);
    engine.init(44100, 2048);
}

// Decode and buffer an audio File object. Returns { name, duration }.
// Creates AudioContext on first call (satisfies autoplay policy — must be called
// from a user gesture handler in the caller before awaiting).
export async function loadFile(file) {
    await _ensureContext();
    _stopSource();
    _ended = false;
    const ab = await file.arrayBuffer();
    _audioBuffer = await _audioCtx.decodeAudioData(ab);
    if (_eng) _eng.reset();
    _beatTimestamps = [];
    _prevBeatPulse  = 0;
    return { name: file.name, duration: _audioBuffer.duration };
}

// Capture audio from a browser tab via getDisplayMedia.
// preferCurrentTab: true → Chrome pre-selects the current tab (no tab picker shown),
// ideal when Yandex Music is embedded via iframe on the same page.
// Returns { name } where name is the captured stream label.
export async function connectStream({ preferCurrentTab = false } = {}) {
    await _ensureContext();
    if (_audioCtx.state === 'suspended') await _audioCtx.resume().catch(() => {});
    _stopSource();

    // Chrome requires video:true in the picker; we stop it immediately.
    let stream;
    try {
        const constraints = {
            video: { width: 1, height: 1, frameRate: 1 },
            audio: { echoCancellation: false, noiseSuppression: false, sampleRate: 44100 },
        };
        // Chrome 112+ hint: pre-selects the current tab in the capture dialog.
        if (preferCurrentTab) constraints.preferCurrentTab = true;
        stream = await navigator.mediaDevices.getDisplayMedia(constraints);
    } catch (e) {
        throw new Error('Cancelled or no permission: ' + e.message);
    }
    stream.getVideoTracks().forEach(t => t.stop());

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
        throw new Error('No audio in stream — in Chrome\'s dialog tick "Share tab audio"');
    }

    if (_eng) _eng.reset();
    _beatTimestamps = [];
    _prevBeatPulse  = 0;
    _audioBuffer    = null;

    _captureNode = _makeCaptureNode(2);

    _liveNode = _audioCtx.createMediaStreamSource(stream);
    _liveNode.connect(_captureNode);
    if (_recordDest) _liveNode.connect(_recordDest);   // feed the recorder's audio tap

    _startOffset = 0;
    _startTime   = _audioCtx.currentTime;
    _playing     = true;

    audioTracks[0].addEventListener('ended', _stopSource);
    _raf();

    return { name: audioTracks[0].label || 'Live audio' };
}

// Live microphone input: analyse the room, no playback, no speaker output.
// The stream is never connected to destination — that would feedback the speakers.
export async function connectMic() {
    await _ensureContext();
    // A context created before the click (or restored from bfcache) can still be
    // suspended; a suspended context never runs the worklet and every frame is zero.
    if (_audioCtx.state === 'suspended') await _audioCtx.resume().catch(() => {});
    _stopSource();

    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({
            audio: {
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false,
                sampleRate: 44100,
            },
        });
    } catch (e) {
        throw new Error('Микрофон недоступен: ' + (e.message || e.name));
    }

    if (_eng) _eng.reset();
    _beatTimestamps = [];
    _prevBeatPulse  = 0;
    _audioBuffer    = null;
    _micStream      = stream;

    _captureNode = _makeCaptureNode(1);

    _liveNode = _audioCtx.createMediaStreamSource(stream);
    _liveNode.connect(_captureNode);
    if (_recordDest) _liveNode.connect(_recordDest);

    _startOffset = 0;
    _startTime   = _audioCtx.currentTime;
    _playing     = true;

    stream.getAudioTracks()[0]?.addEventListener('ended', _stopSource);
    _raf();

    return { name: 'Микрофон' };
}

export function setLoop(v) { _loop = v; }
export function isLoop()   { return _loop; }

export function getDuration() { return _audioBuffer?.duration ?? 0; }
export function getBeatTimestamps() { return _beatTimestamps; }

// Seek to a specific time in seconds.
export function seekTo(seconds) {
    if (!_audioBuffer) return;
    const offset = Math.max(0, Math.min(seconds, _audioBuffer.duration));
    const wasPlaying = _playing;
    _stopSource();
    _startOffset = offset;
    if (wasPlaying) {
        play(offset);
    } else {
        // Reset _startTime so getCurrentTime() returns exactly offset while paused.
        _startTime = _audioCtx?.currentTime ?? 0;
    }
}

// Start playback from offset seconds. Connects AudioWorklet for sample capture.
export function play(offset = 0) {
    if (!_audioBuffer || !_audioCtx || !_workletReady) return;
    _ended = false;
    _stopSource();
    if (_audioCtx.state === 'suspended') _audioCtx.resume();

    // Capture node (analysis path — no audio output)
    _captureNode = _makeCaptureNode(_audioBuffer.numberOfChannels);

    // Playback source
    _source = _audioCtx.createBufferSource();
    _source.buffer = _audioBuffer;
    _source.connect(_audioCtx.destination);
    _source.connect(_captureNode);
    if (_recordDest) _source.connect(_recordDest);   // feed the recorder's audio tap

    _source.start(0, offset);
    _startOffset = offset;
    _startTime   = _audioCtx.currentTime;
    _playing     = true;
    // onended (a property, not addEventListener) so _stopSource can null it out and
    // a manual stop (load/seek/pause) never triggers the natural-end → playlist hook.
    _source.onended = () => {
        if (_loop) { play(0); }
        else { _playing = false; _ended = true; if (_onEnded) _onEnded(); }
    };
    _raf();
}

// Register a callback fired when a track finishes on its own (used to auto-advance
// a playlist). Not fired when playback is stopped by loadFile/seekTo/etc.
export function setOnTrackEnded(cb) { _onEnded = cb; }

// Suspend playback without discarding position.
export function pause() {
    _audioCtx?.suspend();
    _playing = false;
}

// Resume after pause().
export function resume() {
    if (!_audioCtx) return;
    _audioCtx.resume();
    _playing = true;
    _raf();
}

export function isPlaying() { return _playing; }

// Which input currently feeds the engine, and whether the microphone is still open.
export function getInputKind() {
    if (_micStream) return 'mic';
    if (_liveNode)  return 'stream';
    if (_source)    return 'file';
    return 'none';
}
export function getMicTrackState() {
    const t = _micStream?.getAudioTracks()[0];
    return t ? t.readyState : 'none';
}
export function isEnded()   { return _ended; }

// Approximate playback position in seconds.
export function getCurrentTime() {
    if (!_audioCtx || !_startTime) return _startOffset;
    return _startOffset + (_audioCtx.currentTime - _startTime);
}

// Returns the most recent AudioFrame object (updated at ~60 fps via rAF).
// renderer.js should call this every frame.
export function getAudioFrame() { return _currentFrame; }

// ---- internals ----

function _createContext() {
    if (_audioCtx) return _audioCtx;
    // Safari has ignored the sampleRate option on some versions; fall back to default.
    try { _audioCtx = new AudioContext({ sampleRate: 44100 }); }
    catch (_) { _audioCtx = new AudioContext(); }
    // Persistent audio tap for the recorder. Every playback/live source connects to
    // it (in addition to the speakers), so record.js can mux the audio into the .webm.
    // Lives for the AudioContext's lifetime; its track is never stopped by the recorder.
    _recordDest = _audioCtx.createMediaStreamDestination();
    return _audioCtx;
}

async function _ensureContext() {
    _createContext();
    if (_workletReady) return;
    if (!_audioCtx.audioWorklet) {
        throw new Error('AudioWorklet не поддерживается — нужен Safari 14.1+ или Chrome 66+');
    }
    await _audioCtx.audioWorklet.addModule('audio-processor.js');
    _workletReady = true;
}

// Analysis-only capture node. Safari never pulls a node that has no outputs, so the
// worklet gets a muted output path to the speakers; the processor writes nothing.
function _makeCaptureNode(channelCount) {
    const node = new AudioWorkletNode(_audioCtx, 'audio-capture-processor', {
        numberOfInputs: 1, numberOfOutputs: 1,
        channelCount, channelCountMode: 'explicit',
    });
    node.port.onmessage = _onSamples;
    if (!_silentGain) {
        _silentGain = _audioCtx.createGain();
        _silentGain.gain.value = 0;
        _silentGain.connect(_audioCtx.destination);
    }
    node.connect(_silentGain);
    return node;
}

// MediaStream carrying the currently-playing audio (for muxing into a recording).
export function getRecordAudioStream() { return _recordDest ? _recordDest.stream : null; }

function _stopSource() {
    if (_captureNode) { _captureNode.port.onmessage = null; _captureNode.disconnect(); _captureNode = null; }
    if (_source) {
        _source.onended = null;   // prevent the playlist-advance hook on a manual stop
        try { _source.stop(); } catch (_) {}
        _source.disconnect();
        _source = null;
    }
    if (_liveNode) { _liveNode.disconnect(); _liveNode = null; }
    // Never leave the microphone open after switching to a file or a tab capture.
    if (_micStream) {
        _micStream.getTracks().forEach(t => t.stop());
        _micStream = null;
    }
    _playing = false;
}

function _onSamples(e) {
    if (!_eng) return;
    const samples = new Float32Array(e.data);
    const n = samples.length;
    // Grow WASM buffer on demand (128 samples per chunk — rarely needs realloc)
    if (!_samplePtr || _sampleLen < n) {
        if (_samplePtr) _eng.mod._free(_samplePtr);
        _samplePtr = _eng.mod._malloc(n * 4);
        _sampleLen = n;
    }
    _eng.mod.HEAPF32.set(samples, _samplePtr >> 2);
    _eng.pushSamples(_samplePtr, n);
}

function _raf() {
    if (!_playing || !_eng) return;
    _eng.getFrame(_framePtr);
    const F = _eng.mod.HEAPF32;
    const fp = _framePtr >> 2;
    const beatPulse = F[fp + 5];
    // Accumulate beat timestamps on rising edge.
    if (beatPulse > 0.7 && _prevBeatPulse <= 0.7) {
        _beatTimestamps.push(getCurrentTime());
    }
    _prevBeatPulse = beatPulse;
    _currentFrame = {
        energy:     F[fp + 0],
        sub:        F[fp + 1],
        bass:       F[fp + 2],
        mid:        F[fp + 3],
        high:       F[fp + 4],
        beat_pulse: beatPulse,
        onset:      [F[fp + 6], F[fp + 7], F[fp + 8], F[fp + 9]],
        tempo_bpm:  F[fp + 10],
        centroid:   F[fp + 11],
        tonal:      F[fp + 12],
    };
    requestAnimationFrame(_raf);
}
