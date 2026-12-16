import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PII_TEXT } from './pii-denylist';
import {
  HOME_BAND_GPUS,
  HOME_DUAL_NOTE,
  HOME_ENGINE,
  HOME_FLASH_NOTE,
  HOME_GPU_OPTIONS,
  HOME_JOB_OPTIONS,
  HOME_PRIORITY_OPTIONS,
  HOME_RAM_NOTE,
  HOME_VRAM_BANDS,
  HOUSE_RAM_GB,
  assertHomeStackValid,
  homeCalculatorHref,
  homeCanRunHref,
  homeFitsOnCard,
  homeGpuHref,
  homeImageRow,
  homeSpeechRow,
  homeVisionRow,
  isHomeGpuId,
  parseHomeStackSearch,
  pickHomeLlm,
  pickHomeLlmForBand,
} from './home-stack';

const here = dirname(fileURLToPath(import.meta.url));

function read(rel: string): string {
  return readFileSync(join(here, rel), 'utf8');
}

describe('homepage stack picker', () => {
  it('keeps picks inside the catalog and house rules', () => {
    assert.deepEqual(assertHomeStackValid(), []);
    assert.equal(HOUSE_RAM_GB, 96);
    assert.match(HOME_ENGINE, /^llama\.cpp/);
    assert.match(HOME_RAM_NOTE, /96 GB/);
    assert.match(HOME_DUAL_NOTE, /two copies/i);
    assert.match(HOME_FLASH_NOTE, /96 GB/);
    assert.equal(HOME_JOB_OPTIONS.length, 7);
    assert.equal(HOME_PRIORITY_OPTIONS.length, 2);
    assert.ok(HOME_GPU_OPTIONS.some((row) => row.id === 'shop' && row.calcId === 'r9700'));
    assert.ok(isHomeGpuId('rx7800xt'));
    assert.equal(isHomeGpuId('custom'), false);
  });

  it('picks the measured 35B on a 32 GB R9700 and a smaller file on 8 GB', () => {
    const quality = pickHomeLlm('r9700', 'quality');
    assert.equal(quality.modelId, 'qwen36');
    assert.equal(quality.quantId, 'q5_k_m');
    assert.equal(quality.quantLabel, 'UD-Q5_K_XL');
    assert.equal(quality.evidence, 'measured');
    assert.match(quality.measuredNote ?? '', /102\.39/);
    assert.equal(quality.recipeHref, '/recipes/qwen36-35b.llamacpp-vulkan.262k');
    assert.ok(homeFitsOnCard('r9700', 'qwen36', 'q5_k_m', 262144));

    const speed = pickHomeLlm('r9700', 'speed');
    assert.equal(speed.modelId, 'qwen36');
    assert.equal(speed.quantId, 'q4_k_m');
    assert.match(speed.measuredNote ?? '', /117\.69/);

    const eight = pickHomeLlm('rx7600', 'quality');
    assert.notEqual(eight.modelId, 'qwen36');
    assert.doesNotMatch(eight.quantLabel, /Q3/);
    assert.equal(eight.evidence, 'estimate');
  });

  it('uses calculator fit per VRAM band and cited media rows', () => {
    for (const band of HOME_VRAM_BANDS) {
      const gpu = HOME_BAND_GPUS[band];
      const pick = pickHomeLlmForBand(band, 'quality');
      assert.equal(pick.modelId, pickHomeLlm(gpu, 'quality').modelId);
      assert.ok(homeImageRow(band).fit);
      assert.ok(homeVisionRow(band).fit);
      assert.ok(homeSpeechRow(band).fit);
      assert.match(homeImageRow(band).speed ?? homeImageRow(band).fit, /estimate|not yet measured/i);
    }
    assert.equal(homeGpuHref('r9700'), '/gpus/r9700');
    assert.equal(homeGpuHref('shop'), '/gpus/r9700');
    assert.equal(homeGpuHref('strix-halo'), '/gpus/strix-halo');
    assert.equal(homeCanRunHref('r9700', 'qwen36'), '/can-run/qwen36-35b-on-r9700');
    assert.equal(homeCanRunHref('ryzen-igpu', 'qwen36'), null);
    assert.match(homeCalculatorHref('r9700', pickHomeLlm('r9700', 'quality')), /\/calculator\?/);
    assert.match(homeCalculatorHref('r9700', pickHomeLlm('r9700', 'quality')), /ram=96/);
    assert.match(homeCalculatorHref('r9700', pickHomeLlm('r9700', 'quality')), /be=llamacpp/);
  });

  it('parses URL picks and stays PII-free on the homepage wiring', () => {
    assert.deepEqual(parseHomeStackSearch('gpu=r9700&n=2&job=code&priority=quality'), {
      gpu: 'r9700',
      n: 2,
      job: 'code',
      priority: 'quality',
    });
    assert.equal(parseHomeStackSearch('gpu=nope').gpu, null);
    const home = read('../pages/index.astro');
    const component = read('../components/HomeStack.astro');
    assert.match(home, /HomeStack/);
    assert.doesNotMatch(home, /RigWizard/);
    assert.match(component, /data-home-stack/);
    assert.match(component, /llama\.cpp/);
    assert.match(component, /96 GB/);
    for (const file of ['../lib/home-stack.ts', '../components/HomeStack.astro', '../pages/index.astro']) {
      const text = read(file);
      assert.doesNotMatch(text, PII_TEXT, file);
      assert.doesNotMatch(text, /\/home\/|\/Users\//, file);
    }
  });
});
