// The theme maker: the colors of a dark version and, if wanted, of a light one, fine-tuned colors,
// corner rounding and a header, a live sketch of Discord, the store's readability checks, and the
// `.theme.css` to download or propose as a pull request.
import './site.js';
import {
  COLORS, CONTRAST, DISCORD, DISCORD_LIGHT, FINE, contrast, element, fetchThemes, look, paintSketch, saveFile, sketch, slug,
  tagPicker,
} from './theme-kit.js';

const NEW_FILE = 'https://github.com/acasamit/ultracord/new/main';
const DRAFT = 'ultracord-theme-draft';
const HEX_INPUT = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const SIX = /^#[0-9a-f]{6}/i;

const form = document.getElementById('theme-form');
const startFrom = document.getElementById('start-from');
const lightVersion = document.getElementById('light-version');
const editingSwitch = document.getElementById('editing');
const colorRows = document.getElementById('color-rows');
const fineRows = document.getElementById('fine-rows');
const radius = document.getElementById('radius-scale');
const radiusValue = document.getElementById('radius-value');
const nameInput = document.getElementById('theme-name');
const descriptionInput = document.getElementById('theme-description');
const authorInput = document.getElementById('theme-author');
const preview = document.getElementById('preview');
const checks = document.getElementById('checks');
const fileName = document.getElementById('file-name');
const code = document.getElementById('theme-css');
const download = document.getElementById('download');
const propose = document.getElementById('propose');
const proposeStatus = document.getElementById('propose-status');
const tags = tagPicker(document.getElementById('tag-options'), 'tags');

let catalog = [];

/* Each version: its broad colors, and the fine ones picked by hand (the others follow the broad ones). */

const versions = {
  dark: { colors: { ...DISCORD }, fine: {} },
  light: { colors: { ...DISCORD_LIGHT }, fine: {} },
};
let editing = 'dark';

const hasLight = () => lightVersion.checked;
/** The version on screen: the light one only while it exists and is being edited. */
const shown = () => (hasLight() ? editing : 'dark');
const modeOf = (name) => (name === 'light' ? 'light' : 'main');
const sixOf = (value, fallback) => SIX.exec(value ?? '')?.[0].toLowerCase() ?? fallback;

/** A version from a store theme (or a draft): its colors, Discord's where it has none. */
function restore(name, from, defaults) {
  versions[name] = {
    colors: Object.fromEntries(COLORS.map(([key]) => [key, sixOf(from?.colors?.[key], defaults[key])])),
    fine: Object.fromEntries(FINE.map(([key]) => [key, sixOf((from?.fine ?? from?.tokens)?.[key], null)]).filter(([, v]) => v)),
  };
}

/* One row per color: the native picker and its hex value, kept in sync. */

function colorRow(parent, id, label, hint, onPick, extra) {
  const picker = element('input', { type: 'color' });
  picker.setAttribute('aria-label', `Pick the ${label.toLowerCase()} color`);
  const hex = element('input', {
    type: 'text', id, className: 'hex', maxLength: 7,
    autocomplete: 'off', spellcheck: false, autocapitalize: 'none',
  });
  const help = element('span', { id: `${id}-hint`, className: 'help', textContent: hint });
  hex.setAttribute('aria-describedby', `${id}-hint`);
  parent.append(element('div', { className: 'color-row' },
    element('span', { className: 'color-name' }, element('label', { htmlFor: id, textContent: label }), help, ...(extra ? [extra] : [])),
    picker, hex));

  picker.addEventListener('input', () => {
    hex.value = picker.value;
    hex.removeAttribute('aria-invalid');
    onPick(picker.value);
  });
  hex.addEventListener('input', () => {
    const match = HEX_INPUT.exec(hex.value.trim());
    if (!match) {
      hex.setAttribute('aria-invalid', 'true');
      return;
    }
    hex.removeAttribute('aria-invalid');
    let digits = match[1].toLowerCase();
    if (digits.length === 3) digits = [...digits].map((c) => c + c).join('');
    picker.value = `#${digits}`;
    onPick(picker.value);
  });
  // A value left half typed goes back to the last good one.
  hex.addEventListener('change', () => {
    hex.value = picker.value;
    hex.removeAttribute('aria-invalid');
  });
  return {
    help,
    show(value) {
      picker.value = value;
      hex.value = value;
      hex.removeAttribute('aria-invalid');
    },
  };
}

const base = {};
for (const [key, label, hint] of COLORS) {
  base[key] = colorRow(colorRows, `color-${key}`, label, hint, (value) => {
    versions[shown()].colors[key] = value;
    update();
  });
}

const fine = {};
for (const [key, label, hint] of FINE) {
  const reset = element('button', { type: 'button', className: 'reset', textContent: 'Reset' },
    element('span', { className: 'visually-hidden', textContent: ` ${label.toLowerCase()}` }));
  const row = colorRow(fineRows, `fine-${key}`, label, hint, (value) => {
    versions[shown()].fine[key] = value;
    update();
  }, reset);
  reset.addEventListener('click', () => {
    delete versions[shown()].fine[key];
    update();
  });
  fine[key] = { ...row, reset, hint };
}

/** Puts the version on screen in the fields. The fine colors nobody picked follow in `update`. */
function fill() {
  const version = versions[shown()];
  for (const [key, row] of Object.entries(base)) row.show(version.colors[key]);
  for (const [key, row] of Object.entries(fine)) if (key in version.fine) row.show(version.fine[key]);
}

/* The theme as typed, and its file. */

const oneLine = (text) => text.replace(/\*\//g, '').replace(/\s+/g, ' ').trim();

/** The theme in the catalog's shape, which the sketch and the checks read. */
function theme() {
  const { dark, light } = versions;
  return {
    colors: dark.colors,
    tokens: dark.fine,
    ...(hasLight() ? { light: { colors: light.colors, tokens: light.fine } } : {}),
    radiusScale: Number(radius.value),
  };
}

function current() {
  return {
    theme: theme(),
    name: oneLine(nameInput.value),
    description: oneLine(descriptionInput.value),
    author: oneLine(authorInput.value),
    tags: tags.get(),
  };
}

function css(t) {
  const declarations = (v) => [
    ...COLORS.map(([key]) => `  --${key}: ${v.colors[key]};`),
    ...FINE.filter(([key]) => key in v.fine).map(([key]) => `  --${key}: ${v.fine[key]};`),
  ];
  const rounding = t.theme.radiusScale !== 1 ? [`  --radius-scale: ${t.theme.radiusScale};`] : [];
  const lines = [
    '/**',
    ` * @name ${t.name || 'My Theme'}`,
    ` * @description ${t.description || 'A theme made on ultracord.dev.'}`,
    ' * @version 1.0.0',
    ` * @author ${t.author || 'you'}`,
    ...(t.tags.length ? [` * @tags ${t.tags.join(', ')}`] : []),
  ];
  if (t.theme.light) {
    // Each version in its own block, so a color fine-tuned in one stays out of the other. The
    // light one first: Sunbird 0.3.1 and older read every block and keep the last value, so they
    // show the dark version.
    lines.push(' */', '.theme-light {', ...declarations(versions.light), '}');
    if (rounding.length) lines.push(':root {', ...rounding, '}');
    lines.push('.theme-dark {', ...declarations(versions.dark), '}');
  } else {
    // A light theme for both modes says so, so Sunbird shades it as one.
    if (look(t.theme).light) lines.push(' * @mode light');
    lines.push(' */', ':root {', ...declarations(versions.dark), ...rounding, '}');
  }
  lines.push('');
  return lines.join('\n');
}

/* Everything that follows the inputs: preview, checks, code, proposal link and the draft. */

const previewSketch = sketch({ colors: DISCORD });
preview.append(previewSketch);

/** The store's checks for one version: `[label, ratio, min]`. */
function readability(t, name) {
  const { colors } = look(t, modeOf(name));
  return CONTRAST.map(([text, bg, min, label]) => [label, contrast(colors[text], colors[bg]), min]);
}

function update() {
  const t = current();
  const on = shown();
  paintSketch(previewSketch, t.theme, modeOf(on));
  radiusValue.textContent = t.theme.radiusScale.toFixed(2);

  // A fine color nobody picked shows what Sunbird gives it, which follows the broad colors.
  const { fine: derived } = look(t.theme, modeOf(on));
  for (const [key, row] of Object.entries(fine)) {
    const picked = key in versions[on].fine;
    if (!picked) row.show(derived[key]);
    row.reset.hidden = !picked;
    row.help.textContent = picked ? row.hint : `${row.hint}, follows your colors`;
  }

  checks.replaceChildren(...readability(t.theme, on).map(([label, ratio, min]) => {
    const ok = ratio >= min;
    return element('li', { className: ok ? 'is-ok' : 'is-low' },
      // Rounded down, so a ratio shown at the minimum always passes.
      `${label} `, element('strong', { textContent: `${(Math.floor(ratio * 10) / 10).toFixed(1)}:1` }),
      element('span', { className: 'visually-hidden', textContent: ok ? ', readable' : `, too low, needs ${min}:1` }),
      ok ? '' : element('span', { className: 'needs', textContent: ` needs ${min}`, ariaHidden: 'true' }));
  }));
  const unreadable = ['dark', ...(hasLight() ? ['light'] : [])]
    .filter((name) => readability(t.theme, name).some(([, ratio, min]) => ratio < min));

  const name = slug(t.name);
  const file = `${name || 'my-theme'}.theme.css`;
  const text = css(t);
  fileName.textContent = name ? `themes/${name}/${file}` : file;
  code.textContent = text;

  const taken = catalog.find((theme) => theme.name === name);
  const missing = [
    !name && (t.name ? 'a name with some Latin letters or digits' : 'a name'),
    taken && `another name (Ultracord already has ${taken.title})`,
    !t.description && 'a description',
    !t.author && 'your GitHub name',
    unreadable.length && (hasLight()
      ? `more readable text in the ${list(unreadable)} version${unreadable.length > 1 ? 's' : ''}`
      : 'more readable text (see the checks above the preview)'),
  ].filter(Boolean);
  if (missing.length) {
    propose.removeAttribute('href');
    propose.setAttribute('aria-disabled', 'true');
    proposeStatus.textContent = `To propose it, it needs ${list(missing)}.`;
  } else {
    const params = new URLSearchParams({ filename: `themes/${name}/${file}`, value: text });
    propose.href = `${NEW_FILE}?${params}`;
    propose.removeAttribute('aria-disabled');
    proposeStatus.textContent = 'Ready to propose.';
  }
  saveDraft(t);
}

function list(items) {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/* The draft stays in this browser, so a reload keeps the work. */

function saveDraft(t) {
  try {
    localStorage.setItem(DRAFT, JSON.stringify({
      versions, light: hasLight(), editing,
      radiusScale: t.theme.radiusScale, name: t.name, description: t.description, author: t.author,
      tags: t.tags, start: startFrom.value,
    }));
  } catch {}
}

function setRadius(value) {
  radius.value = String(Math.min(2.5, Math.max(0, Number(value) || 0)));
}

function setEditing(name) {
  editing = name;
  for (const input of editingSwitch.querySelectorAll('input')) input.checked = input.value === name;
}

function setLight(on) {
  lightVersion.checked = on;
  editingSwitch.hidden = !on;
  if (!on) setEditing('dark');
}

function loadDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT) ?? 'null');
    if (!draft || typeof draft !== 'object') return false;
    // Drafts from before the light version kept one set of colors.
    const saved = draft.versions ?? (draft.colors ? { dark: { colors: draft.colors } } : null);
    if (!saved) return false;
    restore('dark', saved.dark, DISCORD);
    restore('light', saved.light, DISCORD_LIGHT);
    setLight(draft.light === true);
    if (hasLight() && draft.editing === 'light') setEditing('light');
    setRadius(draft.radiusScale ?? 1);
    nameInput.value = String(draft.name ?? '');
    descriptionInput.value = String(draft.description ?? '');
    authorInput.value = String(draft.author ?? '');
    tags.set(Array.isArray(draft.tags) ? draft.tags : []);
    return String(draft.start ?? '');
  } catch {
    return false;
  }
}

/* Start from a store theme: both its versions when it has a light one. */

function startWith(t) {
  restore('dark', t, t && look(t).light ? DISCORD_LIGHT : DISCORD);
  restore('light', t?.light, DISCORD_LIGHT);
  setLight(Boolean(t?.light));
  setRadius(t?.radiusScale ?? 1);
  fill();
}

startFrom.addEventListener('change', () => {
  startWith(catalog.find((t) => t.name === startFrom.value) ?? null);
  update();
});

lightVersion.addEventListener('change', () => {
  setLight(lightVersion.checked);
  // Turned on, the light version shows, so it is clear what changed.
  if (hasLight()) setEditing('light');
  fill();
  update();
});

editingSwitch.addEventListener('change', (event) => {
  setEditing(event.target.value === 'light' ? 'light' : 'dark');
  fill();
  update();
});

async function loadCatalog(selected) {
  try {
    catalog = await fetchThemes();
  } catch {
    return;
  }
  startFrom.append(...catalog.map((t) => element('option', { value: t.name, textContent: t.title })));
  // "Edit a copy" on a theme's page opens the maker with ?from=<name>. The parameter goes once
  // used, so a reload keeps the edits.
  const from = catalog.find((t) => t.name === new URLSearchParams(location.search).get('from'));
  if (from) {
    startFrom.value = from.name;
    startWith(from);
    history.replaceState(null, '', location.pathname);
  } else if (selected && catalog.some((t) => t.name === selected)) {
    startFrom.value = selected;
  }
  update();
}

form.addEventListener('input', (event) => {
  if (event.target === radius || event.target.closest('#about-fields')) update();
});
form.addEventListener('submit', (event) => event.preventDefault());

download.addEventListener('click', () => {
  const t = current();
  saveFile(new Blob([css(t)], { type: 'text/css' }), `${slug(t.name) || 'my-theme'}.theme.css`);
});

propose.addEventListener('click', (event) => {
  if (propose.getAttribute('aria-disabled') !== 'true') {
    // GitHub fills the new file from the link; the clipboard is there in case it does not.
    navigator.clipboard?.writeText(code.textContent).then(
      () => (proposeStatus.textContent = 'GitHub opens in a new tab. The code is copied too, if its editor is empty.'),
      () => {});
    return;
  }
  event.preventDefault();
  proposeStatus.textContent = '';
  requestAnimationFrame(() => update());
});

const restored = loadDraft();
fill();
update();
loadCatalog(restored || '');
