// local-ai.js
// Offline AI for QuizMe — Transformers.js v3
// Single-pass loading with real AbortController cancellation, WebGPU preferred with WASM fallback.

import { pipeline, TextStreamer, env } from '[https://cdn.jsdelivr.net/npm/@huggingface/transformers@3](https://cdn.jsdelivr.net/npm/@huggingface/transformers@3)';

env.allowLocalModels = false;
env.useBrowserCache = true;

const MODEL_PRIMARY = 'onnx-community/Qwen2.5-0.5B-Instruct';
const MODEL_FALLBACK = 'HuggingFaceTB/SmolLM2-135M-Instruct';
const CACHE_NAME = 'transformers-cache';

let generator = null;
let currentModel = null;
let currentDevice = null;
let loadingPromise = null;
let cancelled = false;
let loadSessionId = 0;
let activeAbortController = null;

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  var units = ['B', 'KB', 'MB', 'GB'];
  var i = 0;
  var v = bytes;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return v.toFixed(1) + ' ' + units[i];
}

export function checkDeviceMemoryWarning() {
  var mem = navigator.deviceMemory || 4;
  var cores = navigator.hardwareConcurrency || 2;
  if (mem <= 2 || cores <= 2) {
    return 'جهازك بإمكانيات محدودة؛ أول تحميل للنموذج المحلي قد يستغرق وقتًا أو يفضل WASM.';
  }
  return null;
}

export async function detectRuntimeBackend() {
  if (typeof navigator === 'undefined' || !navigator.gpu) return 'wasm';
  try {
    var adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return 'wasm';
    return 'webgpu';
  } catch (e) {
    return 'wasm';
  }
}

function createProgressTracker(onProgress, state, sessionId, signal) {
  return function (p) {
    if (cancelled || sessionId !== loadSessionId || (signal && signal.aborted) || !onProgress || !p) return;
    if (p.status === 'ready') {
      onProgress({
        percent: 100,
        phase: 'ready',
        file: p.file || '',
        sessionId: sessionId
      });
      return;
    }
    if (p.status === 'done' && p.file) {
      state.doneFiles[p.file] = true;
      return;
    }
    var key = p.file || 'model';
    if (typeof p.total === 'number' && p.total > 0) {
      state.files[key] = {
        loaded: typeof p.loaded === 'number' ? p.loaded : 0,
        total: p.total
      };
    }
    var loadedSum = 0;
    var totalSum = 0;
    Object.keys(state.files).forEach(function (k) {
      loadedSum += state.files[k].loaded;
      totalSum += state.files[k].total;
    });
    var percent;
    if (totalSum > 0) {
      percent = Math.round((loadedSum / totalSum) * 100);
    } else if (typeof p.progress === 'number') {
      percent = Math.round(Math.max(0, Math.min(1, p.progress)) * 100);
    }
    if (typeof percent === 'number') {
      percent = Math.max(0, Math.min(100, percent));
    }
    onProgress({
      percent: percent,
      phase: p.status || 'loading',
      file: p.file || '',
      sessionId: sessionId
    });
  };
}

async function loadOnce(modelId, device, onProgress, sessionId, signal) {
  var state = { files: {}, doneFiles: {} };
  var cb = createProgressTracker(onProgress, state, sessionId, signal);
  return await pipeline('text-generation', modelId, {
    device: device,
    dtype: 'q4',
    progress_callback: cb
  });
}

export async function initLocalModel(onProgress) {
  if (generator) {
    if (onProgress) onProgress({ percent: 100, phase: 'done', file: currentModel || '', sessionId: loadSessionId });
    return { ready: true, backend: currentDevice, model: currentModel };
  }
  if (loadingPromise) {
    return await loadingPromise;
  }

  var sessionId = ++loadSessionId;
  activeAbortController = new AbortController();
  var signal = activeAbortController.signal;

  loadingPromise = (async function () {
    cancelled = false;
    var backend = await detectRuntimeBackend();
    var mem = navigator.deviceMemory || 4;

    var candidates = backend === 'webgpu' && mem >= 4
      ? [
          { id: MODEL_PRIMARY, device: 'webgpu' },
          { id: MODEL_FALLBACK, device: 'wasm' }
        ]
      : [
          { id: MODEL_FALLBACK, device: 'wasm' },
          { id: MODEL_PRIMARY, device: 'wasm' }
        ];

    var errors = [];

    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      if (cancelled || sessionId !== loadSessionId || signal.aborted) {
        if (onProgress) onProgress({ percent: 0, phase: 'cancelled', file: c.id, sessionId: sessionId });
        return { cancelled: true, error: 'تم إلغاء التحميل.' };
      }
      try {
        if (onProgress && sessionId === loadSessionId) {
          onProgress({ percent: 0, phase: 'start', file: c.id + ' (' + c.device + ')', sessionId: sessionId });
        }
        var pipe = await loadOnce(c.id, c.device, onProgress, sessionId, signal);
        if (cancelled || sessionId !== loadSessionId || signal.aborted) {
          if (onProgress) onProgress({ percent: 0, phase: 'cancelled', file: c.id, sessionId: sessionId });
          return { cancelled: true, error: 'تم إلغاء التحميل.' };
        }
        generator = pipe;
        currentModel = c.id;
        currentDevice = c.device;
        if (onProgress && sessionId === loadSessionId) {
          onProgress({ percent: 100, phase: 'done', file: c.id + ' (' + c.device + ')', sessionId: sessionId });
        }
        return { ready: true, backend: currentDevice, model: currentModel };
      } catch (err) {
        if (cancelled || sessionId !== loadSessionId || signal.aborted) {
          if (onProgress) onProgress({ percent: 0, phase: 'cancelled', file: c.id, sessionId: sessionId });
          return { cancelled: true, error: 'تم إلغاء التحميل.' };
        }
        var detail = (err && err.message) || String(err);
        errors.push(c.id + '/' + c.device + ': ' + detail);
        generator = null;
      }
    }

    if (onProgress) onProgress({ percent: 0, phase: 'error', file: '', sessionId: sessionId });
    return {
      ready: false,
      error: errors.join(' | ') || 'تعذر تحميل النموذج المحلي.'
    };
  })();

  try {
    return await loadingPromise;
  } finally {
    loadingPromise = null;
    activeAbortController = null;
  }
}

export async function streamLocalReply(messages, onToken) {
  if (!generator) {
    throw new Error('النموذج المحلي غير محمّل بعد. اضغط زر «تحميل / تفعيل النموذج» أولاً.');
  }
  var full = '';
  var streamer = new TextStreamer(generator.tokenizer, {
    skip_prompt: true,
    callback_function: function (text) {
      full += text;
      if (onToken) onToken(full);
    }
  });
  await generator(messages, {
    max_new_tokens: 384,
    temperature: 0.7,
    do_sample: true,
    top_p: 0.9,
    streamer: streamer
  });
  return { text: full, backend: currentDevice, model: currentModel };
}

export async function getLocalCacheUsageBytes() {
  try {
    var cacheBytes = 0;
    if ('caches' in window && await caches.has(CACHE_NAME)) {
      var cache = await caches.open(CACHE_NAME);
      var keys = await cache.keys();
      for (var i = 0; i < keys.length; i++) {
        try {
          var res = await cache.match(keys[i]);
          if (res) {
            var blob = await res.clone().blob();
            if (blob && blob.size > 0) cacheBytes += blob.size;
          }
        } catch (_) {}
      }
    }
    var storageEstimateBytes = 0;
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      var est = await navigator.storage.estimate();
      if (est && typeof est.usage === 'number' && est.usage > 0) {
        storageEstimateBytes = est.usage;
      }
    }
    return { cacheBytes: cacheBytes, storageEstimateBytes: storageEstimateBytes };
  } catch (e) {
    return { cacheBytes: 0, storageEstimateBytes: 0 };
  }
}

export function cancelLocalModelLoad() {
  loadSessionId++;
  cancelled = true;
  loadingPromise = null;
  if (activeAbortController) {
    try { activeAbortController.abort(new DOMException('Cancelled', 'AbortError')); } catch (_) {}
    activeAbortController = null;
  }
  return true;
}

export async function purgeLocalAiCache() {
  cancelLocalModelLoad();
  generator = null;
  currentModel = null;
  currentDevice = null;
  try {
    if ('caches' in window) {
      await caches.delete(CACHE_NAME);
    }
  } catch (e) {
    console.warn('purgeLocalAiCache error:', e);
  }
  return await getLocalCacheUsageBytes();
}