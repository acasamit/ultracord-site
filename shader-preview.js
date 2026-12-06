// A theme's background shader, live behind the Discord sketch. Its WGSL runs through WebGPU with
// what Sunbird gives it in `sunbird` (crates/runtime-desktop/src/gpui_theme/shader.rs), so it
// looks as it does behind Discord: the time, the mouse over the preview, the date, and Discord's
// events, which the theme page lets you set off by hand. Where it cannot run, such as on most
// phones, the sketch shows a still of the shader from the store, or a glow in the theme's accent.

// Appended after the theme's code, as Sunbird does, so its line numbers stay the theme's.
const PRELUDE = `
struct Sunbird {
  resolution: vec2f,
  mouse: vec2f,
  time: f32,
  scale: f32,
  focused: f32,
  mouse_down: f32,
  message: f32,
  mention: f32,
  dm: f32,
  sent: f32,
  typing: f32,
  voice_changed: f32,
  in_voice: f32,
  messages: f32,
  frame: f32,
  date: vec4f,
  audio: vec4f,
}
@group(0) @binding(0) var<uniform> sunbird: Sunbird;
@vertex
fn sunbird_fullscreen(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(uv * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
}
`;

// For a shader with a `state` pass: `state` reads what it drew the frame before, the main pass
// what `state` drew this frame.
const BUFFER_PRELUDE = `
@group(0) @binding(1) var sunbird_buffer_texture: texture_2d<f32>;
fn sunbird_texel(p: vec2i) -> vec4f {
  let last = vec2i(textureDimensions(sunbird_buffer_texture)) - vec2i(1);
  return textureLoad(sunbird_buffer_texture, clamp(p, vec2i(0), last), 0);
}
fn sunbird_buffer(p: vec2f) -> vec4f {
  let q = p - vec2f(0.5);
  let i = vec2i(floor(q));
  let f = q - floor(q);
  return mix(
    mix(sunbird_texel(i), sunbird_texel(i + vec2i(1, 0)), f.x),
    mix(sunbird_texel(i + vec2i(0, 1)), sunbird_texel(i + vec2i(1, 1)), f.x),
    f.y,
  );
}
`;

// What a shader reads for an event that has not happened, about 11 days.
const NEVER = 1e6;
/** Discord's events, in their order in `sunbird`. */
const EVENTS = ['message', 'mention', 'dm', 'sent', 'typing', 'voice_changed'];
// `sunbird` in floats: 112 bytes, `date` and `audio` on 16 bytes as WGSL lays out a vec4f.
const FLOATS = 28;
const AT = { mouse: 2, time: 4, scale: 5, focused: 6, mouseDown: 7, events: 8, inVoice: 14, messages: 15, frame: 16, date: 20, audio: 24 };
const still = matchMedia('(prefers-reduced-motion: reduce)');

let gpu = null;
const live = new Set();
const shown = new Set();
let request = 0;

/** One device for every preview, or null without WebGPU. */
function device() {
  gpu ??= (async () => {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) return null;
    const found = await adapter.requestDevice();
    found.lost.then(() => {
      gpu = null;
      for (const preview of live) preview.fail('The GPU was reset, so the preview stopped.');
    });
    return found;
  })().catch(() => null);
  return gpu;
}

function frame(ms) {
  request = 0;
  for (const preview of shown) preview.draw(ms / 1000);
  if (shown.size) request = requestAnimationFrame(frame);
}

function wake() {
  if (!request && shown.size) request = requestAnimationFrame(frame);
}

/** Music while the theme listens to sound: a beat at 120 BPM, a slow melody, some hi-hats. */
function music(t) {
  const kick = Math.exp(-(t * 2 % 1) * 7);
  const snare = Math.exp(-((t * 2 + 0.5) % 1) * 9);
  const lows = 0.12 + 0.78 * kick;
  const mids = 0.3 + 0.18 * Math.sin(t * 2.3) * Math.sin(t * 0.7) + 0.3 * snare;
  const highs = 0.15 + 0.4 * Math.abs(Math.sin(t * 8 * Math.PI)) ** 8 + 0.1 * Math.sin(t * 13.7) ** 2;
  return [0.5 * lows + 0.3 * mids + 0.2 * highs, lows, mids, highs].map((v) => Math.min(1, Math.max(0, v)));
}

/**
 * Runs `shader`, a catalog entry's `shader`, behind the sketch `root`. `host` is what the mouse
 * moves over, `sharp` draws at up to 1.5 pixels per CSS pixel, and `onError` hears why it could not
 * run. Returns what sets off Discord's events, and `stop`.
 */
export function shaderPreview(root, shader, { host = root, sharp = false, onError = () => {} } = {}) {
  const desktop = Object.assign(document.createElement('div'), { className: 'tp-desktop' });
  const canvas = Object.assign(document.createElement('canvas'), { className: 'tp-shader' });
  root.classList.add('has-shader');
  root.classList.toggle('is-blurred', shader.backdrop === 'blur');
  root.prepend(desktop, canvas);

  const share = Math.min(100, Math.max(25, shader.resolution ?? 100)) / 100;
  const stateful = Boolean(shader.state);
  const uniforms = new Float32Array(FLOATS);
  const fired = {};
  const signals = { inVoice: 0, messages: 0, music: shader.reads?.includes('audio') ?? false, mouse: null, down: 0 };
  let gpuDevice = null;
  let context = null;
  let buffer = null;
  let pipelines = null;
  let binds = [];
  let textures = [];
  let current = 0;
  let frames = 0;
  let started = null;
  let stopped = false;
  let failed = false;
  let visible = false;

  let scale = 1;
  let picture = null;

  const preview = {
    fail(message) {
      if (failed) return;
      failed = true;
      shown.delete(preview);
      root.classList.add('is-still');
      // Where the shader cannot run, like on most phones, a still of it from the store.
      if (shader.still && !picture) {
        picture = Object.assign(document.createElement('img'), { className: 'tp-still', alt: '', loading: 'lazy', decoding: 'async' });
        picture.addEventListener('load', () => root.classList.add('has-still'));
        picture.addEventListener('error', () => picture.remove());
        picture.src = shader.still;
        desktop.after(picture);
      }
      onError(message);
    },
    draw(now) {
      if (!pipelines || failed) return;
      started ??= now;
      paint(now - started, now);
    },
  };

  // Pixels per CSS pixel: up to 1.5 for `sharp`, fewer on a big preview, such as full screen, so
  // a heavy shader keeps its frame rate.
  const sizes = () => {
    const area = canvas.clientWidth * canvas.clientHeight || 1;
    const ratio = Math.min(devicePixelRatio, sharp ? 1.5 : 1, Math.sqrt((sharp ? 2.4e6 : 0.4e6) / area));
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio * share));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio * share));
    return [width, height];
  };

  /** Fits the canvas to the preview, and says whether it changed. */
  function resize() {
    const [width, height] = sizes();
    // The sketch is Discord at 16 pixels to its em, so its font size says how far it is scaled.
    const em = parseFloat(getComputedStyle(root.querySelector('.tp-app') ?? root).fontSize) || 16;
    scale = (width / (canvas.clientWidth || 1)) * (em / 16);
    if (canvas.width === width && canvas.height === height && (!stateful || textures.length)) return false;
    canvas.width = width;
    canvas.height = height;
    if (stateful && gpuDevice) {
      for (const texture of textures) texture.destroy();
      textures = [0, 1].map(() => gpuDevice.createTexture({
        size: [width, height],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }));
      binds = textures.map((texture) => gpuDevice.createBindGroup({
        layout: pipelines.layout,
        entries: [{ binding: 0, resource: { buffer } }, { binding: 1, resource: texture.createView() }],
      }));
      frames = 0;
    }
    return true;
  }

  function paint(t, now) {
    const { width, height } = canvas;
    const date = new Date();
    const mouse = signals.mouse ?? [0.62, 0.38];
    uniforms.set([width, height, mouse[0] * width, mouse[1] * height, t, scale, 1, signals.down]);
    EVENTS.forEach((event, i) => {
      uniforms[AT.events + i] = event in fired ? Math.min(NEVER, Math.max(0, now - fired[event])) : NEVER;
    });
    uniforms[AT.inVoice] = signals.inVoice;
    uniforms[AT.messages] = signals.messages;
    uniforms[AT.frame] = frames;
    uniforms.set([date.getFullYear(), date.getMonth(), date.getDate(),
      date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds() + date.getMilliseconds() / 1000], AT.date);
    uniforms.set(signals.music ? music(t) : [0, 0, 0, 0], AT.audio);
    gpuDevice.queue.writeBuffer(buffer, 0, uniforms);

    const encoder = gpuDevice.createCommandEncoder();
    const pass = (view, pipeline, bind) => {
      const draw = encoder.beginRenderPass({
        colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      });
      draw.setPipeline(pipeline);
      draw.setBindGroup(0, bind);
      draw.draw(3);
      draw.end();
    };
    if (stateful) {
      const next = 1 - current;
      pass(textures[next].createView(), pipelines.state, binds[current]);
      current = next;
    }
    pass(context.getCurrentTexture().createView(), pipelines.main, binds[current]);
    gpuDevice.queue.submit([encoder.finish()]);
    if (!frames) root.classList.add('is-live');
    frames++;
  }

  /** Without motion: one frame, a few seconds in, after the frames a buffer needs to fill. */
  function drawStill() {
    if (!pipelines || failed) return;
    const steps = stateful ? 90 : 1;
    for (let i = 1; i <= steps; i++) paint(stateful ? i / 30 : 6, 6);
  }

  async function start() {
    gpuDevice = await device();
    if (stopped) return;
    if (!gpuDevice) {
      preview.fail('Your browser cannot run the shader here: the preview needs WebGPU.');
      return;
    }
    const code = `${shader.code}\n${PRELUDE}${/\bsunbird_(?:buffer|texel)\b/.test(shader.code) ? BUFFER_PRELUDE : ''}`;
    const module = gpuDevice.createShaderModule({ code });
    const errors = (await module.getCompilationInfo()).messages.filter((m) => m.type === 'error');
    if (stopped) return;
    if (errors.length) {
      const [first] = errors;
      const line = (shader.line ?? 1) + first.lineNum - 1;
      preview.fail(`The shader does not compile, line ${line}: ${first.message}`);
      return;
    }
    const layout = gpuDevice.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        ...(stateful ? [{ binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } }] : []),
      ],
    });
    const pipelineLayout = gpuDevice.createPipelineLayout({ bindGroupLayouts: [layout] });
    const format = navigator.gpu.getPreferredCanvasFormat();
    const make = (entryPoint, target) => gpuDevice.createRenderPipelineAsync({
      layout: pipelineLayout,
      vertex: { module, entryPoint: 'sunbird_fullscreen' },
      fragment: { module, entryPoint, targets: [target] },
      primitive: { topology: 'triangle-list' },
    });
    try {
      // Like Sunbird: the shader's color, premultiplied by its alpha, replaces what was there.
      const [main, state] = await Promise.all([
        make(shader.entry ?? 'main', {
          format,
          blend: {
            color: { srcFactor: 'src-alpha', dstFactor: 'zero' },
            alpha: { srcFactor: 'one', dstFactor: 'zero' },
          },
        }),
        stateful ? make('state', { format: 'rgba16float' }) : null,
      ]);
      if (stopped) return;
      buffer = gpuDevice.createBuffer({ size: FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      context = canvas.getContext('webgpu');
      context.configure({ device: gpuDevice, format, alphaMode: 'premultiplied' });
      pipelines = { main, state, layout };
      if (!stateful) binds = [gpuDevice.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer } }] })];
    } catch (err) {
      preview.fail(`The shader could not start: ${err.message}`);
      return;
    }
    resize();
    if (still.matches) drawStill();
    else if (visible) {
      shown.add(preview);
      wake();
    }
  }

  const sizer = new ResizeObserver(() => pipelines && resize() && still.matches && drawStill());
  sizer.observe(canvas);
  // Only what is on screen draws, and the GPU work starts once it first comes near.
  let begun = false;
  const watcher = new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
    if (visible && !begun) {
      begun = true;
      live.add(preview);
      start();
    }
    if (visible && pipelines && !failed && !still.matches) {
      shown.add(preview);
      wake();
    } else {
      shown.delete(preview);
    }
  }, { rootMargin: '200px' });
  watcher.observe(root);

  const point = (event) => {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    signals.mouse = [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
  };
  const press = (down) => () => (signals.down = down);
  const listeners = [
    ['pointermove', point], ['pointerdown', point], ['pointerdown', press(1)],
    ['pointerup', press(0)], ['pointercancel', press(0)], ['pointerleave', press(0)],
  ];
  for (const [type, listener] of listeners) host.addEventListener(type, listener);

  const now = () => performance.now() / 1000;
  return {
    /** Sets off one of Discord's events as Sunbird reads them: a mention or a DM is also a message. */
    fire(event) {
      const at = now();
      if (['message', 'mention', 'dm'].includes(event)) {
        fired.message = at;
        signals.messages++;
      }
      fired[event] = at;
    },
    /** Joins or leaves a call. */
    call(on) {
      signals.inVoice = on ? 1 : 0;
      fired.voice_changed = now();
    },
    music(on) {
      signals.music = on;
    },
    get playing() {
      return signals.music;
    },
    stop() {
      stopped = true;
      shown.delete(preview);
      live.delete(preview);
      watcher.disconnect();
      sizer.disconnect();
      for (const [type, listener] of listeners) host.removeEventListener(type, listener);
      for (const texture of textures) texture.destroy();
      buffer?.destroy();
      context?.unconfigure();
      desktop.remove();
      canvas.remove();
      picture?.remove();
      root.classList.remove('has-shader', 'is-blurred', 'is-still', 'is-live', 'has-still');
    },
  };
}
