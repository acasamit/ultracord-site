// The upload page: a `.theme.css` dropped, picked or pasted goes through the store's own checks
// (theme-check.js, which the store publishes next to its themes), shows in the Discord preview,
// then one link opens GitHub with the file ready for a pull request.
import './site.js';
import { shaderPreview } from './shader-preview.js';
import { AUTO_TAGS, DISCORD, TOPIC_TAGS, element, fetchThemes, paintSketch, sketch, slug, source, tagPicker } from './theme-kit.js';

const CHECKER = 'https://assets.ultracord.dev/theme-check.js';
const REPO = 'https://github.com/acasamit/ultracord';
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
// Past this, GitHub may refuse the link: it then carries the file name only, and the code is pasted.
const MAX_URL = 7500;

const fileInput = document.getElementById('theme-file');
const drop = document.getElementById('drop');
const codeInput = document.getElementById('theme-code');
const preview = document.getElementById('preview');
const modes = document.getElementById('preview-modes');
const previewNote = document.getElementById('preview-note');
const result = document.getElementById('result');
const target = document.getElementById('target');
const verdict = document.getElementById('verdict');
const problems = document.getElementById('problems');
const notesBox = document.getElementById('notes-box');
const notes = document.getElementById('notes');
const send = document.getElementById('send');
const sendStatus = document.getElementById('send-status');
const tagOptions = document.getElementById('tag-options');
const tagAuto = document.getElementById('tag-auto');
const picker = tagPicker(tagOptions, 'tags');

const drawn = sketch({ colors: DISCORD });
preview.prepend(drawn);
// Where the shader's own errors show, from the browser compiling it.
const shaderNote = element('p', { className: 'help', hidden: true });
previewNote.after(shaderNote);

let loading = true;
let checkTheme = null;
let catalog = [];
let shown = { colors: DISCORD };
let updating = null;
let live = null;
let liveKey = null;
let shaderTimer = 0;
// The theme whose tags on the store were put back into its update, so it happens once.
let tagsKeptFor = null;

/** The `@name` of the header comment, as the store reads it. */
function title(css) {
  const comment = /\/\*([\s\S]*?)\*\//.exec(css)?.[1] ?? '';
  return /@name[ \t]+(.*)$/m.exec(comment)?.[1].trim() ?? '';
}

/** The words of the header's `@tags` line, or null without one. */
function ownTags(css) {
  const comment = /\/\*([\s\S]*?)\*\//.exec(css)?.[1] ?? '';
  const line = /^[ \t]*\*?[ \t]*@tags[ \t]+([^\r\n]*)$/m.exec(comment);
  return line ? line[1].toLowerCase().split(/[\s,]+/).filter(Boolean) : null;
}

/** `css` with its `@tags` line saying `tags`, after the `@author` line, or with none. */
function withTags(css, tags) {
  const header = /\/\*[\s\S]*?\*\//.exec(css);
  if (!header) return css;
  let block = header[0].replace(/^[ \t]*\*?[ \t]*@tags\b[^\r\n]*(?:\r?\n|$)/gm, '');
  if (tags.length) {
    const line = `@tags ${tags.join(', ')}`;
    const eol = block.includes('\r\n') ? '\r\n' : '\n';
    const fields = [...block.matchAll(/^([ \t]*\*?[ \t]*)@(\w+)\b[^\r\n]*/gm)];
    const anchor = fields.find((field) => field[2] === 'author') ?? fields.at(-1);
    if (anchor) {
      const at = anchor.index + anchor[0].length;
      block = `${block.slice(0, at)}${eol}${anchor[1]}${line}${block.slice(at)}`;
    } else {
      block = block.replace(/\s*\*\/$/, `${eol} * ${line}${eol} */`);
    }
  }
  return css.slice(0, header.index) + block + css.slice(header.index + header[0].length);
}

/** Whether version `a` comes after `b`, both like 1.2.3. */
function newer(a, b) {
  const [x, y] = [SEMVER.exec(a ?? ''), SEMVER.exec(b ?? '')];
  if (!x || !y) return false;
  for (let i = 1; i <= 3; i++) if (Number(x[i]) !== Number(y[i])) return Number(x[i]) > Number(y[i]);
  return false;
}

const sentence = (text) => `${text[0].toUpperCase()}${text.slice(1)}.`;
const list = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items.join(''));

/** The checked theme in the catalog's shape, which the preview reads. */
function catalogShape(r) {
  return {
    colors: r.colors,
    ...(Object.keys(r.tokens ?? {}).length ? { tokens: r.tokens } : {}),
    ...(r.mode ? { mode: r.mode } : {}),
    ...(r.elementRules?.length ? { elementRules: r.elementRules } : {}),
    ...(r.lightColors ? { light: { colors: r.lightColors, tokens: r.lightTokens, elementRules: r.lightElementRules } } : {}),
    ...(typeof r.radiusScale === 'number' ? { radiusScale: r.radiusScale } : {}),
    ...(r.shader ? { shader: r.shader } : {}),
  };
}

/** Runs the theme's shader behind the preview, once the code stops changing for a moment. */
function showShader(shader) {
  const key = shader ? JSON.stringify(shader) : null;
  if (key === liveKey) return;
  liveKey = key;
  clearTimeout(shaderTimer);
  shaderTimer = setTimeout(() => {
    live?.stop();
    live = null;
    shaderNote.hidden = true;
    if (!shader) return;
    live = shaderPreview(drawn, shader, {
      sharp: true,
      onError: (message) => {
        shaderNote.textContent = message;
        shaderNote.hidden = false;
      },
    });
  }, live ? 400 : 0);
}

function showPreview(t, given) {
  shown = t;
  modes.hidden = !t.light;
  if (!t.light) modes.querySelector('input[value="main"]').checked = true;
  paintSketch(drawn, t, modes.querySelector('input:checked').value);
  previewNote.hidden = given;
  showShader(t.shader ?? null);
}

function update() {
  const css = codeInput.value;
  if (!css.trim()) {
    result.hidden = true;
    showPreview({ colors: DISCORD }, false);
    return;
  }
  result.hidden = false;

  const name = slug(title(css));
  const path = `themes/${name || 'your-theme'}/${name || 'your-theme'}.theme.css`;
  target.textContent = path;

  const errors = [];
  const warnings = [];
  let fields = {};
  let autoTags = null;
  if (!name && title(css)) errors.push('the @name needs some Latin letters or digits, which make the file name');
  if (checkTheme) {
    const r = checkTheme(name || 'your-theme', css);
    fields = r.fields;
    autoTags = r.autoTags ?? null;
    errors.push(...r.errors);
    warnings.push(...r.warnings);
    showPreview(catalogShape(r), true);
  }

  // A name the store already has: an update when the author is the same, a clash otherwise.
  updating = null;
  const existing = catalog.find((t) => t.name === name);
  if (existing) {
    const same = fields.author && fields.author.toLowerCase() === existing.author.toLowerCase();
    if (!same) errors.push(`Ultracord already has a theme named ${existing.title}, by ${existing.author}: pick another @name`);
    else if (SEMVER.test(fields.version ?? '') && !newer(fields.version, existing.version)) {
      errors.push(`this updates ${existing.title}: raise @version above ${existing.version}, the one on the store`);
    } else {
      updating = existing;
    }
  }

  // A file downloaded from the store has no @tags line: an update keeps the tags it has there.
  const ownOnStore = updating ? (updating.tags ?? []).filter((tag) => Object.hasOwn(TOPIC_TAGS, tag)) : [];
  if (updating && !ownTags(css) && ownOnStore.length && tagsKeptFor !== updating.name) {
    tagsKeptFor = updating.name;
    codeInput.value = withTags(css, ownOnStore);
    update();
    return;
  }
  picker.set(ownTags(css) ?? []);
  const auto = autoTags ? Object.keys(AUTO_TAGS).filter((tag) => autoTags.includes(tag)) : [];
  tagAuto.hidden = !auto.length;
  tagAuto.textContent = `The store adds ${list(auto.map((tag) => AUTO_TAGS[tag]))} itself, from the shader.`;

  const unique = [...new Set(errors)];
  problems.replaceChildren(...unique.map((e) => element('li', { textContent: sentence(e) })));
  notes.replaceChildren(...warnings.map((w) => element('li', { textContent: sentence(w) })));
  notesBox.hidden = !warnings.length;
  verdict.className = `verdict ${unique.length ? 'is-low' : 'is-ok'}`;
  if (loading) {
    verdict.textContent = 'Loading the store’s checks…';
    verdict.className = 'verdict';
  } else if (unique.length) {
    verdict.textContent = `${unique.length === 1 ? 'One thing' : `${unique.length} things`} to fix first:`;
  } else if (!checkTheme) {
    verdict.textContent = 'The store’s checks did not load here, so GitHub runs them on the pull request.';
    verdict.className = 'verdict';
  } else if (updating) {
    verdict.textContent = `Ready: an update of ${updating.title}, from ${updating.version} to ${fields.version}.`;
  } else {
    verdict.textContent = 'Ready: it passes the store’s checks.';
  }

  send.textContent = updating ? 'Open your theme on GitHub' : 'Open the pull request';
  sendStatus.textContent = '';
  if (loading || unique.length) {
    send.removeAttribute('href');
    send.setAttribute('aria-disabled', 'true');
    return;
  }
  send.removeAttribute('aria-disabled');
  if (updating) {
    send.href = `${REPO}/edit/main/${path}`;
  } else {
    const full = `${REPO}/new/main?${new URLSearchParams({ filename: path, value: css })}`;
    send.href = full.length <= MAX_URL ? full : `${REPO}/new/main?${new URLSearchParams({ filename: path })}`;
  }
}

async function load(file) {
  if (!file) return;
  if (file.size > 100_000) {
    result.hidden = false;
    verdict.textContent = `${file.name} is too big for a theme.`;
    return;
  }
  codeInput.value = await file.text();
  update();
}

fileInput.addEventListener('change', () => load(fileInput.files[0]));
codeInput.addEventListener('input', update);
// Ticking a tag writes the file's @tags line, which the checks and the pull request then read.
tagOptions.addEventListener('change', () => {
  codeInput.value = withTags(codeInput.value, picker.get());
  update();
});
modes.addEventListener('change', (event) => paintSketch(drawn, shown, event.target.value));

// A file dropped anywhere on the page is read, not opened by the browser.
let depth = 0;
addEventListener('dragenter', (event) => {
  event.preventDefault();
  if (++depth === 1) drop.classList.add('is-over');
});
addEventListener('dragleave', () => {
  if (--depth === 0) drop.classList.remove('is-over');
});
addEventListener('dragover', (event) => event.preventDefault());
addEventListener('drop', (event) => {
  event.preventDefault();
  depth = 0;
  drop.classList.remove('is-over');
  load(event.dataTransfer?.files[0]);
});

send.addEventListener('click', (event) => {
  if (send.getAttribute('aria-disabled') === 'true') {
    event.preventDefault();
    return;
  }
  const done = updating
    ? 'GitHub opens your theme’s file in a new tab. The new code is copied: select everything in the editor and paste it.'
    : 'GitHub opens in a new tab. The code is copied too, in case its editor comes up empty.';
  navigator.clipboard?.writeText(codeInput.value).then(() => (sendStatus.textContent = done), () => {});
});

update();
const [checker, themes] = await Promise.allSettled([import(source('checker', CHECKER)), fetchThemes()]);
checkTheme = checker.status === 'fulfilled' ? checker.value.checkTheme ?? null : null;
catalog = themes.status === 'fulfilled' ? themes.value : [];
loading = false;
update();
