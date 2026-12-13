// One theme's page, from `theme.html?name=<name>`, laid out like an add-on page on
// betterdiscord.app: the title with who made it and a rating badge, then the preview with an
// Actions and About sidebar, then how to use it and the comments.
import './site.js';
import { shaderPreview } from './shader-preview.js';
import { STAT_ICONS, countText, downloadLink, element, fetchThemes, isLight, paintSketch, palette, rating, sketch, soonTag, svgIcon, tagList, themeStats } from './theme-kit.js';

// Comments and reactions live in the store repository's GitHub Discussions, through giscus, in
// the "Theme comments" category (Announcement format: only giscus and maintainers open threads).
const GISCUS = {
  repoId: 'R_kgDOV83rOg',
  category: 'Theme comments',
  categoryId: 'DIC_kwDOV83rOs4DMGoM',
};
const SOURCE = 'https://github.com/acasamit/ultracord/blob/main/themes/';
const EDIT = 'M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 8.5l3 3';
// GitHub's mark (Octicons, MIT).
// Arrows out to the corners, and back in.
const EXPAND = 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5';
const COLLAPSE = 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5';
const GITHUB = 'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z';

const status = document.getElementById('theme-status');
const page = document.getElementById('theme');
const name = new URLSearchParams(location.search).get('name') ?? '';
const day = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });
const list = new Intl.ListFormat('en');

// What a shader can react to, as the About card says it, and the buttons that set it off.
const REACTS = [
  ['mouse', 'your mouse'],
  ['message', 'messages'],
  ['mention', 'mentions'],
  ['dm', 'DMs'],
  ['sent', 'what you send'],
  ['typed', 'your typing'],
  ['typing', 'others typing'],
  ['in_voice', 'calls'],
  ['audio', 'the sound of Discord'],
  ['date', 'the time of day'],
];
const EVENTS = [
  ['message', 'Message', 'A message comes in'],
  ['mention', 'Mention', 'Someone mentions you'],
  ['dm', 'DM', 'A direct message comes in'],
  ['sent', 'Send', 'You send a message'],
  ['typing', 'Someone types', 'Someone starts typing'],
];

const date = (iso) => {
  const parsed = iso ? new Date(iso) : null;
  return parsed && !Number.isNaN(parsed.getTime()) ? day.format(parsed) : null;
};

/** A button with an icon before its label. */
function withIcon(link, icon) {
  link.prepend(icon);
  return link;
}

/** The About card: each row a label and its value, rows without a value left out. */
function about(rows) {
  return rows.filter(([, value]) => value !== null && value !== undefined && value !== '')
    .flatMap(([label, value]) => [element('dt', { textContent: label }), element('dd', {}, value)]);
}

function show(t, stats) {
  const colors = palette(t);
  const s = stats?.[t.name];
  const r = rating(s);
  // A theme that is coming soon has no downloads to count yet.
  const downloads = typeof s?.downloads === 'number' && !t.comingSoon ? countText(s.downloads, 'downloads') : null;
  const updated = date(t.updated);

  document.title = `${t.title}: Ultracord theme`;
  document.getElementById('crumb').textContent = t.title;
  document.getElementById('main-title').textContent = t.title;
  document.getElementById('theme-description').textContent = t.description;
  document.getElementById('theme-meta').replaceChildren(...[
    element('li', {}, 'By ', element('strong', { textContent: t.author })),
    element('li', { textContent: `Version ${t.version}` }),
    updated && element('li', { textContent: `Updated ${updated}` }),
    downloads && element('li', { textContent: downloads }),
  ].filter(Boolean));

  // Like the Like button on betterdiscord.app: the share of 👍, which leads to where you vote.
  const badge = document.getElementById('theme-rating');
  if (r) {
    badge.replaceChildren(svgIcon(STAT_ICONS.rating),
      r.votes ? `${r.percent}% positive` : 'Rate it',
      element('span', { className: 'rating-votes', textContent: r.votes ? countText(r.votes, 'rating') : 'No ratings yet' }));
    badge.hidden = false;
  }

  const { nodes, panel, switches } = preview(t);
  document.getElementById('theme-preview').replaceChildren(...nodes);
  // The preview's switches go at the top, under Download, and its settings first in the sidebar.
  document.getElementById('theme-controls').replaceChildren(switches);
  if (panel) document.querySelector('.theme-side').prepend(panel);

  // The theme maker makes palettes, so a shader theme has no copy to edit there.
  document.getElementById('theme-actions').replaceChildren(...[
    t.comingSoon ? soonTag('button') : withIcon(downloadLink(t, 'button'), svgIcon(STAT_ICONS.downloads, { className: 'button-icon' })),
    t.comingSoon && element('p', { className: 'side-note', textContent: 'Shader Background does not draw this theme yet. You can get it once a release does.' }),
    !t.shader && withIcon(element('a', { className: 'button button-ghost', href: `create.html?from=${encodeURIComponent(t.name)}`, textContent: 'Edit a copy' }),
      svgIcon(EDIT, { className: 'button-icon' })),
    withIcon(element('a', { className: 'button button-ghost', href: `${SOURCE}${t.name}/${t.name}.theme.css`, textContent: 'Source' }),
      svgIcon(GITHUB, { viewBox: '0 0 16 16', fill: true, className: 'button-icon' })),
  ].filter(Boolean));
  if (t.comingSoon) comingSoon();
  else install(t);

  const radius = typeof t.radiusScale === 'number' ? t.radiusScale : 1;
  const original = typeof t.source === 'string' && t.source.startsWith('https://')
    ? element('a', { href: t.source, textContent: new URL(t.source).hostname.replace(/^www\./, '') })
    : null;
  document.getElementById('theme-about').replaceChildren(...about([
    ['Author', t.author],
    ['Version', t.version],
    ['Added', date(t.added)],
    ['Updated', updated],
    ['Downloads', typeof s?.downloads === 'number' && !t.comingSoon ? s.downloads.toLocaleString('en') : null],
    ['Rating', r ? (r.votes ? `${r.percent}% positive, ${countText(r.votes, 'rating')}` : 'No ratings yet') : null],
    ['Comments', typeof s?.comments === 'number' ? s.comments.toLocaleString('en') : null],
    ['Modes', t.light ? "Dark and light, following Discord's" : isLight(t) ? 'Light' : 'Dark'],
    ['Corners', radius === 1 ? "Discord's own" : `${radius} × Discord's`],
    ['Tags', tagList(t)],
    ['Background', t.shader ? `An animated shader${t.shader.backdrop === 'blur' ? ', over your blurred desktop' : ''}` : null],
    ['Reacts to', reacts(t.shader)],
    ['Settings', settingsOf(t).length ? `${settingsOf(t).length}, to try in the preview` : null],
    ['Restyles', t.elements ? `${t.elements} element rules, on desktop` : null],
    ['Font', t.fonts?.length ? list.format(t.fonts.map((font) => `${font.local}, if you have it`)) : null],
    ['Status', t.comingSoon ? 'Coming soon' : null],
    ['Size', typeof t.size === 'number' ? `${t.size.toLocaleString('en')} bytes` : null],
    [t.shader ? 'Shader' : 'Palette', original],
    ['License', original && typeof t.license === 'string' ? t.license : null],
    ['SHA-256', typeof t.sha256 === 'string' ? element('code', { title: t.sha256, textContent: `${t.sha256.slice(0, 16)}…` }) : null],
  ]));

  page.style.setProperty('--tp-accent', colors['accent-color']);
  page.hidden = false;
  status.hidden = true;
  loadComments(t);
}

/** What a shader reacts to, in words, or null. */
function reacts(shader) {
  const reads = shader?.reads ?? [];
  const named = REACTS.filter(([key]) => reads.includes(key) || (key === 'in_voice' && reads.includes('voice_changed')) ||
    (key === 'typed' && reads.includes('began_typing')));
  return named.length ? list.format(named.map(([, words]) => words)) : null;
}

/** For a theme that is coming soon, "Use it" says why it cannot be used yet. */
function comingSoon() {
  const use = document.getElementById('use-title').parentElement;
  use.replaceChildren(document.getElementById('use-title'),
    element('p', { className: 'install-intro', textContent: 'This theme draws its background with a shader, which Shader Background does not do for it yet. It will be here to download once a release does. Until then the preview above runs the theme\'s own shader in your browser, as Discord will.' }));
}

/** The store's own checks, which work out a theme's colors again for the settings picked. */
const CHECKER = 'https://assets.ultracord.dev/theme-check.js';

/** A theme's settings (`@param`), which its CSS, its shader or both read. */
const settingsOf = (t) => t.params ?? t.shader?.params ?? [];

/**
 * What repaints the sketch for picked settings, for a theme whose CSS reads them, as Sunbird does:
 * `paint(picked)` runs the theme through the store's checks again and paints what they give.
 */
function repainter(t, view) {
  let parts = null;
  let latest = 0;
  return async (picked) => {
    const run = ++latest;
    parts ??= Promise.all([
      import(CHECKER),
      fetch(t.url, { cache: 'no-cache' }).then((res) => (res.ok ? res.text() : Promise.reject(new Error(`HTTP ${res.status}`)))),
    ]);
    try {
      const [{ checkTheme }, css] = await parts;
      if (run !== latest) return;
      const out = checkTheme(t.name, css, { settings: picked });
      view.t = {
        ...t,
        colors: out.colors,
        tokens: out.tokens,
        ...(out.elementRules ? { elementRules: out.elementRules } : {}),
        ...(out.lightColors ? { light: { colors: out.lightColors, tokens: out.lightTokens, elementRules: out.lightElementRules } } : {}),
      };
      paintSketch(view.drawn, view.t, view.mode);
    } catch {
      parts = null;
    }
  };
}

/** The largest theme Sunbird imports from a link or with + File. Bigger ones go in its folder. */
const MAX_IMPORT_BYTES = 1 << 20;

/** "Use it": the theme's link to import, or its file, and the plugin a shader needs. */
function install(t) {
  document.getElementById('theme-link').textContent = t.url;
  const big = typeof t.size === 'number' && t.size > MAX_IMPORT_BYTES;
  const shader = t.shader ? 'Install Shader Background from Sunbird\'s plugin catalog, which draws the animated background. It runs native code, so Sunbird asks you to allow it first.' : null;
  if (shader) {
    for (const id of ['way-link', 'way-file']) {
      const steps = document.querySelector(`#${id} .way-steps`);
      steps.prepend(element('li', { textContent: shader }));
    }
  }
  if (big) {
    // Its pictures put it over what + URL and + File take: it goes in the themes folder.
    document.getElementById('way-link').remove();
    const file = document.getElementById('way-file');
    file.querySelector('p').textContent = `With its pictures, this theme is ${(t.size / MAX_IMPORT_BYTES).toFixed(1)} MB, over the 1 MB Sunbird imports from a link or with + File. It goes in the themes folder instead.`;
    const steps = file.querySelector('.way-steps');
    steps.replaceChildren(...[shader, 'Press Download above.',
      'In Sunbird\'s Themes tab, press Open Folder and put the file there.',
      'Turn the theme on in its card.'].filter(Boolean).map((step) => element('li', { textContent: step })));
  }
}

/** Buttons that set off what the shader reacts to, as Discord would. */
function controls(shader, live) {
  const reads = shader.reads ?? [];
  let typing = null;
  const buttons = EVENTS.filter(([event]) => reads.includes(event) || (event === 'message' && reads.includes('messages')))
    .map(([event, label, title]) => {
      const button = element('button', { type: 'button', className: 'button button-small button-ghost', textContent: label, title });
      button.addEventListener('click', () => {
        // Sending a message ends your typing, as in Discord.
        if (event === 'sent' && typing?.getAttribute('aria-pressed') === 'true') {
          typing.setAttribute('aria-pressed', 'false');
          live.type(false);
        }
        live.fire(event);
      });
      return button;
    });
  const toggle = (label, title, on, set) => {
    const button = element('button', { type: 'button', className: 'button button-small button-ghost', textContent: label, title });
    button.setAttribute('aria-pressed', String(on));
    button.addEventListener('click', () => {
      const next = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', String(next));
      set(next);
    });
    return button;
  };
  if (reads.includes('typed') || reads.includes('began_typing')) {
    typing = toggle('You type', 'You type in the message box, which Discord says every few seconds', false, (on) => live.type(on));
    const sent = buttons.findIndex((button) => button.textContent === 'Send');
    buttons.splice(sent < 0 ? buttons.length : sent, 0, typing);
  }
  if (reads.includes('in_voice') || reads.includes('voice_changed')) buttons.push(toggle('In a call', 'Join or leave a voice call', false, (on) => live.call(on)));
  if (reads.includes('audio')) buttons.push(toggle('Music', 'Sound playing in Discord, made up here', true, (on) => live.music(on)));
  const hints = [
    buttons.length && 'Set off what it reacts to in Discord.',
    reads.includes('mouse') && 'Move your mouse over it.',
  ].filter(Boolean);
  if (!hints.length) return null;
  return element('div', { className: 'shader-controls' },
    element('p', { className: 'shader-hint', textContent: hints.join(' ') }),
    ...(buttons.length ? [element('div', { className: 'shader-buttons', role: 'group', ariaLabel: 'Discord events' }, ...buttons)] : []));
}

/**
 * The sketch, with the theme's shader running behind it or a switch between the dark and light
 * versions of a theme that has both, and a button that fills the screen with it.
 */
function preview(t) {
  const drawn = sketch(t);
  // The family it puts in place of Discord's main one, as Discord would show it.
  const font = t.fonts?.find((face) => face.family.toLowerCase() === 'gg sans');
  if (font) drawn.style.setProperty('--tp-font', `"${font.local.replace(/["\\]/g, '')}"`);
  // What the sketch shows: the theme with the settings picked, in the mode picked.
  const view = { t, drawn, mode: 'main' };
  const tools = [];
  const actions = [];
  let note = null;
  let panel = null;
  const css = t.cssParams?.length ? repainter(t, view) : null;
  const picked = {};
  const pick = (live) => (name, value) => {
    live?.set(name, value);
    if (!css || !t.cssParams.includes(name)) return;
    if (value === undefined) delete picked[name];
    else picked[name] = value;
    css({ ...picked });
  };
  if (t.shader) {
    note = element('p', { className: 'help', hidden: true });
    // What only means something while the shader runs: it goes when it cannot.
    const running = [];
    const live = shaderPreview(drawn, t.shader, {
      sharp: true,
      onError: (message) => {
        const said = /[.!?]$/.test(message) ? message : `${message}.`;
        note.textContent = t.shader.still ? `${said} Here is a still of it instead.` : message;
        note.hidden = false;
        for (const node of running) node.remove();
        drawn.classList.remove('is-shader-only');
      },
    });
    const events = matchMedia('(prefers-reduced-motion: reduce)').matches ? null : controls(t.shader, live);
    if (events) tools.push(events);
    panel = settings(live.params, pick(live));
    const shown = views(drawn);
    actions.push(shown);
    // Settings the CSS reads still mean something without the shader.
    running.push(...[events, shown, t.cssParams?.length ? null : panel].filter(Boolean));
    if (panel) {
      const toggle = settingsToggle(panel);
      actions.push(toggle);
      if (!t.cssParams?.length) running.push(toggle);
    }
  } else {
    if (t.light) actions.push(modes(view));
    panel = settings(settingsOf(t), pick(null));
    if (panel) actions.push(settingsToggle(panel));
  }
  const stage = element('div', { className: 'preview-stage' }, drawn);
  const discord = clickable(drawn);
  const bar = element('div', { className: 'preview-bar' },
    element('p', { className: 'preview-name', textContent: t.title }),
    element('p', { className: 'preview-tip', textContent: 'Point at things and right-click a message, as in Discord.' }),
    ...tools);
  const switches = element('div', { className: 'preview-actions' }, ...actions);
  // In full screen the switches go back in the bar over the sketch, and the settings beside it.
  switches.append(fullScreen(stage, drawn, discord, [[switches, bar], [panel, stage]]));
  stage.append(bar);
  return { nodes: note ? [stage, note] : [stage], panel, switches };
}

/** The switch between the theme over Discord and its shader alone. */
function views(drawn) {
  const option = (value, label, checked) => element('label', {},
    element('input', { type: 'radio', name: 'preview-view', value, checked }), ` ${label}`);
  const fieldset = element('fieldset', { className: 'segmented preview-modes preview-views' },
    element('legend', { className: 'visually-hidden', textContent: 'Show' }),
    element('div', { className: 'segmented-options' }, option('discord', 'Discord', true), option('shader', 'Shader only', false)));
  fieldset.addEventListener('change', (event) => drawn.classList.toggle('is-shader-only', event.target.value === 'shader'));
  return fieldset;
}

/** The button that shows or hides the settings. */
function settingsToggle(panel) {
  const button = element('button', { type: 'button', className: 'button button-small button-ghost', textContent: 'Settings' });
  button.setAttribute('aria-expanded', 'true');
  button.setAttribute('aria-controls', panel.id);
  button.addEventListener('click', () => {
    const open = button.getAttribute('aria-expanded') !== 'true';
    button.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
  });
  return button;
}

/** The theme's settings (`@param`), which change the preview as you pick them, or null. */
function settings(params, set) {
  if (!params.length) return null;
  const resets = [];
  const rows = params.map((param) => {
    const id = `setting-${param.name}`;
    if (param.kind === 'switch') {
      const input = element('input', { type: 'checkbox', id, checked: param.default });
      input.addEventListener('change', () => set(param.name, input.checked));
      resets.push(() => (input.checked = param.default));
      return element('div', { className: 'setting' }, element('label', { className: 'check' }, input, ` ${param.label}`));
    }
    let input;
    let field;
    if (param.kind === 'color') {
      input = element('input', { type: 'color', id, value: param.default });
      input.addEventListener('input', () => set(param.name, input.value));
      field = input;
    } else if (param.kind === 'select') {
      input = element('select', { id }, ...param.options.map((option) => element('option', { value: option, textContent: option })));
      input.value = param.default;
      input.addEventListener('change', () => set(param.name, input.value));
      field = input;
    } else if ('min' in param) {
      // About a hundred steps from end to end, on round numbers.
      const step = 10 ** Math.floor(Math.log10((param.max - param.min) / 100));
      const digits = Math.max(0, -Math.round(Math.log10(step)));
      input = element('input', { type: 'range', id, min: param.min, max: param.max, step, value: param.default });
      const output = element('output');
      output.setAttribute('for', id);
      const say = () => (output.textContent = Number(input.value).toFixed(digits));
      say();
      input.addEventListener('input', () => {
        say();
        set(param.name, Number(input.value));
      });
      resets.push(say);
      field = element('div', { className: 'range-row' }, input, output);
    } else {
      input = element('input', { type: 'number', id, step: 'any', value: param.default });
      input.addEventListener('input', () => input.value !== '' && set(param.name, Number(input.value)));
      field = input;
    }
    resets.unshift(() => (input.value = param.default));
    return element('div', { className: 'setting' }, element('label', { htmlFor: id, textContent: param.label }), field);
  });
  const reset = element('button', { type: 'button', className: 'reset', textContent: 'Reset' });
  reset.addEventListener('click', () => {
    for (const param of params) set(param.name, undefined);
    for (const undo of resets) undo();
  });
  const said = 'Once the theme is on, change them in Sunbird\'s Themes tab, with the gear on its card.';
  return element('section', { id: 'shader-settings', className: 'shader-settings', ariaLabel: 'Settings' },
    element('div', { className: 'settings-head' }, element('h3', { textContent: 'Settings' }), reset),
    element('div', { className: 'settings-grid' }, ...rows),
    element('p', { className: 'help', textContent: said }));
}

/** The switch between the dark and light versions of a theme. */
function modes(view) {
  const option = (value, label, checked) => element('label', {},
    element('input', { type: 'radio', name: 'preview-mode', value, checked }), ` ${label}`);
  const fieldset = element('fieldset', { className: 'segmented preview-modes' },
    element('legend', { className: 'visually-hidden', textContent: 'Preview' }),
    element('div', { className: 'segmented-options' }, option('main', 'Dark', true), option('light', 'Light', false)));
  fieldset.addEventListener('change', (event) => {
    view.mode = event.target.value;
    paintSketch(view.drawn, view.t, view.mode);
  });
  return fieldset;
}

/**
 * The button that fills the screen with the preview: the browser's full screen where it has one,
 * else a layer over the page, as on an iPhone. There the sketch takes the mouse. Escape closes its
 * right-click menu, then leaves.
 */
function fullScreen(stage, drawn, discord, moves) {
  const label = element('span', { textContent: 'Full screen' });
  let icon = svgIcon(EXPAND, { className: 'button-icon' });
  const button = element('button', { type: 'button', className: 'button button-small button-ghost preview-full' }, icon, label);
  const full = () => stage.classList.contains('is-full');
  // What sits elsewhere on the page, `[node, where it goes in full screen]`, and where it was.
  let homes = null;
  const set = (on) => {
    if (on && !homes) {
      homes = moves.filter(([node]) => node).map(([node, into]) => {
        const home = [node, node.parentNode, node.nextSibling];
        into.append(node);
        return home;
      });
    } else if (!on && homes) {
      for (const [node, parent, next] of homes) parent.insertBefore(node, next);
      homes = null;
    }
    stage.classList.toggle('is-full', on);
    drawn.classList.toggle('is-interactive', on);
    if (!on) discord.close();
    document.documentElement.classList.toggle('has-full-preview', on);
    label.textContent = on ? 'Exit full screen' : 'Full screen';
    const next = svgIcon(on ? COLLAPSE : EXPAND, { className: 'button-icon' });
    icon.replaceWith(next);
    icon = next;
  };
  button.addEventListener('click', () => {
    if (!full()) {
      set(true);
      if (document.fullscreenEnabled) stage.requestFullscreen().catch(() => {});
    } else if (document.fullscreenElement === stage) {
      document.exitFullscreen().catch(() => set(false));
    } else {
      set(false);
    }
  });
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && full()) set(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !full() || discord.close()) return;
    if (!document.fullscreenElement) set(false);
  });
  return button;
}

/**
 * Once the sketch takes the mouse, a click does what it would in Discord: opens a channel or a
 * server, adds or takes back a reaction. A right-click on a message opens its menu there, and
 * the next click closes it. Gives `close`, which says whether a menu was open.
 */
function clickable(drawn) {
  const app = drawn.querySelector('.tp-app');
  const chat = drawn.querySelector('.tp-chat');
  const menu = drawn.querySelector('.tp-menu');
  const head = drawn.querySelector('.tp-head-name');
  const placeholder = drawn.querySelector('.tp-placeholder');
  const close = () => {
    const open = menu.classList.contains('is-open');
    menu.classList.remove('is-open');
    menu.removeAttribute('style');
    for (const node of drawn.querySelectorAll('.tp-msg.is-selected')) node.classList.remove('is-selected');
    return open;
  };
  app.addEventListener('contextmenu', (event) => {
    if (!drawn.classList.contains('is-interactive')) return;
    event.preventDefault();
    close();
    const message = event.target.closest('.tp-msg');
    if (!message) return;
    message.classList.add('is-selected');
    menu.classList.add('is-open');
    // Where the mouse is, turned back inside the chat when it would run past its edge, as Discord does.
    const box = chat.getBoundingClientRect();
    const margin = 8;
    let x = event.clientX - box.left;
    let y = event.clientY - box.top;
    if (x + menu.offsetWidth > box.width - margin) x -= menu.offsetWidth;
    if (y + menu.offsetHeight > box.height - margin) y = box.height - menu.offsetHeight - margin;
    Object.assign(menu.style, {
      insetInlineStart: `${Math.max(margin, x)}px`,
      insetInlineEnd: 'auto',
      insetBlockStart: `${Math.max(margin, y)}px`,
    });
  });
  const pick = (selector, target) => {
    for (const node of drawn.querySelectorAll(`${selector}.is-active`)) node.classList.remove('is-active');
    target.classList.remove('is-unread');
    target.classList.add('is-active');
  };
  app.addEventListener('click', (event) => {
    if (close()) return;
    const target = event.target.closest('.tp-chan, .tp-guild, .tp-reaction');
    if (target?.matches('.tp-chan') && target.querySelector('.tp-hash')) {
      pick('.tp-chan', target);
      const channel = target.querySelector('.tp-chan-name').textContent;
      head.textContent = channel;
      placeholder.textContent = `Message #${channel}`;
    } else if (target?.matches('.tp-guild:not(.is-home, .is-add)')) {
      pick('.tp-guild', target);
    } else if (target?.matches('.tp-reaction')) {
      const count = target.querySelector('.tp-count');
      const mine = target.classList.toggle('is-mine');
      count.textContent = String(Number(count.textContent) + (mine ? 1 : -1));
    }
  });
  return { close };
}

/** The giscus thread for this theme, loaded once the section comes near so a quick visit never reaches GitHub. */
function loadComments(t) {
  if (!GISCUS) return;
  const section = document.getElementById('comments');
  section.hidden = false;
  const load = () => {
    const script = element('script', { src: 'https://giscus.app/client.js', async: true, crossOrigin: 'anonymous' });
    Object.assign(script.dataset, {
      repo: 'acasamit/ultracord',
      repoId: GISCUS.repoId,
      category: GISCUS.category,
      categoryId: GISCUS.categoryId,
      mapping: 'specific',
      term: `theme:${t.name}`,
      strict: '1',
      reactionsEnabled: '1',
      emitMetadata: '0',
      inputPosition: 'top',
      theme: 'transparent_dark',
      lang: 'en',
    });
    document.getElementById('giscus').append(script);
  };
  new IntersectionObserver((entries, observer) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    load();
  }, { rootMargin: '400px' }).observe(section);
}

async function load() {
  try {
    const [themes, stats] = await Promise.all([fetchThemes(), themeStats()]);
    const theme = themes.find((t) => t.name === name);
    if (theme) show(theme, stats);
    else status.replaceChildren('This theme is not in the store. ', element('a', { href: './', textContent: 'See all themes' }), '.');
  } catch (err) {
    console.error(err);
    status.hidden = false;
    status.textContent = 'The theme could not be loaded. Try again in a moment.';
  }
}

load();
