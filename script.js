'use strict';

const state = { target: 'VisitorWeb', timestamp: '', network: {}, geolocation: {}, device: {}, display: {}, fingerprint: {}, coherence: {} };
const $ = (id) => document.getElementById(id);
const set = (id, v) => { const el = $(id); if (el) { el.textContent = v; el.title = String(v); } };
const mm = (q) => window.matchMedia(q).matches;

let ipTz = null;
let lastRtt = null;

async function sha16(str) {
    try {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
        return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
    } catch { return 'Unavailable'; }
}

const clock = (tz) => {
    try { return new Date().toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
    catch { return new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
};

function parseUA(ua) {
    const os = /Windows NT 10\.0/i.test(ua) ? 'Windows 10/11'
        : /Windows/i.test(ua) ? 'Windows'
        : /iPhone|iPad|iPod/i.test(ua) ? 'iOS'
        : /Android/i.test(ua) ? 'Android'
        : /Mac OS X/i.test(ua) ? 'macOS'
        : /Linux/i.test(ua) ? 'Linux' : (navigator.platform || 'Unknown');
    const m = ua.match(/(Edg|OPR|Firefox|Chrome)\/([\d.]+)/i) || ua.match(/Version\/([\d.]+).*?(Safari)/i);
    const browser = !m ? 'Unknown' : m[2] === 'Safari' ? `Safari ${m[1]}` : `${m[1] === 'Edg' ? 'Edge' : m[1] === 'OPR' ? 'Opera' : m[1]} ${m[2]}`;
    return { os, browser };
}

async function detectEnv() {
    const ua = navigator.userAgent || '';
    let { os, browser } = parseUA(ua);
    let arch = navigator.platform || 'Unknown', model = '', brands = [], isBrave = false;
    try { isBrave = Boolean(await navigator.brave?.isBrave?.()); } catch {}

    try {
        const h = await navigator.userAgentData?.getHighEntropyValues?.(['platform', 'platformVersion', 'architecture', 'bitness', 'model', 'fullVersionList']);
        if (h?.platform) {
            const maj = parseInt((h.platformVersion || '').split('.')[0], 10);
            os = h.platform === 'Windows' && h.platformVersion ? (maj >= 13 ? 'Windows 11' : maj > 0 ? 'Windows 10' : 'Windows') : [h.platform, h.platformVersion].filter(Boolean).join(' ');
        }
        if (h?.architecture) arch = h.bitness ? `${h.architecture} (${h.bitness}-bit)` : h.architecture;
        if (h?.model) model = h.model;
        if (h?.fullVersionList?.length) {
            brands = h.fullVersionList.filter((b) => !/Not.?A.?Brand/i.test(b.brand)).map((b) => `${b.brand} ${b.version}`);
            const braveB = h.fullVersionList.find((b) => /Brave/i.test(b.brand));
            const pick = braveB || h.fullVersionList.find((b) => !/Not.?A.?Brand|Chromium/i.test(b.brand)) || h.fullVersionList[0];
            if (pick) browser = `${pick.brand} ${pick.version}`;
            if (braveB) isBrave = true;
        }
    } catch {}

    if (isBrave && !/Brave/i.test(browser)) browser = `Brave${browser.match(/[\d.]+/) ? ` (Chromium ${browser.match(/[\d.]+/)[0]})` : ''}`;
    return { os: model ? `${os} · ${model}` : os, browser, brands: brands.join(', ') || browser, arch, isBrave, webdriver: Boolean(navigator.webdriver), ua };
}

function getWebGL() {
    try {
        const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
        if (!gl) return { vendor: 'Unavailable', renderer: 'Unavailable', version: 'Unavailable', caps: 'Unavailable', software: false, masked: false };
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const vendor = dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || 'Unknown' : 'Masked';
        const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || 'Unknown' : 'Masked';
        return {
            vendor, renderer,
            version: `${(gl.getParameter(gl.VERSION) || 'WebGL').split('(')[0].trim()} · ${(gl.getParameter(gl.SHADING_LANGUAGE_VERSION) || 'GLSL').split('(')[0].trim()}`,
            caps: `Tex ${gl.getParameter(gl.MAX_TEXTURE_SIZE)} · RB ${gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)} · VP ${gl.getParameter(gl.MAX_VIEWPORT_DIMS)?.[0] || 0} · Attr ${gl.getParameter(gl.MAX_VERTEX_ATTRIBS)} · ${gl.getSupportedExtensions()?.length || 0} ext`,
            software: /SwiftShader|llvmpipe|Software/i.test(renderer),
            masked: vendor === 'Brave' || renderer === 'Brave' || vendor === 'Masked',
        };
    } catch { return { vendor: 'Unavailable', renderer: 'Unavailable', version: 'Unavailable', caps: 'Unavailable', software: false, masked: false }; }
}

async function renderHashes() {
    const canvasHash = await (async () => {
        try {
            const c = Object.assign(document.createElement('canvas'), { width: 260, height: 56 });
            const ctx = c.getContext('2d');
            ctx.textBaseline = 'top'; ctx.font = '14px Inter, Arial, sans-serif';
            ctx.fillStyle = '#1f2937'; ctx.fillRect(0, 0, 130, 28);
            ctx.fillStyle = '#f5f5f5'; ctx.fillText('XezTelemetry#2026', 6, 8);
            ctx.strokeStyle = '#737373'; ctx.beginPath(); ctx.arc(200, 28, 16, 0, Math.PI * 1.5); ctx.stroke();
            return sha16(c.toDataURL());
        } catch { return 'Unavailable'; }
    })();

    const webglHash = await (async () => {
        try {
            const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
            const gl = c.getContext('webgl');
            if (!gl) return 'Unavailable';
            const mk = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); return sh; };
            const p = gl.createProgram();
            gl.attachShader(p, mk(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.0,1.0);}'));
            gl.attachShader(p, mk(gl.FRAGMENT_SHADER, 'precision mediump float;void main(){gl_FragColor=vec4(0.24,0.68,0.47,1.0);}'));
            gl.linkProgram(p); gl.useProgram(p);
            gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.6, -0.5, 0.7, -0.2, 0.0, 0.7]), gl.STATIC_DRAW);
            const loc = gl.getAttribLocation(p, 'p');
            gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
            gl.clearColor(0.04, 0.04, 0.04, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
            const px = new Uint8Array(128 * 128 * 4); gl.readPixels(0, 0, 128, 128, gl.RGBA, gl.UNSIGNED_BYTE, px);
            return sha16(Array.from(px.slice(0, 1024)).join(','));
        } catch { return 'Unavailable'; }
    })();

    const audio = await (async () => {
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
            let rate = 44100, ch = 2;
            if (AC) { const ac = new AC(); rate = ac.sampleRate; ch = ac.destination.maxChannelCount; ac.close().catch(() => {}); }
            if (!OAC) return `${rate} Hz (${ch}ch)`;
            const ctx = new OAC(1, 4410, 44100), osc = ctx.createOscillator(), comp = ctx.createDynamicsCompressor();
            osc.type = 'triangle'; osc.frequency.setValueAtTime(10000, 0);
            comp.threshold.setValueAtTime(-50, 0); comp.knee.setValueAtTime(40, 0); comp.ratio.setValueAtTime(12, 0);
            osc.connect(comp); comp.connect(ctx.destination); osc.start(0);
            const buf = (await ctx.startRendering()).getChannelData(0).slice(1000, 1100);
            return `${await sha16(buf.reduce((a, v) => a + Math.abs(v), 0).toFixed(8))} · ${rate} Hz (${ch}ch)`;
        } catch { return 'Blocked'; }
    })();

    const mathHash = await sha16([Math.acos(0.123456789), Math.acosh(1e10), Math.atan(2), Math.exp(1), Math.expm1(1), Math.sin(Math.PI / 3), Math.sinh(1), Math.tan(-1e300)].join('|'));
    const io = Intl.DateTimeFormat().resolvedOptions();
    const intlHash = await sha16(`${io.locale}|${io.timeZone}|${io.calendar}|${io.numberingSystem}`);

    state.fingerprint = { ...state.fingerprint, canvasHash, webglHash, audio, mathHash, intlHash };
    set('canvas-val', canvasHash); set('webgl-hash-val', webglHash); set('audio-val', audio); set('math-val', `${mathHash} · Intl ${intlHash}`);
    const combined = await sha16([canvasHash, webglHash, audio, mathHash, state.fingerprint.webgl?.renderer, (state.fingerprint.fontsDetected || []).join(','), state.display.screen].join('|'));
    state.fingerprint.combinedHash = combined;
    set('hero-hash', combined);
}

function probeFonts() {
    const list = ['Segoe UI', 'Segoe UI Variable', 'Calibri', 'Cambria', 'Consolas', 'Cascadia Code', 'Cascadia Mono', 'Arial', 'Times New Roman', 'Verdana', 'Georgia', 'Trebuchet MS', 'Courier New', 'Impact', 'SF Pro Text', 'Helvetica Neue', 'Menlo', 'Monaco', 'Roboto', 'Ubuntu', 'Noto Sans', 'Liberation Sans', 'DejaVu Sans', 'Fira Code', 'JetBrains Mono', 'Inter', 'Comic Sans MS', 'Tahoma'];
    try {
        const s = Object.assign(document.createElement('span'), { textContent: 'mmmmmmmmmmlli10O' });
        s.style.cssText = 'position:absolute;left:-9999px;font-size:48px;visibility:hidden;';
        document.body.appendChild(s);
        const base = ['monospace', 'sans-serif', 'serif'].map((f) => { s.style.fontFamily = f; return [f, s.offsetWidth, s.offsetHeight]; });
        const found = list.filter((font) => base.some(([f, w, h]) => { s.style.fontFamily = `'${font}',${f}`; return s.offsetWidth !== w || s.offsetHeight !== h; }));
        s.remove();
        state.fingerprint.fontsDetected = found;
        set('fonts-count-val', `${found.length}/${list.length}`);
        set('fonts-val', found.join(', ') || 'None');
    } catch { set('fonts-count-val', '0'); set('fonts-val', 'Unavailable'); }
}

async function probeLatency() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const nav = performance.getEntriesByType('navigation')?.[0];
    const proto = (nav?.nextHopProtocol || 'HTTP').toUpperCase();
    const dns = nav ? Math.max(0, Math.round(nav.domainLookupEnd - nav.domainLookupStart)) : 0;
    const ttfb = nav ? Math.max(0, Math.round(nav.responseStart - nav.requestStart)) : null;
    const load = nav && nav.loadEventEnd > 0 ? Math.round(nav.loadEventEnd - nav.startTime) : null;
    try {
        const t0 = performance.now();
        await fetch(`/style.css?p=${Date.now()}`, { method: 'HEAD', cache: 'no-store' });
        lastRtt = Math.max(1, Math.round(performance.now() - t0));
    } catch {}
    const rtt = conn?.rtt || lastRtt || 0;
    const connStr = conn ? `${(conn.effectiveType || conn.type || 'Net').toUpperCase()} · ${conn.downlink != null ? conn.downlink.toFixed(1) + ' Mbps' : 'N/A'} · ${rtt} ms RTT` : (rtt ? `HTTP Probe · ${rtt} ms RTT` : 'NetAPI Blocked');
    const navStr = ttfb != null ? `${proto} · DNS ${dns} ms · TTFB ${ttfb} ms · Load ${load ?? Math.round(performance.now())} ms` : `${proto} · RTT ${rtt} ms`;
    state.network.connection = connStr; state.network.timing = navStr;
    set('conn-val', connStr); set('nav-timing-val', navStr);
}

function tickRealtime() {
    const tz = state.coherence.systemTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    set('sys-tz-val', `${tz} (${clock(tz)}${state.coherence.utcOffset ? ', ' + state.coherence.utcOffset : ''})`);
    if (ipTz) set('tz-val', `${ipTz} (${clock(ipTz)})`);
    if (performance.memory) {
        const heap = `${(performance.memory.usedJSHeapSize / 1048576).toFixed(1)} / ${(performance.memory.jsHeapSizeLimit / 1048576).toFixed(0)} MB`;
        state.device.heap = heap; set('heap-val', heap);
    }
    set('ref-val', `${document.referrer || 'Direct'} · ${document.visibilityState} · ${document.hasFocus() ? 'Focused' : 'Blurred'} · ${state.target}`);
    state.timestamp = new Date().toISOString();
}

async function collectLocal() {
    const env = await detectEnv();
    const dpr = window.devicePixelRatio || 1;
    const io = Intl.DateTimeFormat().resolvedOptions();
    const off = -new Date().getTimezoneOffset();
    const utcOffset = `UTC${off >= 0 ? '+' : '-'}${String(Math.floor(Math.abs(off) / 60)).padStart(2, '0')}:${String(Math.abs(off) % 60).padStart(2, '0')}`;
    const cpus = navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} threads${env.isBrave ? ' (Brave)' : ''}` : 'Unknown';
    const ram = navigator.deviceMemory ? (navigator.deviceMemory >= 8 ? '8+ GB (Browser Cap)' : `${navigator.deviceMemory} GB`) : 'RAM Masked';
    const inputType = [mm('(any-pointer: fine)') && 'Mouse/Trackpad', (mm('(any-pointer: coarse)') || navigator.maxTouchPoints > 0) && `Touch (${navigator.maxTouchPoints}pt)`].filter(Boolean).join(' + ') || 'Unknown';
    const gpu = getWebGL();
    const protoOk = (() => { try { return [/native code/.test(HTMLCanvasElement.prototype.toDataURL), /native code/.test(Date.prototype.getTimezoneOffset)].every(Boolean) ? 'Native Prototypes' : 'Hooked Prototypes'; } catch { return 'Unverified'; } })();

    state.device = { ...env, cpus, ram, inputType };
    state.display = {
        physical: `${Math.round(screen.width * dpr)} × ${Math.round(screen.height * dpr)}`,
        screen: `${screen.width} × ${screen.height}`, avail: `${screen.availWidth} × ${screen.availHeight}`,
        viewport: `${innerWidth} × ${innerHeight}`, outer: `${outerWidth} × ${outerHeight}`, dpr: `${dpr}x`,
    };
    state.fingerprint.webgl = gpu;
    state.coherence = { systemTimezone: io.timeZone || 'UTC', utcOffset, farblingDetected: env.isBrave || gpu.masked, webdriver: env.webdriver, prototypes: protoOk };

    set('hero-env', `${env.browser} · ${env.os}`);
    set('os-val', env.os); set('browser-val', env.browser); set('brands-val', env.brands);
    set('cpu-val', `${cpus} · ${env.arch}`); set('ram-val', `${ram} · Checking storage...`);
    if (!performance.memory) set('heap-val', 'Protected');
    set('lang-val', `${(navigator.languages || [navigator.language]).join(', ')} · ${inputType} · ${navigator.pdfViewerEnabled ? 'PDF On' : 'PDF Off'}`);
    set('ua-val', env.ua);
    set('intl-val', `${io.locale} · ${io.calendar || 'gregory'} · ${io.numberingSystem || 'latn'}`);
    set('screen-res-val', `${state.display.physical} phys · ${state.display.screen} CSS (Avail ${state.display.avail})`);
    set('viewport-val', `${state.display.viewport} (Outer ${state.display.outer}) @ ${dpr}x`);
    set('color-val', `${screen.colorDepth}-bit · ${mm('(color-gamut: rec2020)') ? 'Rec2020' : mm('(color-gamut: p3)') ? 'Display P3' : 'sRGB'}`);
    set('orient-val', `${screen.orientation?.type || 'Unknown'} · ${mm('(dynamic-range: high)') ? 'HDR' : 'SDR'} · ${mm('(pointer: fine)') ? 'Fine Pointer' : 'Coarse Pointer'}`);
    set('pref-val', `${mm('(prefers-color-scheme: dark)') ? 'Dark' : 'Light'} · Contrast ${mm('(prefers-contrast: more)') ? 'High' : 'Normal'} · ${mm('(prefers-reduced-motion: reduce)') ? 'Reduced' : 'Normal'}`);
    set('apis-val', [typeof WebAssembly !== 'undefined' && 'WASM', 'serviceWorker' in navigator && 'SW', 'indexedDB' in window && 'IDB', navigator.gpu && 'WebGPU', window.RTCPeerConnection && 'WebRTC', window.crossOriginIsolated && 'COI'].filter(Boolean).join(' · '));
    set('webgl-vendor-val', gpu.vendor); set('webgl-ver-val', gpu.version); set('webgl-renderer-val', gpu.renderer); set('webgl-caps-val', gpu.caps);
    set('privacy-val', [env.isBrave && 'Brave Shields', gpu.masked && 'WebGL Masked', navigator.doNotTrack === '1' && 'DNT On'].filter(Boolean).join(' · ') || 'Standard (Unmasked)');
    set('bot-val', `${env.webdriver ? 'WebDriver' : 'Human'} · ${protoOk}`);

    probeFonts();
    probeLatency();
    renderHashes();

    // Async hardware & codec probes
    (async () => {
        const v = document.createElement('video');
        const c = [['H.264', 'video/mp4; codecs="avc1.42E01E"'], ['VP9', 'video/webm; codecs="vp9"'], ['AV1', 'video/mp4; codecs="av01.0.04M.08"'], ['AAC', 'audio/mp4; codecs="mp4a.40.2"'], ['Opus', 'audio/webm; codecs="opus"']]
            .filter(([, m]) => (typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported(m)) || v.canPlayType(m)).map(([n]) => n).join(' · ') || 'None';
        let drm = 'No EME';
        try { await navigator.requestMediaKeySystemAccess?.('com.widevine.alpha', [{ initDataTypes: ['cenc'], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"' }] }]); if (navigator.requestMediaKeySystemAccess) drm = 'Widevine OK'; } catch { drm = 'Widevine Blocked'; }
        set('codecs-val', `${c} · ${drm}`);
    })();

    navigator.gpu?.requestAdapter?.().then(async (a) => {
        if (!a) return set('webgpu-val', 'No Hardware Adapter');
        const i = a.info || await a.requestAdapterInfo?.();
        set('webgpu-val', [i?.vendor, i?.architecture, i?.device, a.limits?.maxTextureDimension2D && `MaxTex ${a.limits.maxTextureDimension2D}`].filter(Boolean).join(' · ') || 'Available');
    }).catch(() => set('webgpu-val', 'Blocked')) || set('webgpu-val', 'Unsupported');

    navigator.storage?.estimate?.().then((e) => set('ram-val', `${ram} · ${((e.usage || 0) / 1048576).toFixed(1)} MB / ${((e.quota || 0) / 1073741824).toFixed(1)} GB`)).catch(() => set('ram-val', ram));

    navigator.getBattery?.().then((b) => {
        const fmt = (s) => Number.isFinite(s) && s > 0 ? (s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 60)}m`) : '';
        const sync = () => {
            const def = b.level === 1 && b.charging && b.chargingTime === 0 && b.dischargingTime === Infinity;
            const rem = fmt(b.charging ? b.chargingTime : b.dischargingTime);
            const txt = `${Math.round(b.level * 100)}% (${b.charging ? 'Charging' : 'Discharging'}${rem ? `, ${rem}` : def && env.isBrave ? ' · Masked by Brave' : def ? ' · Full / AC' : ''})`;
            state.device.battery = txt; set('battery-val', txt);
        };
        sync();
        ['levelchange', 'chargingchange', 'chargingtimechange', 'dischargingtimechange'].forEach((ev) => b.addEventListener(ev, sync));
    }).catch(() => set('battery-val', 'Protected')) || set('battery-val', 'Unsupported');

    const gp = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean).length : 0;
    navigator.mediaDevices?.enumerateDevices?.().then((ds) => {
        const c = { audioinput: 0, videoinput: 0, audiooutput: 0 };
        ds.forEach((d) => { if (c[d.kind] !== undefined) c[d.kind]++; });
        set('media-val', `${c.audioinput} Mic · ${c.videoinput} Cam · ${c.audiooutput} Out · ${gp} Pad`);
    }).catch(() => set('media-val', `Blocked · ${gp} Pad`));

    if (window.speechSynthesis?.getVoices) {
        const readV = () => {
            const v = speechSynthesis.getVoices() || [];
            set('voices-val', v.length ? `${v.length} voices (${[...new Set(v.map((x) => x.lang))].slice(0, 4).join(', ')})` : '0 voices');
            set('voices-full-val', v.length ? v.map((x) => `${x.name} (${x.lang})`).join(', ') : 'None');
        };
        readV(); speechSynthesis.onvoiceschanged = readV;
    }

    if (navigator.permissions?.query) {
        Promise.all(['geolocation', 'notifications'].map((n) => navigator.permissions.query({ name: n }).then((p) => p.state).catch(() => 'n/a')))
            .then(([g, n]) => set('perm-val', `Geo: ${g} · Notif: ${n}`));
    }
}

async function fetchNetwork() {
    set('status-text', 'Inspecting'); $('status-dot')?.classList.remove('is-ready');
    let d = {};
    const merge = (o) => { for (const [k, v] of Object.entries(o)) if ((d[k] === undefined || d[k] === '' || d[k] === 'Unknown') && v !== undefined && v !== '') d[k] = v; };

    try {
        const r = await (await fetch('https://api.ipapi.is/')).json();
        if (r.ip) merge({ ip: r.ip, asn: r.asn?.asn && `AS${r.asn.asn}`, isp: r.asn?.org || r.company?.name, netType: r.asn?.type || r.company?.type, domain: r.asn?.domain || r.company?.domain, city: r.location?.city, region: r.location?.state, postal: r.location?.zip, country: r.location?.country, continent: r.location?.continent, calling: r.location?.calling_code, currency: r.location?.currency_code, lat: r.location?.latitude, lon: r.location?.longitude, tz: r.location?.timezone, sec: ['vpn', 'proxy', 'tor', 'datacenter', 'crawler'].filter((k) => r[`is_${k}`]).map((k) => k.toUpperCase()).join(', ') || 'Clean (Residential)' });
    } catch {}
    if (!d.city || !d.asn) try {
        const r = await (await fetch('https://ipapi.co/json/')).json();
        if (r.ip && !r.error) merge({ ip: r.ip, asn: r.asn, isp: r.org, city: r.city, region: r.region, postal: r.postal, country: r.country_name || r.country, continent: r.continent_code, calling: r.country_calling_code, currency: r.currency, lat: r.latitude, lon: r.longitude, tz: r.timezone });
    } catch {}
    if (!d.city) try {
        const r = await (await fetch('https://ipwho.is/')).json();
        if (r.success !== false) merge({ ip: r.ip, asn: r.connection?.asn && `AS${r.connection.asn}`, isp: r.connection?.isp || r.connection?.org, domain: r.connection?.domain, city: r.city, region: r.region, postal: r.postal, country: r.country, continent: r.continent_code, calling: r.calling_code && `+${r.calling_code}`, currency: r.currency?.code, lat: r.latitude, lon: r.longitude, tz: r.timezone?.id });
    } catch {}

    fetch('https://api64.ipify.org?format=json').then((r) => r.json()).then((x) => set('ipv6-val', x?.ip?.includes(':') ? x.ip : 'IPv4 Only')).catch(() => set('ipv6-val', 'IPv4 Only'));

    if (window.RTCPeerConnection) {
        const found = new Set(), pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
        const done = () => { try { pc.close(); } catch {} const l = [...found]; state.network.webrtc = l; set('webrtc-val', l.join(', ') || 'Masked / None'); };
        pc.createDataChannel('p');
        pc.onicecandidate = (e) => { if (!e.candidate) return done(); const a = e.candidate.address || e.candidate.candidate?.split(' ')[4]; if (a && !a.endsWith('.local')) found.add(`${a} (${e.candidate.type || 'ice'})`); };
        pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(done);
        setTimeout(done, 2200);
    } else set('webrtc-val', 'Unsupported');

    ipTz = d.tz || null;
    const isp = [d.asn, d.isp].filter(Boolean).join(' · ') || 'Unavailable';
    const sysTz = state.coherence.systemTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const match = !d.tz || d.tz === sysTz;
    state.network = { ...state.network, ip: d.ip || 'Unavailable', isp, security: d.sec || 'Unverified' };
    state.geolocation = { city: d.city, region: d.region, country: d.country, coords: d.lat != null ? `${Number(d.lat).toFixed(4)}, ${Number(d.lon).toFixed(4)}` : '---', tz: d.tz };

    set('hero-ip', state.network.ip); set('hero-isp', isp); set('hero-loc', [d.city, d.country].filter(Boolean).join(', ') || 'Unavailable');
    set('ip-val', state.network.ip); set('isp-val', isp); set('net-type-val', [d.netType?.toUpperCase(), d.domain].filter(Boolean).join(' · ') || 'Standard');
    set('sec-val', state.network.security); set('loc-val', [d.city, d.region].filter(Boolean).join(', ') || 'Unavailable');
    set('country-val', [d.country, d.continent, d.postal].filter(Boolean).join(' · ') || 'Unavailable');
    set('currency-val', [d.currency, d.calling].filter(Boolean).join(' · ') || 'Unavailable');
    set('coord-val', state.geolocation.coords);
    set('tz-val', ipTz ? `${ipTz} (${clock(ipTz)})` : 'Unavailable');
    set('coherence-tz-val', match ? `Aligned (${sysTz})` : `Mismatch (IP ${ipTz} vs Sys ${sysTz})`);
    set('status-text', 'Ready'); $('status-dot')?.classList.add('is-ready');
}

document.addEventListener('DOMContentLoaded', () => {
    state.target = new URLSearchParams(location.search).get('target') || 'VisitorWeb';
    document.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => {
        document.querySelectorAll('.seg-btn').forEach((x) => x.classList.remove('is-active'));
        b.classList.add('is-active');
        document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('is-hidden', b.dataset.filter !== 'all' && p.dataset.category !== b.dataset.filter));
    }));
    $('geo-btn')?.addEventListener('click', () => {
        if (!navigator.geolocation) return set('coord-val', 'Unsupported');
        set('coord-val', 'Requesting...');
        navigator.geolocation.getCurrentPosition((p) => set('coord-val', `${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)} (±${Math.round(p.coords.accuracy)}m)`), (e) => set('coord-val', e.code === 1 ? 'Permission denied' : 'Unavailable'), { enableHighAccuracy: true, timeout: 10000 });
    });
    $('copy-btn')?.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(JSON.stringify(state, null, 2)); const s = $('copy-btn')?.querySelector('span'); if (s) { s.textContent = 'Copied'; setTimeout(() => { s.textContent = 'Copy JSON'; }, 1500); } } catch {}
    });

    collectLocal();
    fetchNetwork();
    tickRealtime();
    setInterval(tickRealtime, 1000);
    setInterval(() => { if (document.visibilityState === 'visible') probeLatency(); }, 5000);
    window.addEventListener('resize', () => set('viewport-val', `${innerWidth} × ${innerHeight} (Outer ${outerWidth} × ${outerHeight}) @ ${devicePixelRatio || 1}x`));
    window.addEventListener('online', () => { probeLatency(); fetchNetwork(); });
    window.addEventListener('offline', () => { set('conn-val', 'Offline'); set('status-text', 'Offline'); });
    document.addEventListener('visibilitychange', tickRealtime);
    window.addEventListener('focus', tickRealtime);
    window.addEventListener('blur', tickRealtime);
    navigator.connection?.addEventListener?.('change', probeLatency);
    navigator.mediaDevices?.addEventListener?.('devicechange', collectLocal);
});
