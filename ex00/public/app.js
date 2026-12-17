let currentUser = null;
let activeCategory = '';
let allPlaces = [];
let lastQuery = '';
let mapInstance = null;
let mapMarkers = [];
let mapRouteLayer = null;
let lastFocused = null;

const defaultPlaces = [
    { id: 1, title: 'Barcelona', description: 'Ciudad cosmopolita con arquitectura única de Gaudí', image: './assets/barcelona.jpg', lat: 41.3851, lng: 2.1734, category: 'cultura' },
    { id: 2, title: 'Madrid', description: 'Capital cultural con museos de clase mundial', image: './assets/madrid.jpg', lat: 40.4168, lng: -3.7038, category: 'historia' },
    { id: 3, title: 'Valencia', description: 'Ciudad de las artes y las ciencias junto al mar', image: './assets/valencia.jpg', lat: 39.4699, lng: -0.3763, category: 'ocio' }
];

const CATEGORY_LABELS = { cultura: 'Cultura', gastronomia: 'Gastronomía', naturaleza: 'Naturaleza', historia: 'Historia', ocio: 'Ocio' };
const CATEGORY_ICONS = { cultura: '🎨', gastronomia: '🍽️', naturaleza: '🌿', historia: '🏛️', ocio: '🎉' };
const CATEGORY_ALIASES = { historico: 'historia', arquitectura: 'cultura', gastronomia: 'gastronomia' };
const SOURCE_LABELS = { wikipedia: 'Wikipedia', wikidata: 'Wikidata', osm: 'OpenStreetMap', wikivoyage: 'Wikivoyage', official: 'web oficial', editorial: 'curaduría' };
const TIER_LABELS = { iconico: 'Imprescindible', popular: 'Popular', nicho: 'Joya local' };

// ─── Helpers ─────────────────────────────────────────
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]
));

function normCategory(value) {
    const k = String(value ?? '').toLowerCase().trim()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return CATEGORY_ALIASES[k] || k;
}

function capFirst(value) {
    const str = String(value ?? '');
    return str ? str.charAt(0).toUpperCase() + str.slice(1) : str;
}
function placeName(place) { return capFirst(place.name || place.title || ''); }
function placeWhy(place) { return place.whyVisit || place.description || ''; }
function placeImage(place) {
    if (!place.image) return '';
    return typeof place.image === 'string' ? place.image : (place.image.url || '');
}

// Variantes de miniatura permitidas por Wikimedia: 330, 500 y 960 px
function imageVariants(url) {
    if (!url || typeof url !== 'string' || !/\/\d+px-/.test(url)) return null;
    const make = (width) => url.replace(/\/\d+px-/, `/${width}px-`);
    return {
        src: make(500),
        srcset: `${make(330)} 330w, ${make(500)} 500w, ${make(960)} 960w`,
    };
}

function cardImageMarkup(url) {
    const variants = imageVariants(url);
    if (!variants) {
        return `<img class="card-image" src="${esc(url)}" alt="" loading="lazy" decoding="async">`;
    }
    return `<img class="card-image" src="${esc(variants.src)}" srcset="${esc(variants.srcset)}" sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 360px" alt="" loading="lazy" decoding="async">`;
}

function signalsMarkup(place) {
    const signals = Array.isArray(place.localSignals) ? place.localSignals : [];
    return signals.filter(sig => sig && sig.text).map(sig => {
        const src = sig.source || {};
        const label = SOURCE_LABELS[src.source] || 'guía local';
        const caption = src.url
            ? `<a class="card-signal-source" href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">Perspectiva de guía local · ${esc(label)}</a>`
            : '<span class="card-signal-source">Perspectiva de guía local</span>';
        return `<figure class="card-signal"><blockquote class="card-signal-text">“${esc(sig.text)}”</blockquote><figcaption>${caption}</figcaption></figure>`;
    }).join('');
}

function connectedMarkup(place) {
    const list = Array.isArray(place.connected) ? place.connected.filter(c => c && c.id && c.name) : [];
    if (!list.length) return '';
    const chips = list.map(c => { const label = capFirst(c.name); return `<button type="button" class="connected-chip" data-id="${esc(c.id)}" title="Ir a ${esc(label)}">${esc(label)} · ${esc(c.walkMinutes)} min a pie</button>`; }).join('');
    return `<div class="card-connected"><span class="card-connected-label">Conecta con</span>${chips}</div>`;
}

function sourceInfo(place) {
    const v = place.verified;
    if (!v || !v.url) return null;
    let date = '';
    if (v.checkedAt) {
        const d = new Date(`${v.checkedAt}T00:00:00`);
        if (!Number.isNaN(d.getTime())) {
            date = d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
        }
    }
    return { label: SOURCE_LABELS[v.source] || v.source, url: v.url, date };
}

function formatMeta(place) {
    const bits = [];
    if (Array.isArray(place.visitMinutes)) bits.push(`⏱ ${esc(place.visitMinutes[0])}–${esc(place.visitMinutes[1])} min`);
    if (place.effort) bits.push(`🥾 Esfuerzo ${esc(place.effort)}/5`);
    if (place.rating && typeof place.rating === 'object' && place.rating.value) bits.push(`⭐ ${esc(place.rating.value)}`);
    else if (typeof place.rating === 'number') bits.push(`⭐ ${esc(place.rating)}`);
    return bits.map(b => `<span>${b}</span>`).join('');
}

// ─── Visit tracking ───────────────────────────────────
function getVisited(username) {
    try {
        const list = JSON.parse(localStorage.getItem('visited:' + username) || '[]');
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
}

function saveVisited(username, arr) {
    localStorage.setItem('visited:' + username, JSON.stringify(arr));
}

function trackVisit(username, placeObj) {
    const list = getVisited(username);
    if (!list.find(p => p.id === placeObj.id)) {
        list.push({ ...placeObj, ts: Date.now() });
        saveVisited(username, list);
    }
}

function isVisited(placeId) {
    if (!currentUser) return false;
    return getVisited(currentUser.username).some(p => p.id === placeId);
}

// ─── Nav helpers ──────────────────────────────────────
function updateNavForLoggedOutState() {
    currentUser = null;
    const navLinks = document.querySelector('.nav-links');
    navLinks.innerHTML = `
        <a href="/api/auth/github" class="btn btn-github" id="login-btn">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/>
            </svg>
            Iniciar sesión
        </a>
    `;
    if (!lastQuery) displayRecommendations(defaultPlaces);
}

function updateNavForLoggedInState(user) {
    currentUser = { username: user.login || user.username || user.displayName || user.name || 'Usuario' };
    const visitedCount = getVisited(currentUser.username).length;
    const avatar = user.avatar_url || user.photo || '';
    const displayName = user.name || user.login || user.displayName || 'Usuario';
    const navLinks = document.querySelector('.nav-links');
    navLinks.innerHTML = `
        <span class="user-info">
            ${avatar ? `<img src="${esc(avatar)}" alt="Avatar" class="profile-pic">` : ''}
            ${esc(displayName)}
        </span>
        <button class="btn btn-visited" id="btnVisited" type="button">
            ${visitedCount > 0 ? `✓ Visitados (${visitedCount})` : '☑ Visitados'}
        </button>
        <button class="btn btn-secondary" id="logout-btn" type="button">Salir</button>
    `;
    document.getElementById('logout-btn').addEventListener('click', logout);
    document.getElementById('btnVisited').addEventListener('click', showVisitedModal);
}

// ─── Logout ───────────────────────────────────────────
function logout() {
    closeAllModals();
    currentUser = null;
    localStorage.removeItem('user');
    sessionStorage.clear();
    updateNavForLoggedOutState();
    fetch('/api/auth/logout', { method: 'POST' })
        .catch(err => console.error('Logout error:', err))
        .finally(() => window.location.reload());
}

// ─── Skeleton ─────────────────────────────────────────
function showSkeletons(count = 6) {
    const container = document.getElementById('recommendations');
    container.innerHTML = '';
    const grid = document.createElement('div');
    grid.className = 'recommendations-grid';
    for (let i = 0; i < count; i++) {
        grid.innerHTML += `
            <div class="skeleton-card">
                <div class="skeleton skeleton-img"></div>
                <div class="skeleton-content">
                    <div class="skeleton skeleton-title"></div>
                    <div class="skeleton skeleton-rating"></div>
                    <div class="skeleton skeleton-text"></div>
                    <div class="skeleton skeleton-text-short"></div>
                    <div class="skeleton skeleton-btn"></div>
                </div>
            </div>
        `;
    }
    container.appendChild(grid);
}

// ─── Empty / error state ──────────────────────────────
function showEmptyState(message, icon = '🗺️') {
    const container = document.getElementById('recommendations');
    container.innerHTML = `
        <div class="no-results" role="status">
            <span class="no-results-icon" aria-hidden="true">${icon}</span>
            <p>${esc(message)}</p>
        </div>
    `;
}

// ─── Display ──────────────────────────────────────────
function displayRecommendations(places, query = '') {
    allPlaces = Array.isArray(places) ? places : [];
    lastQuery = query;
    renderFilteredPlaces();
    if (query) loadPlan();
    else hidePlan();
}

function renderFilteredPlaces() {
    const container = document.getElementById('recommendations');
    const list = Array.isArray(allPlaces) ? allPlaces : [];
    const filtered = activeCategory
        ? list.filter(p => normCategory(p.category) === normCategory(activeCategory))
        : list;

    container.innerHTML = '';

    if (filtered.length === 0) {
        showEmptyState(
            activeCategory
                ? `No hay lugares en la categoría "${CATEGORY_LABELS[normCategory(activeCategory)] || activeCategory}" para esta búsqueda. Prueba con "Todos".`
                : 'No hay resultados para mostrar.'
        );
        return;
    }

    const header = document.createElement('div');
    header.className = 'section-header';
    header.innerHTML = `
        <span class="section-title">${lastQuery ? `Lugares en ${esc(lastQuery)}` : 'Destinos recomendados'}</span>
        <span class="results-count">${filtered.length} resultado${filtered.length !== 1 ? 's' : ''}</span>
    `;

    const grid = document.createElement('div');
    grid.className = 'recommendations-grid';

    filtered.forEach(place => {
        const name = placeName(place);
        const visited = isVisited(place.id);
        const img = placeImage(place);
        const category = normCategory(place.category);
        const categoryLabel = CATEGORY_LABELS[category] || place.category || '';
        const src = sourceInfo(place);
        const meta = formatMeta(place);
        const story = place.story
            ? `<details class="card-story"><summary>Historia</summary><p>${esc(place.story)}</p></details>`
            : '';
        const connected = connectedMarkup(place);
        const signals = signalsMarkup(place);

        const card = document.createElement('article');
        card.className = 'card';
        card.dataset.placeId = place.id;
        card.innerHTML = `
            <div class="card-image-wrapper">
                <div class="card-noimg" aria-hidden="true"><span>${CATEGORY_ICONS[category] || '🗺️'}</span></div>
                ${img ? cardImageMarkup(img) : ''}
                ${categoryLabel ? `<span class="card-category">${esc(categoryLabel)}</span>` : ''}
                ${TIER_LABELS[place.tier] ? `<span class="card-tier">${esc(TIER_LABELS[place.tier])}</span>` : ''}
            </div>
            <div class="card-content">
                <h3 class="card-title">${esc(name)}</h3>
                <p class="card-description">${esc(placeWhy(place))}</p>
                ${meta ? `<div class="card-meta">${meta}</div>` : ''}
                ${connected}
                ${story}
                ${signals}
                <div class="card-actions">
                    <button class="btn btn-primary show-map" type="button">
                        🗺 Ver en mapa
                    </button>
                    ${currentUser ? `
                        <button class="btn ${visited ? 'btn-visited' : 'btn-secondary'} mark-visited" type="button">
                            ${visited ? '✓ Visitado' : '+ Marcar visitado'}
                        </button>
                    ` : ''}
                </div>
                ${src ? `<a class="card-source" href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">Fuente: ${esc(src.label)}${src.date ? ` · verificado ${esc(src.date)}` : ''}</a>` : ''}
            </div>
        `;

        const imgEl = card.querySelector('.card-image');
        if (imgEl) imgEl.addEventListener('error', () => imgEl.remove());

        card.querySelectorAll('.connected-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const targetId = chip.dataset.id;
                const cards = Array.from(document.querySelectorAll('.card[data-place-id]'));
                const target = cards.find(el => el.dataset.placeId === targetId);
                if (!target) return;
                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                target.classList.add('card-highlight');
                setTimeout(() => target.classList.remove('card-highlight'), 1600);
            });
        });

        card.querySelector('.show-map').addEventListener('click', () => showMap(place));

        if (currentUser) {
            card.querySelector('.mark-visited').addEventListener('click', (e) => {
                toggleVisited(place, e.currentTarget);
            });
        }

        grid.appendChild(card);
    });

    container.appendChild(header);
    container.appendChild(grid);
}

function toggleVisited(place, btn) {
    if (!currentUser) return;
    const list = getVisited(currentUser.username);
    const exists = list.find(p => p.id === place.id);

    if (exists) {
        saveVisited(currentUser.username, list.filter(p => p.id !== place.id));
        btn.textContent = '+ Marcar visitado';
        btn.className = 'btn btn-secondary mark-visited';
    } else {
        trackVisit(currentUser.username, {
            id: place.id,
            name: placeName(place),
            lat: place.lat,
            lng: place.lng,
        });
        btn.textContent = '✓ Visitado';
        btn.className = 'btn btn-visited mark-visited';
    }

    updateVisitedBtnCount();
    const planPanel = document.getElementById('day-plan');
    if (planPanel && !planPanel.hidden && lastQuery) loadPlan();
}

function updateVisitedBtnCount() {
    if (!currentUser) return;
    const btn = document.getElementById('btnVisited');
    if (!btn) return;
    const count = getVisited(currentUser.username).length;
    btn.textContent = count > 0 ? `✓ Visitados (${count})` : '☑ Visitados';
}

// ─── Plan de día (Sprint 3) ───────────────────────────
const planState = { minutes: 240, energy: 'media', mode: 'walk', rhythm: 'equilibrado', start: '10:00' };
let planSeq = 0;
let planPlaces = {};
let lastPlanStops = [];

// Enlace compartible del plan (solo incluye lo que difiere de los valores por defecto)
function planShareUrl() {
    if (!lastQuery) return '';
    const params = new URLSearchParams();
    params.set('city', lastQuery);
    if (planState.minutes !== 240) params.set('minutes', String(planState.minutes));
    if (planState.energy !== 'media') params.set('energy', planState.energy);
    if (planState.mode !== 'walk') params.set('mode', planState.mode);
    if (planState.rhythm !== 'equilibrado') params.set('rhythm', planState.rhythm);
    if (planState.start !== '10:00') params.set('start', planState.start);
    if (activeCategory) params.set('category', activeCategory);
    return `${window.location.origin}${window.location.pathname}?${params.toString()}`;
}

function syncUrl() {
    if (!lastQuery) return;
    try {
        window.history.replaceState(null, '', planShareUrl());
    } catch { /* URL no modificable: seguimos sin enlace */ }
}

function clearUrlState() {
    if (!window.location.search) return;
    try {
        window.history.replaceState(null, '', window.location.pathname);
    } catch { /* ignore */ }
}

function updatePlanRouteButton() {
    const btn = document.getElementById('plan-route-btn');
    if (btn) btn.hidden = !(lastPlanStops.length > 0);
}

function readUrlState() {
    const params = new URLSearchParams(window.location.search);
    const city = (params.get('city') || '').trim();
    if (!city) return null;
    const minutes = Number(params.get('minutes'));
    if ([120, 240, 480].includes(minutes)) planState.minutes = minutes;
    const energy = params.get('energy');
    if (['baja', 'media', 'alta'].includes(energy)) planState.energy = energy;
    const mode = params.get('mode');
    if (['walk', 'bike', 'public', 'car'].includes(mode)) planState.mode = mode;
    const rhythm = params.get('rhythm');
    if (['tranquilo', 'equilibrado', 'intensivo'].includes(rhythm)) planState.rhythm = rhythm;
    const start = params.get('start');
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(start || '')) planState.start = start;
    const category = params.get('category');
    if (['cultura', 'gastronomia', 'naturaleza', 'historia', 'ocio'].includes(category)) {
        activeCategory = category;
        document.querySelectorAll('.filter-chip').forEach(chip => {
            chip.classList.toggle('active', (chip.dataset.category || '') === category);
        });
    }
    return { city };
}

function syncPlanChips() {
    document.querySelectorAll('#day-plan .plan-chip').forEach(btn => {
        const on = String(planState[btn.dataset.plan]) === String(btn.dataset.value);
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
}

function hidePlan() {
    const panel = document.getElementById('day-plan');
    if (!panel) return;
    planSeq += 1;
    panel.hidden = true;
    lastPlanStops = [];
    updatePlanRouteButton();
    const box = document.getElementById('plan-result');
    if (box) box.innerHTML = '';
    clearUrlState();
}

function initPlan() {
    const panel = document.getElementById('day-plan');
    if (!panel) return;
    panel.querySelectorAll('.plan-chip').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.plan;
            planState[key] = key === 'minutes' ? Number(btn.dataset.value) : btn.dataset.value;
            syncPlanChips();
            loadPlan();
        });
    });
    const start = document.getElementById('plan-start');
    if (start) {
        start.addEventListener('change', () => {
            planState.start = start.value || '10:00';
            loadPlan();
        });
    }
    const shareBtn = document.getElementById('plan-share');
    if (shareBtn) {
        shareBtn.addEventListener('click', async () => {
            const url = planShareUrl();
            if (!url) return;
            syncUrl();
            let copied = false;
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(url);
                    copied = true;
                }
            } catch { copied = false; }
            if (!copied) {
                const tmp = document.createElement('textarea');
                tmp.value = url;
                tmp.setAttribute('readonly', '');
                tmp.style.position = 'absolute';
                tmp.style.left = '-9999px';
                document.body.appendChild(tmp);
                tmp.select();
                try { copied = document.execCommand('copy'); } catch { copied = false; }
                tmp.remove();
            }
            const status = document.getElementById('plan-share-status');
            if (status) status.textContent = copied ? 'Enlace copiado ✓' : 'No se pudo copiar; copia la barra de direcciones';
            window.setTimeout(() => { if (status) status.textContent = ''; }, 2600);
        });
    }
    const routeBtn = document.getElementById('plan-route-btn');
    if (routeBtn) routeBtn.addEventListener('click', () => showPlanRoute());
}

async function loadPlan() {
    const panel = document.getElementById('day-plan');
    if (!panel || !lastQuery) return;
    panel.hidden = false;
    syncUrl();
    const box = document.getElementById('plan-result');
    const seq = ++planSeq;
    box.innerHTML = '<p class="plan-loading" role="status">Calculando plan…</p>';

    const visited = currentUser
        ? getVisited(currentUser.username).map(v => v && v.id).filter(id => typeof id === 'string')
        : [];
    const payload = {
        city: lastQuery,
        minutes: planState.minutes,
        start: planState.start,
        energy: planState.energy,
        rhythm: planState.rhythm,
        mode: planState.mode,
        visitedIds: visited,
    };
    if (activeCategory) payload.interests = [normCategory(activeCategory)];

    try {
        const res = await fetch('/api/plan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (seq !== planSeq) return;
        if (!res.ok) {
            box.innerHTML = `<p class="plan-error" role="status">${esc(data.error || 'No se pudo generar el plan.')}</p>`;
            return;
        }
        renderPlan(data.data || {}, visited.length);
    } catch (err) {
        if (seq === planSeq) {
            console.error('Plan error:', err);
            box.innerHTML = '<p class="plan-error" role="status">No se pudo generar el plan. Inténtalo de nuevo.</p>';
        }
    }
}

function renderPlan(plan, visitedCount) {
    const box = document.getElementById('plan-result');
    if (!box) return;
    const stops = Array.isArray(plan.stops) ? plan.stops : [];
    planPlaces = {};
    lastPlanStops = [];
    updatePlanRouteButton();
    stops.forEach(stop => {
        if (stop && stop.place && stop.place.id) planPlaces[stop.place.id] = stop.place;
    });

    if (stops.length === 0) {
        const warning = Array.isArray(plan.warnings) && plan.warnings.length
            ? plan.warnings.join(' ')
            : 'No hay ningún lugar verificado que encaje con estos ajustes.';
        box.innerHTML = `<p class="plan-empty" role="status">${esc(warning)}</p>`;
        return;
    }
    lastPlanStops = stops;
    updatePlanRouteButton();

    const summary = [
        `${stops.length} ${stops.length === 1 ? 'parada' : 'paradas'}`,
        `${esc(plan.totalMinutes)} min en total`,
        `energía restante ${esc(plan.energyLeft)}`,
    ];
    if (visitedCount > 0) {
        summary.push(`sin ${esc(visitedCount)} ${visitedCount === 1 ? 'lugar ya visitado' : 'lugares ya visitados'}`);
    }

    const items = stops.map((stop, index) => {
        const place = stop.place || {};
        const tier = TIER_LABELS[place.tier] || '';
        const reasons = (Array.isArray(stop.reasons) ? stop.reasons : [])
            .filter(reason => typeof reason === 'string' && !reason.startsWith('Sin valoración verificada'))
            .map(reason => `<li>${esc(reason)}</li>`)
            .join('');
        return `<li class="plan-stop">
            <div class="plan-times">
                <span class="plan-time-arrive">${esc(stop.arriveLabel || '')}</span>
                <span class="plan-time-sep" aria-hidden="true">→</span>
                <span class="plan-time-leave">${esc(stop.leaveLabel || '')}</span>
            </div>
            <div class="plan-stop-body">
                <div class="plan-stop-head">
                    <span class="plan-step" aria-hidden="true">${index + 1}</span>
                    <h3 class="plan-stop-name">${esc(capFirst(place.name || ''))}</h3>
                    ${tier ? `<span class="plan-tier">${esc(tier)}</span>` : ''}
                </div>
                <ul class="plan-reasons">${reasons}</ul>
                <button type="button" class="plan-map-btn" data-place="${esc(place.id || '')}">🗺 Ver en mapa</button>
            </div>
        </li>`;
    }).join('');

    const warnings = (Array.isArray(plan.warnings) ? plan.warnings : [])
        .map(warning => `<p class="plan-warning">⚠️ ${esc(warning)}</p>`)
        .join('');

    box.innerHTML = `
        <p class="plan-summary">${summary.join(' · ')}</p>
        <p class="plan-honesty">Horas y trayectos son estimaciones según el modo elegido · sin valoraciones inventadas.</p>
        <ol class="plan-timeline">${items}</ol>
        ${warnings}
    `;

    box.querySelectorAll('.plan-map-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const place = planPlaces[btn.dataset.place];
            if (place) showMap(place);
        });
    });
}

// ─── Directorio de ciudades (autocompletado y accesos rápidos) ───
const FEATURED_CITIES = ['madrid', 'barcelona', 'rome', 'paris', 'oporto', 'florencia', 'segovia', 'salamanca', 'bangkok', 'tokyo', 'new-york', 'ciudad-de-mexico'];

async function loadCityDirectory() {
    try {
        const res = await fetch('/api/cities');
        if (!res.ok) return;
        const payload = await res.json();
        const list = Array.isArray(payload.data) ? payload.data : [];

        const datalist = document.getElementById('city-options');
        if (datalist) {
            datalist.innerHTML = list.map(city => `<option value="${esc(city.name)}"></option>`).join('');
        }

        const quick = document.getElementById('quick-cities');
        if (quick) {
            const bySlug = new Map(list.map(city => [city.cityId, city]));
            const picks = FEATURED_CITIES.map(slug => bySlug.get(slug)).filter(Boolean);
            if (!picks.length) return;
            quick.innerHTML = '<span class="quick-label">Prueba con</span>' + picks.map(city =>
                `<button type="button" class="quick-chip" data-city="${esc(city.name)}">${esc(city.name)}</button>`
            ).join('');
            quick.querySelectorAll('.quick-chip').forEach(btn => {
                btn.addEventListener('click', () => {
                    document.getElementById('search-input').value = btn.dataset.city;
                    runSearch(btn.dataset.city);
                });
            });
        }
    } catch (err) {
        console.debug('Sin directorio de ciudades:', err);
    }
}

// ─── Map ──────────────────────────────────────────────
function ensureMap(center, zoom) {
    if (!mapInstance) {
        mapInstance = L.map('map').setView(center, zoom);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors'
        }).addTo(mapInstance);
    }
    return mapInstance;
}

function clearMapLayers() {
    mapMarkers.forEach(m => m.remove());
    mapMarkers = [];
    if (mapRouteLayer) {
        mapRouteLayer.remove();
        mapRouteLayer = null;
    }
}

function showMap(place) {
    const modal = document.getElementById('map-modal');
    const title = document.getElementById('modal-title');
    const name = placeName(place);
    title.textContent = name;
    openModal(modal);

    ensureMap([place.lat, place.lng], 13);
    clearMapLayers();
    mapInstance.setView([place.lat, place.lng], 13);

    const category = normCategory(place.category);
    const popup = `<strong>${esc(name)}</strong>${category ? `<br><small>${esc(CATEGORY_LABELS[category] || place.category)}</small>` : ''}`;
    const marker = L.marker([place.lat, place.lng])
        .addTo(mapInstance)
        .bindPopup(popup)
        .openPopup();
    mapMarkers.push(marker);

    setTimeout(() => mapInstance.invalidateSize(), 100);
}

// Ruta del plan: marcadores numerados + polilínea con las paradas en orden
function showPlanRoute() {
    if (!lastPlanStops.length) return;
    const modal = document.getElementById('map-modal');
    const title = document.getElementById('modal-title');
    title.textContent = `Ruta del plan · ${capFirst(lastQuery)}`;
    openModal(modal);

    const stops = lastPlanStops.filter(stop => stop && stop.place && Number.isFinite(stop.place.lat));
    const pts = stops.map(stop => [stop.place.lat, stop.place.lng]);
    if (!pts.length) return;

    ensureMap(pts[0], 14);
    clearMapLayers();
    if (pts.length > 1) {
        mapRouteLayer = L.polyline(pts, {
            color: '#9f67ff', weight: 4, opacity: 0.9, dashArray: '6 8',
        }).addTo(mapInstance);
    }
    stops.forEach((stop, index) => {
        const place = stop.place;
        const icon = L.divIcon({
            className: 'plan-map-marker',
            html: `<span>${index + 1}</span>`,
            iconSize: [26, 26],
            iconAnchor: [13, 13],
        });
        const marker = L.marker([place.lat, place.lng], { icon })
            .addTo(mapInstance)
            .bindPopup(`<strong>${esc(capFirst(place.name || ''))}</strong><br><small>${esc(stop.arriveLabel || '')} → ${esc(stop.leaveLabel || '')}</small>`);
        mapMarkers.push(marker);
    });
    mapInstance.fitBounds(L.latLngBounds(pts), { padding: [34, 34] });
    setTimeout(() => mapInstance.invalidateSize(), 100);
}

// ─── Visited Modal ────────────────────────────────────
function showVisitedModal() {
    if (!currentUser) return;
    const modal = document.getElementById('visitedModal');
    const list = document.getElementById('visitedList');
    const visited = getVisited(currentUser.username);

    list.innerHTML = visited.length === 0
        ? '<li style="padding:1.5rem; text-align:center; color:var(--text-muted)">Todavía no has marcado ningún lugar como visitado.</li>'
        : visited.map(p => `
            <li>
                <div class="visited-info">
                    <span class="visited-name">${esc(p.name)}</span>
                    <span class="visited-date">${new Date(p.ts).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                </div>
                <button class="view-on-map"
                        data-lat="${esc(p.lat)}" data-lng="${esc(p.lng)}"
                        data-title="${esc(p.name)}">
                    🗺 Ver
                </button>
            </li>
        `).join('');

    list.querySelectorAll('.view-on-map').forEach(btn => {
        btn.addEventListener('click', () => {
            closeAllModals();
            showMap({
                title: btn.dataset.title,
                lat: Number(btn.dataset.lat),
                lng: Number(btn.dataset.lng),
            });
        });
    });

    openModal(modal);
}

// ─── Modal helpers ────────────────────────────────────
function openModal(modal) {
    lastFocused = document.activeElement;
    modal.classList.add('open');
    const closeBtn = modal.querySelector('.close-btn');
    if (closeBtn) closeBtn.focus();
}

function closeAllModals() {
    document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'));
    if (lastFocused && typeof lastFocused.focus === 'function' && document.body.contains(lastFocused)) {
        lastFocused.focus();
    }
    lastFocused = null;
}

// ─── Search ───────────────────────────────────────────
async function searchPlaces(query) {
    showSkeletons(6);
    try {
        const res = await fetch('/api/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query, category: activeCategory || undefined })
        });

        const payload = await res.json().catch(() => ({}));

        if (!res.ok) {
            const err = new Error(payload.error || `No se pudo completar la búsqueda (HTTP ${res.status})`);
            err.code = payload.code;
            throw err;
        }

        return Array.isArray(payload.data) ? payload.data : [];
    } catch (err) {
        console.error('Search error:', err);
        showEmptyState(
            err.message || 'Error al buscar lugares. Inténtalo de nuevo.',
            err.code === 'NO_VERIFIED_DATA' ? '🔎' : '⚠️'
        );
        hidePlan();
        return [];
    }
}

async function runSearch(query) {
    const results = await searchPlaces(query);
    if (results.length > 0) {
        displayRecommendations(results, query);
        document.getElementById('recommendations')
            .scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
        hidePlan();
    }
}

// ─── Auth ─────────────────────────────────────────────
async function checkAuthStatus() {
    try {
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get('login') === 'success' && urlParams.get('user')) {
            const user = JSON.parse(decodeURIComponent(urlParams.get('user')));
            updateNavForLoggedInState(user);
            window.history.replaceState({}, document.title, '/');
            if (!lastQuery) displayRecommendations(defaultPlaces);
            return;
        }

        const res = await fetch('/api/auth/status');
        if (!res.ok) throw new Error('Auth check failed');
        const data = await res.json();

        if (data.authenticated && data.user) {
            updateNavForLoggedInState(data.user);
            if (!lastQuery) displayRecommendations(defaultPlaces);
        } else {
            updateNavForLoggedOutState();
        }
    } catch {
        updateNavForLoggedOutState();
    }
}

// ─── Init ─────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    checkAuthStatus();

    // Search form
    document.getElementById('search-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const query = document.getElementById('search-input').value.trim();
        if (!query) return;
        await runSearch(query);
    });

    // Category filters
    document.getElementById('category-filters').addEventListener('click', (e) => {
        const chip = e.target.closest('.filter-chip');
        if (!chip) return;
        document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        activeCategory = chip.dataset.category;
        renderFilteredPlaces();
        const planPanel = document.getElementById('day-plan');
        if (planPanel && !planPanel.hidden) loadPlan();
    });

    // Map modal close
    document.querySelector('#map-modal .close-btn').addEventListener('click', closeAllModals);

    // Visited modal close
    document.getElementById('closeVisited').addEventListener('click', closeAllModals);

    // Click outside modal
    document.addEventListener('click', (e) => {
        if (e.target.classList.contains('modal')) closeAllModals();
    });

    // Escape key closes modals; Tab stays inside the open modal
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeAllModals();
            return;
        }
        if (e.key !== 'Tab') return;
        const open = document.querySelector('.modal.open');
        if (!open) return;
        const focusables = open.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
        }
    });

    // Deep link compartible: ?city=Oporto&minutes=480&energy=media&mode=public&rhythm=equilibrado&start=09:00&category=historia
    const initial = readUrlState();
    syncPlanChips();
    const startInput = document.getElementById('plan-start');
    if (startInput) startInput.value = planState.start;

    // Plan de día y directorio de ciudades (si la API responde)
    initPlan();
    loadCityDirectory();

    if (initial) {
        const input = document.getElementById('search-input');
        if (input) input.value = initial.city;
        runSearch(initial.city);
    }

    // Expose for nav updates
    window.displayRecommendations = displayRecommendations;
});
