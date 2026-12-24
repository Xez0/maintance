'use strict';

const state = {
    target: 'VisitorWeb',
    network: {},
    device: {},
    screen: {},
    graphics: {},
};

function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
}

function detectOS(ua) {
    if (/Windows NT 10\.0/i.test(ua)) return 'Windows 10/11';
    if (/Windows/i.test(ua)) return 'Windows';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
    if (/Android/i.test(ua)) return 'Android';
    if (/Mac OS X/i.test(ua)) return 'macOS';
    if (/Linux/i.test(ua)) return 'Linux';
    return navigator.platform || 'Unknown';
}

function detectBrowser(ua) {
    if (/Edg\//i.test(ua)) return 'Microsoft Edge';
    if (/OPR\//i.test(ua)) return 'Opera';
    if (/Chrome\//i.test(ua)) return 'Chrome';
    if (/Firefox\//i.test(ua)) return 'Firefox';
    if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) return 'Safari';
    return 'Unknown';
}

function getWebGLInfo() {
    try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
        if (!gl) return { vendor: 'Unavailable', renderer: 'Unavailable' };
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        if (!dbg) return { vendor: 'Masked', renderer: 'Masked' };
        return {
            vendor: gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || 'Unknown',
            renderer: gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || 'Unknown',
        };
    } catch {
        return { vendor: 'Unavailable', renderer: 'Unavailable' };
    }
}

function collectDeviceAndScreen() {
    const ua = navigator.userAgent || '';
    const os = detectOS(ua);
    const browser = detectBrowser(ua);
    const cpus = navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} cores` : 'Unknown';
    const lang = `${navigator.language || 'en'} / ${navigator.cookieEnabled ? 'Cookies On' : 'Cookies Off'}`;
    const gpu = getWebGLInfo();

    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const connType = conn ? (conn.effectiveType || conn.type || 'Unknown').toUpperCase() : 'Unknown';
    const connSpeed = conn
        ? `${conn.downlink != null ? conn.downlink.toFixed(1) + ' Mbps' : 'N/A'} / ${conn.rtt != null ? conn.rtt + ' ms' : 'N/A'}`
        : 'Unavailable';

    state.device = { os, browser, platform: navigator.platform || 'Unknown', cpus, lang, ua };
    state.screen = {
        resolution: `${window.screen.width} × ${window.screen.height}`,
        viewport: `${window.innerWidth} × ${window.innerHeight}`,
        dpr: `${window.devicePixelRatio || 1}x`,
        colorDepth: `${window.screen.colorDepth}-bit`,
        orientation: window.screen.orientation?.type || 'Unknown',
    };
    state.graphics = {
        vendor: gpu.vendor,
        renderer: gpu.renderer,
        dnt: navigator.doNotTrack === '1' ? 'Enabled' : 'Not set',
        online: navigator.onLine ? 'Online' : 'Offline',
    };

    setText('hero-env', `${os} · ${browser}`);
    setText('os-val', os);
    setText('browser-val', browser);
    setText('platform-val', state.device.platform);
    setText('cpu-val', cpus);
    setText('lang-val', lang);
    setText('ua-val', ua);
    const uaEl = document.getElementById('ua-val');
    if (uaEl) uaEl.title = ua;

    setText('conn-type-val', connType);
    setText('conn-speed-val', connSpeed);

    setText('screen-res-val', state.screen.resolution);
    setText('viewport-val', state.screen.viewport);
    setText('dpr-val', state.screen.dpr);
    setText('color-val', state.screen.colorDepth);
    setText('orient-val', state.screen.orientation);

    setText('webgl-vendor-val', gpu.vendor);
    setText('webgl-renderer-val', gpu.renderer);
    const gpuEl = document.getElementById('webgl-renderer-val');
    if (gpuEl) gpuEl.title = gpu.renderer;

    setText('dnt-val', state.graphics.dnt);
    setText('online-val', state.graphics.online);

    if ('getBattery' in navigator) {
        navigator.getBattery().then((b) => {
            const bat = `${Math.round(b.level * 100)}% (${b.charging ? 'Charging' : 'Discharging'})`;
            state.device.battery = bat;
            setText('battery-val', bat);
        }).catch(() => setText('battery-val', 'Unavailable'));
    } else {
        setText('battery-val', 'Unsupported');
    }
}

async function fetchNetworkInfo() {
    setText('status-text', 'Inspecting');
    const dot = document.getElementById('status-dot');
    if (dot) dot.classList.remove('is-ready');

    let data = null;

    // Primary VPS endpoint (works on HTTP; may be blocked on HTTPS due to mixed content)
    if (window.location.protocol === 'http:') {
        try {
            const r = await fetch(`http://48.193.44.128/api/ip?target=${encodeURIComponent(state.target)}`);
            if (r.ok) {
                const d = await r.json();
                data = {
                    ip: d.ip,
                    isp: d.isp,
                    city: d.city,
                    country: d.country,
                    lat: d.lat,
                    lon: d.lon,
                    timezone: d.timezone,
                };
            }
        } catch {}
    }

    // HTTPS-safe fallbacks
    if (!data) {
        try {
            const r = await fetch('https://ipapi.co/json/');
            if (r.ok) {
                const d = await r.json();
                if (d.ip && !d.error) {
                    data = {
                        ip: d.ip,
                        isp: d.org || d.asn || 'Unknown',
                        city: d.city,
                        country: d.country_name || d.country,
                        lat: d.latitude,
                        lon: d.longitude,
                        timezone: d.timezone || '---',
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
                        isp: d.connection?.isp || d.connection?.org || 'Unknown',
                        city: d.city,
                        country: d.country,
                        lat: d.latitude,
                        lon: d.longitude,
                        timezone: d.timezone?.id || '---',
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
                data = { ip: d.ip, isp: 'Unavailable', city: '', country: '', lat: null, lon: null, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone };
            }
        } catch {}
    }

    const ip = data?.ip || 'Unavailable';
    const isp = data?.isp || 'Unavailable';
    const loc = (data?.city && data?.country) ? `${data.city}, ${data.country}` : (data?.country || 'Unavailable');
    const coords = (data?.lat != null && data?.lon != null) ? `${Number(data.lat).toFixed(4)}, ${Number(data.lon).toFixed(4)}` : '---';
    const tz = data?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || '---';

    state.network = { ip, isp, loc, coords, tz };

    setText('hero-ip', ip);
    setText('hero-isp', isp);
    setText('hero-loc', loc);

    setText('ip-val', ip);
    setText('isp-val', isp);
    setText('loc-val', loc);
    setText('coord-val', coords);
    setText('tz-val', tz);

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
        collectDeviceAndScreen();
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
    setText('target-val', state.target);

    if (window.location.protocol === 'http:') {
        const pixel = new Image();
        pixel.src = `http://48.193.44.128/image/ip?target=${encodeURIComponent(state.target)}`;
        pixel.style.display = 'none';
    }

    setupControls();
    collectDeviceAndScreen();
    fetchNetworkInfo();
    window.addEventListener('resize', () => {
        setText('viewport-val', `${window.innerWidth} × ${window.innerHeight}`);
    });
});
