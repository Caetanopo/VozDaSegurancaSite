/**
 * Script global: rolagem suave, cabeçalho, menu, player da rádio,
 * vídeo do drone no hero, modais e carregamento sob demanda do estúdio 3D.
 */
import { detectTier } from './perf';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.documentElement;
const tier = detectTier();

// Rolagem NATIVA (roda fora da thread principal = sempre fluida, mesmo em aparelhos fracos).
// Sem bibliotecas de "smooth scroll", que disputam a CPU com o 3D e o vídeo.
const lenis = null as { stop(): void; start(): void } | null;

function scrollToEl(el: Element) {
  el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
}

// ------------------------------------------------------------ menu mobile
const menuBtn = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
const menu = document.querySelector<HTMLElement>('[data-menu]');
function setMenu(open: boolean) {
  root.classList.toggle('menu-open', open);
  document.body.style.overflow = open ? 'hidden' : '';
  menuBtn?.setAttribute('aria-expanded', String(open));
  menu?.setAttribute('aria-hidden', String(!open));
  if (open) lenis?.stop();
  else lenis?.start();
}
menuBtn?.addEventListener('click', () => setMenu(!root.classList.contains('menu-open')));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && root.classList.contains('menu-open')) setMenu(false);
});

// girou o tablet ou alargou a janela com o menu aberto: fecha e destrava a rolagem
matchMedia('(min-width: 1100px)').addEventListener('change', (e) => e.matches && setMenu(false));

// links internos (#ancora) com rolagem suave
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
  if (!a) return;
  const id = a.getAttribute('href')!;
  if (id.length < 2) return;
  const el = document.querySelector(id);
  if (!el) return;
  e.preventDefault();
  if (root.classList.contains('menu-open')) setMenu(false);
  scrollToEl(el);
});

// ------------------------------------------------------------ cabeçalho
const header = document.querySelector<HTMLElement>('[data-header]');
let lastY = window.scrollY;
function onScroll() {
  const y = window.scrollY;
  header?.classList.toggle('is-scrolled', y > 30);
  const goingDown = y > lastY + 4;
  const goingUp = y < lastY - 4;
  if (goingDown && y > 400 && !root.classList.contains('menu-open')) header?.classList.add('is-hidden');
  else if (goingUp) header?.classList.remove('is-hidden');
  lastY = y;
}
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

// ------------------------------------------------------------ rádio ao vivo
const audio = new Audio();
audio.preload = 'none';
let playing = false;
const radioBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-radio-toggle]'));
function setRadioUI(state: 'idle' | 'loading' | 'playing') {
  document.querySelector('.player')?.classList.toggle('is-playing', state === 'playing');
  radioBtns.forEach((b) => {
    b.classList.toggle('is-playing', state === 'playing');
    b.setAttribute('aria-pressed', String(state === 'playing'));
    const label = b.querySelector('[data-radio-label]');
    if (label)
      label.textContent =
        state === 'playing' ? b.dataset.labelPause! : state === 'loading' ? b.dataset.labelLoading! : b.dataset.labelPlay!;
  });
}
function stopRadio() {
  playing = false;
  audio.pause();
  audio.removeAttribute('src'); // libera o stream (não consome dados do ouvinte)
  audio.load();
  setRadioUI('idle');
}
// pausa vinda de fora (ligação, fone desconectado, tela de bloqueio) ou queda do stream
audio.addEventListener('pause', () => playing && stopRadio());
audio.addEventListener('error', () => audio.getAttribute('src') && stopRadio());
audio.addEventListener('waiting', () => playing && setRadioUI('loading'));
audio.addEventListener('playing', () => playing && setRadioUI('playing'));
radioBtns.forEach((b) =>
  b.addEventListener('click', async () => {
    // tocando ou ainda conectando: o segundo toque cancela
    if (playing || audio.getAttribute('src')) return stopRadio();
    setRadioUI('loading');
    audio.src = b.dataset.stream!;
    try {
      await audio.play();
      playing = true;
      setRadioUI('playing');
    } catch {
      stopRadio();
    }
  }),
);

// ------------------------------------------------------------ vídeo do drone no fundo do hero
// MP4 próprio (decodificado pela placa de vídeo, quase zero de CPU). O player do YouTube
// como fundo foi abandonado: mesmo pausado ele consome CPU o tempo todo e travava o 3D.
const heroVideo = document.querySelector<HTMLVideoElement>('[data-hero-video]');
const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
if (heroVideo && !reduced && !conn?.saveData && tier !== 'low') {
  let started = false;
  const play = () => heroVideo.play().catch(() => {});
  heroVideo.addEventListener('playing', () => {
    heroVideo.classList.add('is-playing');
    heroVideo.parentElement?.classList.add('video-on');
  });
  // toca só enquanto o topo está na tela
  new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return heroVideo.pause();
    if (!started) {
      started = true;
      heroVideo.src = heroVideo.dataset.src!;
    }
    play();
  }).observe(heroVideo);
}

// ------------------------------------------------------------ modal do filme
const videoModal = document.querySelector<HTMLDialogElement>('[data-video-modal]');
const videoFrame = document.querySelector<HTMLElement>('[data-video-frame]');
document.querySelectorAll<HTMLButtonElement>('[data-video-open]').forEach((b) =>
  b.addEventListener('click', () => {
    if (!videoModal || !videoFrame) return;
    const id = b.dataset.videoOpen;
    videoFrame.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1&modestbranding=1" title="Voz da Segurança — drone 4K" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    videoModal.showModal();
    lenis?.stop();
  }),
);
function closeVideo() {
  if (!videoModal) return;
  videoModal.close();
}
videoModal?.addEventListener('close', () => {
  if (videoFrame) videoFrame.innerHTML = '';
  lenis?.start();
});
videoModal?.addEventListener('click', (e) => {
  if (e.target === videoModal) closeVideo();
});
document.querySelector('[data-video-close]')?.addEventListener('click', closeVideo);

// ------------------------------------------------------------ fotos em tela cheia
const lb = document.querySelector<HTMLDialogElement>('[data-lightbox-dialog]');
const lbImg = document.querySelector<HTMLImageElement>('[data-lightbox-img]');
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>('a[data-lightbox]');
  if (!a || !lb || !lbImg) return;
  e.preventDefault();
  lbImg.src = a.href;
  lbImg.alt = a.querySelector('img')?.alt ?? '';
  lb.showModal();
  lenis?.stop();
});
lb?.addEventListener('close', () => lenis?.start());
lb?.addEventListener('click', (e) => {
  if (e.target === lb || (e.target as Element).closest('[data-lightbox-close]')) lb.close();
});

// ------------------------------------------------------------ entrada suave das seções
const rvEls = document.querySelectorAll<HTMLElement>('.rv');
if (reduced || !('IntersectionObserver' in window)) {
  rvEls.forEach((el) => el.classList.add('in'));
} else {
  const rvIO = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          rvIO.unobserve(e.target);
        }
      }),
    { rootMargin: '0px 0px -8% 0px' },
  );
  rvEls.forEach((el) => rvIO.observe(el));
}

// ------------------------------------------------------------ "tocando agora" da rádio
const player = document.querySelector<HTMLElement>('[data-radio-meta]');
if (player) {
  const trackEl = player.querySelector<HTMLElement>('[data-radio-track]');
  const artistEl = player.querySelector<HTMLElement>('[data-radio-artist]');
  const programEl = player.querySelector<HTMLElement>('[data-radio-program]');
  const coverEl = player.querySelector<HTMLImageElement>('[data-radio-cover]');
  const defaultCover = coverEl?.src;
  type Meta = { current_track?: { name?: string; title?: string; cover?: string; image?: string }; program?: { name?: string; title?: string } };
  const refresh = async () => {
    try {
      const res = await fetch(player.dataset.radioMeta!, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as Meta;
      const full = data.current_track?.name || data.current_track?.title;
      if (full && trackEl) {
        const parts = full.split(' - ');
        const artist = parts.length > 1 ? parts[0].trim() : 'Voz da Segurança';
        const song = parts.length > 1 ? parts.slice(1).join(' - ').trim() : full;
        trackEl.textContent = song;
        trackEl.title = song;
        if (artistEl) artistEl.textContent = artist;
      }
      const prog = data.program?.name || data.program?.title;
      if (prog && programEl) programEl.textContent = prog;
      const cover = data.current_track?.cover || data.current_track?.image;
      if (coverEl && cover && coverEl.src !== cover) {
        coverEl.onerror = () => defaultCover && (coverEl.src = defaultCover);
        coverEl.removeAttribute('srcset');
        coverEl.src = cover;
      }
    } catch {
      /* sem metadados: mantém os textos padrão */
    }
  };
  const metaIO = new IntersectionObserver(([e]) => {
    if (e.isIntersecting) {
      refresh();
      metaIO.disconnect();
      setInterval(() => !document.hidden && refresh(), 20000);
    }
  });
  metaIO.observe(player);
}

// ------------------------------------------------------------ programação: destaca o programa de hoje
const today = new Date().getDay();
document.querySelectorAll<HTMLElement>('.show[data-day]').forEach((el) => {
  if (Number(el.dataset.day) === today) el.classList.add('is-today');
});

// ------------------------------------------------------------ última transmissão do YouTube
// Mesma lógica do site antigo (ao vivo agora → última live → último vídeo longo), mas a consulta
// roda no servidor (/api/youtube/latest), que guarda a chave e economiza a cota da API.
// O player é o original do YouTube. Até o clique, mostra só a capa no mesmo visual: o player
// carregado fica rodando escondido na página e rouba processamento do estúdio 3D.
const liveCard = document.querySelector<HTMLElement>('[data-live-card]');
if (liveCard) {
  const title = document.querySelector<HTMLElement>('[data-live-title]');
  const badge = document.querySelector<HTMLElement>('[data-live-badge]');
  const embed = (src: string) => {
    const f = document.createElement('iframe');
    f.src = src;
    f.title = 'Voz da Segurança — YouTube';
    f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen';
    f.allowFullscreen = true;
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    liveCard.replaceChildren(f);
  };
  let restore: (() => void) | null = null;
  const facade = (src: string, label: string, thumb?: string) => {
    restore = () => facade(src, label, thumb);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'yt-facade';
    b.setAttribute('aria-label', `${liveCard.dataset.labelPlay || 'Play'}: ${label}`);
    if (thumb) {
      const img = document.createElement('img');
      img.alt = '';
      img.decoding = 'async';
      img.src = `https://i.ytimg.com/vi/${thumb}/maxresdefault.jpg`;
      // vídeo sem capa em alta: o YouTube devolve um quadro cinza de 120 px
      img.onload = () => img.naturalWidth <= 120 && (img.src = `https://i.ytimg.com/vi/${thumb}/hqdefault.jpg`);
      b.append(img);
    }
    const t = document.createElement('span');
    t.className = 'yt-title';
    t.textContent = label;
    b.append(t);
    b.insertAdjacentHTML(
      'beforeend',
      '<svg class="yt-play" viewBox="0 0 68 48" aria-hidden="true"><path d="M66.5 7.7a8.6 8.6 0 0 0-6-6C55.2.3 34 .3 34 .3s-21.2 0-26.5 1.4a8.6 8.6 0 0 0-6 6C.1 13 .1 24 .1 24s0 11 1.4 16.3a8.6 8.6 0 0 0 6 6C12.8 47.7 34 47.7 34 47.7s21.2 0 26.5-1.4a8.6 8.6 0 0 0 6-6C67.9 35 67.9 24 67.9 24s0-11-1.4-16.3Z"/><path fill="#fff" d="M45 24 27 14v20z"/></svg>',
    );
    b.addEventListener('click', () => embed(`${src}${src.includes('?') ? '&' : '?'}autoplay=1`), { once: true });
    liveCard.replaceChildren(b);
  };
  const load = () =>
    fetch('/api/youtube/latest')
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((data: { videoId?: string; title?: string; isLive?: boolean } | null) => {
        if (!data?.videoId) {
          // sem a API: lista dos envios mais recentes do canal
          facade(`https://www.youtube.com/embed/videoseries?list=${liveCard.dataset.uploads}&rel=0`, 'Voz da Segurança · YouTube');
          return;
        }
        facade(`https://www.youtube.com/embed/${data.videoId}?rel=0`, data.title || 'Voz da Segurança · YouTube', data.videoId);
        if (title && data.title) title.textContent = data.title;
        if (data.isLive) {
          document.querySelector('.live-head')?.classList.add('is-live');
          if (badge) badge.textContent = liveCard.dataset.labelLive!;
        }
      });
  let requested = false;
  new IntersectionObserver(
    ([e]) => {
      if (e.isIntersecting) {
        if (!requested) {
          requested = true;
          load();
        }
      } else if (restore && liveCard.querySelector('iframe')) {
        // saiu de perto da tela com o player aberto: volta para a capa (libera o estúdio 3D)
        restore();
      }
    },
    { rootMargin: '700px 0px' },
  ).observe(liveCard);
}

// ------------------------------------------------------------ mapa do Google
// Carrega quando o contato se aproxima e é descarregado quando fica longe: o Google Maps
// continua rodando mesmo fora da tela e faz o estúdio 3D engasgar.
const mapFrame = document.querySelector<HTMLIFrameElement>('iframe[data-map-src]');
if (mapFrame) {
  let mapOn = false;
  new IntersectionObserver(
    ([e]) => {
      if (e.isIntersecting === mapOn) return;
      mapOn = e.isIntersecting;
      mapFrame.src = mapOn ? mapFrame.dataset.mapSrc! : 'about:blank';
    },
    { rootMargin: '700px 0px' },
  ).observe(mapFrame);
}

// ------------------------------------------------------------ formulário → WhatsApp
const waForm = document.querySelector<HTMLFormElement>('[data-wa-form]');
waForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const fd = new FormData(waForm);
  const get = (k: string) => String(fd.get(k) ?? '').trim();
  const err = waForm.querySelector<HTMLElement>('[data-form-error]');
  if (!get('name') || !get('message')) {
    if (err) {
      err.textContent = waForm.dataset.required!;
      err.hidden = false;
    }
    (waForm.querySelector(get('name') ? '[name=message]' : '[name=name]') as HTMLElement | null)?.focus();
    return;
  }
  if (err) err.hidden = true;
  const ds = waForm.dataset;
  const lines = [
    ds.intro,
    '',
    `*${ds.lName}:* ${get('name')}`,
    get('phone') && `*${ds.lPhone}:* ${get('phone')}`,
    get('company') && `*${ds.lCompany}:* ${get('company')}`,
    `*${ds.lService}:* ${get('service')}`,
    '',
    `*${ds.lMessage}:*`,
    get('message'),
  ].filter((l): l is string => typeof l === 'string' && l !== '');
  const text = lines.join('\n').replace(/\n(\*)/g, '\n$1');
  window.open(`https://wa.me/${ds.wa}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
});

// ------------------------------------------------------------ WhatsApp flutuante (some no topo e no tour 3D)
const waFloat = document.querySelector<HTMLElement>('[data-wa-float]');
if (waFloat) {
  const studioEl = document.querySelector('#estudio');
  let inStudio = false;
  if (studioEl) {
    new IntersectionObserver(([e]) => {
      inStudio = e.isIntersecting;
      updateFloat();
    }).observe(studioEl);
  }
  let atEnd = false; // no fim da página o botão cobria o rodapé (que já tem WhatsApp)
  const footEnd = document.querySelector('.foot-bottom');
  if (footEnd) {
    new IntersectionObserver(([e]) => {
      atEnd = e.isIntersecting;
      updateFloat();
    }).observe(footEnd);
  }
  const updateFloat = () =>
    waFloat.classList.toggle('is-visible', window.scrollY > window.innerHeight * 0.8 && !inStudio && !atEnd);
  window.addEventListener('scroll', updateFloat, { passive: true });
  updateFloat();
}

// ------------------------------------------------------------ faixas arrastáveis (galeria)
// No celular o dedo já rola; no computador, arrastar com o mouse e as setas fazem o mesmo.
document.querySelectorAll<HTMLElement>('[data-drag-scroll]').forEach((strip) => {
  const wrap = strip.parentElement!;
  const prev = wrap.querySelector<HTMLButtonElement>('[data-strip-prev]');
  const next = wrap.querySelector<HTMLButtonElement>('[data-strip-next]');
  const step = () => (strip.firstElementChild as HTMLElement | null)?.offsetWidth ?? strip.clientWidth * 0.8;
  const updateNav = () => {
    const max = strip.scrollWidth - strip.clientWidth - 2;
    if (prev) prev.disabled = strip.scrollLeft <= 2;
    if (next) next.disabled = strip.scrollLeft >= max;
  };
  prev?.addEventListener('click', () => strip.scrollBy({ left: -step() - 14, behavior: 'smooth' }));
  next?.addEventListener('click', () => strip.scrollBy({ left: step() + 14, behavior: 'smooth' }));
  strip.addEventListener('scroll', updateNav, { passive: true });
  updateNav();

  let startX = 0;
  let startLeft = 0;
  let moved = 0;
  let down = false;
  strip.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    down = true;
    moved = 0;
    startX = e.clientX;
    startLeft = strip.scrollLeft;
  });
  window.addEventListener('pointermove', (e) => {
    if (!down) return;
    const dx = e.clientX - startX;
    moved = Math.max(moved, Math.abs(dx));
    if (moved > 5) strip.classList.add('is-dragging');
    strip.scrollLeft = startLeft - dx;
  });
  const end = () => {
    if (!down) return;
    down = false;
    if (!strip.classList.contains('is-dragging')) return;
    // solta e encaixa na foto mais próxima
    const w = step() + 14;
    const target = Math.round(strip.scrollLeft / w) * w;
    strip.classList.remove('is-dragging');
    strip.scrollTo({ left: target, behavior: 'smooth' });
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('blur', end);
  // um arraste não deve abrir a foto
  strip.addEventListener('click', (e) => {
    if (moved > 5) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
});

// galeria chegando na tela: carrega todas as fotos, para não aparecerem vazias ao arrastar
document.querySelectorAll<HTMLElement>('[data-drag-scroll]').forEach((strip) => {
  const io = new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting) return;
      strip.querySelectorAll('img').forEach((img) => (img.loading = 'eager'));
      io.disconnect();
    },
    { rootMargin: '400px 0px' },
  );
  io.observe(strip);
});

// ------------------------------------------------------------ animações contínuas param fora da tela
const offIo = new IntersectionObserver((entries) =>
  entries.forEach((e) => e.target.classList.toggle('is-offscreen', !e.isIntersecting)),
);
document.querySelectorAll('[data-pause-offscreen]').forEach((el) => offIo.observe(el));

// ------------------------------------------------------------ estúdio 3D (carrega sob demanda)
const studio = document.querySelector<HTMLElement>('[data-studio]');
if (studio) {
  const hasWebGL = (() => {
    try {
      return !!document.createElement('canvas').getContext('webgl2');
    } catch {
      return false;
    }
  })();
  if (!hasWebGL) {
    studio.classList.add('no-webgl', 'is-ready');
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        import('./studio3d')
          .then((m) => m.initStudio(studio))
          .catch((err) => {
            console.error(err);
            studio.classList.add('no-webgl', 'is-ready');
          });
      },
      { rootMargin: '60% 0px' },
    );
    io.observe(studio);
  }
}
