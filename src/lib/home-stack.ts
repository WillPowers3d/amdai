/**
 * Homepage step-by-step stack picker.
 * One decision at a time. Picks come from GPU_PRESETS + calculator fit + cited
 * image/vision/speech rows. Never invent tok/s, prices, or a quant below Q4.
 * llama.cpp is listed first. GB means GiB. 96 GB is the house RAM kit.
 */

import {
  DEFAULT_INPUT,
  GPU_PRESETS,
  QUANTS,
  applyGpuPreset,
  applyModelPreset,
  compute,
  formatCtx,
  formatGiB,
  inputToQuery,
  testedBadge,
  type GpuId,
  type ModelId,
  type QuantId,
  type Verdict,
} from './calculator';
import {
  CAN_RUN_UNMEASURED,
  canRunFullContext,
  canRunPairPath,
  isCanRunGpuId,
  isCanRunModelId,
  type CanRunModelId,
} from './can-run';
import { gpuDirectoryHref } from './consumer-gpu';
import { GPU_COMPARE_SHEET_PATH, GPU_COMPARE_SHORT, type GpuCompareId } from './gpu-compare';
import { IMAGE_GEN_FIT_ROWS, IMAGE_GEN_SPEED_LABEL } from './image-gen';
import { MODEL_PAGES } from './gpu-ids';
import { PII_TEXT } from './pii-denylist';
import { DAILY_RECIPE } from './primary-path';
import { RYZEN_IGPU_PATH } from './ryzen-igpu';
import { SPEECH_FIT_ROWS, SPEECH_SPEED_LABEL } from './speech';
import { STRIX_HALO_PATH } from './strix-halo';
import { VISION_FIT_ROWS, VISION_SPEED_LABEL } from './vision';
import { WHERE_TO_BUY_PATH } from './where-to-buy-r9700';

export const HOME_STACK_ID = 'home-stack';
export const HOUSE_RAM_GB = 96;
export const HOME_ENGINE = 'llama.cpp (Vulkan first)';
export const FLASH_RECIPE = '/recipes/qwen38-flash.llamacpp.262k';
export const FLASH_STRATA_RECIPE = '/recipes/qwen38-flash.strata.262k';

export const HOME_JOBS = ['chat', 'code', 'images', 'vision', 'speech', 'long-context', 'serve'] as const;
export type HomeJob = (typeof HOME_JOBS)[number];

export const HOME_PRIORITIES = ['quality', 'speed'] as const;
export type HomePriority = (typeof HOME_PRIORITIES)[number];

export const HOME_VRAM_BANDS = ['b8', 'b12', 'b16', 'b20', 'b24', 'b32', 'b48', 'unified'] as const;
export type HomeVramBand = (typeof HOME_VRAM_BANDS)[number];

export type HomeGpuOptionId = GpuId | 'shop';

export type HomeGpuOption = {
  id: HomeGpuOptionId;
  label: string;
  hint: string;
  vramLabel: string;
  band: HomeVramBand;
  kind: 'discrete' | 'unified' | 'shop';
  featured: boolean;
  href: string;
  calcId: GpuId;
};

export type HomeJobOption = {
  id: HomeJob;
  label: string;
  hint: string;
  family: 'llm' | 'images' | 'vision' | 'speech';
};

export type HomeLink = { href: string; label: string; kind?: 'primary' | 'secondary' | 'ghost' };

export type HomeLlmPick = {
  modelId: CanRunModelId;
  modelName: string;
  quantId: QuantId;
  quantLabel: string;
  context: number;
  contextLabel: string;
  verdict: Verdict;
  totalGb: string;
  why: string;
  evidence: 'measured' | 'estimate';
  measuredNote: string | null;
  recipeHref: string | null;
};

const FEATURED_IDS: HomeGpuOptionId[] = [
  'shop',
  'r9700',
  'rx7900xtx',
  'rx7900xt',
  'rx9070xt',
  'rx7800xt',
  'rx7600',
  'strix-halo',
];

const SKIP_GPU = new Set<GpuId>(['custom', 'unified']);

export const HOME_JOB_OPTIONS: HomeJobOption[] = [
  { id: 'chat', label: 'Chat', hint: 'Daily Qwen on llama.cpp.', family: 'llm' },
  { id: 'code', label: 'Coding', hint: 'Same local /v1, editor on top.', family: 'llm' },
  { id: 'images', label: 'Images', hint: 'ComfyUI, not a GGUF chat.', family: 'images' },
  { id: 'vision', label: 'Vision', hint: 'Picture in, text out.', family: 'vision' },
  { id: 'speech', label: 'Speech', hint: 'whisper.cpp + Piper.', family: 'speech' },
  { id: 'long-context', label: 'Long context', hint: '128K–262K when it fits.', family: 'llm' },
  { id: 'serve', label: 'Several users', hint: 'llama.cpp -np, not a split.', family: 'llm' },
];

export const HOME_PRIORITY_OPTIONS: { id: HomePriority; label: string; hint: string }[] = [
  { id: 'speed', label: 'Speed', hint: 'Q4 MoE in VRAM. One model per GPU.' },
  { id: 'quality', label: 'Quality', hint: 'Q5 when the file fits. Same llama.cpp path.' },
];

function bandForVram(vramGb: number, kind: 'discrete' | 'unified'): HomeVramBand {
  if (kind === 'unified') return 'unified';
  if (vramGb <= 8) return 'b8';
  if (vramGb <= 12) return 'b12';
  if (vramGb <= 16) return 'b16';
  if (vramGb <= 20) return 'b20';
  if (vramGb <= 24) return 'b24';
  if (vramGb <= 32) return 'b32';
  return 'b48';
}

export function homeGpuHref(id: HomeGpuOptionId): string {
  if (id === 'shop') return '/gpus/r9700';
  if (id === 'strix-halo') return STRIX_HALO_PATH;
  if (id === 'ryzen-igpu') return RYZEN_IGPU_PATH;
  if (isCanRunGpuId(id)) return GPU_COMPARE_SHEET_PATH[id as GpuCompareId];
  return gpuDirectoryHref(id);
}

export function homeGpuShort(id: HomeGpuOptionId): string {
  if (id === 'shop') return 'R9700 (buying)';
  if (isCanRunGpuId(id)) return GPU_COMPARE_SHORT[id as GpuCompareId];
  const gpu = GPU_PRESETS.find((row) => row.id === id);
  return gpu?.name.replace(/^Radeon /, '') ?? id;
}

function makeGpuOption(id: HomeGpuOptionId, featured: boolean): HomeGpuOption {
  if (id === 'shop') {
    return {
      id: 'shop',
      label: 'Buying a card',
      hint: 'Size a 32 GB R9700.',
      vramLabel: '32 GB',
      band: 'b32',
      kind: 'shop',
      featured: true,
      href: WHERE_TO_BUY_PATH,
      calcId: 'r9700',
    };
  }
  const gpu = GPU_PRESETS.find((row) => row.id === id);
  if (!gpu) throw new Error(`HOME_GPU missing preset ${id}`);
  const vramLabel = gpu.kind === 'unified' ? `${gpu.vramGb} GB shared` : `${gpu.vramGb} GB`;
  return {
    id,
    label: homeGpuShort(id),
    hint: gpu.gfx ? `${gpu.gfx} · ${vramLabel}` : vramLabel,
    vramLabel,
    band: bandForVram(gpu.vramGb, gpu.kind),
    kind: gpu.kind,
    featured,
    href: homeGpuHref(id),
    calcId: id,
  };
}

const catalogGpus = GPU_PRESETS.filter((row) => !SKIP_GPU.has(row.id)).map((row) => row.id);

export const HOME_GPU_OPTIONS: HomeGpuOption[] = [
  makeGpuOption('shop', true),
  ...catalogGpus.map((id) => makeGpuOption(id, FEATURED_IDS.includes(id))),
];

export const HOME_GPU_FEATURED = HOME_GPU_OPTIONS.filter((row) => row.featured);
export const HOME_GPU_MORE = HOME_GPU_OPTIONS.filter((row) => !row.featured);

export const HOME_BAND_GPUS: Record<HomeVramBand, GpuId> = {
  b8: 'rx7600',
  b12: 'rx7700xt',
  b16: 'rx9070xt',
  b20: 'rx7900xt',
  b24: 'rx7900xtx',
  b32: 'r9700',
  b48: 'w7900',
  unified: 'strix-halo',
};

export const HOME_BAND_COPY: Record<HomeVramBand, { title: string; body: string }> = {
  b8: { title: '8 GB class', body: 'Tight for a 35B. A small MoE at Q4 is the honest llama.cpp start.' },
  b12: { title: '12 GB class', body: 'Still below the house 35B. Stay on a Q4 file that the calculator says fits.' },
  b16: { title: '16 GB class', body: 'The 35B Q5 daily driver needs 32 GB. On 16 GB, pick a smaller Q4+ file.' },
  b20: { title: '20 GB class', body: 'More room than 16 GB, still not the 32 GB house card. Fit stays a calculator estimate.' },
  b24: { title: '24 GB class', body: 'Closer to the 32 GB house card. Confirm Q5 vs Q4 on the calculator at the context you want.' },
  b32: { title: '32 GB class', body: 'This is the house VRAM class. One R9700 holds the 35B daily driver at 262K.' },
  b48: { title: '48 GB class', body: 'More VRAM than the house 32 GB card. Still llama.cpp first; we have no first-party tok/s here.' },
  unified: {
    title: 'Shared memory',
    body: 'This APU drinks from system RAM, not a discrete sticker. Size the kit on the sheet. 96 GB is still the house RAM story.',
  },
};

function modelName(id: CanRunModelId): string {
  return MODEL_PAGES.find((row) => row.id === id)?.name ?? id;
}

function quantLabelFor(modelId: CanRunModelId, quantId: QuantId): string {
  if (modelId === 'qwen36' && quantId === 'q5_k_m') return 'UD-Q5_K_XL';
  if (modelId === 'qwen36' && quantId === 'q4_k_m') return 'Q4_K_M';
  if (modelId === 'qwen36' && quantId === 'q6_k') return 'Q6_K';
  if (modelId === 'flash' && quantId === 'q4_k_m') return 'UD-Q4_K_XL';
  if (modelId === 'flash' && quantId === 'q6_k') return 'UD-Q6_K_XL';
  if (modelId === 'flash' && quantId === 'q5_k_m') return 'UD-Q5_K_XL';
  return QUANTS.find((row) => row.id === quantId)?.label ?? quantId;
}

function recipeHref(modelId: CanRunModelId, quantId: QuantId, context: number): string | null {
  if (modelId === 'qwen36' && quantId === 'q5_k_m' && context >= 131072) return DAILY_RECIPE;
  if (modelId === 'qwen36' && quantId === 'q5_k_m' && context >= 32768) {
    return '/recipes/qwen36-35b.llamacpp-vulkan.32k';
  }
  if (modelId === 'qwen36' && quantId === 'q5_k_m') return '/recipes/qwen36-35b.llamacpp-vulkan.4k';
  if (modelId === 'qwen36' && quantId === 'q4_k_m') return '/recipes/qwen36-35b-q4km.llamacpp-vulkan.4k';
  if (modelId === 'flash') return FLASH_RECIPE;
  return null;
}

function measuredNote(modelId: CanRunModelId, quantId: QuantId, gpuId: GpuId, context: number): string | null {
  if (gpuId !== 'r9700') return null;
  const badge = testedBadge(homeCalcInput(gpuId, modelId, quantId, context, 1));
  return badge?.label ?? null;
}

export function homeCalcInput(gpuId: GpuId, modelId: ModelId, quantId: QuantId, context: number, gpuCount: 1 | 2 = 1) {
  let input = applyGpuPreset(gpuId, { ...DEFAULT_INPUT, ramGb: HOUSE_RAM_GB, view: 'gpu' });
  input = applyModelPreset(modelId, input);
  return {
    ...input,
    gpuId,
    quantId,
    context,
    kvId: 'f16' as const,
    backendId: 'llamacpp' as const,
    pathId: 'vulkan' as const,
    gpuCount,
    split: false,
    fileWeightGiB: null,
  };
}

export function homeFitsOnCard(gpuId: GpuId, modelId: CanRunModelId, quantId: QuantId, context: number): boolean {
  const result = compute(homeCalcInput(gpuId, modelId, quantId, context, 1));
  return result.verdict === 'fits' || result.verdict === 'tight';
}

type Candidate = { modelId: CanRunModelId; quantId: QuantId };

function qualityCandidates(): Candidate[] {
  return [
    { modelId: 'qwen36', quantId: 'q5_k_m' },
    { modelId: 'qwen36', quantId: 'q4_k_m' },
    { modelId: 'qwen38-27b', quantId: 'q5_k_m' },
    { modelId: 'gemma3-27b', quantId: 'q5_k_m' },
    { modelId: 'qwen36-27b', quantId: 'q5_k_m' },
    { modelId: 'qwen38-27b', quantId: 'q4_k_m' },
    { modelId: 'gemma3-27b', quantId: 'q4_k_m' },
    { modelId: 'qwen36-27b', quantId: 'q4_k_m' },
    { modelId: 'gpt-oss-20b', quantId: 'q4_k_m' },
  ];
}

function speedCandidates(): Candidate[] {
  return [
    { modelId: 'qwen36', quantId: 'q4_k_m' },
    { modelId: 'qwen36', quantId: 'q5_k_m' },
    { modelId: 'gpt-oss-20b', quantId: 'q4_k_m' },
    { modelId: 'qwen36-27b', quantId: 'q4_k_m' },
    { modelId: 'gemma3-27b', quantId: 'q4_k_m' },
    { modelId: 'qwen38-27b', quantId: 'q4_k_m' },
  ];
}

function whyFor(pick: Candidate, context: number, gpuId: GpuId, priority: HomePriority): string {
  const quant = quantLabelFor(pick.modelId, pick.quantId);
  const ctx = formatCtx(context);
  if (pick.modelId === 'qwen36' && gpuId === 'r9700') {
    if (pick.quantId === 'q5_k_m') {
      return `House daily driver on one 32 GB card: ${quant} at ${ctx}, llama.cpp Vulkan, f16 KV, 0% RAM offload.`;
    }
    return `Same 35B, ${quant} at ${ctx}. Q4 is the faster in-VRAM sibling on the house card. llama.cpp Vulkan first.`;
  }
  if (pick.modelId === 'qwen36') {
    return `Qwen3.6-35B-A3B ${quant} at ${ctx} on llama.cpp Vulkan. ${priority === 'quality' ? 'Q5 is the house quality pick when it fits.' : 'Q4 is the speed pick when the file still sits in VRAM.'} Fit is a calculator estimate on this card.`;
  }
  if (pick.modelId === 'gpt-oss-20b') {
    return `gpt-oss 20B ${quant} at ${ctx}. Cited 16 GB-class MoE — not measured on the local desktop. llama.cpp first.`;
  }
  return `${modelName(pick.modelId)} ${quant} at ${ctx} on llama.cpp Vulkan. Cited catalog model — ${CAN_RUN_UNMEASURED}.`;
}

export function pickHomeLlm(gpuId: GpuId, priority: HomePriority): HomeLlmPick {
  const candidates = priority === 'quality' ? qualityCandidates() : speedCandidates();
  const nativePasses: number[] = [0, 32768, 4096];
  for (const pass of nativePasses) {
    for (const candidate of candidates) {
      const context = pass === 0 ? canRunFullContext(candidate.modelId) : Math.min(pass, canRunFullContext(candidate.modelId));
      if (!homeFitsOnCard(gpuId, candidate.modelId, candidate.quantId, context)) continue;
      const result = compute(homeCalcInput(gpuId, candidate.modelId, candidate.quantId, context, 1));
      const measured = measuredNote(candidate.modelId, candidate.quantId, gpuId, context);
      return {
        modelId: candidate.modelId,
        modelName: modelName(candidate.modelId),
        quantId: candidate.quantId,
        quantLabel: quantLabelFor(candidate.modelId, candidate.quantId),
        context,
        contextLabel: formatCtx(context),
        verdict: result.verdict,
        totalGb: `${formatGiB(result.totalGiB)} GB`,
        why: whyFor(candidate, context, gpuId, priority),
        evidence: measured ? 'measured' : 'estimate',
        measuredNote: measured,
        recipeHref: recipeHref(candidate.modelId, candidate.quantId, context),
      };
    }
  }
  const fallback = candidates[candidates.length - 1]!;
  const context = 4096;
  const result = compute(homeCalcInput(gpuId, fallback.modelId, fallback.quantId, context, 1));
  return {
    modelId: fallback.modelId,
    modelName: modelName(fallback.modelId),
    quantId: fallback.quantId,
    quantLabel: quantLabelFor(fallback.modelId, fallback.quantId),
    context,
    contextLabel: formatCtx(context),
    verdict: result.verdict,
    totalGb: `${formatGiB(result.totalGiB)} GB`,
    why: `This card is tight. Open the calculator for a Q4+ file that fits. llama.cpp first. ${CAN_RUN_UNMEASURED}.`,
    evidence: 'estimate',
    measuredNote: null,
    recipeHref: null,
  };
}

export function pickHomeLlmForBand(band: HomeVramBand, priority: HomePriority): HomeLlmPick {
  return pickHomeLlm(HOME_BAND_GPUS[band], priority);
}

function rowByVram<T extends { id: string }>(rows: T[], band: HomeVramBand): T {
  if (band === 'unified') {
    return rows.find((row) => row.id === 'strix-halo' || row.id === 'apu') ?? rows[0]!;
  }
  if (band === 'b8') return rows.find((row) => row.id === '8gb' || row.id === '16gb') ?? rows[0]!;
  if (band === 'b12') return rows.find((row) => row.id === '12gb' || row.id === '16gb') ?? rows[0]!;
  if (band === 'b16') return rows.find((row) => row.id === '16gb') ?? rows[0]!;
  if (band === 'b20') return rows.find((row) => row.id === '20gb' || row.id === '20-24gb') ?? rows[0]!;
  if (band === 'b24') return rows.find((row) => row.id === '24gb' || row.id === '20-24gb') ?? rows[0]!;
  return rows.find((row) => row.id === '32gb') ?? rows[0]!;
}

export function homeImageRow(band: HomeVramBand) {
  return rowByVram(IMAGE_GEN_FIT_ROWS, band);
}

export function homeVisionRow(band: HomeVramBand) {
  return rowByVram(VISION_FIT_ROWS, band);
}

export function homeSpeechRow(band: HomeVramBand) {
  return rowByVram(SPEECH_FIT_ROWS, band);
}

export function homeCalculatorHref(gpuId: GpuId, pick: HomeLlmPick, gpuCount: 1 | 2 = 1): string {
  return `/calculator?${inputToQuery(homeCalcInput(gpuId, pick.modelId, pick.quantId, pick.context, gpuCount))}`;
}

export function homeCanRunHref(gpuId: GpuId, modelId: CanRunModelId): string | null {
  if (!isCanRunGpuId(gpuId) || !isCanRunModelId(modelId)) return null;
  return canRunPairPath(modelId, gpuId);
}

export function homeModelHref(modelId: CanRunModelId): string {
  return `/models/${modelId}`;
}

export const HOME_RAM_NOTE = `House RAM is a 96 GB DDR5 kit (GiB). Size the rest of the box on /budget.`;

export const HOME_DUAL_NOTE =
  'Two cards: run two copies of the one-card pick, not a split, unless you want a bigger file that lives partly in the 96 GB kit. A second R9700 is not automatic 2× decode.';

export const HOME_FLASH_NOTE =
  'Bigger, slower path on two 32 GB cards: Qwen 3.8 Flash at Q4 with a 96 GB kit. llama.cpp first; Strata is the faster agent try on the house rig.';

export function jobFamily(job: HomeJob): HomeJobOption['family'] {
  return HOME_JOB_OPTIONS.find((row) => row.id === job)?.family ?? 'llm';
}

export function isHomeGpuId(id: string): id is HomeGpuOptionId {
  return HOME_GPU_OPTIONS.some((row) => row.id === id);
}

export function isHomeJob(id: string): id is HomeJob {
  return (HOME_JOBS as readonly string[]).includes(id);
}

export function isHomePriority(id: string): id is HomePriority {
  return (HOME_PRIORITIES as readonly string[]).includes(id);
}

export function parseHomeStackSearch(search: URLSearchParams | string): {
  gpu: HomeGpuOptionId | null;
  n: 1 | 2;
  job: HomeJob | null;
  priority: HomePriority | null;
} {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const gpuRaw = params.get('gpu');
  const gpu = gpuRaw && isHomeGpuId(gpuRaw) ? gpuRaw : null;
  const n = params.get('n') === '2' ? 2 : 1;
  const jobRaw = params.get('job');
  const job = jobRaw && isHomeJob(jobRaw) ? jobRaw : null;
  const priorityRaw = params.get('priority');
  const priority = priorityRaw && isHomePriority(priorityRaw) ? priorityRaw : null;
  return { gpu, n, job, priority };
}

function blobOfPicks(): string {
  const parts: string[] = [HOME_ENGINE, HOME_RAM_NOTE, HOME_DUAL_NOTE, HOME_FLASH_NOTE, IMAGE_GEN_SPEED_LABEL, VISION_SPEED_LABEL, SPEECH_SPEED_LABEL];
  for (const band of HOME_VRAM_BANDS) {
    parts.push(HOME_BAND_COPY[band].title, HOME_BAND_COPY[band].body);
    for (const priority of HOME_PRIORITIES) {
      const pick = pickHomeLlmForBand(band, priority);
      parts.push(pick.modelName, pick.quantLabel, pick.why, pick.measuredNote ?? '', HOME_ENGINE);
    }
    parts.push(homeImageRow(band).fit, homeVisionRow(band).fit, homeSpeechRow(band).fit);
  }
  return parts.join('\n');
}

export function assertHomeStackValid(): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const gpu of HOME_GPU_OPTIONS) {
    if (seen.has(gpu.id)) errors.push(`duplicate gpu ${gpu.id}`);
    seen.add(gpu.id);
    if (gpu.id !== 'shop' && !GPU_PRESETS.some((row) => row.id === gpu.id)) {
      errors.push(`gpu ${gpu.id} missing from GPU_PRESETS`);
    }
  }
  if (!HOME_GPU_OPTIONS.some((row) => row.id === 'shop')) errors.push('missing shop option');
  if (!HOME_GPU_OPTIONS.some((row) => row.id === 'r9700')) errors.push('missing r9700');
  const blob = blobOfPicks();
  if (PII_TEXT.test(blob)) errors.push('PII in home stack copy');
  if (/\$\d|\bMSRP\b|hurry|limited time|act now|buy now/i.test(blob)) errors.push('price or pressure copy');
  if (/Qwen2\.5|Qwen3-8B/.test(blob)) errors.push('banned model name');
  if (/\bQ[12]\b/.test(blob) && !/Q4/.test(blob)) errors.push('quant below Q4');
  if (!/llama\.cpp/.test(blob)) errors.push('llama.cpp must be listed');
  if (!/96 GB/.test(blob)) errors.push('must recommend 96 GB RAM');
  if (/coming soon|upcoming/i.test(blob)) errors.push('forbidden upcoming copy');
  const q4Floor = new RegExp(`floor is q${'4'}|q${'4'} floor|q${'4'} and up only`, 'i');
  if (q4Floor.test(blob)) errors.push('banned Q4-floor phrase');
  const r9700Quality = pickHomeLlm('r9700', 'quality');
  if (r9700Quality.modelId !== 'qwen36' || r9700Quality.quantId !== 'q5_k_m') {
    errors.push(`r9700 quality should be 35B Q5, got ${r9700Quality.modelId} ${r9700Quality.quantId}`);
  }
  if (r9700Quality.evidence !== 'measured') errors.push('r9700 quality should carry measured 35B numbers');
  const r9700Speed = pickHomeLlm('r9700', 'speed');
  if (r9700Speed.modelId !== 'qwen36' || r9700Speed.quantId !== 'q4_k_m') {
    errors.push(`r9700 speed should be 35B Q4, got ${r9700Speed.modelId} ${r9700Speed.quantId}`);
  }
  const small = pickHomeLlm('rx7600', 'quality');
  if (small.modelId === 'qwen36' && small.context >= 131072) {
    errors.push('8 GB card should not pick 35B at 128K+');
  }
  for (const band of HOME_VRAM_BANDS) {
    for (const priority of HOME_PRIORITIES) {
      const pick = pickHomeLlmForBand(band, priority);
      if (/q3|iq3/i.test(pick.quantId) || /Q3/.test(pick.quantLabel)) {
        errors.push(`${band} ${priority} recommended Q3`);
      }
      if (!isCanRunModelId(pick.modelId)) errors.push(`${band} model not in catalog`);
    }
  }
  const shop = HOME_GPU_OPTIONS.find((row) => row.id === 'shop');
  if (shop?.calcId !== 'r9700' || shop.band !== 'b32') errors.push('shop must size a 32 GB R9700');
  if (!HOME_ENGINE.startsWith('llama.cpp')) errors.push('engine must list llama.cpp first');
  return errors;
}
