// ==UserScript==
// @name         ∞Iframes DLC — Video Skip Buttons Loader
// @namespace    https://misterbartra.github.io
// @version      1.3.0
// @description  Carga e instancia el sistema DLC (skip-buttons, auto-skip, loop, modifiers, chapters) en cualquier página con videos embebidos fuera del dominio local. Conecta señales para saltar OP/ED, aplicar loop, velocidad, mute y capítulos. Soporte multi-proveedor y matrices 2D anidables.
// @author       MisterBartra
// @match        *://*/*
// @exclude      *://*.adtrafficquality.google/*
// @exclude      *://adtrafficquality.google/*
// @exclude      *://*.ns1p.net/*
// @exclude      *://cs.ns1p.net/*
// @exclude      *://*.doubleclick.net/*
// @exclude      *://*.googleads.g.doubleclick.net/*
// @exclude      *://*.googleadservices.com/*
// @exclude      *://*.googlesyndication.com/*
// @exclude      *://tpc.googlesyndication.com/*
// @exclude      *://pagead2.googlesyndication.com/*
// @exclude      *://*.hubspot.com/*
// @exclude      *://*.licdn.com/*
// @exclude      *://google.com/*
// @exclude      *://www.google.com/*
// @exclude      *://*.google.com/recaptcha/*
// @exclude      *://*.google.com/pagead/*
// @exclude      *://*.google.com/ads/*
// @exclude      *://*.adnxs.com/*
// @exclude      *://*.criteo.com/*
// @exclude      *://*.amazon-adsystem.com/*
// @exclude      *://*.scorecardresearch.com/*
// @exclude      *://*.taboola.com/*
// @exclude      *://*.outbrain.com/*
// @exclude      *://*.popads.net/*
// @exclude      *://*.popcash.net/*
// @exclude      *://*.adroll.com/*
// @exclude      *://*.propellerads.com/*
// @exclude      *://*.adsterra.com/*
// @exclude      *://*.mgid.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @grant        GM_setValue
// @grant        GM_getValue
// @connect      raw.githubusercontent.com
// @connect      *
// @run-at       document-idle
// @icon         https://www.google.com/s2/favicons?domain=youtube.com
// @license      MIT
// ==/UserScript==

(function () {
    'use strict';

    // =========================================================================
    // EXCLUSIONES Y PROTECCIÓN DE SUBMARCOS (AD & TELEMETRY TRACKERS)
    // =========================================================================

    const AD_PATTERNS = [
        'adtrafficquality.google', 'cs.ns1p.net', 'ns1p.net',
        'doubleclick.net', 'googleads', 'googlesyndication.com',
        'googleadservices.com', 'googletagservices.com', 'adservice.google.',
        'hubspot.com', 'licdn.com', 'google.com/recaptcha', 'google.com/pagead',
        'google.com/ads', 'ad.mail.ru', 'admanhtml', 'rbadman', 'adnxs.com',
        'taboola.com', 'outbrain.com', 'criteo.com', 'amazon-adsystem.com',
        'scorecardresearch.com', 'adsystem.', 'adserver.', 'popads', 'popcash',
        'propellerads', 'adsrvr', 'adsterra', 'mgid.com', 'adroll.com'
    ];

    function isAdUrl(url) {
        if (!url || typeof url !== 'string') return false;
        const lower = url.toLowerCase();
        if (AD_PATTERNS.some(p => lower.includes(p))) return true;
        if (window !== window.top && (lower.startsWith('https://google.com') || lower.startsWith('https://www.google.com') || lower.includes('google.com/recaptcha') || lower.includes('google.com/pagead') || lower.includes('google.com/ads'))) {
            return true;
        }
        return false;
    }

    // Abortar de inmediato si se inyecta en un submarco de anuncios o telemetría
    if (window !== window.top && isAdUrl(window.location.href)) {
        return;
    }

    // =========================================================================
    // CONFIGURACIÓN
    // =========================================================================

    const RAW_BASE = 'https://raw.githubusercontent.com/MisterBartra/misterbartra.github.io/main/HTML-CoreProyects/%E2%88%9EIframes/src/dlc';
    const DLC_SCRIPTS = [
        { file: 'core-engine.js', globalKey: 'dlcCoreEngine' },
        { file: 'skip-buttons.js', globalKey: 'skipButtonsDLC' },
        { file: 'auto-skip.js', globalKey: 'autoSkipDLC' },
        { file: 'auto-advance.js', globalKey: 'autoAdvanceDLC' },
        { file: 'video-loop.js', globalKey: 'videoLoopDLC' },
        { file: 'video-modifiers.js', globalKey: 'videoModifiersDLC' },
        { file: 'video-chapters.js', globalKey: 'videoChaptersDLC' }
    ];

    // =========================================================================
    // UTILIDADES
    // =========================================================================

    function loadScript(url) {
        return new Promise((resolve, reject) => {
            if (typeof GM_xmlhttpRequest !== 'undefined') {
                GM_xmlhttpRequest({
                    method: 'GET',
                    url: url,
                    onload: (resp) => {
                        if (resp.status >= 200 && resp.status < 300) {
                            injectScript(resp.responseText);
                            resolve();
                        } else {
                            reject(new Error(`HTTP ${resp.status} cargando ${url}`));
                        }
                    },
                    onerror: (err) => reject(err)
                });
            } else {
                fetch(url)
                    .then(r => r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`)))
                    .then(code => { injectScript(code); resolve(); })
                    .catch(reject);
            }
        });
    }

    function injectScript(code) {
        const script = document.createElement('script');
        script.textContent = code;
        (document.head || document.documentElement).appendChild(script);
        script.remove();
    }

    function waitForGlobal(name, timeout = 10000) {
        return new Promise((resolve, reject) => {
            const start = Date.now();
            const check = setInterval(() => {
                if (window[name] !== undefined) {
                    clearInterval(check);
                    resolve(window[name]);
                } else if (Date.now() - start > timeout) {
                    clearInterval(check);
                    reject(new Error(`Timeout esperando ${name}`));
                }
            }, 100);
        });
    }

    // =========================================================================
    // DETECCIÓN DE VIDEOS — Soporte multi-proveedor y matrices 2D anidables
    // =========================================================================

    function detectVideos() {
        const videos = [];

        // 0. Leer urlRowsIframe para entender el contexto de la matriz 2D anidable
        const matrixData = window.urlRowsIframe || null;
        if (matrixData && Array.isArray(matrixData)) {
            matrixData.flat(Infinity).forEach(url => {
                if (typeof url === 'string' && isVideoEmbed(url)) {
                    const iframe = document.querySelector(`iframe[src*="${getUrlKey(url)}"]`);
                    if (iframe && !iframe.dataset.dlcDetected) {
                        videos.push({ element: iframe, type: 'iframe', src: iframe.src, matrixUrl: url });
                    }
                }
            });
        }

        // 1. Videos HTML5 nativos (<video>) — incluyendo los que tienen data-video-params
        document.querySelectorAll('video').forEach(v => {
            if (!v.dataset.dlcDetected) {
                videos.push({ element: v, type: 'video', src: v.currentSrc || v.src || '' });
            }
        });

        // 2. Iframes de cualquier proveedor de video soportado (filtrando anuncios y telemetría)
        document.querySelectorAll('iframe').forEach(iframe => {
            const src = iframe.src || '';
            if (isAdUrl(src)) return;
            if (!iframe.dataset.dlcDetected && isVideoEmbed(src)) {
                videos.push({ element: iframe, type: 'iframe', src });
            }
        });

        return videos;
    }

    function isYouTubeEmbed(src) {
        return src.includes('youtube.com/embed/') ||
            src.includes('yout-ube.com/embed/') ||
            src.includes('youtube-nocookie.com/embed/') ||
            src.includes('youtube.com/watch') ||
            src.includes('yout-ube.com/watch') ||
            src.includes('youtu.be/');
    }

    function isVideoEmbed(src) {
        if (!src || typeof src !== 'string' || isAdUrl(src)) return false;
        return isYouTubeEmbed(src) ||
            src.includes('ok.ru/videoembed/') ||
            src.includes('vk.com/video_ext.php') ||
            src.includes('player.vimeo.com/video/') ||
            src.includes('dailymotion.com/embed/') ||
            src.includes('twitch.tv/videos/') ||
            src.includes('player.twitch.tv') ||
            src.includes('streamable.com/o/') ||
            src.includes('streamtape.com/e/') ||
            src.includes('mp4upload.com/embed/') ||
            src.includes('video.sibnet') ||
            src.includes('sendvid.com/embed/') ||
            src.includes('zilla-networks.com/play/') ||
            src.includes('streamwish.') ||
            src.includes('wishembed.') ||
            src.includes('voe.sx/e/') ||
            src.includes('fastream.to/') ||
            src.includes('pixeldrain.com/u/') ||
            src.includes('mega.nz/embed') ||
            src.includes('byselapuix.com') ||
            src.includes('animeav1.uns.bio') ||
            src.includes('filemoon.') ||
            src.includes('dood.') ||
            src.includes('doodstream.') ||
            src.includes('ds2play.') ||
            src.includes('vidmoly.') ||
            src.includes('yourupload.com/embed/') ||
            src.includes('mixdrop.') ||
            src.includes('waaw.to') ||
            src.includes('netu.tv');
    }

    function getUrlKey(url) {
        const vMatch = url.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
        if (vMatch) return vMatch[1];
        const match = url.match(/\/(?:videoembed|embed|video|shorts|play|e|v|w|u)\/([a-zA-Z0-9_-]+)/);
        if (match) return match[1];
        const clean = url.split('#')[0].split('?')[0];
        const parts = clean.split('/');
        return parts[parts.length - 1] || clean.slice(-12);
    }

    function getProviderName(src) {
        if (!src) return 'Embed';
        if (isYouTubeEmbed(src)) return 'YouTube';
        if (src.includes('ok.ru/videoembed/')) return 'OK.ru';
        if (src.includes('vk.com/video_ext.php')) return 'VK';
        if (src.includes('player.vimeo.com/video/')) return 'Vimeo';
        if (src.includes('dailymotion.com/embed/')) return 'Dailymotion';
        if (src.includes('twitch.tv')) return 'Twitch';
        if (src.includes('streamable.com/o/')) return 'Streamable';
        if (src.includes('streamtape.com/e/')) return 'Streamtape';
        if (src.includes('mp4upload.com/embed/')) return 'MP4Upload';
        if (src.includes('video.sibnet')) return 'Sibnet';
        if (src.includes('sendvid.com/embed/')) return 'SendVid';
        if (src.includes('zilla-networks.com')) return 'Zilla Networks';
        if (src.includes('streamwish') || src.includes('wishembed')) return 'Streamwish';
        if (src.includes('voe.sx')) return 'Voe';
        if (src.includes('fastream.to')) return 'Fastream';
        if (src.includes('pixeldrain.com')) return 'Pixeldrain';
        if (src.includes('mega.nz')) return 'Mega';
        if (src.includes('byselapuix.com')) return 'Byselapuix';
        if (src.includes('animeav1.uns.bio')) return 'AnimeAV1';
        if (src.includes('filemoon')) return 'Filemoon';
        if (src.includes('dood') || src.includes('ds2play')) return 'Doodstream';
        if (src.includes('vidmoly')) return 'Vidmoly';
        if (src.includes('yourupload.com')) return 'YourUpload';
        if (src.includes('mixdrop')) return 'Mixdrop';
        if (src.includes('waaw.to') || src.includes('netu.tv') || src.includes('hqq.tv')) return 'Netu/Waaw';
        return 'Embed';
    }

    function extractParams(src, element) {
        let params = '';

        if (element && element.tagName === 'VIDEO' && element.hasAttribute('data-video-params')) {
            params = element.getAttribute('data-video-params') || '';
            if (params) return params;
        }

        const hashIdx = src.indexOf('#');
        if (hashIdx !== -1) {
            const hash = src.substring(hashIdx + 1);
            if (/op=|ed=|loop=|speed=|mute=|ch=/.test(hash)) {
                params = hash;
            }
        }

        if (!params) {
            try {
                const url = new URL(src);
                for (const key of ['op', 'ed', 'loop', 'speed', 'mute', 'ch', 'd']) {
                    const val = url.searchParams.get(key);
                    if (val) {
                        params += (params ? '&' : '') + `${key}=${val}`;
                    }
                }
            } catch (e) { }
        }

        return params;
    }

    // =========================================================================
    // REGISTRO DE VIDEOS EN EL CORE ENGINE
    // =========================================================================

    function registerVideo(item) {
        const { element, src, type } = item;

        element.dataset.dlcDetected = 'true';

        const params = extractParams(src, element);

        let urlWithHash = src;
        if (params) {
            if (type === 'iframe' && isYouTubeEmbed(src)) {
                if (!src.includes('enablejsapi=1')) {
                    const sep = src.includes('?') ? '&' : '?';
                    element.src = src.split('#')[0] + sep + 'enablejsapi=1' + (params ? '#' + params : '');
                    urlWithHash = element.src;
                } else {
                    urlWithHash = src.split('#')[0] + '#' + params;
                }
            }
        }

        const cell = element.closest ? element.closest('.iframe-cell') : null;
        const coordX = cell && cell.dataset.x !== undefined ? parseInt(cell.dataset.x, 10) : 0;
        const coordY = cell && cell.dataset.y !== undefined ? parseInt(cell.dataset.y, 10) : 0;

        document.dispatchEvent(new CustomEvent('matrixItemRendered', {
            detail: {
                element: element,
                url: urlWithHash,
                wrapper: element.parentElement,
                x: isNaN(coordX) ? 0 : coordX,
                y: isNaN(coordY) ? 0 : coordY,
                isNested: false
            }
        }));

        console.log(`[VM-DLC] Video registrado: ${type} (params: ${params || 'ninguno'})`);
    }

    // =========================================================================
    // BRIDGE PARA YOUTUBE CROSS-ORIGIN
    // =========================================================================

    function setupYouTubeBridge() {
        window.addEventListener('message', (event) => {
            if (!event.data || typeof event.data !== 'string') return;

            try {
                const data = JSON.parse(event.data);
                if (data.event === 'infoDelivery' && data.info && data.info.currentTime !== undefined) {
                    const iframes = document.querySelectorAll('iframe[src*="youtube.com/embed/"], iframe[src*="yout-ube.com/embed/"], iframe[src*="youtube-nocookie.com/embed/"], iframe[src*="yout-ube.com/watch"], iframe[src*="youtube.com/watch"]');
                    iframes.forEach(iframe => {
                        if (iframe.contentWindow === event.source) {
                            iframe.dataset.ytCurrentTime = data.info.currentTime;

                            if (window.dlcCoreEngine && iframe.dataset.dlcVideoId) {
                                const videoData = window.dlcCoreEngine.videos.get(iframe.dataset.dlcVideoId);
                                if (videoData) {
                                    document.dispatchEvent(new CustomEvent('dlc:timeUpdate', {
                                        detail: {
                                            videoId: iframe.dataset.dlcVideoId,
                                            element: iframe,
                                            config: videoData.config,
                                            currentTime: data.info.currentTime
                                        }
                                    }));
                                }
                            }
                        }
                    });
                }
            } catch (e) { }
        });

        setInterval(() => {
            document.querySelectorAll('iframe[src*="youtube.com/embed/"], iframe[src*="yout-ube.com/embed/"], iframe[src*="youtube-nocookie.com/embed/"], iframe[src*="yout-ube.com/watch"], iframe[src*="youtube.com/watch"]').forEach(iframe => {
                if (iframe.dataset.dlcDetected && iframe.contentWindow) {
                    try {
                        iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening' }), '*');
                        iframe.contentWindow.postMessage(JSON.stringify({
                            event: 'command', func: 'getCurrentTime', args: []
                        }), '*');
                    } catch (e) { }
                }
            });
        }, 1000);
    }

    // =========================================================================
    // BLOQUEADOR DE ADS Y TELEMETRÍA (INTERCEPTOR DOM, FETCH Y XHR)
    // =========================================================================

    function blockAdElement(node) {
        if (node.nodeType !== 1) return;
        if (node.tagName !== 'SCRIPT' && node.tagName !== 'IFRAME') return;
        const src = node.src || node.getAttribute('src') || '';
        if (src && isAdUrl(src)) {
            console.warn('[VM-AdBlock] Bloqueado:', src);
            node.remove();
        }
    }

    document.querySelectorAll('script[src], iframe[src]').forEach(blockAdElement);
    new MutationObserver((mutations) => {
        mutations.forEach(m => m.addedNodes.forEach(blockAdElement));
    }).observe(document.documentElement, { childList: true, subtree: true });

    const origFetch = window.fetch;
    window.fetch = function (url, opts) {
        const urlStr = typeof url === 'string' ? url : (url && url.url) || '';
        if (isAdUrl(urlStr)) {
            console.warn('[VM-AdBlock] Fetch bloqueado:', urlStr);
            return Promise.resolve(new Response('', { status: 204 }));
        }
        return origFetch.apply(this, arguments);
    };

    const origXHROpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url, ...args) {
        if (isAdUrl(url)) {
            console.warn('[VM-AdBlock] XHR bloqueado:', url);
            this.abort();
            return;
        }
        return origXHROpen.apply(this, [method, url, ...args]);
    };

    // =========================================================================
    // UI FLOTANTE
    // =========================================================================

    function injectUI() {
        if (window !== window.top) return; // Solo inyectar panel flotante en la ventana principal
        GM_addStyle(`
            #vm-dlc-panel {
                position: fixed; bottom: 20px; right: 20px; width: 300px;
                background: rgba(15, 15, 19, 0.95); backdrop-filter: blur(12px);
                color: #fff; border-radius: 12px; border: 1px solid rgba(255,255,255,0.15);
                box-shadow: 0 8px 32px rgba(0,0,0,0.4); z-index: 999999;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                font-size: 13px; overflow: hidden;
                transition: transform 0.3s ease, opacity 0.3s ease;
                transform: translateY(0); opacity: 1;
            }
            #vm-dlc-panel.collapsed { transform: translateY(calc(100% - 40px)); }
            #vm-dlc-panel .vm-header {
                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                padding: 8px 12px; font-weight: 600; cursor: grab;
                display: flex; justify-content: space-between; align-items: center;
                font-size: 14px; user-select: none;
            }
            #vm-dlc-panel .vm-header:active { cursor: grabbing; }
            #vm-dlc-panel.dragging { transition: none !important; }
            #vm-dlc-panel .vm-body { padding: 12px; max-height: 400px; overflow-y: auto; }
            #vm-dlc-panel .vm-field { margin-bottom: 8px; }
            #vm-dlc-panel label { display: block; font-size: 11px; opacity: 0.7; margin-bottom: 3px; }
            #vm-dlc-panel input, #vm-dlc-panel select {
                width: 100%; padding: 6px 8px; background: rgba(255,255,255,0.1);
                border: 1px solid rgba(255,255,255,0.2); border-radius: 6px;
                color: #fff; font-size: 12px; box-sizing: border-box;
            }
            #vm-dlc-panel button {
                padding: 8px 12px; background: rgba(102, 126, 234, 0.8); border: none;
                border-radius: 6px; color: #fff; cursor: pointer; font-size: 12px;
                font-weight: 600; width: 100%; transition: background 0.2s ease;
            }
            #vm-dlc-panel button:hover { background: rgba(102, 126, 234, 1); }
            #vm-dlc-panel button.vm-danger { background: rgba(244, 67, 54, 0.8); }
            #vm-dlc-panel button.vm-danger:hover { background: rgba(244, 67, 54, 1); }
            #vm-dlc-panel .vm-status { font-size: 11px; opacity: 0.6; margin-top: 6px; text-align: center; }
            #vm-dlc-panel .vm-sep { height: 1px; background: rgba(255,255,255,0.1); margin: 8px 0; }
            #vm-dlc-panel .vm-target-select { margin-bottom: 8px; }
            #vm-dlc-panel .vm-check-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
            #vm-dlc-panel .vm-check-row label { margin-bottom: 0; font-size: 11px; cursor: pointer; opacity: 0.9; }
            #vm-dlc-panel .vm-check-row input[type="checkbox"] { width: auto; cursor: pointer; }
            #vm-dlc-panel .vm-coord-row { display: flex; gap: 6px; align-items: center; margin-bottom: 8px; }
            #vm-dlc-panel .vm-coord-col { flex: 1; }
            #vm-dlc-panel .vm-btn-secondary { background: rgba(255,255,255,0.15) !important; color: #fff !important; }
            #vm-dlc-panel .vm-btn-secondary:hover { background: rgba(255,255,255,0.25) !important; }
        `);

        const panel = document.createElement('div');
        panel.id = 'vm-dlc-panel';
        panel.innerHTML = `
            <div class="vm-header" id="vm-toggle">
                <span>🎬 DLC Loader</span>
                <span id="vm-arrow">▼</span>
            </div>
            <div class="vm-body">
                <div class="vm-field vm-target-select">
                    <label>Video objetivo:</label>
                    <select id="vm-video-select"></select>
                </div>
                <div class="vm-sep"></div>
                <div class="vm-field">
                    <label>OP (Opening): ej. [01:30] o 01:30 o [01:30-03:00]</label>
                    <input type="text" id="vm-op" placeholder="[01:30]">
                </div>
                <div class="vm-field">
                    <label>ED (Ending): ej. [22:00-23:30]</label>
                    <input type="text" id="vm-ed" placeholder="[22:00-23:30]">
                </div>
                <div class="vm-field">
                    <label>Duración (segundos):</label>
                    <input type="number" id="vm-duration" value="90" min="10" max="600">
                </div>
                <div class="vm-field">
                    <label>Loop: ej. [05:00-06:00]</label>
                    <input type="text" id="vm-loop" placeholder="[05:00-06:00]">
                </div>
                <div class="vm-field">
                    <label>Velocidad: ej. 1.5@[01:00]</label>
                    <input type="text" id="vm-speed" placeholder="1.5@[01:00]">
                </div>
                <div class="vm-field">
                    <label>Mute: ej. [10:00]</label>
                    <input type="text" id="vm-mute" placeholder="[10:00]">
                </div>
                <div class="vm-sep"></div>
                <div class="vm-check-row">
                    <label for="vm-auto-op">⚡ Auto-Skip OP</label>
                    <input type="checkbox" id="vm-auto-op">
                </div>
                <div class="vm-check-row">
                    <label for="vm-auto-ed">⚡ Auto-Skip ED</label>
                    <input type="checkbox" id="vm-auto-ed">
                </div>
                <div class="vm-check-row">
                    <label for="vm-auto-advance">⏭️ Auto-Avanzar Frame en ED</label>
                    <input type="checkbox" id="vm-auto-advance" checked>
                </div>
                <div class="vm-sep"></div>
                <div class="vm-coord-row">
                    <div class="vm-coord-col">
                        <label>Coord X:</label>
                        <input type="number" id="vm-coord-x" value="0" min="0">
                    </div>
                    <div class="vm-coord-col">
                        <label>Coord Y:</label>
                        <input type="number" id="vm-coord-y" value="0" min="0">
                    </div>
                    <button id="vm-goto-coord" class="vm-btn-secondary" style="margin-top:14px; height:28px; padding:0 6px;">Ir a [X,Y]</button>
                </div>
                <div style="display:flex; gap:6px; margin-bottom:6px;">
                    <button id="vm-next-frame" class="vm-btn-secondary" style="flex:1; padding:4px 2px;">➡️ Frame [X+1, Y]</button>
                    <button id="vm-next-row" class="vm-btn-secondary" style="flex:1; padding:4px 2px;">⬇️ Fila [X, Y+1]</button>
                </div>
                <div class="vm-row" style="margin-bottom:6px; align-items:center;">
                    <label style="font-size:11px; opacity:0.8; margin-right:6px;">Flujo Auto:</label>
                    <select id="vm-flow-dir" style="flex:1; padding:3px 4px; border-radius:4px; background:#222; color:#fff; border:1px solid #444; font-size:11px;">
                        <option value="auto">🤖 Auto (Matriz Inteligente)</option>
                        <option value="horizontal">➡️ Horizontal (X+1)</option>
                        <option value="vertical">⬇️ Vertical (Y+1)</option>
                    </select>
                </div>
                <button id="vm-apply">✨ Aplicar Configuración</button>
                <button id="vm-skip-op" style="margin-top: 6px;">⏭️ Saltar OP</button>
                <button id="vm-skip-ed" style="margin-top: 6px;">⏭️ Saltar ED</button>
                <button id="vm-clear" class="vm-danger" style="margin-top: 6px;">🗑️ Limpiar</button>
                <div class="vm-status" id="vm-status">Esperando videos...</div>
            </div>
        `;
        document.body.appendChild(panel);

        const header = document.getElementById('vm-toggle');
        let isDragging = false;
        let dragStart = { x: 0, y: 0 };
        let panelStart = { left: 0, top: 0 };
        let dragMoved = false;

        header.addEventListener('mousedown', (e) => {
            if (e.target.tagName === 'BUTTON') return;
            isDragging = true; dragMoved = false;
            panel.classList.add('dragging');
            const rect = panel.getBoundingClientRect();
            panel.style.left = rect.left + 'px';
            panel.style.top = rect.top + 'px';
            panel.style.right = 'auto'; panel.style.bottom = 'auto';
            dragStart.x = e.clientX; dragStart.y = e.clientY;
            panelStart.left = rect.left; panelStart.top = rect.top;
            e.preventDefault();
        });

        document.addEventListener('mousemove', (e) => {
            if (!isDragging) return;
            const dx = e.clientX - dragStart.x;
            const dy = e.clientY - dragStart.y;
            if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragMoved = true;
            let newLeft = panelStart.left + dx;
            let newTop = panelStart.top + dy;
            const videoBounds = getNearestVideoBounds();
            const panelRect = panel.getBoundingClientRect();
            if (videoBounds) {
                newLeft = Math.max(videoBounds.left, Math.min(newLeft, videoBounds.right - panelRect.width));
                newTop = Math.max(videoBounds.top, Math.min(newTop, videoBounds.bottom - panelRect.height));
            } else {
                newLeft = Math.max(0, Math.min(newLeft, window.innerWidth - panelRect.width));
                newTop = Math.max(0, Math.min(newTop, window.innerHeight - panelRect.height));
            }
            panel.style.left = newLeft + 'px';
            panel.style.top = newTop + 'px';
        });

        document.addEventListener('mouseup', () => {
            if (!isDragging) return;
            isDragging = false;
            panel.classList.remove('dragging');
            if (!dragMoved) {
                panel.classList.toggle('collapsed');
                document.getElementById('vm-arrow').textContent = panel.classList.contains('collapsed') ? '▲' : '▼';
            }
        });

        function getNearestVideoBounds() {
            const videos = document.querySelectorAll('video, iframe[src*="youtube"]');
            if (videos.length === 0) return null;
            let bestVideo = null; let bestArea = 0;
            videos.forEach(video => {
                const rect = video.getBoundingClientRect();
                const isVisible = rect.width > 0 && rect.height > 0 &&
                    rect.bottom > 0 && rect.top < window.innerHeight &&
                    rect.right > 0 && rect.left < window.innerWidth;
                if (isVisible) {
                    const area = rect.width * rect.height;
                    if (area > bestArea) { bestArea = area; bestVideo = rect; }
                }
            });
            if (bestVideo) {
                return { left: bestVideo.left, top: bestVideo.top, right: bestVideo.right, bottom: bestVideo.bottom };
            }
            return null;
        }

        document.getElementById('vm-apply').addEventListener('click', applyConfig);
        document.getElementById('vm-skip-op').addEventListener('click', () => skipTo('op'));
        document.getElementById('vm-skip-ed').addEventListener('click', () => skipTo('ed'));
        document.getElementById('vm-clear').addEventListener('click', clearConfig);

        document.getElementById('vm-goto-coord').addEventListener('click', () => {
            const tx = parseInt(document.getElementById('vm-coord-x').value) || 0;
            const ty = parseInt(document.getElementById('vm-coord-y').value) || 0;
            if (window.iframeMatrixViewer && typeof window.iframeMatrixViewer.goToPosition === 'function') {
                window.iframeMatrixViewer.goToPosition(tx, ty);
                updateStatus(`📍 Navegando a [${tx}, ${ty}]`);
            } else {
                updateStatus(`❌ MatrixViewer no disponible`);
            }
        });

        document.getElementById('vm-next-frame').addEventListener('click', () => {
            if (window.autoAdvanceDLC && typeof window.autoAdvanceDLC.triggerAdvance === 'function') {
                window.autoAdvanceDLC.triggerAdvance('Navegación manual desde panel');
                updateStatus(`⏭️ Avanzando al siguiente frame`);
            } else if (window.iframeMatrixViewer && typeof window.iframeMatrixViewer.navigate === 'function') {
                window.iframeMatrixViewer.navigate(1, 0);
                updateStatus(`⏭️ Avanzado a siguiente frame`);
            }
        });

        document.getElementById('vm-next-row').addEventListener('click', () => {
            if (window.iframeMatrixViewer && typeof window.iframeMatrixViewer.navigate === 'function') {
                window.iframeMatrixViewer.navigate(0, 1);
                updateStatus(`⬇️ Avanzando a siguiente fila`);
            } else {
                updateStatus(`❌ MatrixViewer no disponible`);
            }
        });

        const flowSelect = document.getElementById('vm-flow-dir');
        if (window.autoAdvanceDLC && window.autoAdvanceDLC.flowDirection) {
            flowSelect.value = window.autoAdvanceDLC.flowDirection;
        }
        flowSelect.addEventListener('change', (e) => {
            if (window.autoAdvanceDLC && typeof window.autoAdvanceDLC.setFlowDirection === 'function') {
                window.autoAdvanceDLC.setFlowDirection(e.target.value);
                updateStatus(`🧭 Flujo auto: ${e.target.value}`);
            }
        });

        document.getElementById('vm-auto-advance').addEventListener('change', (e) => {
            if (window.autoAdvanceDLC) {
                window.autoAdvanceDLC.setEnabled(e.target.checked);
            }
        });

        // Sincronizar coordenadas en vivo cuando la matriz navegue (manual o auto-advance)
        document.addEventListener('dlc:matrixNavigated', (e) => {
            if (e.detail && e.detail.to) {
                const cx = document.getElementById('vm-coord-x');
                const cy = document.getElementById('vm-coord-y');
                if (cx) cx.value = e.detail.to.x;
                if (cy) cy.value = e.detail.to.y;
                updateStatus('📍 Frame activo: [' + (e.detail.to.x + 1) + ', ' + (e.detail.to.y + 1) + ']');
            }
        });
    }

    function updateVideoSelector() {
        const select = document.getElementById('vm-video-select');
        if (!select) return;
        const videos = detectVideos();
        select.innerHTML = '';
        if (videos.length === 0) {
            select.innerHTML = '<option value="">No se detectaron videos</option>';
            updateStatus('Sin videos en la página');
            return;
        }
        videos.forEach((v, i) => {
            const provider = getProviderName(v.src);
            const label = v.type === 'iframe' ? `${provider} ${i + 1}` : `Video HTML5 ${i + 1}`;
            const opt = document.createElement('option');
            opt.value = i;
            opt.textContent = label;
            select.appendChild(opt);
        });
        updateStatus(`${videos.length} video(s) detectado(s)`);
        window.__vmVideos = videos;
    }

    function updateStatus(msg) {
        const el = document.getElementById('vm-status');
        if (el) el.textContent = msg;
    }

    function applyConfig() {
        const select = document.getElementById('vm-video-select');
        const videos = window.__vmVideos || [];
        const idx = parseInt(select.value);
        if (isNaN(idx) || !videos[idx]) { updateStatus('❌ Selecciona un video válido'); return; }
        const video = videos[idx];
        let op = document.getElementById('vm-op').value.trim();
        let ed = document.getElementById('vm-ed').value.trim();
        const duration = document.getElementById('vm-duration').value || '90';
        const loop = document.getElementById('vm-loop').value.trim();
        const speed = document.getElementById('vm-speed').value.trim();
        const mute = document.getElementById('vm-mute').value.trim();
        const autoOp = document.getElementById('vm-auto-op').checked;
        const autoEd = document.getElementById('vm-auto-ed').checked;
        const autoAdvance = document.getElementById('vm-auto-advance').checked;

        if (autoOp && op && !op.startsWith('!')) op = '!' + op;
        if (autoEd && ed && !ed.startsWith('!')) ed = '!' + ed;
        if (window.autoAdvanceDLC) window.autoAdvanceDLC.setEnabled(autoAdvance);

        const parts = [`d=${duration}`];
        if (op) parts.push(`op=${op}`);
        if (ed) parts.push(`ed=${ed}`);
        if (loop) parts.push(`loop=${loop}`);
        if (speed) parts.push(`speed=${speed}`);
        if (mute) parts.push(`mute=${mute}`);
        if (autoAdvance) parts.push(`next=auto`);
        const hashParams = parts.join('&');
        registerVideo({ element: video.element, src: video.src + '#' + hashParams, type: video.type });
        updateStatus('✅ Configuración aplicada');
    }

    function skipTo(type) {
        const select = document.getElementById('vm-video-select');
        const videos = window.__vmVideos || [];
        const idx = parseInt(select.value);
        if (isNaN(idx) || !videos[idx]) { updateStatus('❌ Selecciona un video'); return; }
        const element = videos[idx].element;
        const timeStr = document.getElementById(`vm-${type}`).value.trim();
        if (!timeStr) { updateStatus(`❌ Define ${type.toUpperCase()} primero`); return; }
        const match = timeStr.match(/(\d{1,2}):(\d{1,2})/);
        if (match) {
            const seconds = parseInt(match[1]) * 60 + parseInt(match[2]);
            if (window.dlcCoreEngine) {
                window.dlcCoreEngine.seekVideo(element, seconds);
                updateStatus(`⏭️ Saltando a ${timeStr}`);
            }
        }
    }

    function clearConfig() {
        ['vm-op', 'vm-ed', 'vm-loop', 'vm-speed', 'vm-mute'].forEach(id => {
            document.getElementById(id).value = '';
        });
        updateStatus('🗑️ Campos limpiados');
    }

    // =========================================================================
    // OBSERVADOR DE MUTACIONES
    // =========================================================================

    function setupMutationObserver() {
        const observer = new MutationObserver((mutations) => {
            let hasNewVideo = false;
            for (const mutation of mutations) {
                for (const node of mutation.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    const isVideo = node.tagName === 'VIDEO' || node.tagName === 'IFRAME';
                    const containsVideo = node.querySelector && node.querySelector('video, iframe');
                    if (isVideo || containsVideo) { hasNewVideo = true; break; }
                }
            }
            if (hasNewVideo) {
                updateVideoSelector();
                autoRegisterVideos();
            }
        });
        observer.observe(document.body, { childList: true, subtree: true });
    }

    function autoRegisterVideos() {
        const isMatrix = Boolean(window.iframeMatrixViewer || document.querySelector('.iframe-cell'));
        detectVideos().forEach(video => {
            const params = extractParams(video.src, video.element);
            if (params || isMatrix) {
                registerVideo(video);
            }
        });
    }

    // =========================================================================
    // AGENTE DE TELEMETRÍA Y CONTROL EN SUB-IFRAMES (CHILD -> PARENT BRIDGE)
    // Se ejecuta dentro de hosts externos (zilla-networks, animeav1, voe, mp4upload, etc.)
    // para reportar timeupdate/ended a la matriz padre evitando bloqueo CORS.
    // =========================================================================

    function startChildVideoAgent() {
        console.log('[VM-DLC ChildAgent] Puente activo en sub-iframe:', window.location.hostname);

        function postToParent(payload) {
            try {
                if (window.parent && window.parent !== window) {
                    window.parent.postMessage({
                        type: 'DLC_VIDEO_TELEMETRY',
                        ...payload
                    }, '*');
                }
            } catch (e) { }
        }

        function attachVideo(video) {
            if (!video || video.dataset.dlcChildHooked) return;
            video.dataset.dlcChildHooked = 'true';

            let lastTimeSentAt = 0;
            let endedSent = false;

            const sendDuration = () => {
                if (video.duration && !isNaN(video.duration) && isFinite(video.duration) && video.duration > 0) {
                    postToParent({
                        event: 'duration',
                        duration: video.duration,
                        currentTime: video.currentTime || 0
                    });
                }
            };

            const emitEnded = () => {
                if (endedSent) return;
                endedSent = true;
                postToParent({
                    event: 'ended',
                    currentTime: video.currentTime || video.duration || 0,
                    duration: video.duration || 0,
                    ended: true
                });
            };

            video.addEventListener('loadedmetadata', sendDuration);
            video.addEventListener('durationchange', sendDuration);

            video.addEventListener('timeupdate', () => {
                const ct = video.currentTime || 0;
                const dur = (video.duration && isFinite(video.duration)) ? video.duration : 0;

                if (ct < 5) endedSent = false;

                if (dur > 10 && ct >= dur - 0.5) {
                    emitEnded();
                    return;
                }

                const now = Date.now();
                if (now - lastTimeSentAt >= 500) {
                    lastTimeSentAt = now;
                    postToParent({
                        event: 'timeUpdate',
                        currentTime: ct,
                        duration: dur
                    });
                }
            });

            video.addEventListener('ended', emitEnded);

            // Guardia periódica por si el reproductor intercepta o suprime eventos nativos
            setInterval(() => {
                if (!video.isConnected) return;
                if (video.ended || (video.duration > 10 && isFinite(video.duration) && !video.paused && video.currentTime >= video.duration - 0.5)) {
                    emitEnded();
                }
            }, 1000);

            if (video.readyState >= 1) sendDuration();
        }

        function scanChildVideos() {
            document.querySelectorAll('video').forEach(attachVideo);
        }

        scanChildVideos();
        if (document.body || document.documentElement) {
            new MutationObserver((mutations) => {
                for (const m of mutations) {
                    for (const node of m.addedNodes) {
                        if (node.nodeType !== 1) continue;
                        if (node.tagName === 'VIDEO') attachVideo(node);
                        else if (node.querySelectorAll) node.querySelectorAll('video').forEach(attachVideo);
                    }
                }
            }).observe(document.body || document.documentElement, { childList: true, subtree: true });
        }
        setInterval(scanChildVideos, 1500);

        // Reenviar telemetría de sub-iframes anidados y obedecer comandos desde la matriz padre
        window.addEventListener('message', (event) => {
            const data = event.data;
            if (!data || typeof data !== 'object') return;

            // Relay multinivel (ej. host wrapper -> player iframe -> <video>)
            if (data.type === 'DLC_VIDEO_TELEMETRY' && event.source !== window && event.source !== window.parent) {
                postToParent(data);
                return;
            }

            if (data.type === 'DLC_CHILD_COMMAND') {
                const videos = Array.from(document.querySelectorAll('video'));
                const targetVideo = videos.sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight))[0];

                if (targetVideo) {
                    try {
                        switch (data.action) {
                            case 'play':
                                targetVideo.play().catch(() => {});
                                break;
                            case 'pause':
                                targetVideo.pause();
                                break;
                            case 'seek':
                                if (typeof data.value === 'number') targetVideo.currentTime = data.value;
                                break;
                            case 'setRate':
                                if (typeof data.value === 'number') targetVideo.playbackRate = data.value;
                                break;
                            case 'setMuted':
                                targetVideo.muted = !!data.value;
                                break;
                        }
                    } catch (e) { }
                }

                // Propagar hacia sub-iframes internos si el proveedor anida otro iframe
                document.querySelectorAll('iframe').forEach(sub => {
                    try {
                        if (sub.contentWindow) sub.contentWindow.postMessage(data, '*');
                    } catch (e) { }
                });
            }
        });
    }

    // =========================================================================
    // INICIALIZACIÓN PRINCIPAL
    // =========================================================================

    async function main() {
        console.log('[VM-DLC] Iniciando ∞Iframes DLC Loader...');

        // Detectar si estamos dentro de un iframe proveedor de video (no es una matriz ∞Iframes)
        const isMatrixFrame = Boolean(
            window.iframeMatrixViewer ||
            window.urlRowsIframe ||
            window.urlRowIframes ||
            document.querySelector('script[src*="script.js"]') ||
            document.querySelector('.iframe-container')
        );

        if (window !== window.top && !isMatrixFrame) {
            startChildVideoAgent();
            return;
        }

        // ═══ CARGA SELECTIVA SIN DUPLICACIÓN ═══
        // Verifica cada módulo individualmente: si la página cargó skip-buttons/auto-skip
        // pero omitió auto-advance.js (ej. Liar Liar.html), inyecta únicamente los faltantes.
        try {
            const coreItem = DLC_SCRIPTS[0];
            if (!window[coreItem.globalKey] && !document.querySelector(`script[src*="${coreItem.file}"]`)) {
                console.log(`[VM-DLC] Cargando ${coreItem.file} desde repositorio...`);
                await loadScript(`${RAW_BASE}/${coreItem.file}`);
                await waitForGlobal('dlcCoreEngine');
                console.log('[VM-DLC] ✅ Core Engine inicializado');
            }

            const missingModules = DLC_SCRIPTS.slice(1).filter(({ file, globalKey }) => {
                return !window[globalKey] && !document.querySelector(`script[src*="${file}"]`);
            });

            if (missingModules.length > 0) {
                console.log(`[VM-DLC] Cargando ${missingModules.length} módulo(s) DLC faltante(s)...`);
                for (const mod of missingModules) {
                    console.log(`[VM-DLC] → ${mod.file}`);
                    await loadScript(`${RAW_BASE}/${mod.file}`);
                }
                console.log('[VM-DLC] ✅ Módulos faltantes cargados');
            } else {
                console.log('[VM-DLC] ✅ Todos los módulos DLC ya presentes');
            }
        } catch (error) {
            console.error('[VM-DLC] Error durante la inicialización:', error);
            if (!window.dlcCoreEngine) {
                initMinimalMode();
                return;
            }
        }

        setupYouTubeBridge();
        console.log('[VM-DLC] ✅ YouTube Bridge activo');

        injectUI();
        console.log('[VM-DLC] ✅ Panel UI inyectado');

        setTimeout(() => {
            updateVideoSelector();
            autoRegisterVideos();
            console.log('[VM-DLC] ✅ Detección inicial completa');
        }, 1500);

        setupMutationObserver();
        console.log('[VM-DLC] ✅ MutationObserver activo');

        setInterval(updateVideoSelector, 5000);
    }

    function initMinimalMode() {
        console.warn('[VM-DLC] ⚠️ Modo mínimo activado (sin conexión al repositorio)');
        window.dlcCoreEngine = {
            seekVideo(element, seconds) {
                if (element.tagName === 'VIDEO') {
                    element.currentTime = seconds;
                    element.play();
                } else if (element.tagName === 'IFRAME') {
                    element.contentWindow.postMessage(JSON.stringify({
                        event: 'command', func: 'seekTo', args: [seconds, true]
                    }), '*');
                }
            },
            videos: new Map()
        };
        injectUI();
        setTimeout(updateVideoSelector, 1000);
    }

    // =========================================================================
    // EJECUTAR
    // =========================================================================

    if (document.readyState === 'complete' || document.readyState === 'interactive') {
        main();
    } else {
        document.addEventListener('DOMContentLoaded', main);
    }
})();