// Shared by the home page and the theme maker: the theme catalog, Discord's default colors, the
// sketch of Discord drawn in a palette, and the readability rules the store checks.
import { shaderPreview } from './shader-preview.js';

export const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const THEMES = 'https://assets.ultracord.dev/themes/index.json';
export const HEX = /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i;

// Discord's own dark colors, for what a theme leaves unset.
export const DISCORD = {
  'bg-tertiary': '#1e1f22',
  'bg-secondary': '#2b2d31',
  'bg-primary': '#313338',
  'bg-elevated': '#383a40',
  'accent-color': '#5865f2',
  'text-normal': '#dbdee1',
  'text-muted': '#949ba4',
  'ui-border-color': '#3f4147',
};

// And its light ones, where a light version starts.
export const DISCORD_LIGHT = {
  'bg-tertiary': '#e3e5e8',
  'bg-secondary': '#f2f3f5',
  'bg-primary': '#ffffff',
  'bg-elevated': '#ebedef',
  'accent-color': '#5865f2',
  'text-normal': '#313338',
  'text-muted': '#5c5e66',
  'ui-border-color': '#e1e2e4',
};

/** The colors a theme sets: the variable, a short name and what it paints. */
export const COLORS = [
  ['bg-tertiary', 'Server list', 'The darkest level, behind the server icons'],
  ['bg-secondary', 'Channels', 'The channel and member lists'],
  ['bg-primary', 'Chat', 'Behind the messages'],
  ['bg-elevated', 'Popups', 'Menus, popouts and the message box'],
  ['accent-color', 'Accent', 'Buttons, links and highlights'],
  ['text-normal', 'Text', 'Messages, names and titles'],
  ['text-muted', 'Secondary text', 'Timestamps, channel names, hints'],
  ['ui-border-color', 'Borders', 'Separators and outlines'],
];

/* Colors as numbers, for what Sunbird derives from a theme. */

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const alphaOf = (hex) => (hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1);
const hexOf = (c) => `#${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;

function hsl([r, g, b]) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, l > 0.5 ? d / (2 - max - min) : d / (max + min), l];
}

function rgb([h, s, l]) {
  const k = (n) => (n + h * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)));
}

/** `hex` with its lightness moved by `delta`. */
function shift(hex, delta) {
  const [h, s, l] = hsl(rgbOf(hex));
  return hexOf(rgb([h, s, Math.min(1, Math.max(0, l + delta))]));
}

/** `a` moved toward `b` by `t`, see-through as much as they are. */
function mix(a, b, t) {
  const [x, y] = [[...rgbOf(a), alphaOf(a)], [...rgbOf(b), alphaOf(b)]];
  const out = x.map((v, i) => v + (y[i] - v) * t);
  return hexOf(out[3] < 1 ? out : out.slice(0, 3));
}

/**
 * `hex` as opaque as Discord draws it. A see-through surface hides more of what is under it in
 * Discord than in a browser: measured on Power and Lava, it acts as if its opacity went through
 * sRGB's curve, so 16% looks like 44%.
 */
function drawn(hex) {
  const a = alphaOf(hex);
  if (a >= 1) return hex;
  return hexOf([...rgbOf(hex), a <= 0.0031308 ? a * 12.92 : 1.055 * a ** (1 / 2.4) - 0.055]);
}

/** White or near black, whichever reads better on `hex`. */
const readableOn = (hex) => (contrast('#ffffff', hex) >= contrast('#111214', hex) ? '#ffffff' : '#111214');

/**
 * Discord colors a theme can also set one by one, over what the broad colors give them: the token,
 * a short name, what it paints, and what Sunbird gives it otherwise (from the broad colors and the
 * fine ones above it).
 */
export const FINE = [
  ['text-link', 'Links', 'Links in messages', (c) => c['accent-color']],
  ['header-primary', 'Headings', 'Titles and other strong text', (c, light) => shift(c['text-normal'], light ? -0.06 : 0.06)],
  ['mention-foreground', 'Mentions', 'The @name in a mention', (c) => c['accent-color']],
  ['channeltextarea-background', 'Message box', 'Where you type', (c) => mix(c['bg-primary'], c['bg-elevated'], 0.65)],
  ['button-filled-brand-background', 'Buttons', 'Filled buttons, like Join or Send', (c) => c['accent-color']],
  ['button-filled-brand-text', 'Button text', 'Text on filled buttons', (c, light, fine) => readableOn(fine['button-filled-brand-background'])],
];

// The store's readability rules, the same as `tools/themes.mjs` in the store's repository: text
// needs 4.5:1 on the chat and on the channels, secondary text 3:1 on the chat.
export const CONTRAST = [
  ['text-normal', 'bg-primary', 4.5, 'Text on chat'],
  ['text-normal', 'bg-secondary', 4.5, 'Text on channels'],
  ['text-muted', 'bg-primary', 3, 'Secondary text on chat'],
];

export function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** A theme's folder and file name from its title: "Rosé Pine" gives `rose-pine`. */
export function slug(text) {
  return text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** A local preview can point a fetch at a sample file, like `?themes=./sample.json`. */
export function source(param, fallback) {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  return (local && new URLSearchParams(location.search).get(param)) || fallback;
}

export function isTheme(t) {
  return t && typeof t === 'object' && NAME.test(t.name) &&
    ['title', 'description', 'version', 'author', 'url'].every((key) => typeof t[key] === 'string') &&
    t.url.startsWith('https://assets.ultracord.dev/themes/') &&
    t.colors && typeof t.colors === 'object' &&
    (t.light === undefined || (t.light && typeof t.light.colors === 'object' && t.light.colors !== null)) &&
    (t.shader === undefined || (t.shader && typeof t.shader.code === 'string' && Array.isArray(t.shader.reads)));
}

/**
 * The store's themes in Featured order: the ones the store pins (its featured.json) in their
 * places, then the others by name, then the ones coming soon.
 */
export async function fetchThemes() {
  const res = await fetch(source('themes', THEMES), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const place = (t) => (Number.isInteger(t.featured) && t.featured > 0 ? t.featured : Infinity);
  // Two unpinned themes give NaN, which falls through to their names.
  return (await res.json()).filter(isTheme).sort((a, b) =>
    Number(Boolean(a.comingSoon)) - Number(Boolean(b.comingSoon)) || place(a) - place(b) || a.title.localeCompare(b.title));
}

/**
 * What a theme shows: its broad colors, Discord's for those it leaves out, and the fine ones,
 * derived like Sunbird does when it does not set them. `mode` "light" is the light version of a
 * theme that follows Discord's mode.
 */
export function look(t, mode = 'main') {
  const version = mode === 'light' && t.light ? t.light : t;
  const set = (map, key) => (HEX.test(map?.[key] ?? '') ? map[key] : null);
  const chat = set(version.colors, 'bg-primary');
  const light = version === t.light || t.mode === 'light' ||
    (t.mode !== 'dark' && chat !== null && luminance(chat.slice(0, 7)) > 0.4);
  const colors = { ...(light ? DISCORD_LIGHT : DISCORD) };
  for (const key of Object.keys(colors)) colors[key] = set(version.colors, key) ?? colors[key];
  const fine = {};
  for (const [key, , , derive] of FINE) fine[key] = set(version.tokens, key) ?? derive(colors, light, fine);
  return { colors, fine, light };
}

export const palette = (t, mode) => look(t, mode).colors;

// The people in the preview, with the color of their avatar (pictures in Discord, so not the theme's).
const PEOPLE = {
  Nova: '#e07a4f',
  Rook: '#4f86e0',
  Mira: '#a35fe0',
  Ash: '#3fa37a',
  Sol: '#d4a531',
  Ivy: '#d8577f',
};

const PREVIEW_ICONS = {
  chevron: 'M6 9l6 6 6-6',
  more: 'M9 6l6 6-6 6',
  speaker: 'M4 9h4l5-4v14l-5-4H4zM16.5 8.5a5 5 0 0 1 0 7',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  headset: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H4zM17 15h3v5h-3z',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1',
  bell: 'M18 9a6 6 0 0 0-12 0c0 6-2.5 8-2.5 8h17S18 15 18 9M13.7 20.5a2 2 0 0 1-3.4 0',
  members: 'M15 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M8.5 10.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM21 19v-1a4 4 0 0 0-3-3.9M15.5 4.6a3 3 0 0 1 0 5.8',
  gift: 'M20 12v8.5H4V12M2.5 7.5h19V12h-19zM12 20.5v-13M12 7.5H8a2.3 2.3 0 0 1 0-4.6c3 0 4 4.6 4 4.6zM12 7.5h4a2.3 2.3 0 0 0 0-4.6c-3 0-4 4.6-4 4.6z',
  smile: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 14s1.3 2 3.5 2 3.5-2 3.5-2M9 9.5h.01M15 9.5h.01',
  bubble: 'M4 4.5h16v11H10l-6 4.5z',
  back: 'M19 12H5M11 6l-6 6 6 6',
  next: 'M5 12h14M13 6l6 6-6 6',
  inbox: 'M4 13l2.5-8h11L20 13v6H4zM4 13h5l1 2h4l1-2h5',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.4M12 17h.01',
  minimize: 'M6 12h12',
  maximize: 'M6.5 6.5h11v11h-11z',
  close: 'M6 6l12 12M18 6L6 18',
  invite: 'M14 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M8.5 10.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 8v6M16 11h6',
  threads: 'M10 4L8 20M16 4l-2 16M4.5 9h15M3.5 15h15',
  pin: 'M15 4l5 5-2.5 1-4 4 .5 3.5-1.5 1.5L5 11.5 6.5 10l3.5.5 4-4zM8.5 15.5L4 20',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  plus: 'M12 5v14M5 12h14',
  sticker: 'M20 13V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7zM20 13l-7 7M9 10h.01M15 10h.01',
  apps: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM17 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  reply: 'M9 7l-5 5 5 5M4 12h11a5 5 0 0 1 5 5v1',
  forward: 'M15 7l5 5-5 5M20 12H9a5 5 0 0 0-5 5v1',
  dots: 'M5 10.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM12 10.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM19 10.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
};

const tpIcon = (name, extra = '') => svgIcon(PREVIEW_ICONS[name], { className: extra ? `tp-icon ${extra}` : 'tp-icon' });
const text = (className, textContent) => element('span', { className, textContent });

/** `node`, marked as the Discord element with the ID `id`, which element rules name. */
function as(id, node) {
  node.dataset.sb = id;
  return node;
}

/** A container Discord has around its elements without an ID, which element rules reach as div. */
function box(className, ...children) {
  const node = element('div', { className }, ...children);
  node.dataset.sbd = '';
  return node;
}

/** A round avatar with the person's initial, and a status dot when `status` is given. */
function avatar(name, status) {
  const node = element('span', { className: 'tp-avatar', textContent: name[0] });
  node.style.setProperty('--av', PEOPLE[name]);
  if (status) node.append(element('span', { className: `tp-status is-${status}` }));
  return node;
}

/** What shows over a message under the mouse: quick reactions, then react, reply, forward, more. */
const tools = () => element('div', { className: 'tp-tools' },
  text('tp-tool', '🔥'), text('tp-tool', '👍'), text('tp-tool', '😂'), element('span', { className: 'tp-tools-sep' }),
  tpIcon('smile'), tpIcon('reply'), tpIcon('forward'), tpIcon('dots'));

/** One message: avatar, name and time, then its lines, with the tools it shows under the mouse. */
function message(name, time, ...body) {
  return as('chat-item', element('div', { className: 'tp-msg' },
    avatar(name),
    element('div', { className: 'tp-msg-body' },
      element('div', { className: 'tp-msg-top' }, text('tp-author', name), text('tp-time', time)),
      ...body),
    tools()));
}

const channel = (name, state = '', kind = 'text') => element('div', { className: `tp-chan ${state}` },
  kind === 'voice' ? tpIcon('speaker') : text('tp-hash', '#'), text('tp-chan-name', name),
  ...(kind === 'voice' ? [] : [tpIcon('invite', 'tp-chan-invite')]));

/** A right-click menu entry, with its icon and an arrow when it opens a submenu. */
const menuItem = (label, icon, state = '', submenu = false) => element('div', { className: `tp-menu-item ${state}` },
  tpIcon(icon), text('', label), ...(submenu ? [tpIcon('more', 'tp-menu-more')] : []));

/**
 * A Discord window drawn in `t`'s palette, with real text, as the desktop app draws it: the title
 * bar, the server list, the channels, a chat with an embed, a mention, reactions, a message under
 * the mouse and a right-click menu, the message box, the members and your own panel.
 * The styles lay it out at Discord's size and scale it to the preview's width. Its parts carry the
 * IDs of Discord's elements, inside the containers Discord has, for a theme's element rules.
 */
export function sketch(t) {
  const bar = as('title-bar', element('div', { className: 'tp-bar' },
    element('span', { className: 'tp-bar-nav' }, tpIcon('back'), tpIcon('next')),
    element('span', { className: 'tp-bar-title' }, text('tp-bar-icon', 'UC'), as('app-title', text('', 'Ultracord'))),
    element('span', { className: 'tp-bar-tools' }, tpIcon('inbox'), tpIcon('help'), element('span', { className: 'tp-bar-sep' }),
      tpIcon('minimize'), tpIcon('maximize'), tpIcon('close'))));

  const guild = (letters, state = '') => element('span', { className: `tp-guild ${state}` }, text('tp-guild-letters', letters));
  const rail = as('rail-nav', element('div', { className: 'tp-rail' },
    element('span', { className: 'tp-guild is-home' }, tpIcon('bubble')),
    element('span', { className: 'tp-rail-sep' }),
    guild('UC', 'is-active'), guild('Sb', 'is-unread'), guild('PX'), guild('Gg', 'is-unread'), guild('Ar'),
    element('span', { className: 'tp-guild is-add' }, tpIcon('plus'))));

  const category = (name) => element('div', { className: 'tp-cat' }, text('', name), tpIcon('chevron'));
  // Discord's channel column holds a box with the server's name and the channels under it.
  const side = as('sidebar-nav', element('div', { className: 'tp-side' }, box('tp-side-in',
    as('guild-header-row', element('div', { className: 'tp-guild-name' },
      as('guild-header', text('', 'Ultracord')), tpIcon('chevron'), tpIcon('invite', 'tp-guild-invite'))),
    as('channels', element('div', { className: 'tp-chans' },
      category('Text channels'),
      channel('welcome'),
      channel('general', 'is-active'),
      channel('themes', 'is-unread'),
      channel('showcase'),
      channel('help'),
      category('Voice channels'),
      channel('Lounge', '', 'voice'),
      element('div', { className: 'tp-voice' }, avatar('Sol'), text('', 'Sol')),
      element('div', { className: 'tp-voice' }, avatar('Ivy'), text('', 'Ivy')))))));

  // Mira's message is the one under the mouse.
  const pointed = message('Mira', 'Today at 18:07',
    element('span', { className: 'tp-line' }, 'Every palette is on ', text('tp-link', 'ultracord.dev')));
  pointed.classList.add('is-hover');
  const log = as('chat-messages-section', element('div', { className: 'tp-log' },
    message('Sol', 'Today at 17:48', text('tp-line', 'does it come in light too?')),
    message('Ivy', 'Today at 17:52', text('tp-line', 'yep, it follows Discord')),
    message('Nova', 'Today at 18:02',
      text('tp-line', 'Finished my theme, have a look:'),
      element('div', { className: 'tp-embed' },
        text('tp-embed-site', 'ultracord.dev'),
        text('tp-embed-title', 'Midnight Garden'),
        text('tp-embed-text', 'Deep greens, a gold accent and soft corners.'),
        element('span', { className: 'tp-button' }, text('', 'Get the theme')))),
    element('div', { className: 'tp-new' }, element('span', { className: 'tp-new-line' }), text('tp-new-pill', 'New')),
    element('div', { className: 'tp-mentioned' },
      message('Rook', 'Today at 18:05',
        element('span', { className: 'tp-line' }, text('tp-mention', '@Ash'), ' the accent looks great on the buttons'),
        element('div', { className: 'tp-reactions' },
          element('span', { className: 'tp-reaction is-mine' }, text('', '🔥'), text('tp-count', '4')),
          element('span', { className: 'tp-reaction' }, text('', '👍'), text('tp-count', '2'))))),
    pointed));

  const menu = element('div', { className: 'tp-menu' },
    element('div', { className: 'tp-menu-quick' }, ...['🔥', '👍', '😂', '❤️'].map((emoji) => text('tp-menu-emoji', emoji))),
    menuItem('Add Reaction', 'smile', 'is-hover', true),
    element('span', { className: 'tp-menu-sep' }),
    menuItem('Reply', 'reply'),
    menuItem('Forward', 'forward'),
    element('span', { className: 'tp-menu-sep' }),
    menuItem('Copy Text', 'copy'),
    element('span', { className: 'tp-menu-sep' }),
    menuItem('Delete Message', 'trash', 'is-danger'));

  const head = as('channel-header', element('div', { className: 'tp-head' },
    text('tp-hash', '#'), as('channel-header-title', text('tp-head-name', 'general')), element('span', { className: 'tp-head-sep' }),
    text('tp-topic', 'Show what you made'),
    element('span', { className: 'tp-head-icons' }, tpIcon('threads'), tpIcon('bell'), tpIcon('pin'), tpIcon('members')),
    element('span', { className: 'tp-search' }, text('', 'Search Ultracord'), tpIcon('search'))));

  // The menu is a popup of the window's, over the chat rather than in it.
  const chat = as('chat-pane', element('div', { className: 'tp-chat' },
    box('tp-chat-in',
      log,
      as('composer-backing', element('div', { className: 'tp-composer' },
        tpIcon('plus', 'tp-plus'), as('composer-field', text('tp-placeholder', 'Message #general')),
        tpIcon('gift'), text('tp-gif', 'GIF'), tpIcon('sticker'), tpIcon('smile'), tpIcon('apps'))),
      text('tp-typing', 'Rook is typing…')),
    menu));

  const member = (name, activity, status) => element('div', { className: `tp-member${status === 'offline' ? ' is-offline' : ''}` },
    avatar(name, status === 'offline' ? null : status),
    element('div', { className: 'tp-member-text' }, text('tp-member-name', name), ...(activity ? [text('tp-time', activity)] : [])));
  const members = as('member-list', element('div', { className: 'tp-members' },
    text('tp-cat', 'Online - 4'),
    member('Nova', 'Making themes', 'online'),
    member('Rook', null, 'online'),
    member('Mira', 'In a call', 'idle'),
    member('Ash', null, 'dnd'),
    text('tp-cat', 'Offline - 2'),
    member('Sol', null, 'offline'),
    member('Ivy', null, 'offline')));

  const me = as('user-panels', element('div', { className: 'tp-me' },
    avatar('Ash', 'online'),
    element('div', { className: 'tp-me-name' }, text('tp-author', 'Ash'), text('tp-time', 'Online')),
    tpIcon('mic'), tpIcon('chevron', 'tp-me-more'), tpIcon('headset'), tpIcon('chevron', 'tp-me-more'), tpIcon('gear')));

  // Under the title bar, Discord's panels sit in slots: the channels, then the header over the
  // chat and the members. They take no room of their own until a theme has element rules.
  const body = as('app-body', element('div', { className: 'tp-body' },
    box('tp-slot tp-slot-side', side),
    box('tp-slot tp-slot-main', head, box('tp-slot-row', chat, box('tp-slot tp-slot-members', members)))));
  const root = element('div', { className: 'tp' }, element('div', { className: 'tp-app' }, bar, rail, body, me));
  root.setAttribute('aria-hidden', 'true');
  paintSketch(root, t);
  return root;
}

/** Repaints a sketch, for live previews, in the light version with `mode` "light". */
export function paintSketch(root, t, mode) {
  const { colors, fine } = look(t, mode);
  const version = mode === 'light' && t.light ? t.light : t;
  // Discord's frame line, which a theme can take away with its own token.
  const frame = version.tokens?.['app-frame-border'];
  if (HEX.test(frame ?? '')) root.style.setProperty('--tp-frame', drawn(frame));
  else root.style.removeProperty('--tp-frame');
  drawRules(root, version.elementRules);
  // The theme's button text suits the accent while the buttons are the accent. Once they have their
  // own color, what else is painted in the accent takes the text that reads best on it.
  const button = fine['button-filled-brand-background'];
  const same = button.slice(0, 7).toLowerCase() === colors['accent-color'].slice(0, 7).toLowerCase();
  const onAccent = same ? fine['button-filled-brand-text'] : readableOn(colors['accent-color']);
  const vars = {
    '--tp-btn': button,
    '--tp-on-accent': onAccent,
    '--tp-link': fine['text-link'],
    '--tp-header': fine['header-primary'],
    '--tp-mention': fine['mention-foreground'],
    '--tp-input': drawn(fine['channeltextarea-background']),
    '--tp-btn-text': fine['button-filled-brand-text'],
    '--tp-tertiary': drawn(colors['bg-tertiary']),
    '--tp-secondary': drawn(colors['bg-secondary']),
    '--tp-primary': drawn(colors['bg-primary']),
    '--tp-elevated': colors['bg-elevated'],
    '--tp-accent': colors['accent-color'],
    '--tp-text': colors['text-normal'],
    '--tp-muted': colors['text-muted'],
    '--tp-border': colors['ui-border-color'],
    '--tp-r': String(typeof t.radiusScale === 'number' ? t.radiusScale : 1),
  };
  for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value);
}

/*
 * Element rules (Sunbird 0.8.2): rules beside a theme's colors that name Discord's elements by their
 * IDs, in paths through Discord's containers. The store hands them over with var() put in (its
 * keptRules), and the sketch draws them as CSS on the parts that carry those IDs. They apply in the
 * file's order, as in Sunbird: each is as strong as the others, and stronger than the sketch's own.
 */

let ruledSketches = 0;
/** A container, with an ID or without: what `div` and `*` mean in a rule. */
const CONTAINER = ':is([data-sb], [data-sbd])';

/** One step of a rule's path (`#chat-pane`, `div:not([id])`) as CSS, or null for what the sketch lacks. */
function stepCss(step) {
  const name = /^(#[A-Za-z0-9_-]+|\*|div|svg|node|[A-Za-z_][\w:]*)/.exec(step)?.[1];
  if (!name) return null;
  const id = (word) => `[data-sb~="${word.slice(1)}"]`;
  let css;
  if (name.startsWith('#')) css = id(name);
  else if (name === '*' || name === 'div') css = CONTAINER;
  else if (name === 'svg') css = 'svg';
  // Components by their type and plain nodes: the sketch is made of containers only.
  else return null;
  for (const [mod, inner] of step.slice(name.length).matchAll(/\[id\]|:not\(([^()]*(?:\([^()]*\))?)\)|:[\w-]+(?:\([^)]*\))?/g)) {
    if (mod === '[id]') css += '[data-sb]';
    else if (mod === ':hover') continue;
    else if (inner === undefined) css += mod;
    else if (inner.startsWith('#')) css += `:not(${id(inner)})`;
    else if (inner === '[id]') css += ':not([data-sb])';
    else if (inner === 'div') css += `:not(${CONTAINER})`;
    else if (inner.startsWith(':')) css += mod;
    // A type the sketch does not have: nothing there is one.
  }
  return css;
}

/**
 * A rule's selector as CSS for the sketch with the ID `scope`, or null when it names something the
 * sketch does not draw. `::before` and `::after` stay pseudo-elements, `::icon` reaches the icons,
 * `::image` the pictures, and `::text` and `::box` the element itself.
 */
function selectorCss(scope, selector) {
  const words = selector.replace(/>/g, ' > ').trim().split(/\s+/);
  let ending = '';
  const last = words.length - 1;
  const end = /::(text|icon|image|box|before|after)$/.exec(words[last]);
  if (end) {
    words[last] = words[last].slice(0, end.index);
    ending = { before: '::before', after: '::after', icon: ' svg', image: ' .tp-avatar' }[end[1]] ?? '';
  }
  const hover = /:hover$/.test(words[last]);
  const path = [];
  for (const word of words) {
    if (word === '>') {
      path.push('>');
      continue;
    }
    const css = stepCss(word);
    if (css === null) return null;
    path.push(css);
  }
  const at = (state) => `${scope}${state} :where(${path.join(' ')}${state === '.is-interactive' ? ':hover' : state ? '.is-hover' : ''})${ending}`;
  // The pointer is the preview's once it takes it; before that, what it shows as pointed at.
  return hover ? `${at('.is-interactive')}, ${at(':not(.is-interactive)')}` : at('');
}

/**
 * A declaration as CSS. Lengths count Discord's pixels. `background` paints over what Discord draws
 * while `background-tint` recolors it, so they stay apart whatever their order. Borders are solid.
 */
function declarationCss(name, value) {
  const css = value.replace(/(^|[\s(,])(-?(?:\d+\.?\d*|\.\d+))d?px\b/g, (_, before, n) => `${before}calc(${n} * var(--tp-px))`);
  if (name === 'background' || name === 'background-color') return `background-image: linear-gradient(${css}, ${css})`;
  if (name === 'background-tint') return `background-color: ${css}`;
  if (name === 'border-width') return `border-style: solid; border-width: ${css}`;
  if (/^border-.+-width$/.test(name)) return `${name.replace(/-width$/, '-style')}: solid; ${name}: ${css}`;
  return `${name}: ${css}`;
}

/** Each sketch's rules, in a stylesheet of its own: the pages allow no <style> element. */
const ruleSheets = new WeakMap();

/** Draws a theme's element rules (`[{ selectors, declarations }]`) on a sketch, or takes them away. */
function drawRules(root, rules = []) {
  const app = root.querySelector('.tp-app');
  app.classList.toggle('is-ruled', rules.length > 0);
  let sheet = ruleSheets.get(root);
  if (!rules.length) {
    sheet?.replaceSync('');
    return;
  }
  if (!sheet) {
    sheet = new CSSStyleSheet();
    ruleSheets.set(root, sheet);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }
  root.id ||= `tp-ruled-${++ruledSketches}`;
  const css = [];
  for (const { selectors, declarations } of rules) {
    const shown = selectors.map((selector) => selectorCss(`#${root.id}`, selector)).filter(Boolean);
    if (shown.length) css.push(`${shown.join(', ')} { ${declarations.map(([name, value]) => declarationCss(name, value)).join('; ')}; }`);
  }
  sheet.replaceSync(css.join('\n'));
}

function luminance(hex) {
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast of two `#rrggbb` colors. */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Hands the visitor a file to save. */
export function saveFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  element('a', { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* Theme cards and pages. */

export const themeHref = (t) => `theme.html?name=${encodeURIComponent(t.name)}`;

/** Whether the theme's chat is light (in its main version, for one that follows Discord's mode). */
export const isLight = (t) => look(t).light;

/** Whether the theme shows under the "dark" or "light" filter: one that follows Discord's mode is both. */
export const fits = (t, tone) => tone === 'all' || Boolean(t.light) || (tone === 'light') === isLight(t);

/** For a port of someone else's palette or shader: a link to the original and its license. */
/*
 * Tags, as the store gives them (its tools/theme-check.mjs): the ones a theme picks, then the ones
 * the store adds from what its shader does. In the order the catalog's filters show them.
 */
export const TOPIC_TAGS = {
  games: 'Video games',
  anime: 'Anime',
  nature: 'Nature',
  space: 'Space',
  abstract: 'Abstract',
  retro: 'Retro',
  minimal: 'Minimal',
  pastel: 'Pastel',
  'see-through': 'See-through',
  editor: 'Code editor',
  fractal: 'Fractal',
  psychedelic: 'Psychedelic',
  horror: 'Horror',
  liminal: 'Liminal',
};
export const AUTO_TAGS = {
  animated: 'Animated',
  interactive: 'Interactive',
  audio: 'Audio visualizer',
};
export const TAGS = { ...AUTO_TAGS, ...TOPIC_TAGS };
export const TAG_HINTS = {
  animated: 'An animated background, drawn by a shader',
  interactive: 'Reacts to what happens in Discord: messages, mentions, typing, calls',
  audio: 'Moves with the sound Discord plays',
  'see-through': 'Your desktop shows behind Discord',
  editor: 'A palette from a code editor',
  liminal: 'Empty rooms, pools and corridors',
};

/** The theme's tags that the site knows. A catalog from before tags still has its shaders. */
export function themeTags(t) {
  const tags = Array.isArray(t.tags) ? t.tags.filter((tag) => typeof tag === 'string' && Object.hasOwn(TAGS, tag)) : [];
  if (t.shader && !tags.includes('animated')) tags.push('animated');
  return [...new Set(tags)];
}

/** The catalog showing only the themes with `tag`. */
export const tagHref = (tag) => `./?tags=${encodeURIComponent(tag)}`;

/** The theme's tags as links to the catalog filtered on each. */
export function tagList(t, className = 'tags') {
  const tags = themeTags(t);
  if (!tags.length) return null;
  return element('ul', { className, ariaLabel: 'Tags' }, ...tags.map((tag) =>
    element('li', {}, element('a', { href: tagHref(tag), textContent: TAGS[tag], title: TAG_HINTS[tag] ?? '' }))));
}

/** As many tags as a theme can pick, as the store's checks allow. */
export const MAX_TAGS = 4;

/**
 * A checkbox for each tag a theme can pick, in `box`: once MAX_TAGS are ticked, the others wait.
 * Gives `get()`, the ticked tags, and `set(tags)`.
 */
export function tagPicker(box, name) {
  box.replaceChildren(...Object.entries(TOPIC_TAGS).map(([tag, label]) =>
    element('label', { title: TAG_HINTS[tag] ?? '' }, element('input', { type: 'checkbox', name, value: tag }), label)));
  const inputs = [...box.querySelectorAll('input')];
  const limit = () => {
    const full = inputs.filter((input) => input.checked).length >= MAX_TAGS;
    for (const input of inputs) input.disabled = full && !input.checked;
  };
  box.addEventListener('change', limit);
  return {
    get: () => inputs.filter((input) => input.checked).map((input) => input.value),
    set(tags) {
      for (const input of inputs) input.checked = tags.includes(input.value);
      limit();
    },
  };
}

export function credit(t) {
  if (typeof t.source !== 'string' || !t.source.startsWith('https://')) return [];
  const license = typeof t.license === 'string' ? t.license : '';
  const short = license.split(',')[0].trim();
  return [element('li', { title: license },
    element('a', { href: t.source, rel: 'noopener', textContent: t.shader ? 'Original shader' : 'Original palette' }),
    short ? ` (${short})` : '')];
}

// Each theme version is also an asset of the store's `themes` release, where GitHub counts the
// downloads. The catalog gives its link as `download`.
const RELEASE = 'https://github.com/acasamit/ultracord/releases/download/themes/';

/**
 * The theme file. Through the release, GitHub serves it as an attachment and counts it. Without
 * one, it is fetched and saved as `<name>.theme.css`: on another origin, `download` alone opens it.
 */
export function downloadLink(t, className = 'button button-small button-ghost') {
  const release = typeof t.download === 'string' && t.download.startsWith(RELEASE) ? t.download : null;
  const link = element('a', { className, href: release ?? t.url },
    'Download', element('span', { className: 'visually-hidden', textContent: ` ${t.title}` }));
  // Stays in this tab, where site.js opens other sites in a new one.
  link.dataset.download = '';
  if (release) return link;
  link.addEventListener('click', async (event) => {
    event.preventDefault();
    try {
      const res = await fetch(t.url, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      saveFile(await res.blob(), `${t.name}.theme.css`);
    } catch {
      location.href = t.url;
    }
  });
  return link;
}

/**
 * What a theme that is coming soon shows where its Download button will be. Released Sunbird does
 * not draw theme shaders yet, so the store lists theirs without one.
 */
export function soonTag(className = 'button button-small') {
  return element('span', { className: `${className} is-soon`, textContent: 'Coming soon' });
}

/** Each card's running shader preview (see shaderPreview), by the card's list item. */
export const cardPreviews = new WeakMap();

/** A card with the theme's sketch and palette. The whole card opens the theme's page. */
export function themeCard(t) {
  const colors = palette(t);
  const swatches = element('ul', { className: 'swatches', ariaLabel: 'Palette' },
    ...COLORS.slice(0, 7).map(([key, label]) => {
      const item = element('li', { title: `${label} ${colors[key]}` },
        element('span', { className: 'visually-hidden', textContent: `${label} ${colors[key]}` }));
      item.style.setProperty('--c', colors[key]);
      return item;
    }));
  const drawn = sketch(t);
  const article = element('article', { className: 'card theme-card' },
    drawn,
    element('h3', {}, element('a', { className: 'card-link', href: themeHref(t), textContent: t.title })),
    element('p', { textContent: t.description }),
    element('ul', { className: 'meta' },
      element('li', { textContent: `v${t.version}` }),
      element('li', { textContent: `by ${t.author}` }),
      ...(t.light ? [element('li', { textContent: 'Dark & light' })] : []),
      ...credit(t)),
    tagList(t) ?? '',
    swatches,
    element('footer', {}, t.comingSoon ? soonTag() : downloadLink(t)));
  // The mouse over the card moves the shader, as over Discord's window.
  const live = t.shader ? shaderPreview(drawn, t.shader, { host: article }) : null;
  article.style.setProperty('--tp-accent', colors['accent-color']);
  article.dataset.theme = t.name;
  if (t.comingSoon) article.dataset.soon = '';
  const item = element('li', {}, article);
  if (live) cardPreviews.set(item, live);
  return item;
}

/* Downloads, ratings and comments, which the store counts every hour and after each comment. */

const STATS = 'https://assets.ultracord.dev/themes/stats.json';
export const STAT_KEYS = ['downloads', 'rating', 'comments'];
const NOUNS = { downloads: 'download', comments: 'comment', rating: 'rating' };
const ICONS = {
  downloads: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14',
  rating: 'M7.5 11v9h-3v-9zm0 0 3.6-7.1a1.8 1.8 0 0 1 3.3 1.2L13.6 9h5a2 2 0 0 1 2 2.4l-1.3 6.8a2.2 2.2 0 0 1-2.2 1.8H7.5',
  comments: 'M4 4.5h16v11H10l-6 4.5z',
};

/** The 👍 and 👎 on a theme's thread, as a share of positive ratings. */
export function rating(stats) {
  const up = stats?.up;
  const down = stats?.down;
  if (typeof up !== 'number' || typeof down !== 'number') return null;
  const votes = up + down;
  return { votes, percent: votes ? Math.round((up / votes) * 100) : null };
}

/**
 * How sure we are a theme is liked: the low end of the Wilson interval at 95%. A single 👍 then
 * ranks below 95% of 200 votes, which a plain percentage would not do.
 */
export function ratingScore(stats) {
  const r = rating(stats);
  if (!r?.votes) return -1;
  const z = 1.96;
  const n = r.votes;
  const p = stats.up / n;
  return (p + (z * z) / (2 * n) - z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / (1 + (z * z) / n);
}

/** Each theme's counts, `{ name: { downloads, comments, reactions } }`, or null. */
export async function themeStats() {
  try {
    // A local preview can point at a sample file: ?stats=./sample.json
    const res = await fetch(source('stats', STATS), { cache: 'no-cache' });
    if (!res.ok) return null;
    const body = await res.json();
    return body && typeof body.themes === 'object' ? body.themes : null;
  } catch {
    return null;
  }
}

export const countText = (n, key) => `${n.toLocaleString('en')} ${NOUNS[key]}${n === 1 ? '' : 's'}`;

/** A decorative icon from one path. Stroked by default, filled with `fill`. */
export function svgIcon(d, { viewBox = '0 0 24 24', fill = false, className = '' } = {}) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  if (fill) {
    path.setAttribute('fill', 'currentColor');
  } else {
    for (const [name, value] of [['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '2'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round']]) {
      path.setAttribute(name, value);
    }
  }
  svg.append(path);
  return svg;
}

export const STAT_ICONS = ICONS;
const icon = (key) => svgIcon(ICONS[key]);

/**
 * The counts a theme has, zeros included, with an icon each. `labels` spells them out. A theme
 * that is coming soon has no downloads to count.
 */
export function statsRow(stats, labels = false, soon = false) {
  const row = element('ul', { className: 'stats', ariaLabel: 'Stats' });
  for (const key of STAT_KEYS) {
    if (soon && key === 'downloads') continue;
    let short;
    let text;
    if (key === 'rating') {
      const r = rating(stats);
      if (!r) continue;
      short = r.votes ? `${r.percent}%` : 'New';
      text = r.votes ? `${r.percent}% positive (${countText(r.votes, 'rating')})` : 'No ratings yet';
    } else {
      const n = stats?.[key];
      if (typeof n !== 'number') continue;
      short = n.toLocaleString('en');
      text = countText(n, key);
    }
    row.append(element('li', { title: text }, icon(key),
      labels ? text : element('span', { ariaHidden: 'true', textContent: short }),
      labels ? '' : element('span', { className: 'visually-hidden', textContent: text })));
  }
  return row;
}

/** Adds the counts to every card under `root`. */
export function showStats(root, all) {
  if (!all) return;
  for (const card of root.querySelectorAll('.theme-card[data-theme]')) {
    if (card.querySelector('.stats')) continue;
    const row = statsRow(all[card.dataset.theme], false, card.dataset.soon !== undefined);
    if (row.children.length) card.querySelector('.swatches').before(row);
  }
}
