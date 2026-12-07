// A theme's background shader, live behind the Discord sketch. Its WGSL runs through WebGPU with
// what Sunbird gives it in `sunbird` (crates/runtime-desktop/src/gpui_theme/shader.rs), so it
// looks as it does behind Discord: the time, the mouse over the preview, the date, and Discord's
// events, which the theme page lets you set off by hand. Where it cannot run, such as on most
// phones, the sketch shows a still of the shader from the store, or a glow in the theme's accent.

// Appended after the theme's code, as Sunbird does, so its line numbers stay the theme's. A theme
// with settings (`@param`) reads them in `sunbird.param`.
function prelude(layout) {
  const params = layout.length
    ? `struct SunbirdParams {\n${layout.map((param) => `  ${param.name}: ${param.type},\n`).join('')}}\n`
    : '';
  return `
${params}struct Sunbird {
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
  typed: f32,
  began_typing: f32,
  voice_changed: f32,
  in_voice: f32,
  messages: f32,
  frame: f32,
  date: vec4f,
  audio: vec4f,
${layout.length ? '  param: SunbirdParams,\n' : ''}}
@group(0) @binding(0) var<uniform> sunbird: Sunbird;
@vertex
fn sunbird_fullscreen(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(uv * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
}
`;
}

// The theme's pictures (`@image`), packed side by side in one texture as Shader Background packs
// them, and read through the same functions.
const IMAGE_PRELUDE = `
@group(0) @binding(2) var sunbird_image_texture: texture_2d<f32>;
fn sunbird_image_texel(p: vec2i) -> vec4f {
  let last = vec2i(textureDimensions(sunbird_image_texture)) - vec2i(1);
  return textureLoad(sunbird_image_texture, clamp(p, vec2i(0), last), 0);
}
fn sunbird_rect_image(rect: vec4f, uv: vec2f) -> vec4f {
  let q = clamp(uv * rect.zw - vec2f(0.5), vec2f(0.0), rect.zw - vec2f(1.0));
  let i = vec2i(rect.xy + floor(q));
  let f = q - floor(q);
  return mix(
    mix(sunbird_image_texel(i), sunbird_image_texel(i + vec2i(1, 0)), f.x),
    mix(sunbird_image_texel(i + vec2i(0, 1)), sunbird_image_texel(i + vec2i(1, 1)), f.x),
    f.y,
  );
}
fn sunbird_rect_cover(size: vec2f, p: vec2f) -> vec2f {
  let scale = max(sunbird.resolution.x / size.x, sunbird.resolution.y / size.y);
  return (p - 0.5 * sunbird.resolution) / (size * scale) + vec2f(0.5);
}
`;

/** IMAGE_PRELUDE and the functions that read each placed picture. */
function imagePrelude(placed) {
  const vec4 = ([x, y, w, h]) => `vec4f(${x}.0, ${y}.0, ${w}.0, ${h}.0)`;
  const main = placed.find((image) => !image.name);
  const rect = main ? vec4(main.rect) : 'vec4f(vec2f(0.0), sunbird_image_size())';
  const size = main ? `vec2f(${main.rect[2]}.0, ${main.rect[3]}.0)` : 'vec2f(textureDimensions(sunbird_image_texture))';
  let out = `${IMAGE_PRELUDE}fn sunbird_image_size() -> vec2f { return ${size}; }
fn sunbird_image(uv: vec2f) -> vec4f { return sunbird_rect_image(${rect}, uv); }
fn sunbird_cover(p: vec2f) -> vec2f { return sunbird_rect_cover(sunbird_image_size(), p); }
`;
  for (const { name, rect: [, , w, h], rect: at } of placed.filter((image) => image.name)) {
    out += `fn sunbird_image_${name}_size() -> vec2f { return vec2f(${w}.0, ${h}.0); }
fn sunbird_image_${name}(uv: vec2f) -> vec4f { return sunbird_rect_image(${vec4(at)}, uv); }
fn sunbird_cover_${name}(p: vec2f) -> vec2f { return sunbird_rect_cover(sunbird_image_${name}_size(), p); }
`;
  }
  return out;
}

// The biggest texture Shader Background packs the pictures into, a side.
const MAX_SIDE = 4096;

/** Where pictures of `sizes` go on shelves, the tallest first, or null when they do not fit. */
function shelves(sizes, width) {
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b][1] - sizes[a][1]);
  const rects = [];
  let x = 0;
  let top = 0;
  let shelf = 0;
  let used = 0;
  for (const i of order) {
    const [w, h] = sizes[i];
    if (x + w > width) {
      top += shelf;
      x = 0;
      shelf = 0;
    }
    rects[i] = [x, top, w, h];
    x += w;
    shelf = Math.max(shelf, h);
    used = Math.max(used, x);
  }
  const height = top + shelf;
  return height <= MAX_SIDE ? { width: used, height, rects } : null;
}

/** Shelves about as wide as a square of their area, then as wide as allowed. */
function place(sizes) {
  const widest = Math.max(1, ...sizes.map(([w]) => w));
  const square = Math.floor(Math.sqrt(sizes.reduce((sum, [w, h]) => sum + w * h, 0)));
  for (const width of [Math.max(square, widest), MAX_SIDE]) {
    if (widest > width || width > MAX_SIDE) continue;
    const placed = shelves(sizes, width);
    if (placed) return placed;
  }
  return null;
}

/**
 * The pictures in one texture, and where each sits. When they do not fit, they all shrink by the
 * same whole factor until they do. Without pictures, one see-through pixel.
 */
async function pictureTexture(gpuDevice, images) {
  const loaded = await Promise.all(images.map(async ({ name, url }) => {
    if (!url) throw new Error('missing');
    const response = await fetch(url);
    if (!response.ok) throw new Error(String(response.status));
    const bitmap = await createImageBitmap(await response.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    return { name: name ?? '', bitmap };
  }));
  let factor = 1;
  let placed = loaded.length > 1 ? null : {
    width: loaded[0]?.bitmap.width ?? 1,
    height: loaded[0]?.bitmap.height ?? 1,
    rects: loaded.map(({ bitmap }) => [0, 0, bitmap.width, bitmap.height]),
  };
  while (!placed) {
    const sizes = loaded.map(({ bitmap }) => [Math.max(1, Math.floor(bitmap.width / factor)), Math.max(1, Math.floor(bitmap.height / factor))]);
    placed = place(sizes);
    if (!placed) factor++;
  }
  const texture = gpuDevice.createTexture({
    size: [placed.width, placed.height],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  for (const [i, { bitmap }] of loaded.entries()) {
    const [x, y, w, h] = placed.rects[i];
    const source = factor > 1
      ? await createImageBitmap(bitmap, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
      : bitmap;
    gpuDevice.queue.copyExternalImageToTexture({ source }, { texture, origin: [x, y] }, [w, h]);
    source.close();
    if (source !== bitmap) bitmap.close();
  }
  return { texture, placed: loaded.map(({ name }, i) => ({ name, rect: placed.rects[i] })) };
}

// The settings take up to 256 bytes after the rest of `sunbird`, laid out as WGSL lays out a struct.
const PARAM_BYTES = 256;

/** Each setting's WGSL type and where it starts, for those that fit. */
export function paramLayout(params = []) {
  const out = [];
  let end = 0;
  for (const param of params) {
    const type = param.kind === 'color' ? 'vec3f' : param.kind === 'select' ? 'u32' : 'f32';
    const [align, size] = type === 'vec3f' ? [16, 12] : [4, 4];
    const at = Math.ceil(end / align) * align;
    if (at + size > PARAM_BYTES) break;
    out.push({ ...param, type, offset: at });
    end = at + size;
  }
  return out;
}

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
const EVENTS = ['message', 'mention', 'dm', 'sent', 'typing', 'typed', 'began_typing', 'voice_changed'];
// `sunbird` in floats: 112 bytes, `date` and `audio` on 16 bytes as WGSL lays out a vec4f, then the
// settings' 256.
const FLOATS = 92;
const AT = { mouse: 2, time: 4, scale: 5, focused: 6, mouseDown: 7, events: 8, inVoice: 16, messages: 17, frame: 18, date: 20, audio: 24, params: 28 };
// Discord says you are typing about every 10 seconds while you do, and a pause this long starts a
// new run of typing (`began_typing`).
const TYPING_EVERY = 9000;
const TYPING_RUN_GAP = 15;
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
 * run. Returns what sets off Discord's events, what changes the theme's settings, and `stop`.
 */
export function shaderPreview(root, shader, { host = root, sharp = false, onError = () => {} } = {}) {
  const desktop = Object.assign(document.createElement('div'), { className: 'tp-desktop' });
  const canvas = Object.assign(document.createElement('canvas'), { className: 'tp-shader' });
  root.classList.add('has-shader');
  root.classList.toggle('is-blurred', shader.backdrop === 'blur');
  root.prepend(desktop, canvas);

  const share = Math.min(100, Math.max(25, shader.resolution ?? 100)) / 100;
  const stateful = Boolean(shader.state);
  const pictured = /\bsunbird_(?:image|cover)/.test(shader.code);
  const params = paramLayout(shader.params);
  const values = {};
  const uniforms = new Float32Array(FLOATS);
  const words = new Uint32Array(uniforms.buffer);
  const fired = {};
  const signals = { inVoice: 0, messages: 0, music: shader.reads?.includes('audio') ?? false, mouse: null, down: 0 };
  let typing = 0;
  let gpuDevice = null;
  let context = null;
  let buffer = null;
  let pipelines = null;
  let binds = [];
  let textures = [];
  let picturesTexture = null;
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
      binds = textures.map((texture) => bindGroup(texture));
      frames = 0;
    }
    return true;
  }

  /** What the shader reads: `sunbird`, the buffer it drew into last, and the theme's pictures. */
  function bindGroup(state) {
    return gpuDevice.createBindGroup({
      layout: pipelines.layout,
      entries: [
        { binding: 0, resource: { buffer } },
        ...(state ? [{ binding: 1, resource: state.createView() }] : []),
        ...(picturesTexture ? [{ binding: 2, resource: picturesTexture.createView() }] : []),
      ],
    });
  }

  /** The settings as the shader reads them: each picked value, else its default. */
  function packParams() {
    for (const param of params) {
      const at = AT.params + param.offset / 4;
      const value = values[param.name] ?? param.default;
      if (param.kind === 'number') {
        const number = Number.isFinite(Number(value)) ? Number(value) : param.default;
        uniforms[at] = 'min' in param ? Math.min(param.max, Math.max(param.min, number)) : number;
      } else if (param.kind === 'color') {
        const hex = /^#([0-9a-f]{6})$/i.exec(String(value))?.[1] ?? param.default.slice(1);
        for (let channel = 0; channel < 3; channel++) uniforms[at + channel] = parseInt(hex.slice(channel * 2, channel * 2 + 2), 16) / 255;
      } else if (param.kind === 'switch') {
        uniforms[at] = value ? 1 : 0;
      } else {
        words[at] = Math.max(0, param.options.indexOf(value));
      }
    }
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
    packParams();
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
    let placed = [];
    if (pictured) {
      try {
        ({ texture: picturesTexture, placed } = await pictureTexture(gpuDevice, shader.images ?? []));
      } catch {
        if (!stopped) preview.fail('The theme\'s pictures could not be loaded.');
        return;
      }
      if (stopped) {
        picturesTexture.destroy();
        return;
      }
    }
    const code = `${shader.code}\n${prelude(params)}${/\bsunbird_(?:buffer|texel)\b/.test(shader.code) ? BUFFER_PRELUDE : ''}${pictured ? imagePrelude(placed) : ''}`;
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
        ...(pictured ? [{ binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } }] : []),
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
      if (!stateful) binds = [bindGroup(null)];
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
  /** You typing, as Discord says it: a new run after a long enough pause. */
  const typed = () => {
    const at = now();
    if (!('typed' in fired) || at - fired.typed >= TYPING_RUN_GAP) fired.began_typing = at;
    fired.typed = at;
  };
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
    /** Starts or stops you typing. Sending a message stops it too. */
    type(on) {
      clearInterval(typing);
      typing = 0;
      if (!on) return;
      typed();
      typing = setInterval(typed, TYPING_EVERY);
    },
    /** The theme's settings that fit, each with its WGSL type. */
    params,
    /** Picks a setting's value, or its default with `undefined`. */
    set(param, value) {
      if (value === undefined) delete values[param];
      else values[param] = value;
      if (still.matches) drawStill();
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
      clearInterval(typing);
      picturesTexture?.destroy();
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
