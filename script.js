const canvas = document.getElementById("portraitCanvas");
const ctx = canvas.getContext("2d", { alpha: false });
const statusEl = document.getElementById("status");
const replayBtn = document.getElementById("replayBtn");
const recordBtn = document.getElementById("recordBtn");
const stopBtn = document.getElementById("stopBtn");

const photo = new Image();
photo.src = "assets/portrait.webp";

const DIGITS = "0123456789";
const CELL = 7; // smaller cells = more portrait detail; 7 is a good quality/performance balance
const FORM_MS = 3000;
const HOLD_MS = 1700;
const ZOOM_MS = 2600;
const SCATTER_MS = 2600;
const LOOP_MS = FORM_MS + HOLD_MS + ZOOM_MS + SCATTER_MS;

let W = 1280, H = 720, particles = [], startAt = performance.now();
let raf = 0, recorder = null, chunks = [], isRecording = false;

function fitCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const rect = canvas.getBoundingClientRect();
  W = Math.max(960, Math.round(rect.width * dpr));
  H = Math.round(W * 9 / 16);
  canvas.width = W;
  canvas.height = H;
  buildPortrait();
}

function buildPortrait() {
  if (!photo.complete || !photo.naturalWidth) return;

  const cols = Math.floor(W / CELL);
  const rows = Math.floor(H / CELL);
  const sample = document.createElement("canvas");
  sample.width = cols;
  sample.height = rows;
  const sctx = sample.getContext("2d", { willReadFrequently: true });

  // Center crop with a slight upward bias to keep the face well framed.
  const targetRatio = cols / rows;
  const sourceRatio = photo.naturalWidth / photo.naturalHeight;
  let sx = 0, sy = 0, sw = photo.naturalWidth, sh = photo.naturalHeight;
  if (sourceRatio > targetRatio) {
    sw = photo.naturalHeight * targetRatio;
    sx = (photo.naturalWidth - sw) / 2;
  } else {
    sh = photo.naturalWidth / targetRatio;
    sy = Math.max(0, (photo.naturalHeight - sh) * 0.18);
  }
  sctx.drawImage(photo, sx, sy, sw, sh, 0, 0, cols, rows);
  const pixels = sctx.getImageData(0, 0, cols, rows).data;

  particles = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const k = (y * cols + x) * 4;
      const r = pixels[k], g = pixels[k + 1], b = pixels[k + 2];
      const lum = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255;
      // Bright face areas become softer digits; dark hair/background areas become brighter.
      const ink = Math.max(0.12, Math.min(1, 1.12 - lum * 0.92));
      const tx = (x + 0.5) * CELL;
      const ty = (y + 0.5) * CELL;
      const angle = Math.random() * Math.PI * 2;
      const distance = Math.max(W, H) * (0.42 + Math.random() * 0.65);
      particles.push({
        x: tx, y: ty,
        fromX: W / 2 + Math.cos(angle) * distance,
        fromY: H / 2 + Math.sin(angle) * distance,
        toX: W / 2 + (tx - W / 2),
        toY: H / 2 + (ty - H / 2),
        digit: DIGITS[(x * 7 + y * 13 + Math.floor(Math.random() * 10)) % 10],
        ink,
        phase: Math.random() * Math.PI * 2
      });
    }
  }
}

function clamp01(v) { return Math.max(0, Math.min(1, v)); }
function smooth(v) { v = clamp01(v); return v * v * (3 - 2 * v); }

function render(now) {
  const t = (now - startAt) % LOOP_MS;
  let progress, phase, zoom = 1;

  if (t < FORM_MS) {
    progress = smooth(t / FORM_MS);
    phase = "01 / PARTICLE FORMATION";
  } else if (t < FORM_MS + HOLD_MS) {
    progress = 1;
    phase = "02 / HIGH-DETAIL PORTRAIT";
  } else if (t < FORM_MS + HOLD_MS + ZOOM_MS) {
    progress = 1;
    const z = (t - FORM_MS - HOLD_MS) / ZOOM_MS;
    zoom = 1 + 0.28 * (0.5 - 0.5 * Math.cos(z * Math.PI * 2));
    phase = "03 / CINEMATIC ZOOM";
  } else {
    const z = (t - FORM_MS - HOLD_MS - ZOOM_MS) / SCATTER_MS;
    progress = 1 - smooth(z);
    phase = "02 / PARTICLE DISPERSION";
  }
  statusEl.textContent = phase;

  ctx.fillStyle = "#030405";
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-W / 2, -H / 2);

  const glow = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, H * 0.72);
  glow.addColorStop(0, "rgba(115,125,128,0.13)");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.font = `${CELL + 1}px "Courier New", monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const x = p.fromX + (p.toX - p.fromX) * progress;
    const y = p.fromY + (p.toY - p.fromY) * progress;
    const flicker = 0.84 + 0.16 * Math.sin(now * 0.003 + p.phase);
    const a = (0.16 + p.ink * 0.84) * flicker * (0.3 + 0.7 * progress);
    const shade = Math.round(115 + p.ink * 135);
    ctx.fillStyle = `rgba(${shade},${shade},${shade},${a})`;
    ctx.fillText(p.digit, x, y);
  }
  ctx.restore();

  // Very subtle monochrome film grain.
  ctx.fillStyle = "rgba(255,255,255,0.025)";
  for (let i = 0; i < 90; i++) {
    ctx.fillRect(Math.random() * W, Math.random() * H, 1, 1);
  }
  raf = requestAnimationFrame(render);
}

function replay() {
  cancelAnimationFrame(raf);
  startAt = performance.now();
  raf = requestAnimationFrame(render);
}

photo.onload = () => { fitCanvas(); replay(); };
window.addEventListener("resize", fitCanvas);
replayBtn.addEventListener("click", replay);

recordBtn.addEventListener("click", () => {
  if (!canvas.captureStream || !window.MediaRecorder) {
    alert("Please use the latest Google Chrome or Microsoft Edge to record the animation.");
    return;
  }
  const stream = canvas.captureStream(30);
  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
    ? "video/webm;codecs=vp9" : "video/webm";
  chunks = [];
  recorder = new MediaRecorder(stream, { mimeType });
  recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: "video/webm" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "gf-digital-number-portrait.webm";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    recordBtn.disabled = false;
    stopBtn.disabled = true;
    isRecording = false;
    statusEl.textContent = "VIDEO SAVED";
  };
  recorder.start();
  isRecording = true;
  recordBtn.disabled = true;
  stopBtn.disabled = false;
  statusEl.textContent = "RECORDING — click stop when ready";
});
stopBtn.addEventListener("click", () => {
  if (isRecording && recorder && recorder.state !== "inactive") recorder.stop();
});
