// ============================================================================
// CONFIGURAÇÃO DO SERVIDOR BACKEND
// ============================================================================
// Ao publicar no GitHub Pages, coloque aqui a URL do seu servidor na nuvem:
// Exemplo: const API_URL = 'https://lsu-tv-servidor.onrender.com';
// Deixe vazio ('') quando rodar no mesmo endereço do backend.
const API_URL = 'https://lsu-tv-backend.onrender.com';

// ============================================================================
// REFERÊNCIAS DE ELEMENTOS DA INTERFACE
// ============================================================================
const channelHeaderTitle = document.getElementById('channel-header-title');
const headerSignalStatus = document.getElementById('header-signal-status');
const headerSignalLabel = document.getElementById('header-signal-label');

const tvViewport = document.getElementById('tv-viewport');
const tvPlayer = document.getElementById('tv-player');
const noSignalScreen = document.getElementById('no-signal-screen');
const staticCanvas = document.getElementById('static-canvas');
const reconnectCountdownEl = document.getElementById('reconnect-countdown');
const standbyScreen = document.getElementById('standby-screen');
const powerOffScreen = document.getElementById('power-off-screen');
const unmuteOverlay = document.getElementById('unmute-overlay');
const channelOsd = document.getElementById('channel-osd');
const osdProgramTitle = document.getElementById('osd-program-title');

const powerBtn = document.getElementById('power-btn');
const powerBtnLabel = document.getElementById('power-btn-label');
const muteBtn = document.getElementById('mute-btn');
const muteBtnLabel = document.getElementById('mute-btn-label');
const volIconOn = document.getElementById('vol-icon-on');
const volIconMuted = document.getElementById('vol-icon-muted');
const volumeSlider = document.getElementById('volume-slider');
const fullscreenBtn = document.getElementById('fullscreen-btn');
const fullscreenBtnLabel = document.getElementById('fullscreen-btn-label');

const nowTitleEl = document.getElementById('now-title');
const nowTimecodeEl = document.getElementById('now-timecode');

// Admin oculto
const adminModal = document.getElementById('admin-modal');
const adminCloseBtn = document.getElementById('admin-close-btn');
const adminStorageInfo = document.getElementById('admin-storage-info');
const adminSetupForm = document.getElementById('admin-setup-form');
const setupPasswordInput = document.getElementById('setup-password-input');
const adminUploadForm = document.getElementById('admin-upload-form');
const adminPasswordInput = document.getElementById('admin-password-input');
const adminTitleInput = document.getElementById('admin-title-input');
const adminFileInput = document.getElementById('admin-file-input');
const uploadProgressWrap = document.getElementById('upload-progress-wrap');
const uploadProgressPct = document.getElementById('upload-progress-pct');
const uploadProgressFill = document.getElementById('upload-progress-fill');
const adminFeedback = document.getElementById('admin-feedback');
const adminUploadBtn = document.getElementById('admin-upload-btn');
const adminListBtn = document.getElementById('admin-list-btn');
const adminLibraryWrap = document.getElementById('admin-library-wrap');
const adminReshuffleBtn = document.getElementById('admin-reshuffle-btn');
const adminVideoList = document.getElementById('admin-video-list');

// ============================================================================
// ESTADO DA TV
// ============================================================================
const RECONNECT_INTERVAL_MS = 3000;
const SYNC_POLL_INTERVAL_MS = 10000;

let tvIsOn = true;
let isMuted = false;
let currentVolume = 0.85;
let isServerOnline = false;
let currentVideoId = null;
let currentVideoDuration = 0;

let reconnectTimer = null;
let countdownTimer = null;
let staticAnimFrame = null;
let osdTimer = null;
let nextTrackTimer = null;
let adminSessionToken = '';

// ============================================================================
// UTILITÁRIOS
// ============================================================================
function getBaseApiUrl() {
  return API_URL.replace(/\/+$/, '');
}

function resolveMediaUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  return `${getBaseApiUrl()}${url.startsWith('/') ? '' : '/'}${url}`;
}

function formatTimecode(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = sec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function setHeaderSignal(mode, labelText) {
  headerSignalStatus.classList.remove('signal-live', 'signal-standby', 'signal-offline');
  if (mode === 'live') headerSignalStatus.classList.add('signal-live');
  else if (mode === 'standby') headerSignalStatus.classList.add('signal-standby');
  else headerSignalStatus.classList.add('signal-offline');
  headerSignalLabel.textContent = labelText;
}

function showOsd(title) {
  if (!tvIsOn || !title) return;
  osdProgramTitle.textContent = title;
  channelOsd.classList.remove('hidden');
  if (osdTimer) clearTimeout(osdTimer);
  osdTimer = setTimeout(() => {
    channelOsd.classList.add('hidden');
  }, 3800);
}

// ============================================================================
// ANIMAÇÃO DE CHUVISCO RETRÔ (CANVAS) QUANDO FORA DO AR
// ============================================================================
function startStaticNoise() {
  if (staticAnimFrame) return;
  const ctx = staticCanvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  const w = 320;
  const h = 180;
  staticCanvas.width = w;
  staticCanvas.height = h;
  const imgData = ctx.createImageData(w, h);
  const buf32 = new Uint32Array(imgData.data.buffer);
  let lastDraw = 0;

  function renderNoise(timestamp) {
    staticAnimFrame = requestAnimationFrame(renderNoise);
    if (timestamp - lastDraw < 45) return;
    lastDraw = timestamp;

    for (let i = 0; i < buf32.length; i++) {
      const shade = (Math.random() * 190) | 0;
      buf32[i] = (255 << 24) | (shade << 16) | (shade << 8) | shade;
    }
    ctx.putImageData(imgData, 0, 0);

    if (Math.random() < 0.22) {
      const tearY = Math.floor(Math.random() * h);
      const tearH = 2 + Math.floor(Math.random() * 5);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(0, tearY, w, tearH);
    }
  }

  staticAnimFrame = requestAnimationFrame(renderNoise);
}

function stopStaticNoise() {
  if (staticAnimFrame) {
    cancelAnimationFrame(staticAnimFrame);
    staticAnimFrame = null;
  }
}

// ============================================================================
// CONTROLE DE TELAS
// ============================================================================
function setTvScreenMode(mode) {
  noSignalScreen.classList.add('hidden');
  standbyScreen.classList.add('hidden');
  powerOffScreen.classList.add('hidden');

  if (mode !== 'offline') {
    stopStaticNoise();
  }

  if (mode === 'power-off') {
    powerOffScreen.classList.remove('hidden');
    unmuteOverlay.classList.add('hidden');
    channelOsd.classList.add('hidden');
    setHeaderSignal('offline', 'TV DESLIGADA');
  } else if (mode === 'offline') {
    noSignalScreen.classList.remove('hidden');
    unmuteOverlay.classList.add('hidden');
    startStaticNoise();
    setHeaderSignal('offline', 'FORA DO AR');
  } else if (mode === 'standby') {
    standbyScreen.classList.remove('hidden');
    unmuteOverlay.classList.add('hidden');
    setHeaderSignal('standby', 'EM ESPERA');
  } else if (mode === 'playing') {
    setHeaderSignal('live', 'NO AR');
  }
}

// ============================================================================
// SINTONIZAÇÃO E SINCRONIZAÇÃO COM O SERVIDOR 24/7
// ============================================================================
async function safePlayVideo() {
  if (!tvIsOn) return;
  tvPlayer.volume = currentVolume;
  tvPlayer.muted = isMuted;

  try {
    await tvPlayer.play();
    if (!isMuted) {
      unmuteOverlay.classList.add('hidden');
    }
  } catch {
    tvPlayer.muted = true;
    try {
      await tvPlayer.play();
      if (!isMuted) {
        unmuteOverlay.classList.remove('hidden');
      }
    } catch {
      // Ignora enquanto carrega
    }
  }
}

function renderNowPlayingBar(data) {
  if (!data || !data.online) {
    nowTitleEl.textContent = 'Sinal interrompido — reconectando...';
    nowTimecodeEl.textContent = '--:-- / --:--';
    return;
  }

  if (data.status === 'standby' || !data.nowPlaying) {
    nowTitleEl.textContent = 'Aguardando entrada de programação';
    nowTimecodeEl.textContent = '00:00 / 00:00';
    return;
  }

  const nowP = data.nowPlaying;
  nowTitleEl.textContent = nowP.title;
  currentVideoDuration = nowP.duration;
  updateLiveTimecodeUi(nowP.currentTime, nowP.duration);
}

function updateLiveTimecodeUi(currentSec, durationSec) {
  const dur = Math.max(1, Number(durationSec) || 1);
  const cur = Math.min(dur, Math.max(0, Number(currentSec) || 0));
  nowTimecodeEl.textContent = `${formatTimecode(cur)} / ${formatTimecode(dur)}`;
}

function scheduleNextTrackFetch(remainingSec) {
  if (nextTrackTimer) clearTimeout(nextTrackTimer);
  const delayMs = Math.max(800, Math.round((remainingSec + 0.25) * 1000));
  nextTrackTimer = setTimeout(() => {
    if (tvIsOn) syncWithServer(true);
  }, delayMs);
}

function enterOfflineMode() {
  isServerOnline = false;
  currentVideoId = null;

  if (nextTrackTimer) {
    clearTimeout(nextTrackTimer);
    nextTrackTimer = null;
  }

  tvPlayer.pause();
  tvPlayer.removeAttribute('src');
  tvPlayer.load();

  if (tvIsOn) {
    setTvScreenMode('offline');
  }
  renderNowPlayingBar(null);
  scheduleReconnectLoop();
}

function scheduleReconnectLoop() {
  if (reconnectTimer) return;
  let secondsLeft = 3;
  reconnectCountdownEl.textContent = `Reconectando em ${secondsLeft}s...`;

  countdownTimer = setInterval(() => {
    secondsLeft = secondsLeft > 1 ? secondsLeft - 1 : 3;
    reconnectCountdownEl.textContent = `Reconectando em ${secondsLeft}s...`;
  }, 1000);

  reconnectTimer = setInterval(() => {
    syncWithServer(true);
  }, RECONNECT_INTERVAL_MS);
}

function stopReconnectLoop() {
  if (reconnectTimer) {
    clearInterval(reconnectTimer);
    reconnectTimer = null;
  }
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
}

async function syncWithServer(forceSeek = false) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  const reqStarted = performance.now();

  try {
    const resp = await fetch(`${getBaseApiUrl()}/api/tv/now`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }

    const data = await resp.json();
    if (!data || !data.online) {
      throw new Error('Resposta inválida do servidor');
    }

    const rttCompensationSec = (performance.now() - reqStarted) / 2000;
    isServerOnline = true;
    stopReconnectLoop();
    renderNowPlayingBar(data);

    if (!tvIsOn) {
      setTvScreenMode('power-off');
      return;
    }

    if (data.status === 'standby' || !data.nowPlaying) {
      currentVideoId = null;
      tvPlayer.pause();
      tvPlayer.removeAttribute('src');
      tvPlayer.load();
      setTvScreenMode('standby');
      return;
    }

    setTvScreenMode('playing');
    const nowP = data.nowPlaying;
    const expectedTime = Math.min(
      Math.max(0, nowP.duration - 0.3),
      nowP.currentTime + rttCompensationSec
    );

    scheduleNextTrackFetch(nowP.remainingSec);

    if (currentVideoId !== nowP.id) {
      currentVideoId = nowP.id;
      const mediaUrl = resolveMediaUrl(nowP.url);
      showOsd(nowP.title);

      tvPlayer.src = mediaUrl;
      tvPlayer.load();

      const onMetadata = () => {
        tvPlayer.removeEventListener('loadedmetadata', onMetadata);
        if (!tvIsOn) return;
        try {
          tvPlayer.currentTime = expectedTime;
        } catch {}
        safePlayVideo();
      };
      tvPlayer.addEventListener('loadedmetadata', onMetadata);
    } else {
      const drift = Math.abs((tvPlayer.currentTime || 0) - expectedTime);
      if (forceSeek || drift > 1.8) {
        try {
          tvPlayer.currentTime = expectedTime;
        } catch {}
      }
      if (tvPlayer.paused && tvIsOn) {
        safePlayVideo();
      }
    }
  } catch {
    clearTimeout(timeout);
    enterOfflineMode();
  }
}

tvPlayer.addEventListener('pause', () => {
  if (tvIsOn && isServerOnline && currentVideoId && !tvPlayer.ended) {
    safePlayVideo();
  }
});

tvPlayer.addEventListener('ended', () => {
  if (tvIsOn && isServerOnline) {
    syncWithServer(true);
  }
});

tvPlayer.addEventListener('error', () => {
  if (tvIsOn && isServerOnline) {
    setTimeout(() => syncWithServer(true), 1200);
  }
});

tvPlayer.addEventListener('timeupdate', () => {
  if (tvIsOn && isServerOnline && currentVideoId && currentVideoDuration > 0) {
    updateLiveTimecodeUi(tvPlayer.currentTime, currentVideoDuration);
  }
});

tvViewport.addEventListener('contextmenu', (e) => e.preventDefault());

// ============================================================================
// CONTROLES PERMITIDOS: LIGAR/DESLIGAR, VOLUME/MUTAR, TELA CHEIA
// ============================================================================
function updateVolumeUi() {
  volIconOn.classList.toggle('hidden', isMuted || currentVolume === 0);
  volIconMuted.classList.toggle('hidden', !(isMuted || currentVolume === 0));
  muteBtnLabel.textContent = isMuted || currentVolume === 0 ? 'Ativar Som' : 'Mutar';
}

powerBtn.addEventListener('click', () => {
  tvIsOn = !tvIsOn;
  if (tvIsOn) {
    powerBtn.classList.remove('is-off');
    powerBtn.classList.add('is-on');
    powerBtnLabel.textContent = 'Desligar TV';
    syncWithServer(true);
  } else {
    powerBtn.classList.remove('is-on');
    powerBtn.classList.add('is-off');
    powerBtnLabel.textContent = 'Ligar TV';
    if (nextTrackTimer) clearTimeout(nextTrackTimer);
    tvPlayer.pause();
    tvPlayer.removeAttribute('src');
    tvPlayer.load();
    currentVideoId = null;
    setTvScreenMode('power-off');
  }
});

muteBtn.addEventListener('click', () => {
  isMuted = !isMuted;
  tvPlayer.muted = isMuted;
  if (!isMuted) {
    unmuteOverlay.classList.add('hidden');
    if (currentVolume === 0) {
      currentVolume = 0.7;
      volumeSlider.value = '0.7';
      tvPlayer.volume = 0.7;
    }
    if (tvIsOn && tvPlayer.paused && currentVideoId) {
      safePlayVideo();
    }
  }
  updateVolumeUi();
});

volumeSlider.addEventListener('input', () => {
  currentVolume = Number(volumeSlider.value);
  tvPlayer.volume = currentVolume;
  if (currentVolume > 0 && isMuted) {
    isMuted = false;
    tvPlayer.muted = false;
    unmuteOverlay.classList.add('hidden');
  }
  updateVolumeUi();
});

unmuteOverlay.addEventListener('click', () => {
  isMuted = false;
  tvPlayer.muted = false;
  tvPlayer.volume = currentVolume > 0 ? currentVolume : 0.85;
  unmuteOverlay.classList.add('hidden');
  updateVolumeUi();
  safePlayVideo();
});

fullscreenBtn.addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) {
      if (tvViewport.requestFullscreen) {
        await tvViewport.requestFullscreen();
      } else if (typeof tvViewport['webkitRequestFullscreen'] === 'function') {
        tvViewport['webkitRequestFullscreen']();
      }
    } else {
      await document.exitFullscreen();
    }
  } catch {
    // Ignora caso o navegador bloqueie
  }
});

document.addEventListener('fullscreenchange', () => {
  const isFull = Boolean(document.fullscreenElement);
  fullscreenBtnLabel.textContent = isFull ? 'Sair da Tela Cheia' : 'Tela Cheia';
});

// ============================================================================
// SISTEMA DE ADMIN ESCONDIDO (5 CLIQUES NO TÍTULO OU CTRL + SHIFT + A)
// ============================================================================
let headerClickCount = 0;
let headerClickResetTimer = null;

channelHeaderTitle.addEventListener('click', () => {
  headerClickCount++;
  if (headerClickResetTimer) clearTimeout(headerClickResetTimer);
  headerClickResetTimer = setTimeout(() => {
    headerClickCount = 0;
  }, 1800);

  if (headerClickCount >= 5) {
    headerClickCount = 0;
    clearTimeout(headerClickResetTimer);
    openAdminModal();
  }
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
    e.preventDefault();
    openAdminModal();
  } else if (e.key === 'Escape' && !adminModal.classList.contains('hidden')) {
    closeAdminModal();
  }
});

function setAdminFeedback(message, isError = false) {
  adminFeedback.textContent = message;
  adminFeedback.classList.remove('hidden', 'is-ok', 'is-err');
  adminFeedback.classList.add(isError ? 'is-err' : 'is-ok');
}

function clearAdminFeedback() {
  adminFeedback.classList.add('hidden');
  adminFeedback.textContent = '';
}

async function openAdminModal() {
  adminModal.classList.remove('hidden');
  clearAdminFeedback();

  try {
    const resp = await fetch(`${getBaseApiUrl()}/api/admin/status`);
    if (resp.ok) {
      const info = await resp.json();
      const storageLabel =
        info.storageMode === 'cloudinary'
          ? 'Armazenamento em nuvem (Cloudinary)'
          : 'Armazenamento local do servidor';
      adminStorageInfo.textContent = `Rotação aleatória · ${storageLabel}`;

      if (!info.configured) {
        adminSetupForm.classList.remove('hidden');
        adminUploadForm.classList.add('hidden');
        setupPasswordInput.focus();
        return;
      }
    }
  } catch {
    setAdminFeedback('Não foi possível conectar ao servidor para verificar o status.', true);
  }

  adminSetupForm.classList.add('hidden');
  adminUploadForm.classList.remove('hidden');
  adminPasswordInput.focus();
}

function closeAdminModal() {
  adminModal.classList.add('hidden');
}

adminCloseBtn.addEventListener('click', closeAdminModal);
adminModal.addEventListener('click', (e) => {
  if (e.target === adminModal) closeAdminModal();
});

adminSetupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAdminFeedback();
  const password = setupPasswordInput.value.trim();
  if (password.length < 6) {
    setAdminFeedback('A senha precisa ter pelo menos 6 caracteres.', true);
    return;
  }
  try {
    const resp = await fetch(`${getBaseApiUrl()}/api/admin/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error || 'Erro ao configurar senha.');
    }
    adminSessionToken = data.token || '';
    adminPasswordInput.value = password;
    adminSetupForm.classList.add('hidden');
    adminUploadForm.classList.remove('hidden');
    setAdminFeedback('Senha configurada! Agora você já pode enviar vídeos .mp4.');
  } catch (err) {
    setAdminFeedback(err.message, true);
  }
});

function readLocalVideoDuration(file) {
  return new Promise((resolve) => {
    const tempVideo = document.createElement('video');
    tempVideo.preload = 'metadata';
    const objUrl = URL.createObjectURL(file);
    tempVideo.onloadedmetadata = () => {
      const dur = Number.isFinite(tempVideo.duration) ? tempVideo.duration : 0;
      URL.revokeObjectURL(objUrl);
      resolve(dur);
    };
    tempVideo.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve(0);
    };
    tempVideo.src = objUrl;
  });
}

adminUploadForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAdminFeedback();

  const password = adminPasswordInput.value;
  const title = adminTitleInput.value.trim();
  const file = adminFileInput.files && adminFileInput.files[0];

  if (!password) {
    setAdminFeedback('Informe a senha secreta do administrador.', true);
    return;
  }
  if (!file) {
    setAdminFeedback('Selecione um arquivo de vídeo .mp4.', true);
    return;
  }
  if (!file.name.toLowerCase().endsWith('.mp4')) {
    setAdminFeedback('Por favor, envie apenas arquivos com extensão .mp4.', true);
    return;
  }

  adminUploadBtn.disabled = true;
  uploadProgressWrap.classList.remove('hidden');
  uploadProgressPct.textContent = '0%';
  uploadProgressFill.style.width = '0%';

  try {
    const detectedDuration = await readLocalVideoDuration(file);
    const formData = new FormData();
    formData.append('password', password);
    formData.append('title', title || file.name.replace(/\.mp4$/i, ''));
    if (detectedDuration > 0) {
      formData.append('duration', String(detectedDuration.toFixed(2)));
    }
    formData.append('video', file);

    await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${getBaseApiUrl()}/api/admin/upload`);
      xhr.setRequestHeader('X-Admin-Password', password);
      if (adminSessionToken) {
        xhr.setRequestHeader('Authorization', `Bearer ${adminSessionToken}`);
      }

      xhr.upload.addEventListener('progress', (ev) => {
        if (ev.lengthComputable) {
          const pct = Math.round((ev.loaded / ev.total) * 100);
          uploadProgressPct.textContent = `${pct}%`;
          uploadProgressFill.style.width = `${pct}%`;
        }
      });

      xhr.addEventListener('load', () => {
        try {
          const resJson = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(resJson);
          } else {
            reject(new Error(resJson.error || `Erro HTTP ${xhr.status}`));
          }
        } catch {
          reject(new Error(`Resposta inválida (${xhr.status})`));
        }
      });

      xhr.addEventListener('error', () => {
        reject(new Error('Falha de rede ao enviar vídeo para o servidor.'));
      });

      xhr.send(formData);
    });

    setAdminFeedback('Vídeo enviado e adicionado à rotação da LSU TV!');
    adminTitleInput.value = '';
    adminFileInput.value = '';
    syncWithServer(false);
    if (!adminLibraryWrap.classList.contains('hidden')) {
      loadAdminVideoLibrary();
    }
  } catch (err) {
    setAdminFeedback(err.message || 'Erro ao enviar o vídeo.', true);
  } finally {
    adminUploadBtn.disabled = false;
    setTimeout(() => {
      uploadProgressWrap.classList.add('hidden');
    }, 1200);
  }
});

async function getAdminAuthHeaders() {
  const password = adminPasswordInput.value;
  if (!adminSessionToken && password) {
    const loginResp = await fetch(`${getBaseApiUrl()}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const loginData = await loginResp.json();
    if (!loginResp.ok) {
      throw new Error(loginData.error || 'Senha incorreta.');
    }
    adminSessionToken = loginData.token || '';
  }
  const headers = {};
  if (adminSessionToken) headers['Authorization'] = `Bearer ${adminSessionToken}`;
  if (password) headers['X-Admin-Password'] = password;
  return headers;
}

async function loadAdminVideoLibrary() {
  clearAdminFeedback();
  try {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch(`${getBaseApiUrl()}/api/admin/videos`, { headers });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error || 'Não autorizado.');
    }

    adminLibraryWrap.classList.remove('hidden');
    adminVideoList.replaceChildren();

    const videos = Array.isArray(data.videos) ? data.videos : [];
    if (videos.length === 0) {
      const li = document.createElement('li');
      li.className = 'upnext-empty';
      li.textContent = 'Nenhum vídeo cadastrado ainda.';
      adminVideoList.appendChild(li);
      return;
    }

    videos.forEach((v) => {
      const li = document.createElement('li');
      li.className = 'admin-video-row';

      const infoDiv = document.createElement('div');
      infoDiv.className = 'admin-video-info';

      const nameDiv = document.createElement('div');
      nameDiv.className = 'admin-video-name';
      nameDiv.textContent = v.id === data.nowPlayingId ? `▶ ${v.title}` : v.title;

      const durDiv = document.createElement('div');
      durDiv.className = 'admin-video-dur';
      durDiv.textContent = formatTimecode(v.duration);

      infoDiv.appendChild(nameDiv);
      infoDiv.appendChild(durDiv);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'admin-del-btn';
      delBtn.textContent = 'Remover';
      delBtn.addEventListener('click', () => deleteAdminVideo(v.id));

      li.appendChild(infoDiv);
      li.appendChild(delBtn);
      adminVideoList.appendChild(li);
    });
  } catch (err) {
    setAdminFeedback(err.message, true);
  }
}

async function deleteAdminVideo(id) {
  try {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch(`${getBaseApiUrl()}/api/admin/videos/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Erro ao remover vídeo.');
    setAdminFeedback('Vídeo removido da programação.');
    loadAdminVideoLibrary();
    syncWithServer(true);
  } catch (err) {
    setAdminFeedback(err.message, true);
  }
}

adminListBtn.addEventListener('click', loadAdminVideoLibrary);

adminReshuffleBtn.addEventListener('click', async () => {
  try {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch(`${getBaseApiUrl()}/api/admin/reshuffle`, {
      method: 'POST',
      headers,
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Erro ao embaralhar fila.');
    setAdminFeedback('Fila embaralhada novamente!');
    syncWithServer(false);
  } catch (err) {
    setAdminFeedback(err.message, true);
  }
});

// ============================================================================
// INICIALIZAÇÃO
// ============================================================================
updateVolumeUi();
syncWithServer(true);

setInterval(() => {
  if (tvIsOn && isServerOnline) {
    syncWithServer(false);
  }
}, SYNC_POLL_INTERVAL_MS);
