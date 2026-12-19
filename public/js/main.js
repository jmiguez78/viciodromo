// Punto de entrada: navegación entre páginas, carga de la biblioteca y atajos globales.
import { setup as setupFeedback } from './feedback.js';
import { setup as setupLibrary } from './library.js';
import { setup as setupHome } from './home.js';
import { setup as setupGamePage } from './game-page.js';
import { setup as setupLaunch } from './launch.js';
import { setup as setupSettings } from './settings.js';
import { setup as setupPalette } from './palette.js';
import { setup as setupEditor } from './editor.js';
import { setup as setupCouch } from './couch.js';
import { setup as setupEvents } from './events.js';
import { loadActivity, setup as setupActivity } from './activity.js';
import { setup as setupOnboarding } from './onboarding.js';
import { setup as setupLists } from './lists.js';
import { loadDisplays, setup as setupDisplays } from './displays.js';
import { loadInbox, loadNewsSettings, setup as setupNews } from './news.js';
import { setup as setupGuides } from './guides.js';
import { loadCaptureFolders, setupCaptureSettings } from './captures.js';
import { request } from './api.js';
import { readSnapshot, saveSnapshot } from './snapshot.js';
import { report, setup as setupReport } from './report.js';
import { loadUpdates, setup as setupUpdates } from './updates.js';
import { setAmbient } from './art.js';
import { posterCache } from './cards.js';
import { loadHealth } from './diagnostics.js';
import { notify } from './feedback.js';
import { closeGamePage, openGamePage } from './game-page.js';
import { heroGame, renderHealthSignals, renderHome } from './home.js';
import { hydrateIcons } from './icons.js';
import { hideLaunchOverlay, launchOverlay } from './launch.js';
import { renderFilters, renderLibrary, setFiltersOpen } from './library.js';
import { openPalette, palette } from './palette.js';
import { loadIgdb, loadMame, loadPortable, loadSchedule, loadSettings } from './settings.js';
import { state } from './state.js';
import { initializeSteamUI, loadSteamSettings } from './steam.js';

// Siempre arrancamos en Inicio. Chromium podría restaurar el scroll de la pantalla anterior
// si las filas se dibujan antes de que termine la carga del documento.
history.scrollRestoration = 'manual';

// Título de cada página y palabras con las que la paleta de comandos la encuentra.
export const pageMeta = {
  home: ['Inicio', 'inicio para jugar ahora'],
  library: ['Biblioteca', 'biblioteca colección juegos'],
  news: ['Novedades', 'novedades noticias parches anuncios prensa juegos seguidos'],
  activity: ['Tu actividad', 'actividad tiempo jugado horas sesiones racha estadísticas'],
  diagnostics: ['Estado de la biblioteca', 'diagnóstico estado sistema revisión plataformas'],
  settings: ['Configuración', 'configuración preferencias ajustes'],
  game: ['Juego', '']
};

export function showPage(page, { focus = true } = {}) {
  state.page = page;
  Object.keys(pageMeta).forEach((name) =>
    document.querySelector('#' + name + '-page').classList.toggle('hidden', name !== page)
  );
  document.querySelectorAll('.nav-item[data-page]').forEach((button) => {
    const current = button.dataset.page === page;
    button.classList.toggle('active', current);
    if (current) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  document.querySelector('#page-title').textContent = pageMeta[page][0];
  document.body.dataset.page = page;
  renderHealthSignals();
  if (page === 'home') setAmbient(heroGame()?.game);
  if (page === 'diagnostics') loadHealth();
  if (page === 'activity') loadActivity();
  if (page === 'news') loadInbox();
  if (page === 'settings') {
    loadNewsSettings();
    document.querySelector('#big-screen').checked = document.body.classList.contains('couch');
    loadSchedule();
    loadCaptureFolders();
    loadIgdb();
    loadMame();
    loadDisplays();
    loadSteamSettings();
    loadUpdates();
    loadPortable();
  }
  if (page === 'library' && focus) document.querySelector('#search').focus();
}

// Texto de la última biblioteca aplicada: si la respuesta nueva es idéntica, no se redibuja nada.
let shownText = null;
function applyCatalog(text) {
  const catalog = JSON.parse(text);
  state.games = catalog.games;
  state.lists = catalog.lists || [];
  posterCache.clear();
  state.generatedAt = catalog.generatedAt;
  shownText = text;
  renderSyncStatus();
}
function renderAll() {
  renderHome();
  renderFilters();
  renderLibrary();
  window.dispatchEvent(new Event('gml-library'));
}

// Al abrir, se pinta la última biblioteca guardada (arranque instantáneo) y se pide la actual en paralelo.
export async function load() {
  const firstLoad = !state.games.length;
  const pending = fetch('/api/library').then(
    async (response) => {
      const text = await response.text();
      if (!response.ok) {
        let message = '';
        try {
          message = JSON.parse(text).error;
        } catch {
          /* respuesta que no es JSON */
        }
        throw new Error(message || 'No se pudo cargar la biblioteca (error ' + response.status + ').');
      }
      return text;
    },
    () => {
      throw new Error('No se pudo conectar con el launcher. Revisá que la aplicación siga abierta.');
    }
  );
  // Mientras se lee la última biblioteca guardada, un error del pedido no debe quedar como «sin atender».
  pending.catch(() => {});
  if (firstLoad) {
    const saved = await readSnapshot();
    if (saved) {
      try {
        applyCatalog(saved);
        renderAll();
      } catch {
        shownText = null;
      }
    }
  }
  Object.assign(state, { loading: !state.games.length, loadError: '' });
  if (state.loading) renderLibrary();
  try {
    const text = await pending;
    if (text === shownText) return;
    applyCatalog(text);
    saveSnapshot(text);
  } catch (error) {
    if (!state.games.length)
      state.loadError = error.message || 'Revisá que la aplicación siga abierta y volvé a intentarlo.';
    else report('warn', 'No se pudo actualizar la biblioteca: ' + error.message);
  } finally {
    state.loading = false;
  }
  renderAll();
}

// Estado de la última búsqueda de juegos, en palabras relativas y al pie de la barra lateral.
export function renderSyncStatus() {
  const status = document.querySelector('#last-update');
  status.textContent = state.generatedAt
    ? 'Biblioteca actualizada ' + GMLShelves.relativeTime(state.generatedAt)
    : 'Todavía no se buscaron juegos.';
  if (state.generatedAt) status.title = new Date(state.generatedAt).toLocaleString('es-AR');
}

// Compatibilidad con los scripts clásicos (gamepad.js usa notify) y depuración desde la consola.
window.notify = notify;
window.GML = { state, openGamePage, showPage, load };
setupReport();
setupFeedback();
setupLibrary();
setupHome();
setupGamePage();
setupLaunch();
setupSettings();
setupCaptureSettings();
setupPalette();
setupEditor();
setupCouch();
setupUpdates();
setupEvents();
setupActivity();
setupOnboarding();
setupLists();
setupDisplays();
setupNews();
setupGuides();
document
  .querySelectorAll('.nav-item[data-page]')
  .forEach((button) => (button.onclick = () => showPage(button.dataset.page)));

setInterval(renderSyncStatus, 60000);

document.querySelector('#refresh').onclick = async (event) => {
  // currentTarget deja de existir después del primer await; se guarda el botón antes.
  const button = event.currentTarget;
  button.disabled = true;
  button.classList.add('busy');
  document.querySelector('#last-update').textContent = 'Buscando juegos…';
  const notice = notify('Buscando juegos instalados…', { type: 'loading' });
  try {
    await request('/api/scan', { method: 'POST' });
    await load();
    notice.update('Inventario actualizado: ' + state.games.length + ' juegos.', { type: 'success' });
  } catch (error) {
    notice.update(error.message, {
      type: 'error',
      action: { label: 'Reintentar', run: () => document.querySelector('#refresh').click() }
    });
  } finally {
    button.disabled = false;
    button.classList.remove('busy');
    renderSyncStatus();
  }
};

document.querySelector('#open-diagnostics').onclick = () => showPage('diagnostics');

// Al cambiar la configuración de horas jugadas se redibuja lo que las muestra.
window.addEventListener('gml-playtime', () => {
  if (!state.games.length) return;
  renderAll();
  if (state.page === 'activity') loadActivity();
});
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (palette.open) palette.close();
    else openPalette();
  }
  if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
    event.preventDefault();
    showPage('library');
  }
  if (event.key === 'Escape' && state.page === 'library' && !document.querySelector('dialog[open]'))
    setFiltersOpen(false);
  if (event.key === 'Escape' && !launchOverlay.hidden) {
    hideLaunchOverlay();
    return;
  }
  if (event.key === 'Escape' && state.page === 'game' && !document.querySelector('dialog[open]')) closeGamePage();
});

hydrateIcons(document);

initializeSteamUI();

loadSettings();

load();
