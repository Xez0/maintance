'use strict';

const state = {
    target: 'VisitorWeb',
    network: {},
    device: {},
    display: {},
    fingerprint: {},
};

function setText(id, value) {
    const el = document.getElementById(id);
    if (el) {
        el.textContent = value;
        el.title = value;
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

async function detectAccurateClientHints() {
    const ua = navigator.userAgent || '';
    let os = detectOSFallback(ua);
    let browser = detectBrowserFallback(ua);
    let arch = navigator.platform || 'Unknown';
    let model = '';

    if (navigator.userAgentData?.getHighEntropyValues) {
        try {
            const hints = await navigator.userAgentData.getHighEntropyValues([
                'platform',
                'platformVersion',
                'architecture',
                'bitness',
                'model',
                'fullVersionList',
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
                const picked =
                    hints.fullVersionList.find((b) => !/Not.?A.?Brand|Chromium/i.test(b.brand)) ||
                    hints.fullVersionList.find((b) => /Chromium/i.test(b.brand)) ||
                    hints.fullVersionList[0];
                if (picked) browser = `${picked.brand} ${picked.version}`;
            }
        } catch {}
    }
    return { os: model ? `${os} · ${model}` : os, browser, arch, ua };
}

function getWebGLDetails() {
    try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
        if (!gl) return { vendor: 'Unavailable', renderer: 'Unavailable', caps: 'Unavailable' };
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const vendor = dbg ? (gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || 'Unknown') : 'Masked';
        const renderer = dbg ? (gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || 'Unknown') : 'Masked';
        const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        const exts = gl.getSupportedExtensions()?.length || 0;
        return { vendor, renderer, caps: `${maxTex}px / ${exts} ext` };
    } catch {
        return { vendor: 'Unavailable', renderer: 'Unavailable', caps: 'Unavailable' };
    }
}

async function computeCanvasSignature() {
    try {
        const c = document.createElement('canvas');
        c.width = 240;
        c.height = 48;
        const ctx = c.getContext('2d');
        if (!ctx) return 'Unavailable';
        ctx.textBaseline = 'top';
        ctx.font = '14px Inter, Arial, sans-serif';
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(0, 0, 120, 24);
        ctx.fillStyle = '#f5f5f5';
        ctx.fillText('XezTelemetry#2026', 6, 6);
        const data = new TextEncoder().encode(c.toDataURL());
        const buf = await crypto.subtle.digest('SHA-256', data);
        return Array.from(new Uint8Array(buf)).slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
        return 'Unavailable';
    }
}

function getAudioDetails() {
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return 'Unsupported';
        const ac = new Ctx();
        const info = `${ac.sampleRate} Hz · ${ac.destination.maxChannelCount} ch`;
        ac.close().catch(() => {});
        return info;
    } catch {
        return 'Blocked';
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
            resolve(found.size ? Array.from(found).join(', ') : 'Masked / None');
        };
        const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
        pc.createDataChannel('probe');
        pc.onicecandidate = (e) => {
            if (!e.candidate) return finish();
            const addr = e.candidate.address || e.candidate.candidate?.split(' ')[4] || '';
            if (addr && !addr.endsWith('.local')) {
                found.add(`${addr} (${e.candidate.type || 'ice'})`);
            }
        };
        pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(() => finish());
        setTimeout(finish, 2200);
    });
}

async function collectDeviceAndDisplay() {
    const hints = await detectAccurateClientHints();
    const cpus = navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} cores` : 'Unknown';
    const ram = navigator.deviceMemory ? `${navigator.deviceMemory} GB` : 'Unavailable';
    const touch = navigator.maxTouchPoints > 0 ? `${navigator.maxTouchPoints}pt Touch` : 'No Touch';
    const lang = `${navigator.language || 'en'} · ${navigator.cookieEnabled ? 'Cookies On' : 'Cookies Off'} · ${touch}`;

    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const connText = conn
        ? `${(conn.effectiveType || conn.type || 'Unknown').toUpperCase()} · ${conn.downlink != null ? conn.downlink.toFixed(1) + ' Mbps' : 'N/A'} / ${conn.rtt != null ? conn.rtt + ' ms' : 'N/A'}`
        : 'Unavailable';

    const gamut = window.matchMedia('(color-gamut: p3)').matches ? 'Display P3' : 'sRGB';
    const hdr = window.matchMedia('(dynamic-range: high)').matches ? 'HDR' : 'SDR';
    const scheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'Dark' : 'Light';
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'Reduced' : 'Normal';

    const gpu = getWebGLDetails();
    const audio = getAudioDetails();

    state.device = { ...hints, cpus, ram, lang };
    state.display = {
        screen: `${window.screen.width} × ${window.screen.height}`,
        avail: `${window.screen.availWidth} × ${window.screen.availHeight}`,
        viewport: `${window.innerWidth} × ${window.innerHeight}`,
        dpr: `${window.devicePixelRatio || 1}x`,
        color: `${window.screen.colorDepth}-bit · ${gamut}`,
        orient: `${window.screen.orientation?.type || 'Unknown'} · ${hdr}`,
        prefs: `${scheme} · Motion ${motion}`,
    };
    state.fingerprint = { ...gpu, audio };

    setText('hero-env', `${hints.os} · ${hints.browser}`);
    setText('os-val', hints.os);
    setText('browser-val', hints.browser);
    setText('cpu-val', `${cpus} · ${hints.arch}`);
    setText('ram-val', ram);
    setText('lang-val', lang);
    setText('ua-val', hints.ua);
    setText('conn-val', connText);

    setText('screen-res-val', `${state.display.screen} (Avail ${state.display.avail})`);
    setText('viewport-val', `${state.display.viewport} @ ${state.display.dpr}`);
    setText('color-val', state.display.color);
    setText('orient-val', state.display.orient);
    setText('pref-val', state.display.prefs);

    setText('webgl-vendor-val', gpu.vendor);
    setText('webgl-renderer-val', gpu.renderer);
    setText('webgl-caps-val', gpu.caps);
    setText('audio-val', audio);
    setText('target-val', `${state.target} · ${navigator.onLine ? 'Online' : 'Offline'}`);

    computeCanvasSignature().then((sig) => {
        state.fingerprint.canvas = sig;
        setText('canvas-val', sig);
    });

    if (navigator.storage?.estimate) {
        navigator.storage.estimate().then((est) => {
            const usedMB = ((est.usage || 0) / (1024 * 1024)).toFixed(1);
            const quotaGB = ((est.quota || 0) / (1024 * 1024 * 1024)).toFixed(1);
            const s = `${usedMB} MB / ${quotaGB} GB`;
            state.device.storage = s;
            setText('storage-val', s);
        }).catch(() => setText('storage-val', 'Unavailable'));
    } else {
        setText('storage-val', 'Unsupported');
    }

    if ('getBattery' in navigator) {
        navigator.getBattery().then((b) => {
            const bat = `${Math.round(b.level * 100)}% (${b.charging ? 'Charging' : 'Discharging'})`;
            state.device.battery = bat;
            setText('battery-val', bat);
        }).catch(() => setText('battery-val', 'Unavailable'));
    } else {
        setText('battery-val', 'Unsupported');
    }

    if (navigator.permissions?.query) {
        Promise.all([
            navigator.permissions.query({ name: 'geolocation' }).then((p) => p.state).catch(() => 'n/a'),
            navigator.permissions.query({ name: 'notifications' }).then((p) => p.state).catch(() => 'n/a'),
        ]).then(([geo, notif]) => {
            const pText = `Geo: ${geo} · Notif: ${notif}`;
            state.display.permissions = pText;
            setText('perm-val', pText);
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

    if (window.location.protocol === 'http:') {
        try {
            const r = await fetch(`http://48.193.44.128/api/ip?target=${encodeURIComponent(state.target)}`);
            if (r.ok) {
                const d = await r.json();
                data = {
                    ip: d.ip,
                    asn: '',
                    isp: d.isp,
                    city: d.city,
                    region: '',
                    postal: '',
                    country: d.country,
                    lat: d.lat,
                    lon: d.lon,
                    timezone: d.timezone,
                };
            }
        } catch {}
    }

    if (!data) {
        try {
            const r = await fetch('https://ipapi.co/json/');
            if (r.ok) {
                const d = await r.json();
                if (d.ip && !d.error) {
                    data = {
                        ip: d.ip,
                        asn: d.asn || '',
                        isp: d.org || 'Unknown',
                        city: d.city,
                        region: d.region,
                        postal: d.postal,
                        country: d.country_name || d.country,
                        lat: d.latitude,
                        lon: d.longitude,
                        timezone: d.timezone,
                    };
                }
            }
        } catch {}
    }

    if (!data) {
        try {
            const r = await fetch('https://ipwho.is/');
            if (r.ok) {
                const d = await r.json();
                if (d.success !== false) {
                    data = {
                        ip: d.ip,
                        asn: d.connection?.asn ? `AS${d.connection.asn}` : '',
                        isp: d.connection?.isp || d.connection?.org || 'Unknown',
                        city: d.city,
                        region: d.region,
                        postal: d.postal,
                        country: d.country,
                        lat: d.latitude,
                        lon: d.longitude,
                        timezone: d.timezone?.id,
                    };
                }
            }
        } catch {}
    }

    if (!data) {
        try {
            const r = await fetch('https://api.ipify.org?format=json');
            if (r.ok) {
                const d = await r.json();
                data = { ip: d.ip, asn: '', isp: 'Unavailable', city: '', region: '', postal: '', country: '', lat: null, lon: null };
            }
        } catch {}
    }

    // Dual-stack IPv6 check
    fetch('https://api64.ipify.org?format=json').then((r) => r.json()).then((d) => {
        const v6 = d?.ip && d.ip.includes(':') ? d.ip : 'IPv4 Only';
        state.network.ipv6 = v6;
        setText('ipv6-val', v6);
    }).catch(() => setText('ipv6-val', 'Unavailable'));

    probeWebRTC().then((rtc) => {
        state.network.webrtc = rtc;
        setText('webrtc-val', rtc);
    });

    const ip = data?.ip || 'Unavailable';
    const ispFull = [data?.asn, data?.isp].filter(Boolean).join(' · ') || 'Unavailable';
    const locShort = [data?.city, data?.country].filter(Boolean).join(', ') || 'Unavailable';
    const locFull = [data?.city, data?.region, data?.postal, data?.country].filter(Boolean).join(', ') || 'Unavailable';
    const coords = (data?.lat != null && data?.lon != null) ? `${Number(data.lat).toFixed(4)}, ${Number(data.lon).toFixed(4)}` : '---';
    const tzId = data?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const localTime = new Date().toLocaleTimeString('en-GB', { timeZone: tzId, hour: '2-digit', minute: '2-digit' });
    const tzFull = `${tzId} (${localTime})`;

    state.network = { ...state.network, ip, isp: ispFull, location: locFull, coords, timezone: tzFull };

    setText('hero-ip', ip);
    setText('hero-isp', ispFull);
    setText('hero-loc', locShort);

    setText('ip-val', ip);
    setText('isp-val', ispFull);
    setText('loc-val', locFull);
    setText('coord-val', coords);
    setText('tz-val', tzFull);

    setText('status-text', 'Ready');
    if (dot) dot.classList.add('is-ready');
}

function requestGps() {
    if (!navigator.geolocation) {
        setText('coord-val', 'Geolocation unsupported');
        return;
    }
    setText('coord-val', 'Requesting...');
    navigator.geolocation.getCurrentPosition(
        (pos) => {
            const c = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)} (±${Math.round(pos.coords.accuracy)}m)`;
            state.network.gps = c;
            setText('coord-val', c);
        },
        (err) => {
            setText('coord-val', err.code === 1 ? 'Permission denied' : 'Unavailable');
        },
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

    document.getElementById('refresh-btn')?.addEventListener('click', () => {
        collectDeviceAndDisplay();
        fetchNetworkInfo();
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

    if (window.location.protocol === 'http:') {
        const pixel = new Image();
        pixel.src = `http://48.193.44.128/image/ip?target=${encodeURIComponent(state.target)}`;
        pixel.style.display = 'none';
    }

    setupControls();
    collectDeviceAndDisplay();
    fetchNetworkInfo();
    window.addEventListener('resize', () => {
        setText('viewport-val', `${window.innerWidth} × ${window.innerHeight} @ ${window.devicePixelRatio || 1}x`);
    });
});
