'use strict';

const state = {
    target: 'VisitorWeb',
    timestamp: new Date().toISOString(),
    network: {},
    geolocation: {},
    device: {},
    display: {},
    fingerprint: {},
    coherence: {},
};

function setText(id, value) {
    const el = document.getElementById(id);
    if (el) {
        el.textContent = value;
        el.title = String(value);
    }
}

async function sha256Short(str) {
    try {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
        return Array.from(new Uint8Array(buf)).slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
        return 'Unavailable';
    }
}

function detectOSFallback(ua) {
    if (/Windows NT 10\.0/i.test(ua)) return 'Windows 10/11';
    if (/Windows/i.test(ua)) return 'Windows';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
    if (/Android/i.test(ua)) return 'Android';
    if (/Mac OS X/i.test(ua)) return 'macOS';
    if (/Linux/i.test(ua)) return 'Linux';
    return navigator.platform || 'Unknown';
}

function detectBrowserFallback(ua) {
    const m =
        ua.match(/(Edg)\/([\d.]+)/i) ||
        ua.match(/(OPR)\/([\d.]+)/i) ||
        ua.match(/(Firefox)\/([\d.]+)/i) ||
        ua.match(/(Chrome)\/([\d.]+)/i) ||
        ua.match(/Version\/([\d.]+).*?(Safari)/i);
    if (!m) return 'Unknown';
    if (m[2] === 'Safari') return `Safari ${m[1]}`;
    const name = m[1] === 'Edg' ? 'Edge' : (m[1] === 'OPR' ? 'Opera' : m[1]);
    return `${name} ${m[2]}`;
}

async function detectEnvironment() {
    const ua = navigator.userAgent || '';
    let os = detectOSFallback(ua);
    let browser = detectBrowserFallback(ua);
    let arch = navigator.platform || 'Unknown';
    let model = '';
    let isBrave = false;
    let brandsList = [];

    try {
        if (navigator.brave && typeof navigator.brave.isBrave === 'function') {
            isBrave = await navigator.brave.isBrave();
        }
    } catch {}

    if (navigator.userAgentData?.getHighEntropyValues) {
        try {
            const hints = await navigator.userAgentData.getHighEntropyValues([
                'platform', 'platformVersion', 'architecture', 'bitness', 'model', 'fullVersionList'
            ]);
            if (hints.platform) {
                if (hints.platform === 'Windows' && hints.platformVersion) {
                    const major = parseInt(hints.platformVersion.split('.')[0], 10);
                    os = major >= 13 ? 'Windows 11' : (major > 0 ? 'Windows 10' : 'Windows');
                } else {
                    os = hints.platformVersion ? `${hints.platform} ${hints.platformVersion}` : hints.platform;
                }
            }
            if (hints.architecture) {
                arch = hints.bitness ? `${hints.architecture} (${hints.bitness}-bit)` : hints.architecture;
            }
            if (hints.model) model = hints.model;
            if (Array.isArray(hints.fullVersionList) && hints.fullVersionList.length) {
                brandsList = hints.fullVersionList
                    .filter((b) => !/Not.?A.?Brand/i.test(b.brand))
                    .map((b) => `${b.brand} ${b.version}`);
                const braveBrand = hints.fullVersionList.find((b) => /Brave/i.test(b.brand));
                const picked =
                    braveBrand ||
                    hints.fullVersionList.find((b) => !/Not.?A.?Brand|Chromium/i.test(b.brand)) ||
                    hints.fullVersionList.find((b) => /Chromium/i.test(b.brand)) ||
                    hints.fullVersionList[0];
                if (picked) browser = `${picked.brand} ${picked.version}`;
                if (braveBrand) isBrave = true;
            }
        } catch {}
    }

    if (isBrave && !/Brave/i.test(browser)) {
        const ver = browser.match(/[\d.]+/)?.[0] || '';
        browser = ver ? `Brave (Chromium ${ver})` : 'Brave';
    }

    return {
        os: model ? `${os} · ${model}` : os,
        browser,
        brands: brandsList.length ? brandsList.join(', ') : browser,
        arch,
        isBrave,
        webdriver: Boolean(navigator.webdriver),
        ua,
    };
}

function getWebGLDetails() {
    try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
        if (!gl) return { vendor: 'Unavailable', renderer: 'Unavailable', version: 'Unavailable', caps: 'Unavailable', software: false, masked: false };
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const vendor = dbg ? (gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || 'Unknown') : 'Masked';
        const renderer = dbg ? (gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || 'Unknown') : 'Masked';
        const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        const maxRb = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
        const maxVp = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
        const maxAttribs = gl.getParameter(gl.MAX_VERTEX_ATTRIBS);
        const exts = gl.getSupportedExtensions()?.length || 0;
        const glVer = gl.getParameter(gl.VERSION) || 'WebGL';
        const slVer = gl.getParameter(gl.SHADING_LANGUAGE_VERSION) || 'GLSL';
        const software = /SwiftShader|llvmpipe|Software/i.test(renderer);
        const masked = vendor === 'Brave' || renderer === 'Brave' || vendor === 'Masked';
        return {
            vendor,
            renderer,
            version: `${glVer.split('(')[0].trim()} · ${slVer.split('(')[0].trim()}`,
            caps: `Tex ${maxTex} · RB ${maxRb} · VP ${maxVp?.[0] || 0} · Attr ${maxAttribs} · ${exts} ext`,
            software,
            masked,
        };
    } catch {
        return { vendor: 'Unavailable', renderer: 'Unavailable', version: 'Unavailable', caps: 'Unavailable', software: false, masked: false };
    }
}

async function computeWebGLRenderHash() {
    try {
        const c = document.createElement('canvas');
        c.width = 128;
        c.height = 128;
        const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
        if (!gl) return 'Unavailable';
        const vs = gl.createShader(gl.VERTEX_SHADER);
        gl.shaderSource(vs, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.0,1.0);}');
        gl.compileShader(vs);
        const fs = gl.createShader(gl.FRAGMENT_SHADER);
        gl.shaderSource(fs, 'precision mediump float;void main(){gl_FragColor=vec4(0.24,0.68,0.47,1.0);}');
        gl.compileShader(fs);
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        gl.useProgram(prog);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.6, -0.5, 0.7, -0.2, 0.0, 0.7]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'p');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        gl.clearColor(0.04, 0.04, 0.04, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const px = new Uint8Array(128 * 128 * 4);
        gl.readPixels(0, 0, 128, 128, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return await sha256Short(Array.from(px.slice(0, 1024)).join(','));
    } catch {
        return 'Unavailable';
    }
}

async function getWebGPUInfo() {
    if (!navigator.gpu?.requestAdapter) return 'Unsupported';
    try {
        const adapter = await navigator.gpu.requestAdapter();
        if (!adapter) return 'No Hardware Adapter';
        const info = adapter.info || (adapter.requestAdapterInfo ? await adapter.requestAdapterInfo() : null);
        const maxTex = adapter.limits?.maxTextureDimension2D ? `MaxTex ${adapter.limits.maxTextureDimension2D}` : '';
        if (!info) return maxTex || 'Available';
        return [info.vendor, info.architecture, info.device, maxTex].filter(Boolean).join(' · ') || 'Available';
    } catch {
        return 'Blocked';
    }
}

async function computeCanvasHash() {
    try {
        const c = document.createElement('canvas');
        c.width = 260;
        c.height = 56;
        const ctx = c.getContext('2d');
        if (!ctx) return 'Unavailable';
        ctx.textBaseline = 'top';
        ctx.font = '14px Inter, Arial, sans-serif';
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(0, 0, 130, 28);
        ctx.fillStyle = '#f5f5f5';
        ctx.fillText('XezTelemetry#2026', 6, 8);
        ctx.strokeStyle = '#737373';
        ctx.beginPath();
        ctx.arc(200, 28, 16, 0, Math.PI * 1.5);
        ctx.stroke();
        return await sha256Short(c.toDataURL());
    } catch {
        return 'Unavailable';
    }
}

async function computeAudioFingerprint() {
    try {
        const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        const LiveCtx = window.AudioContext || window.webkitAudioContext;
        let rate = 0;
        let ch = 0;
        if (LiveCtx) {
            const ac = new LiveCtx();
            rate = ac.sampleRate;
            ch = ac.destination.maxChannelCount;
            ac.close().catch(() => {});
        }
        if (!OfflineCtx) return rate ? `${rate} Hz · ${ch} ch` : 'Unsupported';

        const ctx = new OfflineCtx(1, 4410, 44100);
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(10000, ctx.currentTime);
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-50, ctx.currentTime);
        comp.knee.setValueAtTime(40, ctx.currentTime);
        comp.ratio.setValueAtTime(12, ctx.currentTime);
        osc.connect(comp);
        comp.connect(ctx.destination);
        osc.start(0);
        const rendered = await ctx.startRendering();
        const samples = rendered.getChannelData(0).slice(1000, 1100);
        const sum = samples.reduce((acc, v) => acc + Math.abs(v), 0).toFixed(8);
        const hash = await sha256Short(sum);
        return `${hash} · ${rate || 44100} Hz (${ch || 2}ch)`;
    } catch {
        return 'Blocked';
    }
}

async function computeMathAndIntlHash() {
    const vals = [
        Math.acos(0.123456789), Math.acosh(1e10), Math.atan(2), Math.exp(1),
        Math.expm1(1), Math.sin(Math.PI / 3), Math.sinh(1), Math.tan(-1e300),
    ].map((n) => n.toString()).join('|');
    const mathHash = await sha256Short(vals);
    const intlOpts = Intl.DateTimeFormat().resolvedOptions();
    const intlHash = await sha256Short(`${intlOpts.locale}|${intlOpts.timeZone}|${intlOpts.calendar}|${intlOpts.numberingSystem}`);
    return { mathHash, intlHash };
}

function probeInstalledFonts() {
    const candidates = [
        'Segoe UI', 'Segoe UI Variable', 'Calibri', 'Cambria', 'Consolas', 'Cascadia Code', 'Cascadia Mono',
        'Arial', 'Times New Roman', 'Verdana', 'Georgia', 'Trebuchet MS', 'Courier New', 'Impact',
        'SF Pro Text', 'Helvetica Neue', 'Menlo', 'Monaco', 'Roboto', 'Ubuntu', 'Noto Sans',
        'Liberation Sans', 'DejaVu Sans', 'Fira Code', 'JetBrains Mono', 'Inter', 'Comic Sans MS', 'Tahoma'
    ];
    try {
        const span = document.createElement('span');
        span.textContent = 'mmmmmmmmmmlli10O';
        span.style.cssText = 'position:absolute;left:-9999px;top:-9999px;font-size:48px;visibility:hidden;';
        document.body.appendChild(span);
        const bases = ['monospace', 'sans-serif', 'serif'].map((f) => {
            span.style.fontFamily = f;
            return { f, w: span.offsetWidth, h: span.offsetHeight };
        });
        const detected = [];
        for (const font of candidates) {
            for (const b of bases) {
                span.style.fontFamily = `'${font}', ${b.f}`;
                if (span.offsetWidth !== b.w || span.offsetHeight !== b.h) {
                    detected.push(font);
                    break;
                }
            }
        }
        span.remove();
        state.fingerprint.fontsDetected = detected;
        return { count: `${detected.length}/${candidates.length}`, list: detected.join(', ') || 'None' };
    } catch {
        return { count: '0', list: 'Unavailable' };
    }
}

async function probeCodecsAndDRM() {
    const tests = [
        ['H.264', 'video/mp4; codecs="avc1.42E01E"'],
        ['VP9', 'video/webm; codecs="vp9"'],
        ['AV1', 'video/mp4; codecs="av01.0.04M.08"'],
        ['AAC', 'audio/mp4; codecs="mp4a.40.2"'],
        ['Opus', 'audio/webm; codecs="opus"'],
    ];
    const v = document.createElement('video');
    const codecs = tests
        .filter(([, mime]) => (typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported(mime)) || v.canPlayType(mime) !== '')
        .map(([name]) => name)
        .join(' · ') || 'None';

    let drm = 'No EME';
    if (navigator.requestMediaKeySystemAccess) {
        try {
            await navigator.requestMediaKeySystemAccess('com.widevine.alpha', [{
                initDataTypes: ['cenc'],
                videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"' }],
            }]);
            drm = 'Widevine OK';
        } catch {
            drm = 'Widevine Blocked';
        }
    }
    return `${codecs} · ${drm}`;
}

function checkPrototypeTampering() {
    const checks = [
        () => /\[native code\]/.test(Function.prototype.toString.call(HTMLCanvasElement.prototype.toDataURL)),
        () => /\[native code\]/.test(Function.prototype.toString.call(Navigator.prototype.userAgent?.constructor || Object)),
        () => /\[native code\]/.test(Function.prototype.toString.call(Date.prototype.getTimezoneOffset)),
    ];
    try {
        const nativeOk = checks.every((fn) => fn());
        return nativeOk ? 'Native Prototypes' : 'Hooked Prototypes';
    } catch {
        return 'Unverified';
    }
}

async function probeWebRTC() {
    if (!window.RTCPeerConnection) return 'Unsupported';
    return new Promise((resolve) => {
        const found = new Set();
        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            try { pc.close(); } catch {}
            const list = Array.from(found);
            state.network.webrtc = list;
            resolve(list.length ? list.join(', ') : 'Masked / None');
        };
        const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
        pc.createDataChannel('probe');
        pc.onicecandidate = (e) => {
            if (!e.candidate) return finish();
            const addr = e.candidate.address || e.candidate.candidate?.split(' ')[4] || '';
            if (addr && !addr.endsWith('.local')) found.add(`${addr} (${e.candidate.type || 'ice'})`);
        };
        pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(() => finish());
        setTimeout(finish, 2200);
    });
}

async function measureConnectionAndTiming() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const nav = performance.getEntriesByType('navigation')?.[0];
    const proto = nav?.nextHopProtocol ? nav.nextHopProtocol.toUpperCase() : 'HTTP';
    const dnsMs = nav ? Math.max(0, Math.round(nav.domainLookupEnd - nav.domainLookupStart)) : 0;
    const ttfb = nav ? Math.max(0, Math.round(nav.responseStart - nav.requestStart)) : null;
    const loadMs = nav && nav.loadEventEnd > 0 ? Math.round(nav.loadEventEnd - nav.startTime) : null;

    let liveRtt = null;
    try {
        const t0 = performance.now();
        await fetch(`/style.css?probe=${Date.now()}`, { method: 'HEAD', cache: 'no-store' });
        liveRtt = Math.max(1, Math.round(performance.now() - t0));
    } catch {}

    if (liveRtt != null) lastRttMs = liveRtt;
    const rttVal = conn?.rtt || liveRtt || lastRttMs || 0;
    const connStr = conn
        ? `${(conn.effectiveType || conn.type || 'Net').toUpperCase()} · ${conn.downlink != null ? conn.downlink.toFixed(1) + ' Mbps' : 'N/A'} · ${rttVal} ms RTT`
        : (rttVal ? `HTTP Probe · ${rttVal} ms RTT` : 'NetAPI Blocked');

    const navStr = ttfb != null
        ? `${proto} · DNS ${dnsMs} ms · TTFB ${ttfb} ms · Load ${loadMs ?? Math.round(performance.now())} ms`
        : `${proto} · RTT ${liveRtt ?? 0} ms`;

    state.network.connection = connStr;
    state.network.timing = navStr;
    setText('conn-val', connStr);
    setText('nav-timing-val', navStr);
}

let ipTimezoneCache = null;
let lastRttMs = null;

function formatClock(tz) {
    try {
        return new Date().toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
        return new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }
}

function updateRealtimeMetrics() {
    const sysTz = state.coherence.systemTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const offsetStr = state.coherence.utcOffset || '';
    setText('sys-tz-val', `${sysTz} (${formatClock(sysTz)}${offsetStr ? ', ' + offsetStr : ''})`);
    if (ipTimezoneCache) {
        setText('tz-val', `${ipTimezoneCache} (${formatClock(ipTimezoneCache)})`);
    }

    if (performance.memory) {
        const heap = `${(performance.memory.usedJSHeapSize / 1048576).toFixed(1)} / ${(performance.memory.jsHeapSizeLimit / 1048576).toFixed(0)} MB`;
        state.device.heap = heap;
        setText('heap-val', heap);
    }

    const focusStr = document.hasFocus() ? 'Focused' : 'Blurred';
    setText('ref-val', `${document.referrer || 'Direct'} · ${document.visibilityState} · ${focusStr} · ${state.target}`);
    state.timestamp = new Date().toISOString();
}

function startRealtimeLoop() {
    updateRealtimeMetrics();
    setInterval(updateRealtimeMetrics, 1000);
    setInterval(() => {
        if (document.visibilityState === 'visible') {
            measureConnectionAndTiming();
        }
    }, 5000);
}

async function updateCombinedSignature() {
    const parts = [
        state.fingerprint.canvasHash || '',
        state.fingerprint.webglHash || '',
        state.fingerprint.audio || '',
        state.fingerprint.mathHash || '',
        state.fingerprint.webgl?.renderer || '',
        (state.fingerprint.fontsDetected || []).join(','),
        state.display.screen || '',
    ].join('|');
    const combined = await sha256Short(parts);
    state.fingerprint.combinedHash = combined;
    setText('hero-hash', combined);
}

async function collectAllLocal() {
    const env = await detectEnvironment();
    const cpus = navigator.hardwareConcurrency
        ? `${navigator.hardwareConcurrency} threads${env.isBrave ? ' (Brave)' : ''}`
        : 'Unknown';
    const ram = navigator.deviceMemory
        ? (navigator.deviceMemory >= 8 ? '8+ GB (Browser Cap)' : `${navigator.deviceMemory} GB`)
        : 'RAM Masked';
    const hasFine = window.matchMedia('(any-pointer: fine)').matches;
    const hasCoarse = window.matchMedia('(any-pointer: coarse)').matches;
    const inputType = [hasFine ? 'Mouse/Trackpad' : null, (hasCoarse || navigator.maxTouchPoints > 0) ? `Touch (${navigator.maxTouchPoints}pt)` : null].filter(Boolean).join(' + ') || 'Unknown';
    const pdfStr = navigator.pdfViewerEnabled ? 'PDF On' : 'PDF Off';
    const langs = Array.isArray(navigator.languages) ? navigator.languages.join(', ') : (navigator.language || 'en');
    const langStr = `${langs} · ${inputType} · ${pdfStr}`;

    const gamut = window.matchMedia('(color-gamut: rec2020)').matches ? 'Rec2020' : (window.matchMedia('(color-gamut: p3)').matches ? 'Display P3' : 'sRGB');
    const hdr = window.matchMedia('(dynamic-range: high)').matches ? 'HDR' : 'SDR';
    const pointer = window.matchMedia('(pointer: fine)').matches ? 'Fine Pointer' : 'Coarse Pointer';
    const scheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'Dark' : 'Light';
    const contrast = window.matchMedia('(prefers-contrast: more)').matches ? 'High' : 'Normal';
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'Reduced' : 'Normal';

    const intlOpts = Intl.DateTimeFormat().resolvedOptions();
    const sysTz = intlOpts.timeZone || 'UTC';
    const sysTime = new Date().toLocaleTimeString('en-GB', { timeZone: sysTz, hour: '2-digit', minute: '2-digit' });
    const offsetMin = -new Date().getTimezoneOffset();
    const offsetSign = offsetMin >= 0 ? '+' : '-';
    const offsetStr = `UTC${offsetSign}${String(Math.floor(Math.abs(offsetMin) / 60)).padStart(2, '0')}:${String(Math.abs(offsetMin) % 60).padStart(2, '0')}`;
    const intlStr = `${intlOpts.locale} · ${intlOpts.calendar || 'gregory'} · ${intlOpts.numberingSystem || 'latn'}`;

    const heap = performance.memory
        ? `${(performance.memory.usedJSHeapSize / 1048576).toFixed(1)} / ${(performance.memory.jsHeapSizeLimit / 1048576).toFixed(0)} MB`
        : 'Protected';

    const apis = [
        typeof WebAssembly !== 'undefined' ? 'WASM' : null,
        'serviceWorker' in navigator ? 'SW' : null,
        'indexedDB' in window ? 'IDB' : null,
        navigator.gpu ? 'WebGPU' : null,
        window.RTCPeerConnection ? 'WebRTC' : null,
        window.crossOriginIsolated ? 'COI' : null,
    ].filter(Boolean).join(' · ');

    const gpu = getWebGLDetails();
    const fonts = probeInstalledFonts();
    const protoCheck = checkPrototypeTampering();

    const dpr = window.devicePixelRatio || 1;
    const physW = Math.round(window.screen.width * dpr);
    const physH = Math.round(window.screen.height * dpr);

    state.device = { ...env, cpus, ram, heap, langs, inputType, apis };
    state.display = {
        physical: `${physW} × ${physH}`,
        screen: `${window.screen.width} × ${window.screen.height}`,
        avail: `${window.screen.availWidth} × ${window.screen.availHeight}`,
        viewport: `${window.innerWidth} × ${window.innerHeight}`,
        outer: `${window.outerWidth} × ${window.outerHeight}`,
        dpr: `${dpr}x`,
        color: `${window.screen.colorDepth}-bit · ${gamut}`,
        orient: `${window.screen.orientation?.type || 'Unknown'} · ${hdr} · ${pointer}`,
        prefs: `${scheme} · Contrast ${contrast} · ${motion}`,
        intl: intlStr,
    };
    state.fingerprint = { ...state.fingerprint, webgl: gpu };
    state.coherence = {
        systemTimezone: sysTz,
        utcOffset: offsetStr,
        farblingDetected: env.isBrave || gpu.masked,
        softwareRenderer: gpu.software,
        webdriver: env.webdriver,
        prototypes: protoCheck,
    };

    setText('hero-env', `${env.browser} · ${env.os}`);
    setText('os-val', env.os);
    setText('browser-val', env.browser);
    setText('brands-val', env.brands);
    setText('cpu-val', `${cpus} · ${env.arch}`);
    setText('ram-val', `${ram} · Checking storage...`);
    setText('heap-val', heap);
    setText('lang-val', langStr);
    setText('ua-val', env.ua);
    setText('sys-tz-val', `${sysTz} (${sysTime}, ${offsetStr})`);
    setText('intl-val', intlStr);
    setText('ref-val', `${document.referrer || 'Direct'} · ${document.visibilityState} · ${state.target}`);

    setText('screen-res-val', `${state.display.physical} phys · ${state.display.screen} CSS (Avail ${state.display.avail})`);
    setText('viewport-val', `${state.display.viewport} (Outer ${state.display.outer}) @ ${state.display.dpr}`);
    setText('color-val', state.display.color);
    setText('orient-val', state.display.orient);
    setText('pref-val', state.display.prefs);
    setText('apis-val', apis);

    setText('webgl-vendor-val', gpu.vendor);
    setText('webgl-ver-val', gpu.version);
    setText('webgl-renderer-val', gpu.renderer);
    setText('webgl-caps-val', gpu.caps);
    setText('fonts-count-val', fonts.count);
    setText('fonts-val', fonts.list);

    const privacyFlags = [];
    if (env.isBrave) privacyFlags.push('Brave Shields');
    if (gpu.masked) privacyFlags.push('WebGL Masked');
    if (navigator.doNotTrack === '1') privacyFlags.push('DNT On');
    setText('privacy-val', privacyFlags.length ? privacyFlags.join(' · ') : 'Standard (Unmasked)');
    setText('bot-val', `${env.webdriver ? 'WebDriver' : 'Human'} · ${protoCheck}`);

    measureConnectionAndTiming();
    probeCodecsAndDRM().then((c) => { state.display.codecs = c; setText('codecs-val', c); });

    Promise.all([
        computeCanvasHash().then((h) => { state.fingerprint.canvasHash = h; setText('canvas-val', h); }),
        computeWebGLRenderHash().then((w) => { state.fingerprint.webglHash = w; setText('webgl-hash-val', w); }),
        computeAudioFingerprint().then((a) => { state.fingerprint.audio = a; setText('audio-val', a); }),
        computeMathAndIntlHash().then(({ mathHash, intlHash }) => {
            state.fingerprint.mathHash = mathHash;
            state.fingerprint.intlHash = intlHash;
            setText('math-val', `${mathHash} · Intl ${intlHash}`);
        }),
    ]).then(updateCombinedSignature);

    getWebGPUInfo().then((g) => { state.fingerprint.webgpu = g; setText('webgpu-val', g); });

    if (navigator.storage?.estimate) {
        navigator.storage.estimate().then((est) => {
            const usedMB = ((est.usage || 0) / (1024 * 1024)).toFixed(1);
            const quotaGB = ((est.quota || 0) / (1024 * 1024 * 1024)).toFixed(1);
            state.device.storage = `${usedMB} MB / ${quotaGB} GB`;
            setText('ram-val', `${ram} · ${state.device.storage}`);
        }).catch(() => setText('ram-val', ram));
    } else {
        setText('ram-val', ram);
    }

    if ('getBattery' in navigator) {
        navigator.getBattery().then((b) => {
            const fmtSec = (sec) => {
                if (!Number.isFinite(sec) || sec <= 0) return '';
                const h = Math.floor(sec / 3600);
                const m = Math.floor((sec % 3600) / 60);
                return h > 0 ? `${h}h ${m}m` : `${m}m`;
            };
            const syncBat = () => {
                const pct = Math.round(b.level * 100);
                const isStaticDefault = b.level === 1 && b.charging === true && b.chargingTime === 0 && b.dischargingTime === Infinity;
                let detail = b.charging ? 'Charging' : 'Discharging';
                const rem = b.charging ? fmtSec(b.chargingTime) : fmtSec(b.dischargingTime);
                if (rem) detail += `, ${rem}`;
                else if (isStaticDefault && env.isBrave) detail += ' · Masked by Brave';
                else if (isStaticDefault) detail += ' · Full / AC';
                const bat = `${pct}% (${detail})`;
                state.device.battery = bat;
                setText('battery-val', bat);
            };
            syncBat();
            b.addEventListener('levelchange', syncBat);
            b.addEventListener('chargingchange', syncBat);
            b.addEventListener('chargingtimechange', syncBat);
            b.addEventListener('dischargingtimechange', syncBat);
        }).catch(() => setText('battery-val', 'Protected'));
    } else {
        setText('battery-val', 'Unsupported');
    }

    const gpCount = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean).length : 0;
    if (navigator.mediaDevices?.enumerateDevices) {
        navigator.mediaDevices.enumerateDevices().then((devs) => {
            const c = { audioinput: 0, videoinput: 0, audiooutput: 0 };
            devs.forEach((d) => { if (c[d.kind] !== undefined) c[d.kind]++; });
            state.fingerprint.mediaDevices = c;
            setText('media-val', `${c.audioinput} Mic · ${c.videoinput} Cam · ${c.audiooutput} Out · ${gpCount} Pad`);
        }).catch(() => setText('media-val', `Blocked · ${gpCount} Pad`));
    } else {
        setText('media-val', `Unsupported · ${gpCount} Pad`);
    }

    if (window.speechSynthesis?.getVoices) {
        const readVoices = () => {
            const v = window.speechSynthesis.getVoices() || [];
            const langsUniq = [...new Set(v.map((x) => x.lang))].slice(0, 4).join(', ');
            state.fingerprint.speechVoices = v.length;
            setText('voices-val', v.length ? `${v.length} voices (${langsUniq})` : '0 voices');
            setText('voices-full-val', v.length ? v.map((x) => `${x.name} (${x.lang})`).join(', ') : 'None');
        };
        readVoices();
        window.speechSynthesis.onvoiceschanged = readVoices;
    } else {
        setText('voices-val', 'Unsupported');
        setText('voices-full-val', 'Unsupported');
    }

    if (navigator.permissions?.query) {
        Promise.all([
            navigator.permissions.query({ name: 'geolocation' }).then((p) => p.state).catch(() => 'n/a'),
            navigator.permissions.query({ name: 'notifications' }).then((p) => p.state).catch(() => 'n/a'),
        ]).then(([geo, notif]) => {
            state.display.permissions = { geo, notif };
            setText('perm-val', `Geo: ${geo} · Notif: ${notif}`);
        });
    } else {
        setText('perm-val', 'Unavailable');
    }
}

async function fetchNetworkInfo() {
    setText('status-text', 'Inspecting');
    const dot = document.getElementById('status-dot');
    if (dot) dot.classList.remove('is-ready');

    let data = null;

    try {
        const r = await fetch('https://api.ipapi.is/');
        if (r.ok) {
            const d = await r.json();
            if (d.ip) {
                data = {
                    ip: d.ip,
                    asn: d.asn?.asn ? `AS${d.asn.asn}` : '',
                    isp: d.asn?.org || d.company?.name || 'Unknown',
                    netType: d.asn?.type || d.company?.type || '',
                    domain: d.asn?.domain || d.company?.domain || '',
                    city: d.location?.city,
                    region: d.location?.state,
                    postal: d.location?.zip,
                    country: d.location?.country,
                    continent: d.location?.continent,
                    callingCode: d.location?.calling_code,
                    currency: d.location?.currency_code,
                    lat: d.location?.latitude,
                    lon: d.location?.longitude,
                    timezone: d.location?.timezone,
                    security: {
                        vpn: Boolean(d.is_vpn),
                        proxy: Boolean(d.is_proxy),
                        tor: Boolean(d.is_tor),
                        datacenter: Boolean(d.is_datacenter),
                        crawler: Boolean(d.is_crawler),
                    },
                };
            }
        }
    } catch {}

    if (!data || !data.city || !data.asn) {
        try {
            const r = await fetch('https://ipapi.co/json/');
            if (r.ok) {
                const d = await r.json();
                if (d.ip && !d.error) {
                    data = {
                        ip: data?.ip || d.ip,
                        asn: data?.asn || d.asn || '',
                        isp: (data?.isp && data.isp !== 'Unknown') ? data.isp : (d.org || 'Unknown'),
                        netType: data?.netType || '',
                        domain: data?.domain || '',
                        city: data?.city || d.city,
                        region: data?.region || d.region,
                        postal: data?.postal || d.postal,
                        country: data?.country || d.country_name || d.country,
                        continent: data?.continent || d.continent_code || '',
                        callingCode: data?.callingCode || d.country_calling_code || '',
                        currency: data?.currency || d.currency || '',
                        lat: data?.lat ?? d.latitude,
                        lon: data?.lon ?? d.longitude,
                        timezone: data?.timezone || d.timezone,
                        security: data?.security,
                    };
                }
            }
        } catch {}
    }

    if (!data || !data.city) {
        try {
            const r = await fetch('https://ipwho.is/');
            if (r.ok) {
                const d = await r.json();
                if (d.success !== false) {
                    data = {
                        ip: data?.ip || d.ip,
                        asn: data?.asn || (d.connection?.asn ? `AS${d.connection.asn}` : ''),
                        isp: (data?.isp && data.isp !== 'Unknown') ? data.isp : (d.connection?.isp || d.connection?.org || 'Unknown'),
                        netType: data?.netType || '',
                        domain: data?.domain || d.connection?.domain || '',
                        city: data?.city || d.city,
                        region: data?.region || d.region,
                        postal: data?.postal || d.postal,
                        country: data?.country || d.country,
                        continent: data?.continent || d.continent_code || '',
                        callingCode: data?.callingCode || (d.calling_code ? `+${d.calling_code}` : ''),
                        currency: data?.currency || d.currency?.code || '',
                        lat: data?.lat ?? d.latitude,
                        lon: data?.lon ?? d.longitude,
                        timezone: data?.timezone || d.timezone?.id,
                        security: data?.security,
                    };
                }
            }
        } catch {}
    }

    fetch('https://api64.ipify.org?format=json').then((r) => r.json()).then((d) => {
        const v6 = d?.ip && d.ip.includes(':') ? d.ip : 'IPv4 Only';
        state.network.ipv6 = v6;
        setText('ipv6-val', v6);
    }).catch(() => setText('ipv6-val', 'IPv4 Only'));

    probeWebRTC().then((rtc) => setText('webrtc-val', rtc));

    const ip = data?.ip || 'Unavailable';
    const ispFull = [data?.asn, data?.isp].filter(Boolean).join(' · ') || 'Unavailable';
    const netType = [data?.netType ? data.netType.toUpperCase() : '', data?.domain].filter(Boolean).join(' · ') || 'Standard';
    const cityReg = [data?.city, data?.region].filter(Boolean).join(', ') || 'Unavailable';
    const countryPost = [data?.country, data?.continent, data?.postal].filter(Boolean).join(' · ') || 'Unavailable';
    const currCall = [data?.currency, data?.callingCode].filter(Boolean).join(' · ') || 'Unavailable';
    const coords = (data?.lat != null && data?.lon != null) ? `${Number(data.lat).toFixed(4)}, ${Number(data.lon).toFixed(4)}` : '---';
    ipTimezoneCache = data?.timezone || null;
    const ipTz = data?.timezone || 'Unavailable';
    const ipTime = data?.timezone ? formatClock(ipTz) : '';
    const sec = data?.security;
    const secFlags = sec
        ? (['vpn', 'proxy', 'tor', 'datacenter', 'crawler'].filter((k) => sec[k]).map((k) => k.toUpperCase()).join(', ') || 'Clean (Residential)')
        : 'Unverified';

    const sysTz = state.coherence.systemTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const tzMatch = !data?.timezone || data.timezone === sysTz;
    state.coherence.timezoneMatch = tzMatch;

    state.network = { ...state.network, ip, isp: ispFull, netType, security: sec || secFlags };
    state.geolocation = { cityReg, countryPost, currCall, coords, ipTz };

    setText('hero-ip', ip);
    setText('hero-isp', ispFull);
    setText('hero-loc', [data?.city, data?.country].filter(Boolean).join(', ') || 'Unavailable');

    setText('ip-val', ip);
    setText('isp-val', ispFull);
    setText('net-type-val', netType);
    setText('sec-val', secFlags);
    setText('loc-val', cityReg);
    setText('country-val', countryPost);
    setText('currency-val', currCall);
    setText('coord-val', coords);
    setText('tz-val', ipTime ? `${ipTz} (${ipTime})` : ipTz);
    setText('coherence-tz-val', tzMatch ? `Aligned (${sysTz})` : `Mismatch (IP ${ipTz} vs Sys ${sysTz})`);

    setText('status-text', 'Ready');
    if (dot) dot.classList.add('is-ready');
}

function requestGps() {
    if (!navigator.geolocation) return setText('coord-val', 'Unsupported');
    setText('coord-val', 'Requesting...');
    navigator.geolocation.getCurrentPosition(
        (pos) => {
            const c = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)} (±${Math.round(pos.coords.accuracy)}m)`;
            state.geolocation.gps = c;
            setText('coord-val', c);
        },
        (err) => setText('coord-val', err.code === 1 ? 'Permission denied' : 'Unavailable'),
        { enableHighAccuracy: true, timeout: 10000 }
    );
}

function setupControls() {
    const segBtns = document.querySelectorAll('.seg-btn');
    const panels = document.querySelectorAll('.panel');

    segBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
            segBtns.forEach((b) => b.classList.remove('is-active'));
            btn.classList.add('is-active');
            const filter = btn.dataset.filter;
            panels.forEach((p) => {
                p.classList.toggle('is-hidden', filter !== 'all' && p.dataset.category !== filter);
            });
        });
    });

    document.getElementById('geo-btn')?.addEventListener('click', requestGps);

    document.getElementById('copy-btn')?.addEventListener('click', async () => {
        const btn = document.getElementById('copy-btn');
        try {
            await navigator.clipboard.writeText(JSON.stringify(state, null, 2));
            const span = btn?.querySelector('span');
            if (span) {
                const orig = span.textContent;
                span.textContent = 'Copied';
                setTimeout(() => { span.textContent = orig; }, 1500);
            }
        } catch {}
    });
}

document.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(window.location.search);
    state.target = params.get('target') || 'VisitorWeb';

    setupControls();
    collectAllLocal();
    fetchNetworkInfo();
    startRealtimeLoop();

    window.addEventListener('resize', () => {
        setText('viewport-val', `${window.innerWidth} × ${window.innerHeight} (Outer ${window.outerWidth} × ${window.outerHeight}) @ ${window.devicePixelRatio || 1}x`);
    });
    window.addEventListener('online', () => { measureConnectionAndTiming(); fetchNetworkInfo(); });
    window.addEventListener('offline', () => { setText('conn-val', 'Offline'); setText('status-text', 'Offline'); });
    document.addEventListener('visibilitychange', updateRealtimeMetrics);
    window.addEventListener('focus', updateRealtimeMetrics);
    window.addEventListener('blur', updateRealtimeMetrics);
    navigator.connection?.addEventListener?.('change', measureConnectionAndTiming);
    navigator.mediaDevices?.addEventListener?.('devicechange', collectAllLocal);
});
