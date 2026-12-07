// Every theme, with a search box, a sort order, a dark or light filter (a theme that follows
// Discord's mode is under both) and tags: a click on some shows the themes that have any of them, a
// second click hides them. The sort and the tags are kept in the address, like
// `?sort=downloads&tags=games,-animated`, so a filtered list can be shared. The previews of the
// animated themes switch between Discord and their shader alone, or stay on one of them.
import './site.js';
import {
  AUTO_TAGS, TAGS, TAG_HINTS, TOPIC_TAGS, cardPreviews, element, fetchThemes, fits, ratingScore, showStats, themeCard,
  themeStats, themeTags,
} from './theme-kit.js';

const list = document.getElementById('themes-catalog');
const status = document.getElementById('themes-status');
const search = document.getElementById('theme-search');
const sort = document.getElementById('theme-sort');
const tones = document.querySelectorAll('input[name="tone"]');
const tagBox = document.getElementById('tag-filter');
const chips = document.getElementById('tag-chips');
const clear = document.getElementById('tag-clear');
const previews = document.querySelectorAll('input[name="previews"]');

// How the previews show a shader: "auto" switches between Discord and the shader alone, kept in
// this browser. With less motion asked for, they stay on Discord unless picked otherwise.
const VIEW = 'ultracord-previews';
const VIEWS = ['auto', 'discord', 'shader'];
// How long each view stays in "auto", in milliseconds.
const SHOW_DISCORD = 6000;
const SHOW_SHADER = 5000;
let viewTimer = 0;

// Some shaders darken themselves under Discord's text with a "Dark veil" setting. Shown alone here,
// they lift it, in step with Discord's window fading out (styles.css, 0.8 s), and put it back after.
// The theme's own page keeps it.
const VEIL_FADE = 800;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
// How much of each veil shows, from 0 to 1 (its default), and where it is going.
let veil = 1;
let veilGoal = 1;
let veilFrame = 0;
let veilLast = 0;

let entries = [];
let stats = null;

/** Each tag's state: "on" shows the themes that have it (or another tag "on"), "off" hides them. */
const picked = new Map();
const NEXT = { '': 'on', on: 'off', off: '' };
const SAID = { '': '', on: ', shown', off: ', hidden' };

const stat = (entry, key) => stats?.[entry.theme.name]?.[key] ?? 0;
// The most first, ties in the featured order.
const most = (key) => (a, b) => stat(b, key) - stat(a, key) || a.rank - b.rank;
const ORDERS = {
  featured: (a, b) => a.rank - b.rank,
  downloads: most('downloads'),
  rated: (a, b) => ratingScore(stats?.[b.theme.name]) - ratingScore(stats?.[a.theme.name]) || a.rank - b.rank,
  comments: most('comments'),
  name: (a, b) => a.theme.title.localeCompare(b.theme.title),
};

function filter() {
  const query = search.value.trim().toLowerCase();
  const tone = document.querySelector('input[name="tone"]:checked').value;
  // A theme shows with any of the tags turned on, and none of those turned off.
  const on = [...picked].filter(([, state]) => state === 'on').map(([tag]) => tag);
  const off = [...picked].filter(([, state]) => state === 'off').map(([tag]) => tag);
  let shown = 0;
  for (const { theme, item, tags } of entries) {
    const match = (!query || item.dataset.search.includes(query)) && fits(theme, tone) &&
      (!on.length || on.some((tag) => tags.includes(tag))) && !off.some((tag) => tags.includes(tag));
    item.hidden = !match;
    if (match) shown++;
  }
  if (!entries.length) return;
  const noun = (n) => `${n} ${n === 1 ? 'theme' : 'themes'}`;
  status.textContent = shown === entries.length ? `${noun(shown)}.` : `${shown} of ${noun(entries.length)}.`;
}

/** The address with `key` set to `value`, or without it when `value` is empty. */
function keep(key, value) {
  const url = new URL(location.href);
  if (value) url.searchParams.set(key, value);
  else url.searchParams.delete(key);
  // The box that hid the animated themes before tags.
  url.searchParams.delete('animated');
  // Commas read better than %2C, and mean the same in a query.
  url.search = url.searchParams.toString().replace(/%2C/gi, ',');
  history.replaceState(null, '', url);
}

function order() {
  const by = ORDERS[sort.value] ?? ORDERS.featured;
  list.append(...[...entries].sort(by).map((entry) => entry.item));
  keep('sort', sort.value === 'featured' ? '' : sort.value);
}

/** One button per tag that some theme has, with how many have it: the theme's own tags, then the store's. */
function drawChips() {
  const counts = new Map();
  for (const { tags } of entries) for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const chip = (tag) => {
    const button = element('button', { type: 'button', className: 'tag-chip', title: TAG_HINTS[tag] ?? '' },
      element('span', { className: 'tag-mark', ariaHidden: 'true' }),
      element('span', { className: 'tag-name', textContent: TAGS[tag] }),
      element('span', { className: 'tag-count', textContent: ` ${counts.get(tag)}` }),
      element('span', { className: 'visually-hidden tag-state' }));
    button.dataset.tag = tag;
    return button;
  };
  const group = (tags) => Object.keys(tags).filter((tag) => counts.has(tag)).map(chip);
  const topics = group(TOPIC_TAGS);
  const auto = group(AUTO_TAGS);
  chips.replaceChildren(...topics, ...(topics.length && auto.length ? [element('span', { className: 'tag-gap', ariaHidden: 'true' })] : []), ...auto);
  // A tag from the address that no theme has would hide everything without a button to undo it.
  for (const tag of picked.keys()) if (!counts.has(tag)) picked.delete(tag);
  tagBox.hidden = !counts.size;
}

/** The buttons, the list and the address after the tags changed. */
function applyTags() {
  for (const button of chips.querySelectorAll('.tag-chip')) {
    const state = picked.get(button.dataset.tag) ?? '';
    button.dataset.state = state;
    button.querySelector('.tag-state').textContent = SAID[state];
  }
  clear.hidden = !picked.size;
  filter();
  keep('tags', [...picked].map(([tag, state]) => (state === 'off' ? `-${tag}` : tag)).join(','));
}

/** The veil setting of a card's shader, a number named or labeled "veil", or null. */
function veilOf(preview) {
  return preview?.params.find((param) => param.kind === 'number' && /veil/i.test(`${param.name} ${param.label}`)) ?? null;
}

/** Gives each veil its share of its default, the default itself (no value) at 1. */
function paintVeils() {
  for (const { preview, veilParam } of entries) {
    if (veilParam) preview.set(veilParam.name, veil === 1 ? undefined : veilParam.default * veil);
  }
}

function stepVeils(ms) {
  // The first frame only notes the time. With less motion asked for, the veil jumps, as the window does.
  const step = calm.matches ? 1 : veilLast ? (ms - veilLast) / VEIL_FADE : 0;
  veilLast = ms;
  veil = veilGoal > veil ? Math.min(veilGoal, veil + step) : Math.max(veilGoal, veil - step);
  paintVeils();
  veilFrame = veil === veilGoal ? 0 : requestAnimationFrame(stepVeils);
}

function fadeVeils(lifted) {
  veilGoal = lifted ? 0 : 1;
  if (veilFrame || veil === veilGoal) return;
  veilLast = 0;
  veilFrame = requestAnimationFrame(stepVeils);
}

/** The shader alone on the animated previews, or Discord over it, then the other after a while in "auto". */
function showShader(on, view) {
  list.classList.toggle('shows-shader', on);
  fadeVeils(on);
  clearTimeout(viewTimer);
  if (view === 'auto') viewTimer = setTimeout(() => showShader(!on, view), on ? SHOW_SHADER : SHOW_DISCORD);
}

function setView(view) {
  for (const input of previews) input.checked = input.value === view;
  showShader(view === 'shader', view);
}

function readView() {
  let saved = null;
  try {
    saved = localStorage.getItem(VIEW);
  } catch {}
  if (VIEWS.includes(saved)) return saved;
  return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'discord' : 'auto';
}

function readAddress() {
  const query = new URLSearchParams(location.search);
  const wanted = query.get('sort');
  if (wanted && wanted in ORDERS) sort.value = wanted;
  for (const word of (query.get('tags') ?? '').split(',')) {
    const tag = word.replace(/^-/, '');
    if (Object.hasOwn(TAGS, tag)) picked.set(tag, word.startsWith('-') ? 'off' : 'on');
  }
  // `?animated=0`, from the box that hid the animated themes before tags.
  if (query.get('animated') === '0') picked.set('animated', 'off');
}

async function load() {
  readAddress();
  try {
    // A local preview can point at a sample file: ?themes=./sample.json
    const themes = await fetchThemes();
    entries = themes.map((theme, rank) => {
      const item = themeCard(theme);
      const tags = themeTags(theme);
      item.dataset.search = [theme.title, theme.description, theme.author, ...tags.map((tag) => TAGS[tag]), theme.shader ? 'shader' : '']
        .join(' ').toLowerCase();
      const preview = cardPreviews.get(item) ?? null;
      return { theme, item, rank, tags, preview, veilParam: veilOf(preview) };
    });
    list.replaceChildren(...entries.map((entry) => entry.item));
    // The previews may open on the shader alone, already lifting their veils.
    paintVeils();
    if (!entries.length) {
      status.textContent = 'No themes yet. The first ones are on their way.';
      return;
    }
    drawChips();
    applyTags();
    order();
  } catch {
    status.textContent = 'The themes could not be loaded. Try again in a moment.';
    return;
  }
  stats = await themeStats();
  showStats(list, stats);
  // Without counts, only the featured and name orders mean anything.
  for (const option of sort.options) {
    if (!['featured', 'name'].includes(option.value)) option.disabled = !stats;
  }
  if (!stats && sort.selectedOptions[0]?.disabled) sort.value = 'featured';
  order();
}

for (const input of previews) {
  input.addEventListener('change', () => {
    setView(input.value);
    try {
      localStorage.setItem(VIEW, input.value);
    } catch {}
  });
}
setView(readView());
search.addEventListener('input', filter);
sort.addEventListener('change', order);
for (const tone of tones) tone.addEventListener('change', filter);
chips.addEventListener('click', (event) => {
  const button = event.target.closest('.tag-chip');
  if (!button) return;
  const next = NEXT[picked.get(button.dataset.tag) ?? ''];
  if (next) picked.set(button.dataset.tag, next);
  else picked.delete(button.dataset.tag);
  applyTags();
});
clear.addEventListener('click', () => {
  picked.clear();
  applyTags();
});
// A tag on a card filters the list here, rather than loading the page again.
list.addEventListener('click', (event) => {
  const link = event.target.closest('.tags a');
  if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const tag = new URL(link.href).searchParams.get('tags');
  if (!Object.hasOwn(TAGS, tag)) return;
  event.preventDefault();
  picked.clear();
  picked.set(tag, 'on');
  applyTags();
  tagBox.scrollIntoView({ block: 'nearest' });
});
load();
