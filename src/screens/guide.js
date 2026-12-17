/**
 * Lightweight multi-channel EPG guide.
 *
 * The guide loads a small page of matched channels at a time so older webOS
 * TVs do not have to keep the entire playlist and programme grid in the DOM.
 */
import { h, icon } from '../util/dom.js';
import { Screen } from '../ui/router.js';
import { focusFirst } from '../nav/focus.js';
import { catalog, onCatalogChange } from '../catalog/catalog.js';
import { getEpgRange } from '../catalog/epgEngine.js';
import { bindLogo } from '../cache/logoCache.js';
import { initials } from '../ui/channelGrid.js';
import { playChannel } from '../ui/channelActions.js';
import { toast } from '../ui/overlay.js';

const HOUR = 60 * 60 * 1000;
const WINDOW_HOURS = 4;
const PAGE_SIZE = 16;
const TRACK_REM = 68;

function clock(value) {
  const date = new Date(value);
  return String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
}

export class GuideScreen extends Screen {
  constructor() {
    super();
    this.section = 'guide';
    this.trackWidth = TRACK_REM * window.innerWidth / 120;
    this.el.className = 'screen guide-screen no-scroll';
    this.from = Math.floor(Date.now() / HOUR) * HOUR;
    this.to = this.from + WINDOW_HOURS * HOUR;
    this.limit = PAGE_SIZE;
    this.rows = [];
    this.loading = false;
    this.loadToken = 0;
    this.matchSignature = '';
    this.header = h('header', { class: 'page-header guide-header' });
    this.axis = h('div', { class: 'guide-axis' });
    this.rowsEl = h('div', { class: 'guide-rows scroll-y' });
    this.moreEl = h('div', { class: 'guide-more' });
    this.el.appendChild(this.header);
    this.el.appendChild(this.axis);
    this.el.appendChild(this.rowsEl);
    this.el.appendChild(this.moreEl);
    this.buildHeader();
  }

  mount() {
    this.loadRows();
    this.offCatalog = onCatalogChange(() => {
      const signature = this.signature();
      if (signature !== this.matchSignature && this.isTop()) {
        this.matchSignature = signature;
        this.limit = PAGE_SIZE;
        this.loadRows();
      }
    });
  }

  onShow() {
    const signature = this.signature();
    if (signature !== this.matchSignature) {
      this.matchSignature = signature;
      this.limit = PAGE_SIZE;
      this.loadRows();
    }
  }

  destroy() {
    this.loadToken += 1;
    if (this.offCatalog) this.offCatalog();
    super.destroy();
  }

  signature() {
    return catalog.channels.map((ch) => {
      const match = catalog.epgMatches && catalog.epgMatches[ch.k];
      return ch.k + ':' + (match ? match.channelId : '');
    }).join('|');
  }

  buildHeader() {
    this.header.innerHTML = '';
    this.header.appendChild(h('div', { class: 'page-heading' }, [
      h('h1', { class: 'page-title' }, 'Телепрограмма'),
      h('span', { class: 'page-count' }, 'На ближайшие 4 часа'),
    ]));
    const actions = h('div', { class: 'toolbar guide-toolbar' }, [
      h('div', { class: 'button ghost focusable', onSelect: () => this.shiftWindow(-2) }, ['‹', 'Ранее']),
      h('div', { class: 'guide-date' }, clock(this.from) + ' – ' + clock(this.to)),
      h('div', { class: 'button ghost focusable', onSelect: () => this.shiftWindow(2) }, ['Позже', '›']),
      h('div', { class: 'button focusable', onSelect: () => this.refresh() }, [icon('refresh'), 'Обновить']),
    ]);
    this.header.appendChild(actions);
    this.buildAxis();
  }

  buildAxis() {
    this.axis.innerHTML = '';
    this.axis.appendChild(h('div', { class: 'guide-channel-heading' }, 'КАНАЛ'));
    const track = h('div', { class: 'guide-axis-track', style: { width: this.trackWidth + 'px' } });
    for (let hour = 0; hour <= WINDOW_HOURS; hour += 1) {
      track.appendChild(h('span', {
        class: 'guide-axis-time',
        style: { left: ((hour / WINDOW_HOURS) * this.trackWidth) + 'px' },
      }, clock(this.from + hour * HOUR)));
    }
    this.axis.appendChild(track);
  }

  shiftWindow(hours) {
    this.from += hours * HOUR;
    this.to = this.from + WINDOW_HOURS * HOUR;
    this.buildHeader();
    this.loadRows();
  }

  async refresh() {
    this.from = Math.floor(Date.now() / HOUR) * HOUR;
    this.to = this.from + WINDOW_HOURS * HOUR;
    this.buildHeader();
    await this.loadRows();
  }

  async loadRows() {
    const token = ++this.loadToken;
    const channels = catalog.channels || [];
    const matches = catalog.epgMatches || {};
    const matched = channels.map((channel, index) => ({ channel, index, match: matches[channel.k] }))
      .filter((item) => item.match && item.match.channelId);
    this.matchSignature = this.signature();
    this.loading = true;
    this.rowsEl.innerHTML = '';
    this.moreEl.innerHTML = '';

    if (!channels.length) {
      this.rowsEl.appendChild(h('div', { class: 'guide-empty' }, 'Сначала добавьте M3U-плейлист в разделе «Источники».'));
      this.loading = false;
      return;
    }
    if (!matched.length) {
      this.rowsEl.appendChild(h('div', { class: 'guide-empty' }, 'Каналы пока не сопоставлены с XMLTV. Проверьте адрес телепрограммы в настройках.'));
      this.loading = false;
      return;
    }

    const page = matched.slice(0, this.limit);
    const loaded = [];
    // Small batches keep IndexedDB and the DOM responsive on older TVs.
    for (let offset = 0; offset < page.length; offset += 4) {
      const batch = page.slice(offset, offset + 4);
      const result = await Promise.all(batch.map(async (item) => {
        try {
          const programmes = await getEpgRange(item.match.channelId, item.channel.n, this.from, this.to);
          return { ...item, programmes };
        } catch (error) {
          return { ...item, programmes: [], error: true };
        }
      }));
      if (token !== this.loadToken) return;
      loaded.push(...result);
      result.forEach((item) => this.renderRow(item));
    }

    if (token !== this.loadToken) return;
    this.loading = false;
    const note = h('div', { class: 'guide-load-note' },
      'Показано ' + loaded.length + ' из ' + matched.length + ' каналов с телепрограммой');
    this.moreEl.appendChild(note);
    if (this.limit < matched.length) {
      this.moreEl.appendChild(h('div', {
        class: 'button focusable guide-more-button',
        onSelect: () => {
          this.limit = Math.min(matched.length, this.limit + PAGE_SIZE);
          this.loadRows();
        },
      }, 'Показать ещё каналы'));
    }
  }

  renderRow(item) {
    const channel = item.channel;
    const match = item.match;
    const logo = h('img', { class: 'guide-logo', alt: '' });
    const imageUrl = channel.l || match.icon || '';
    if (imageUrl) bindLogo(logo, imageUrl);
    const channelCell = h('div', { class: 'guide-channel' }, [
      h('div', { class: 'guide-logo-wrap' }, [
        h('span', { class: 'guide-initials' }, initials(channel.n)),
        logo,
      ]),
      h('div', { class: 'guide-channel-name' }, channel.n),
    ]);
    const track = h('div', { class: 'guide-track', style: { width: this.trackWidth + 'px' } });
    if (!item.programmes.length) {
      track.appendChild(h('span', { class: 'guide-no-programmes' }, item.error ? 'Ошибка чтения' : 'Нет данных'));
    } else {
      item.programmes.forEach((programme) => {
        const start = Math.max(this.from, programme.start);
        const stop = Math.min(this.to, programme.stop);
        const left = ((start - this.from) / (this.to - this.from)) * this.trackWidth;
        const width = Math.max(42, ((stop - start) / (this.to - this.from)) * this.trackWidth - 3);
        const current = programme.start <= Date.now() && programme.stop > Date.now();
        const card = h('div', {
          class: 'guide-programme focusable' + (current ? ' current' : ''),
          style: { left: left + 'px', width: width + 'px' },
          title: programme.title || '',
          onSelect: () => playChannel(catalog.channels, item.index),
        }, [
          h('span', { class: 'guide-programme-time' }, clock(programme.start) + '–' + clock(programme.stop)),
          h('span', { class: 'guide-programme-name' }, programme.title || 'Без названия'),
        ]);
        track.appendChild(card);
      });
    }
    const row = h('div', { class: 'guide-row' }, [channelCell, track]);
    this.rowsEl.appendChild(row);
  }

  focusDefault() {
    focusFirst(this.el);
  }
}
