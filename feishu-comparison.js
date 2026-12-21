(() => {
'use strict';
const F = globalThis.OfferFeishu;
const $ = id => document.getElementById(id);
const week = 7 * 24 * 60 * 60 * 1000;
const emptyText = {
  friend: '好友清单中的公司，你都已记录。',
  mine: '你清单中的公司，好友都已记录。',
  both: '两份清单还没有共同的公司。'
};
const kinds = Object.keys(emptyText);
const normalize = text => text.trim().normalize('NFKC').toLowerCase();

function companyLink(company, recent) {
  const link = document.createElement('a');
  link.className = 'company company-search';
  link.href = 'https://www.bing.com/search?q=' + encodeURIComponent(company + ' 招聘');
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.title = '在新标签页搜索「' + company + ' 招聘」';
  link.setAttribute('aria-label', company + (recent ? '，最近加入' : '') + '，' + link.title);
  const name = document.createElement('strong');
  name.textContent = company;
  link.append(name);
  if (recent) {
    const badge = document.createElement('span');
    badge.className = 'company-recent';
    badge.textContent = '最近加入';
    link.append(badge);
  }
  return link;
}

function createColumn(kind) {
  const panel = $(kind + '-column'), tab = $(kind + '-tab'), list = $(kind + '-list');
  let items = [], cursor = null;
  const empty = document.createElement('p');
  empty.className = 'company-empty';

  // 每栏保留一个 Tab 停靠点，方向键在栏内移动，长清单也能直接跳到下一栏。
  function select(link) {
    if (cursor) cursor.tabIndex = -1;
    cursor = link;
    if (cursor) cursor.tabIndex = 0;
  }
  list.addEventListener('focusin', event => {
    if (event.target !== list) select(event.target);
  });
  list.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const index = items.findIndex(item => item.link === event.target);
    if (index < 0) return;
    const next = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: items.length - 1 }[event.key];
    if (typeof next !== 'number') return;
    event.preventDefault();
    items[Math.max(0, Math.min(next, items.length - 1))].link.focus();
  });

  // 以第一条可见公司为锚点，后台在顶部插入新行时仍能接着看。
  let position = { top: 0 };
  function remember() {
    if (panel.hidden) return position;
    const top = list.scrollTop;
    let start = 0, end = items.length;
    while (top > 0 && start < end) {
      const index = Math.floor((start + end) / 2), link = items[index].link;
      if (link.offsetTop + link.offsetHeight > top) end = index;
      else start = index + 1;
    }
    const anchor = top > 0 && items[start];
    position = anchor ? { top, key: anchor.company, offset: anchor.link.offsetTop - top } : { top };
    return position;
  }
  function restore(saved) {
    position = saved || { top: 0 };
    if (panel.hidden) return;
    const anchor = position.key && items.find(item => item.company === position.key);
    list.scrollTop = anchor ? anchor.link.offsetTop - position.offset : position.top;
  }
  function display(rows, filtered) {
    const count = String(rows.length);
    if (!rows.length) empty.textContent = filtered ? '当前筛选下没有匹配的公司。' : emptyText[kind];
    if (rows.length === items.length && (items.length || list.children.length) &&
        rows.every((row, i) => row.company === items[i].company && row.recent === items[i].recent)) return;
    $(kind + '-count').textContent = $(kind + '-total').textContent = count;
    const focused = document.activeElement === cursor && cursor;
    const previous = new Map(items.map(item => [item.company, item]));
    items = rows.map(({ company, recent }) => {
      const old = previous.get(company);
      if (old && old.recent === recent) return old;
      const link = companyLink(company, recent);
      link.tabIndex = -1;
      return { company, recent, link };
    });
    const previousName = cursor?.children[0].textContent;
    select((items.find(item => item.company === previousName) || items[0])?.link);
    if (items.length) list.replaceChildren(...items.map(item => item.link));
    else list.replaceChildren(empty);
    if (focused) (cursor || $('search')).focus({ preventScroll: true });
  }
  return { panel, tab, remember, restore, display, first: () => items[0]?.link };
}

globalThis.OfferCompanyComparison = function createComparison() {
  const friend = $('friend'), search = $('search'), collected = $('include-collected'), recent = $('recent-only');
  const compact = window.matchMedia('(max-width: 820px)');
  const columns = Object.fromEntries(kinds.map(kind => [kind, createColumn(kind)]));
  const savedViews = new Map();
  let session, local, remote, names = new Map(), rows = [], owner = '', active = 'friend', scope = '';

  function snapshot() {
    return { active, positions: Object.fromEntries(kinds.map(kind => [kind, columns[kind].remember()])) };
  }
  function layout(kind, view) {
    active = kind;
    $('compare-tabs').hidden = !compact.matches;
    for (const key of kinds) {
      const { panel, tab, restore } = columns[key];
      tab.setAttribute('aria-selected', String(key === active));
      tab.tabIndex = key === active ? 0 : -1;
      panel.hidden = compact.matches && key !== active;
      if (compact.matches) panel.setAttribute('role', 'tabpanel');
      else panel.removeAttribute('role');
      panel.setAttribute('aria-labelledby', key + (compact.matches ? '-tab' : '-heading'));
      restore(view?.positions[key]);
    }
  }
  compact.addEventListener('change', () => {
    const focused = kinds.find(key => columns[key].panel.contains(document.activeElement));
    const focusedTab = kinds.some(key => columns[key].tab === document.activeElement);
    layout(focused || active, snapshot());
    if (focusedTab) (columns[active].first() || search).focus({ preventScroll: true });
  });
  kinds.forEach((key, i) => {
    const { tab } = columns[key];
    tab.addEventListener('click', () => layout(key, snapshot()));
    tab.addEventListener('keydown', event => {
      const next = { ArrowRight: (i + 1) % 3, ArrowLeft: (i + 2) % 3, Home: 0, End: 2 }[event.key];
      if (typeof next !== 'number') return;
      event.preventDefault();
      layout(kinds[next], snapshot());
      columns[active].tab.focus();
    });
  });

  // 搜索及时间筛选只在已有对比结果中查找，不重新排序或重建好友选择器。
  function show(reason) {
    const query = normalize(search.value);
    const current = snapshot();
    // 每位好友最多记住两项开关的四种组合，不保留搜索词或搜索历史。
    if (scope && names.has(owner)) {
      if (!savedViews.has(owner)) savedViews.set(owner, new Map());
      savedViews.get(owner).set(scope, current);
    }
    const changed = friend.value !== owner;
    owner = friend.value;
    if (changed || reason === 'data' || reason === 'scope') {
      rows = owner ? F.compare(local, remote, owner, { includeCollected: collected.checked }) : [];
      $('friend-avatar').textContent = Array.from(names.get(owner) || '')[0] || '';
    }
    const previousScope = scope;
    scope = query ? '' : String(recent.checked) + '/' + collected.checked;
    const filtered = Boolean(query || recent.checked || collected.checked);
    const groups = { friend: [], mine: [], both: [] };
    const now = Date.now();
    let total = 0;
    for (const row of rows) {
      const fresh = row.joinedAt > 0 && row.joinedAt <= now && now - row.joinedAt <= week;
      if ((recent.checked && !fresh) || (query && !normalize(row.company).includes(query))) continue;
      groups[row.kind].push({ company: row.company, recent: fresh });
      total++;
    }
    const view = changed || scope !== previousScope ? savedViews.get(owner)?.get(scope)
      : reason === 'data' ? current : null;
    let next = view?.active || (changed ? 'friend' : active);
    if (compact.matches && total && !groups[next].length && (changed || reason !== 'data')) {
      next = kinds.find(key => groups[key].length);
    }
    for (const key of kinds) columns[key].display(groups[key], filtered);
    layout(next, view);
    $('result-count').textContent = query || recent.checked ? '匹配 ' + total + ' / ' + rows.length + ' 家公司' : '共 ' + total + ' 家公司';
    $('reset-filters').hidden = !filtered;
  }
  friend.addEventListener('change', () => show('friend'));
  search.addEventListener('input', () => show('search'));
  recent.addEventListener('change', () => show('recent'));
  collected.addEventListener('change', () => show('scope'));
  $('reset-filters').addEventListener('click', () => {
    search.value = '';
    recent.checked = collected.checked = false;
    show('scope');
    search.focus();
  });

  function updateFriends(rows, self) {
    const next = new Map(), counts = new Map();
    for (const row of rows) {
      if (row.owner && row.owner !== self && row.company) next.set(row.owner, row.name || '未命名好友');
    }
    if (names.size === next.size && [...next].every(([id, name]) => names.get(id) === name)) return;
    names = next;
    for (const id of savedViews.keys()) if (!names.has(id)) savedViews.delete(id);
    for (const name of names.values()) counts.set(name, (counts.get(name) || 0) + 1);
    friend.replaceChildren();
    for (const [id, name] of names) {
      const option = document.createElement('option');
      option.value = id;
      option.textContent = counts.get(name) > 1 ? name + ' · ' + id.slice(-6) : name;
      friend.append(option);
    }
    if (names.has(owner)) friend.value = owner;
  }
  return function update(config, cache, bookmarks) {
    const identity = config && [config.base, config.table, config.owner].join('/');
    if (identity !== session) {
      session = identity;
      owner = search.value = scope = '';
      active = 'friend';
      collected.checked = recent.checked = false;
      savedViews.clear();
      remote = null;
    }
    if (remote !== cache?.rows || local !== bookmarks) {
      local = bookmarks;
      remote = cache?.rows;
      updateFriends(remote || [], config?.owner);
      $('compare-board').hidden = !names.size;
      show('data');
    }
    return names.size > 0;
  };
};
})();
