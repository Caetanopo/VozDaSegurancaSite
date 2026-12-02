/**
 * Perfil de desempenho do aparelho.
 *
 *  - low:  celulares simples, notebooks antigos, renderização por software → sem vídeo de fundo,
 *          3D a 30 fps, resolução reduzida, sem antisserrilhamento.
 *  - mid:  celulares bons e notebooks com vídeo integrado (Intel/AMD APU) → 3D a 60 fps, sem bloom.
 *  - high: computadores com placa de vídeo dedicada → 3D com brilho (bloom) em meia resolução.
 *
 * O 3D ainda tem um "governador" que rebaixa a qualidade em tempo real se os quadros ficarem lentos.
 */
export type Tier = 'low' | 'mid' | 'high';

let cached: Tier | null = null;

export function gpuName(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return ext ? String(gl!.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  } catch {
    return '';
  }
}

export function detectTier(): Tier {
  if (cached) return cached;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const mem = nav.deviceMemory ?? 8;
  const cores = nav.hardwareConcurrency ?? 8;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const gpu = gpuName().toLowerCase();

  const software = /swiftshader|llvmpipe|basic render|software/.test(gpu);
  const weakGpu = /intel|uhd|hd graphics|iris|radeon\(tm\) graphics|vega [3-8]\b|mali|adreno \(tm\) [3-6]|powervr|apple gpu/.test(gpu);
  // Placas dedicadas conhecidas
  const strongGpu = /nvidia|geforce|rtx|gtx|quadro|radeon rx|radeon pro|apple m[1-9] (pro|max|ultra)/.test(gpu);

  let tier: Tier;
  if (software || mem <= 2 || cores <= 2 || nav.connection?.saveData) tier = 'low';
  else if (coarse) tier = mem >= 6 && cores >= 8 ? 'mid' : 'low';
  else if (strongGpu && mem >= 8 && !weakGpu) tier = 'high';
  else tier = 'mid';

  // Permite forçar pela URL para testes: ?q=low | mid | high
  const forced = new URLSearchParams(location.search).get('q');
  if (forced === 'low' || forced === 'mid' || forced === 'high') tier = forced;

  cached = tier;
  document.documentElement.dataset.tier = tier;
  return tier;
}
