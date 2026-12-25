const MAX_CANVAS_DIM = 4096;

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

/**
 * Converts a Blob into a raw base64 string (without data URI prefix).
 *
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read blob as base64'));
    reader.readAsDataURL(blob);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode SVG/image into browser Image'));
    img.src = src;
  });
}

function parseSvgDimensions(svgEl) {
  const viewBoxAttr = svgEl.getAttribute('viewBox');
  if (viewBoxAttr) {
    const parts = viewBoxAttr
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3]) && parts[2] > 0 && parts[3] > 0) {
      return { width: parts[2], height: parts[3] };
    }
  }

  const rawW = parseFloat(svgEl.getAttribute('width') || '');
  const rawH = parseFloat(svgEl.getAttribute('height') || '');
  if (Number.isFinite(rawW) && Number.isFinite(rawH) && rawW > 0 && rawH > 0) {
    return { width: rawW, height: rawH };
  }

  return { width: 800, height: 600 };
}

function canvasToPng(canvas) {
  return new Promise((resolve, reject) => {
    try {
      const pngDataUrl = canvas.toDataURL('image/png');
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) {
          reject(new Error('Canvas toBlob returned null'));
          return;
        }
        const commaIdx = pngDataUrl.indexOf(',');
        const pngBase64 = commaIdx >= 0 ? pngDataUrl.slice(commaIdx + 1) : '';
        resolve({ pngBlob, pngDataUrl, pngBase64 });
      }, 'image/png');
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Renders a Mermaid diagram definition into a crisp 2x PNG (with solid background and padding)
 * using native SVG text (`htmlLabels: false`) so canvas export is never tainted.
 *
 * @param {string} code
 * @param {{ id?: string, theme?: 'light' | 'dark', scale?: number, padding?: number }} [options]
 */
export async function renderMermaidToPng(
  code,
  { id = 'diagram', theme = 'light', scale = 2, padding = 24 } = {}
) {
  if (!window.mermaid) {
    return {
      svg: null,
      pngBlob: null,
      pngDataUrl: null,
      pngBase64: null,
      svgFallback: false,
      width: 0,
      height: 0,
      error: 'Mermaid library is not loaded.',
    };
  }

  const safeId = `skool_mmd_${String(id).replace(/[^a-zA-Z0-9_-]/g, '_')}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  try {
    window.mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: theme === 'dark' ? 'dark' : 'default',
      htmlLabels: false,
      flowchart: { htmlLabels: false },
      class: { htmlLabels: false },
      state: { htmlLabels: false },
    });

    const { svg } = await window.mermaid.render(safeId, code);
    const parser = new DOMParser();
    const doc = parser.parseFromString(svg, 'image/svg+xml');
    const svgEl = doc.documentElement;
    if (!svgEl || svgEl.tagName.toLowerCase() !== 'svg') {
      throw new Error('Mermaid produced invalid SVG output');
    }

    const { width, height } = parseSvgDimensions(svgEl);
    const intrinsicW = Math.max(1, Math.ceil(width));
    const intrinsicH = Math.max(1, Math.ceil(height));

    svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svgEl.setAttribute('width', String(intrinsicW));
    svgEl.setAttribute('height', String(intrinsicH));
    svgEl.style.maxWidth = 'none';

    const serializedSvg = new XMLSerializer().serializeToString(svgEl);
    const svgDataUrl = `data:image/svg+xml;base64,${utf8ToBase64(serializedSvg)}`;

    const totalW = intrinsicW + padding * 2;
    const totalH = intrinsicH + padding * 2;
    const maxDim = Math.max(totalW, totalH);
    const effectiveScale = maxDim * scale > MAX_CANVAS_DIM ? MAX_CANVAS_DIM / maxDim : scale;

    const canvasW = Math.max(1, Math.round(totalW * effectiveScale));
    const canvasH = Math.max(1, Math.round(totalH * effectiveScale));

    const img = await loadImage(svgDataUrl);
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;

    const ctx = canvas.getContext('2d');
    ctx.fillStyle = theme === 'dark' ? '#0f172a' : '#ffffff';
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.drawImage(
      img,
      padding * effectiveScale,
      padding * effectiveScale,
      intrinsicW * effectiveScale,
      intrinsicH * effectiveScale
    );

    try {
      const { pngBlob, pngDataUrl, pngBase64 } = await canvasToPng(canvas);
      return {
        svg: serializedSvg,
        pngBlob,
        pngDataUrl,
        pngBase64,
        svgFallback: false,
        width: canvasW,
        height: canvasH,
        error: null,
      };
    } catch (canvasErr) {
      if (canvasErr?.name === 'SecurityError' || /tainted/i.test(String(canvasErr?.message))) {
        return {
          svg: serializedSvg,
          pngBlob: null,
          pngDataUrl: null,
          pngBase64: null,
          svgFallback: true,
          width: canvasW,
          height: canvasH,
          error: null,
        };
      }
      throw canvasErr;
    }
  } catch (err) {
    const leftover = document.getElementById(`d${safeId}`);
    if (leftover) leftover.remove();
    return {
      svg: null,
      pngBlob: null,
      pngDataUrl: null,
      pngBase64: null,
      svgFallback: false,
      width: 0,
      height: 0,
      error: err?.message || 'Failed to render Mermaid diagram',
    };
  }
}

/**
 * Converts a Blob or data URL image into a PNG Blob suitable for ClipboardItem.
 *
 * @param {Blob | string} blobOrDataUrl
 * @returns {Promise<Blob>}
 */
export async function imageBlobToPng(blobOrDataUrl) {
  if (blobOrDataUrl instanceof Blob && blobOrDataUrl.type === 'image/png') {
    return blobOrDataUrl;
  }

  let objectUrl = null;
  const src =
    blobOrDataUrl instanceof Blob ? (objectUrl = URL.createObjectURL(blobOrDataUrl)) : String(blobOrDataUrl);

  try {
    const img = await loadImage(src);
    const width = Math.max(1, img.naturalWidth || img.width || 1);
    const height = Math.max(1, img.naturalHeight || img.height || 1);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, width, height);
    const { pngBlob } = await canvasToPng(canvas);
    return pngBlob;
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * Copies a PNG Blob to the system clipboard so it can be pasted straight into Skool.
 *
 * @param {Blob} pngBlob
 */
export async function copyPngBlobToClipboard(pngBlob) {
  if (!navigator.clipboard || typeof navigator.clipboard.write !== 'function' || typeof ClipboardItem === 'undefined') {
    throw new Error('Image clipboard copy is not supported in this browser context');
  }
  const normalized = await imageBlobToPng(pngBlob);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': normalized })]);
}
