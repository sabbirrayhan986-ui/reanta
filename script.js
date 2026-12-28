const canvas = document.getElementById("portraitCanvas");
const ctx = canvas.getContext("2d", { alpha: false });
const statusEl = document.getElementById("status");
const replayBtn = document.getElementById("replayBtn");
const recordBtn = document.getElementById("recordBtn");
const stopBtn = document.getElementById("stopBtn");

const photo = new Image();
const DIGITS = "0123456789";
const W = 720, H = 1280;
const SAMPLE_COLS = 180, SAMPLE_ROWS = 320;
const CELL_X = W / SAMPLE_COLS, CELL_Y = H / SAMPLE_ROWS;
const FORM_MS = 2800, HOLD_MS = 1700, ZOOM_MS = 3300, SCATTER_MS = 2300;
const LOOP_MS = FORM_MS + HOLD_MS + ZOOM_MS + SCATTER_MS;

let particles = [], startAt = performance.now(), raf = 0;
let recorder = null, chunks = [], recording = false;

canvas.width = W;
canvas.height = H;

function clamp(v, lo=0, hi=1) { return Math.max(lo, Math.min(hi, v)); }
function ease(v) { v = clamp(v); return v*v*(3-2*v); }

function rgbToHsv(r,g,b) {
  r/=255; g/=255; b/=255;
  const max=Math.max(r,g,b), min=Math.min(r,g,b), d=max-min;
  let h=0;
  if (d) {
    if (max===r) h=((g-b)/d)%6;
    else if (max===g) h=(b-r)/d+2;
    else h=(r-g)/d+4;
    h*=60; if(h<0) h+=360;
  }
  return [h, max===0 ? 0 : d/max, max];
}

function preparePortrait() {
  const sample = document.createElement("canvas");
  sample.width = SAMPLE_COLS;
  sample.height = SAMPLE_ROWS;
  const sctx = sample.getContext("2d", { willReadFrequently: true });

  // The supplied portrait is pre-cropped to 9:16 around the full face.
  sctx.drawImage(photo, 0, 0, SAMPLE_COLS, SAMPLE_ROWS);
  const pixels = sctx.getImageData(0, 0, SAMPLE_COLS, SAMPLE_ROWS).data;
  const lum = new Float32Array(SAMPLE_COLS*SAMPLE_ROWS);

  for (let i=0; i<lum.length; i++) {
    const k=i*4, r=pixels[k], g=pixels[k+1], b=pixels[k+2];
    lum[i]=(r*.2126 + g*.7152 + b*.0722)/255;
  }

  particles=[];
  for(let y=1; y<SAMPLE_ROWS-1; y++) {
    for(let x=1; x<SAMPLE_COLS-1; x++) {
      const i=y*SAMPLE_COLS+x;
      const k=i*4, r=pixels[k], g=pixels[k+1], b=pixels[k+2];
      const L=lum[i];
      const gx=Math.abs(lum[i+1]-lum[i-1]);
      const gy=Math.abs(lum[i+SAMPLE_COLS]-lum[i-SAMPLE_COLS]);
      const edge=clamp((gx+gy)*2.8);
      // Keep the original photo's colors while using local contrast to retain facial detail.
      const tone=clamp(0.28 + L*0.58 + edge*0.62);
      const tx=(x+.5)*CELL_X, ty=(y+.5)*CELL_Y;
      const a=Math.random()*Math.PI*2;
      const d=Math.max(W,H)*(.42+Math.random()*.62);
      const digitIndex=Math.round((1-tone)*9);

      // Slightly boost saturation and brightness so the colored digits remain visible.
      const avg=(r+g+b)/3;
      const boost=1.10;
      const cr=Math.round(clamp((avg+(r-avg)*boost+10)/255)*255);
      const cg=Math.round(clamp((avg+(g-avg)*boost+10)/255)*255);
      const cb=Math.round(clamp((avg+(b-avg)*boost+10)/255)*255);

      particles.push({
        x:tx, y:ty,
        sx:W/2+Math.cos(a)*d,
        sy:H/2+Math.sin(a)*d,
        digit:DIGITS[digitIndex],
        tone, r:cr, g:cg, b:cb,
        phase:Math.random()*Math.PI*2
      });
    }
  }
  if(particles.length < 1000) {
    throw new Error("Portrait sampling failed. Check assets/portrait.webp.");
  }
}

function draw(now) {
  const t=(now-startAt)%LOOP_MS;
  let form=0, phase="";

  if(t<FORM_MS) {
    form=ease(t/FORM_MS);
    phase="COLOR PARTICLE FORMATION";
  } else if(t<FORM_MS+HOLD_MS) {
    form=1;
    phase="FULL-COLOR DIGITAL PORTRAIT";
  } else if(t<FORM_MS+HOLD_MS+ZOOM_MS) {
    form=1;
    phase="CINEMATIC ZOOM";
  } else {
    form=1-ease((t-FORM_MS-HOLD_MS-ZOOM_MS)/SCATTER_MS);
    phase="COLOR PARTICLE DISPERSION";
  }
  statusEl.textContent=phase;

  ctx.fillStyle="#030405";
  ctx.fillRect(0,0,W,H);

  let zoom=1;
  if(t>=FORM_MS+HOLD_MS && t<FORM_MS+HOLD_MS+ZOOM_MS) {
    const z=(t-FORM_MS-HOLD_MS)/ZOOM_MS;
    zoom=1.0 + 0.14*(.5-.5*Math.cos(z*Math.PI*2));
  }

  ctx.save();
  ctx.translate(W/2,H/2);
  ctx.scale(zoom,zoom);
  ctx.translate(-W/2,-H/2);
  ctx.font='5.1px "Courier New", monospace';
  ctx.textAlign="center";
  ctx.textBaseline="middle";

  for(let i=0;i<particles.length;i++) {
    const p=particles[i];
    const x=p.sx+(p.x-p.sx)*form;
    const y=p.sy+(p.y-p.sy)*form;
    const shimmer=.94+.06*Math.sin(now*.0024+p.phase);
    const alpha=(.66+p.tone*.30)*shimmer*(.22+.78*form);
    ctx.fillStyle=`rgba(${p.r},${p.g},${p.b},${alpha})`;
    ctx.fillText(p.digit,x,y);
  }
  ctx.restore();

  raf=requestAnimationFrame(draw);
}

function start() {
  try {
    preparePortrait();
    startAt=performance.now();
    cancelAnimationFrame(raf);
    raf=requestAnimationFrame(draw);
    statusEl.textContent="READY";
  } catch(err) {
    statusEl.textContent="ERROR: "+err.message;
    console.error(err);
  }
}

photo.onload=start;
photo.onerror=()=> {
  statusEl.textContent="IMAGE NOT FOUND — check assets/portrait.webp";
  console.error("Image failed:", photo.src);
};
photo.src=new URL("./assets/portrait.webp",document.baseURI).href;

replayBtn.addEventListener("click",start);

recordBtn.addEventListener("click",()=>{
  if(!canvas.captureStream || !window.MediaRecorder) {
    alert("Use the latest Chrome or Edge to record.");
    return;
  }
  const stream=canvas.captureStream(30);
  const mime=MediaRecorder.isTypeSupported("video/webm;codecs=vp9") ? "video/webm;codecs=vp9" : "video/webm";
  chunks=[];
  recorder=new MediaRecorder(stream,{mimeType:mime});
  recorder.ondataavailable=e=>{if(e.data && e.data.size) chunks.push(e.data);};
  recorder.onstop=()=>{
    const blob=new Blob(chunks,{type:"video/webm"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url; a.download="gf-digital-number-portrait.webm"; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
    recordBtn.disabled=false; stopBtn.disabled=true; recording=false;
    statusEl.textContent="VIDEO SAVED";
  };
  recorder.start(); recording=true;
  recordBtn.disabled=true; stopBtn.disabled=false;
  statusEl.textContent="RECORDING";
});
stopBtn.addEventListener("click",()=>{
  if(recording && recorder && recorder.state!=="inactive") recorder.stop();
});
