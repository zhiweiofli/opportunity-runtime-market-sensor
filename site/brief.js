(function () {
  'use strict';
  var REPO_ROOT = 'https://github.com/zhiweiofli/opportunity-runtime-market-sensor/blob/main/';
  var SAFE_PATH = /^drive-mirror\/files\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+$/;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var statusEl = document.getElementById('brief-status');
  var healthEl = document.getElementById('brief-health');
  var figuresEl = document.getElementById('brief-figures');
  var weekNavEl = document.getElementById('brief-week-nav');
  var judgeEl = document.getElementById('brief-judge');
  var judgeMetaEl = document.getElementById('judge-section-meta');
  var trendsEl = document.getElementById('brief-trends');
  var gapsEl = document.getElementById('brief-gaps');
  var researchEl = document.getElementById('brief-research');

  var L = window.OR_LABELS || { label: function (t, c) { return c || '未标明'; } };
  function zh(type, code) { return L.label(type, code); }
  function localTime(value) { return L.localTime ? L.localTime(value) : (value || '未知'); }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function safeHref(path) {
    if (typeof path !== 'string' || path.split('/').includes('..') || !SAFE_PATH.test(path)) return null;
    return REPO_ROOT + path.split('/').map(encodeURIComponent).join('/');
  }

  function docHref(path) {
    if (typeof path !== 'string' || path.split('/').includes('..') || !SAFE_PATH.test(path)) return null;
    return './doc.html?path=' + encodeURIComponent(path);
  }

  function appendSafeLink(parent, path, label) {
    var href = safeHref(path);
    if (!href) return false;
    var a = el('a', '', label);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    parent.append(a);
    return true;
  }

  function appendDocLinks(parent, path, primaryLabel) {
    var reader = docHref(path);
    var raw = safeHref(path);
    if (!reader && !raw) return false;
    var row = el('div', 'link-row');
    if (reader) {
      var a = el('a', '', primaryLabel || '阅读报告');
      a.href = reader;
      row.append(a);
    }
    if (raw) {
      var g = el('a', 'link-muted', 'GitHub 原文 ↗');
      g.href = raw;
      g.target = '_blank';
      g.rel = 'noopener noreferrer';
      row.append(g);
    }
    parent.append(row);
    return true;
  }

  function codeTag(cls, type, code) {
    var node = el('span', cls, zh(type, code));
    if (code) node.title = String(code);
    return node;
  }

  function srcText(tags) {
    return Array.isArray(tags) && tags.length
      ? tags.map(function (t) { return zh('source', t); }).join('、')
      : '未标明';
  }

  function verdictTone(verdict) {
    if (verdict === 'NOW') return 'v-now';
    if (verdict === 'NEXT') return 'v-next';
    if (verdict === 'WATCH') return 'v-watch';
    if (verdict === 'DROP' || verdict === 'KILL') return 'v-drop';
    if (verdict === '暂缓') return 'v-defer';
    return 'v-none';
  }

  function statusClass(status) {
    if (status === 'HYPOTHESIS_READY') return 'vtag v-ready';
    if (status === 'KILL') return 'vtag v-drop';
    if (status === 'WATCH') return 'vtag v-watch';
    return 'vtag v-none';
  }

  function cleanMd(text) {
    return String(text || '').replace(/\*\*/g, '');
  }

  function shortDate(iso) {
    if (!iso) return '—';
    return String(iso).slice(0, 10);
  }

  /* ── 1. Pipeline Health Strip (Wheat Surface) ── */
  function renderHealth(health, generatedAt) {
    healthEl.replaceChildren();
    var items = Array.isArray(health) ? health : [];
    if (!items.length) return;
    var strip = el('div', 'health-strip');
    var allOk = items.every(function (item) { return item && item.status === 'ok'; });
    if (allOk) {
      var row = el('div', 'health-strip-ok');
      row.append(
        el('span', '', '流水线全部正常（' + items.length + '/' + items.length + '）'),
        el('span', '', '简报生成于 ' + localTime(generatedAt))
      );
      strip.append(row);
      healthEl.append(strip);
      return;
    }
    var ul = el('ul', 'health-warn-list');
    var okCount = 0;
    items.forEach(function (item) {
      if (!item) return;
      if (item.status === 'ok') { okCount += 1; return; }
      var cls = item.status === 'warn' ? 'health-warn-item' : 'health-unknown-item';
      ul.append(el('li', cls, (item.label || item.id) + '：' + (item.detail || '状态未知')));
    });
    strip.append(ul);
    strip.append(el('p', 'health-foot', '简报生成于 ' + localTime(generatedAt) + (okCount ? ' · 其余 ' + okCount + ' 项正常' : '')));
    healthEl.append(strip);
  }

  /* ── 2. Key Figures Bar (FT 4-Column Metric Strip) ── */
  function renderFigures(data) {
    figuresEl.replaceChildren();
    var weeks = data.trends && Array.isArray(data.trends.weeks) ? data.trends.weeks : [];
    var history = Array.isArray(data.judge_history) ? data.judge_history : [];
    var sources = Array.isArray(data.source_yield) ? data.source_yield : [];
    var totalResearch = sources.reduce(function (acc, s) { return acc + (s.total || 0); }, 0);
    var totalReady = sources.reduce(function (acc, s) { return acc + (s.ready || 0); }, 0);
    var readyPct = totalResearch ? Math.round(totalReady / totalResearch * 100) : 0;
    var newCounts = data.counts || { total: 0, ready: 0, kill: 0 };

    var cells = [
      { label: '累计观察周数', value: weeks.length + ' 周', note: weeks.length ? weeks[0].week_start + ' 起' : '暂无', cls: '' },
      { label: 'GPT 评审期数', value: history.length + ' 期', note: history.length ? '最新 ' + shortDate(history[history.length - 1].date) : '暂无', cls: 'is-oxford' },
      { label: '累计研究 · 就绪率', value: readyPct + '%', note: totalReady + ' / ' + totalResearch + ' 份假设就绪', cls: 'is-teal' },
      { label: '评审后新增研究', value: newCounts.total + ' 份', note: '就绪 ' + newCounts.ready + ' · 否决 ' + newCounts.kill, cls: '' }
    ];

    var bar = el('div', 'figures-bar');
    cells.forEach(function (c) {
      var cell = el('div', 'figure-cell');
      cell.append(
        el('p', 'figure-label', c.label),
        el('p', 'figure-value ' + c.cls, c.value),
        el('p', 'figure-note', c.note)
      );
      bar.append(cell);
    });
    figuresEl.append(bar);
  }

  /* ── 3. Weekly Edition Selector + GPT Judge Decision View ── */
  function renderJudgeEdition(edition, isLatest) {
    judgeEl.replaceChildren();
    if (!edition) {
      judgeEl.append(el('p', 'muted', '暂无已镜像的 GPT 评审记录。'));
      return;
    }

    var metaParts = [];
    if (edition.week_start) metaParts.push('周期：' + edition.week_start + ' 起一周');
    metaParts.push('评审时间：' + localTime(edition.generated_at || edition.modified_at || edition.date));
    if (isLatest) metaParts.push('最新一期');
    if (judgeMetaEl) judgeMetaEl.textContent = metaParts.join(' · ');

    if (!edition.parse_ok) {
      judgeEl.append(el('p', 'muted', '该期原文结构非标准，暂无法自动解析，请直接查看原文。'));
      appendDocLinks(judgeEl, edition.path, '阅读评审全文');
      return;
    }

    var board = Array.isArray(edition.board) && edition.board.length
      ? edition.board
      : (Array.isArray(edition.items) ? edition.items : []);
    var nowItems = board.filter(function (i) { return i.verdict === 'NOW'; });
    var patterns = Array.isArray(edition.patterns) ? edition.patterns : [];

    // Two-column editorial top: Left = NOW + Conclusion, Right = Second-order Patterns
    var grid = el('div', 'judge-lead-grid');
    var left = el('div');

    if (nowItems.length) {
      nowItems.forEach(function (item) {
        var box = el('div', 'now-callout');
        var kickerRow = el('div', 'meta-row');
        kickerRow.append(codeTag('vtag v-now', 'verdict', 'NOW'), el('span', 'small', '优先级 #' + item.rank));
        box.append(kickerRow);
        box.append(el('h3', 'now-callout-title', cleanMd(item.title || '未命名')));
        if (item.verdict_note && item.verdict_note !== item.verdict) {
          box.append(el('p', 'now-callout-note', cleanMd(item.verdict_note)));
        }
        var cells = Array.isArray(item.cells) ? item.cells.filter(Boolean) : [];
        if (cells.length) {
          var ul = el('ul', 'now-meta-list');
          cells.slice(0, 3).forEach(function (c) { ul.append(el('li', '', cleanMd(c))); });
          box.append(ul);
        }
        left.append(box);
      });
    } else {
      left.append(el('p', 'kicker', 'GPT JUDGE · 本周结论'));
      left.append(el('h3', 'lead-headline', '本期无“本周推进（NOW）”条目'));
    }

    if (edition.conclusion) {
      left.append(el('p', 'kicker kicker-oxford', 'GPT 评审结论'));
      left.append(el('p', 'standfirst', cleanMd(edition.conclusion)));
    }
    grid.append(left);

    // Right column: Second-Order Patterns (FT Oxford Opinion Voice)
    var right = el('aside', 'opinion-pane');
    right.append(el('span', 'opinion-quote', '“'));
    right.append(el('p', 'kicker kicker-oxford', '本期二阶模式与结构洞察'));
    if (patterns.length) {
      var pList = el('ul', 'pattern-list');
      patterns.forEach(function (p) { pList.append(el('li', '', cleanMd(p))); });
      right.append(pList);
    } else {
      right.append(el('p', 'small', '本期原文未单列“二阶模式 / 洞察”段落，可在下方查看跨周二阶模式汇编。'));
    }
    grid.append(right);
    judgeEl.append(grid);

    // Full Decision Board Table (all NOW / NEXT / WATCH / DROP items)
    if (board.length) {
      var counts = { NOW: 0, NEXT: 0, WATCH: 0, DROP: 0 };
      board.forEach(function (i) { if (counts[i.verdict] !== undefined) counts[i.verdict] += 1; });
      var headRow = el('div', 'sub-heading');
      headRow.append(
        el('span', '', '本期完整决策队列（共 ' + board.length + ' 项）'),
        el('span', 'small', '推进 ' + counts.NOW + ' · 候选 ' + counts.NEXT + ' · 观察 ' + counts.WATCH + ' · 放弃 ' + counts.DROP)
      );
      judgeEl.append(headRow);

      var table = el('table', 'ed-table');
      var thead = el('thead');
      var thr = el('tr');
      ['#', '判定', '机会与变化', '钱在哪里 / 关键未知'].forEach(function (h) { thr.append(el('th', '', h)); });
      thead.append(thr);
      var tbody = el('tbody');
      board.forEach(function (item) {
        var tr = el('tr');
        tr.append(el('td', 'rank-num', item.rank));
        var vCell = el('td');
        vCell.append(codeTag('vtag ' + verdictTone(item.verdict), 'verdict', item.verdict));
        if (item.verdict_note && item.verdict_note !== item.verdict) {
          vCell.append(el('span', 'verdict-note', cleanMd(item.verdict_note)));
        }
        tr.append(vCell);

        var tCell = el('td');
        tCell.append(el('div', 'board-opp-title', cleanMd(item.title || '未命名')));
        tr.append(tCell);

        var dCell = el('td');
        var notes = (Array.isArray(item.cells) ? item.cells : []).concat(Array.isArray(item.details) ? item.details : []).filter(Boolean);
        if (notes.length) {
          dCell.append(el('div', 'board-opp-detail', cleanMd(notes.slice(0, 2).join(' · '))));
        } else {
          dCell.append(el('span', 'small', '—'));
        }
        tr.append(dCell);
        tbody.append(tr);
      });
      table.append(thead, tbody);
      var wrap = el('div', 'table-wrap');
      wrap.append(table);
      judgeEl.append(wrap);
    }

    // Read-only external reference for human decision questions (dashed box)
    if (Array.isArray(edition.decisions) && edition.decisions.length) {
      var ext = el('div', 'external-ref');
      var extHead = el('div', 'external-ref-head');
      extHead.append(
        el('h4', '', 'GPT 提出的待确认问题'),
        el('span', 'small', '虚线参考 · 人工决策由外部项目承接')
      );
      ext.append(extHead);
      var ul = el('ul');
      edition.decisions.forEach(function (line) { ul.append(el('li', '', cleanMd(line))); });
      ext.append(ul);
      judgeEl.append(ext);
    }

    var foot = el('div', 'judge-foot-links');
    foot.append(el('span', 'small', edition.title || ''));
    appendDocLinks(foot, edition.path, '阅读该期评审全文');
    judgeEl.append(foot);
  }

  function renderWeekNav(editions, onSelect) {
    weekNavEl.replaceChildren();
    if (!editions.length) return;
    var nav = el('div', 'week-nav');
    nav.setAttribute('role', 'tablist');
    nav.setAttribute('aria-label', '按周切换 GPT 评审期号');
    var buttons = [];

    // Newest first
    editions.forEach(function (ed, idx) {
      var label = shortDate(ed.date) + (idx === 0 ? ' 最新' : '');
      var btn = el('button', 'week-tab', label);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
      var count = (ed.board || ed.items || []).length;
      if (count) btn.append(el('span', 'tab-count', '(' + count + ')'));
      btn.addEventListener('click', function () {
        buttons.forEach(function (b, bIdx) { b.setAttribute('aria-pressed', bIdx === idx ? 'true' : 'false'); });
        onSelect(ed, idx === 0);
      });
      buttons.push(btn);
      nav.append(btn);
    });
    weekNavEl.append(nav);
    return function selectByPath(path) {
      var found = editions.findIndex(function (e) { return e.path === path; });
      if (found >= 0 && buttons[found]) {
        buttons[found].click();
        weekNavEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    };
  }

  /* ── 4. FT-Style Weekly Chart + Source Table + Long-Term Pattern Ledger ── */
  function svg(tag, attrs, text) {
    var node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, String(attrs[k])); });
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function renderWeeklyChart(parent, weeks) {
    var block = el('div', 'chart-block');
    block.append(
      el('h3', 'chart-title', '每周研究产出与评审节奏'),
      el('p', 'chart-sub', '按周一（UTC）分桶的堆叠柱状图；▲ 标示当周有 GPT 评审运行')
    );
    if (!weeks.length) {
      block.append(el('p', 'muted', '暂无周度数据。'));
      parent.append(block);
      return;
    }
    var colW = 48;
    var padL = 8;
    var padR = 30;
    var padT = 18;
    var plotH = 148;
    var width = padL + weeks.length * colW + padR;
    var height = padT + plotH + 40;
    var max = 1;
    var totals = { ready: 0, kill: 0, other: 0, judges: 0 };
    weeks.forEach(function (w) {
      var t = w.research_ready + w.research_kill + w.research_other;
      if (t > max) max = t;
      totals.ready += w.research_ready;
      totals.kill += w.research_kill;
      totals.other += w.research_other;
      totals.judges += w.judge_runs;
    });
    var aria = weeks.length + ' 周研究产出堆叠图：假设就绪 ' + totals.ready + '、已否决 ' + totals.kill + '、其他 ' + totals.other + '；共 ' + totals.judges + ' 次评审运行。';
    var root = svg('svg', { viewBox: '0 0 ' + width + ' ' + height, role: 'img', 'aria-label': aria, class: 'trend-svg', preserveAspectRatio: 'xMinYMin meet' });
    root.append(svg('title', {}, aria));

    var baseY = padT + plotH;
    var axisRight = width - padR + 4;
    // FT horizontal gridlines only, ticks on the right
    [0, 0.5, 1].forEach(function (frac) {
      var gy = baseY - frac * plotH;
      var tickVal = Math.round(max * frac);
      root.append(svg('line', { x1: padL, y1: gy, x2: axisRight, y2: gy, class: frac === 0 ? 'axis' : 'grid-line' }));
      root.append(svg('text', { x: width - 2, y: gy + 3, class: 'tick', 'text-anchor': 'end' }, tickVal));
    });

    weeks.forEach(function (w, idx) {
      var x = padL + idx * colW + 10;
      var bw = colW - 20;
      var y = baseY;
      var g = svg('g', {});
      var total = w.research_ready + w.research_kill + w.research_other;
      var src = w.by_source || {};
      var srcSummary = Object.keys(src).filter(function (k) { return src[k]; }).map(function (k) { return zh('source', k) + ' ' + src[k]; }).join('，') || '无';
      g.append(svg('title', {}, w.week_start + ' 起一周：研究 ' + total + '（假设就绪 ' + w.research_ready + ' / 已否决 ' + w.research_kill + ' / 其他 ' + w.research_other + '）；来源 ' + srcSummary + '；信号 ' + w.signals_total + '（无信号 ' + w.signals_no_signal + '）；评审 ' + w.judge_runs + ' 次'));
      [['research_ready', 'bar-ready'], ['research_kill', 'bar-kill'], ['research_other', 'bar-other']].forEach(function (pair) {
        var v = w[pair[0]] || 0;
        if (!v) return;
        var h = v / max * plotH;
        y -= h;
        g.append(svg('rect', { x: x, y: y, width: bw, height: h, class: pair[1] }));
      });
      if (total > 0) {
        g.append(svg('text', { x: x + bw / 2, y: y - 4, class: 'val', 'text-anchor': 'middle' }, total));
      }
      g.append(svg('text', { x: x + bw / 2, y: baseY + 14, class: 'tick', 'text-anchor': 'middle' }, w.week_start.slice(5)));
      if (w.judge_runs) {
        var cx = x + bw / 2;
        var ty = baseY + 21;
        g.append(svg('path', { d: 'M' + cx + ' ' + ty + 'l-4.5 8h9z', class: 'judge-mark' }));
      }
      root.append(g);
    });
    block.append(root);

    var legend = el('div', 'chart-legend');
    [
      ['sw-ready', '假设就绪'],
      ['sw-kill', '已否决'],
      ['sw-other', '其他']
    ].forEach(function (pair) {
      var item = el('span', 'legend-item');
      item.append(el('span', 'swatch ' + pair[0]), el('span', '', pair[1]));
      legend.append(item);
    });
    var jItem = el('span', 'legend-item');
    jItem.append(el('span', '', '▲'), el('span', '', 'GPT 评审运行周'));
    jItem.firstChild.style.color = 'var(--oxford)';
    legend.append(jItem);
    block.append(legend);
    block.append(el('p', 'chart-source', '来源：Google Drive 单向镜像（drive-mirror/manifest.json）'));
    parent.append(block);
  }

  function renderSourceTable(parent, rows) {
    var block = el('div', 'chart-block');
    block.append(
      el('h3', 'chart-title', '各传感器来源产出效率'),
      el('p', 'chart-sub', '累计研究总量与四 Gate 假设就绪占比')
    );
    if (!rows.length) {
      block.append(el('p', 'muted', '暂无来源统计。'));
      parent.append(block);
      return;
    }
    var table = el('table', 'ed-table');
    var thead = el('thead');
    var thr = el('tr');
    ['来源', '总数', '就绪', '否决', '疑似重复', '就绪率'].forEach(function (h, idx) {
      thr.append(el('th', idx > 0 ? 'num' : '', h));
    });
    thead.append(thr);
    var tbody = el('tbody');
    rows.forEach(function (r) {
      var tr = el('tr');
      var srcCell = el('td', '', zh('source', r.source));
      srcCell.title = r.source;
      tr.append(srcCell, el('td', 'num', r.total), el('td', 'num', r.ready), el('td', 'num', r.kill), el('td', 'num', r.possible_repeat));
      var pct = r.total ? Math.round(r.ready / r.total * 100) : 0;
      var cell = el('td', 'num');
      var track = el('span', 'ratio-track');
      var fill = el('span', 'ratio-fill');
      fill.style.width = pct + '%';
      track.append(fill);
      cell.append(track, el('span', '', pct + '%'));
      tr.append(cell);
      tbody.append(tr);
    });
    table.append(thead, tbody);
    var wrap = el('div', 'table-wrap');
    wrap.append(table);
    block.append(wrap);
    parent.append(block);
  }

  function renderPatternLedger(parent, editions) {
    var withPatterns = editions.filter(function (e) { return Array.isArray(e.patterns) && e.patterns.length; });
    if (!withPatterns.length) return;
    var head = el('div', 'sub-heading');
    head.append(
      el('span', '', '跨周二阶模式与长期洞察汇编'),
      el('span', 'small', '汇总历次 GPT Judge 提炼的重复结构规律')
    );
    parent.append(head);

    var ul = el('ul', 'ledger-list');
    withPatterns.forEach(function (ed) {
      var li = el('li', 'ledger-row');
      li.append(el('div', 'ledger-date', shortDate(ed.date)));
      var body = el('div', 'ledger-body');
      ed.patterns.forEach(function (p) { body.append(el('p', '', cleanMd(p))); });
      li.append(body);
      ul.append(li);
    });
    parent.append(ul);
  }

  function renderJudgeTrack(parent, editions, onPickEdition) {
    if (!editions.length) return;
    var head = el('div', 'sub-heading');
    head.append(
      el('span', '', '历次 GPT 评审判定轨迹'),
      el('span', 'small', '点击任意日期或条目可切换顶部周报视图')
    );
    parent.append(head);

    var list = el('ul', 'judge-track');
    editions.forEach(function (h) {
      var li = el('li');
      var dateBtn = el('button', 'track-tag-btn track-date', shortDate(h.date));
      dateBtn.type = 'button';
      dateBtn.addEventListener('click', function () { if (onPickEdition) onPickEdition(h.path); });
      li.append(dateBtn);

      var tags = el('div', 'track-tags');
      var items = Array.isArray(h.items) ? h.items : [];
      if (!h.parse_ok) {
        tags.append(el('span', 'small', '格式不可解析'));
        appendDocLinks(tags, h.path, '阅读全文');
      } else if (!items.length) {
        tags.append(el('span', 'small', '无决策条目'));
        appendDocLinks(tags, h.path, '阅读全文');
      } else {
        items.forEach(function (item) {
          var full = cleanMd(item.title || '未命名');
          var short = full.length > 18 ? full.slice(0, 18) + '…' : full;
          var btn = el('button', 'track-tag-btn');
          btn.type = 'button';
          var tag = el('span', 'vtag ' + verdictTone(item.verdict), zh('verdict', item.verdict) + ' · ' + short);
          tag.title = '#' + item.rank + ' ' + zh('verdict', item.verdict) + '：' + full;
          btn.append(tag);
          btn.addEventListener('click', function () { if (onPickEdition) onPickEdition(h.path); });
          tags.append(btn);
        });
      }
      li.append(tags);
      list.append(li);
    });
    parent.append(list);
  }

  function renderTrends(data, editions, onPickEdition) {
    trendsEl.replaceChildren();
    var weeks = data.trends && Array.isArray(data.trends.weeks) ? data.trends.weeks : [];
    var sources = Array.isArray(data.source_yield) ? data.source_yield : [];
    if (!weeks.length && !editions.length && !sources.length) {
      trendsEl.append(el('p', 'muted', '暂无趋势数据。'));
      return;
    }
    var grid = el('div', 'insights-grid');
    renderWeeklyChart(grid, weeks);
    renderSourceTable(grid, sources);
    trendsEl.append(grid);
    renderPatternLedger(trendsEl, editions);
    renderJudgeTrack(trendsEl, editions, onPickEdition);
  }

  /* ── 5. Coverage Gaps & New Research (Hairline Lists) ── */
  function renderGaps(gaps) {
    gapsEl.replaceChildren();
    var list = Array.isArray(gaps) ? gaps : [];
    if (!list.length) return;
    var det = el('details', 'ed-details');
    det.append(el('summary', '', '尚未进入评审回看窗口的研究（' + list.length + ' 份）'));
    var ul = el('ul', 'ed-list');
    list.forEach(function (g) {
      var li = el('li');
      var meta = el('div', 'meta-row');
      meta.append(codeTag(statusClass(g.status), 'status', g.status));
      meta.append(el('span', 'small', srcText(g.tags) + ' · ' + shortDate(g.modified)));
      li.append(meta, el('h4', '', g.title || '未命名'));
      appendDocLinks(li, g.path, '阅读报告');
      ul.append(li);
    });
    det.append(ul);
    gapsEl.append(det);
  }

  function buildResearchRow(entry) {
    var li = el('li');
    var metaRow = el('div', 'meta-row');
    metaRow.append(codeTag(statusClass(entry.status), 'status', entry.status));
    if (Array.isArray(entry.possible_repeat_of) && entry.possible_repeat_of.length) {
      metaRow.append(el('span', 'vtag v-repeat', '疑似重复已否决'));
    }
    metaRow.append(el('span', 'small', srcText(entry.tags) + ' · ' + shortDate(entry.modified)));
    li.append(metaRow);
    li.append(el('h4', '', entry.title || '未命名研究'));
    li.append(el('p', '', entry.summary || '暂无可提取的摘要，请查看原文。'));

    if (Array.isArray(entry.possible_repeat_of) && entry.possible_repeat_of.length) {
      var repBox = el('div', 'repeat-note');
      repBox.append(el('span', '', '疑似重复已否决的研究：'));
      entry.possible_repeat_of.forEach(function (hit, idx) {
        if (idx > 0) repBox.append(el('span', '', '；'));
        var why = hit.rule === 'source_signal_id'
          ? '同源信号'
          : (Array.isArray(hit.matched) && hit.matched.length ? '共同词：' + hit.matched.join('、') : '');
        var label = (hit.title || '历史条目') + (hit.modified ? ' (' + shortDate(hit.modified) + ')' : '') + (why ? ' · ' + why : '');
        var repHref = docHref(hit.path); if (repHref) { var ra = el('a', '', label); ra.href = repHref; repBox.append(ra); } else if (!appendSafeLink(repBox, hit.path, label)) { repBox.append(el('span', '', label)); }
      });
      li.append(repBox);
    }
    appendDocLinks(li, entry.path, '阅读报告');
    return li;
  }

  function renderResearch(list, counts, hasJudge) {
    researchEl.replaceChildren();
    var c = counts || { total: 0, ready: 0, kill: 0, unknown: 0 };
    var prefix = hasJudge ? '上次评审之后的新研究' : '全部已镜像研究（暂无评审基线）';
    var det = el('details', 'ed-details');
    det.append(el('summary', '', prefix + '：' + c.total + ' 份（假设就绪 ' + c.ready + ' / 已否决 ' + c.kill + '）'));
    var entries = Array.isArray(list) ? list : [];
    if (!entries.length) {
      det.append(el('p', 'muted', '暂无新增研究。'));
    } else {
      var ul = el('ul', 'ed-list');
      entries.forEach(function (entry) { ul.append(buildResearchRow(entry)); });
      det.append(ul);
    }
    researchEl.append(det);
  }

  /* ── Bootstrap ── */
  function show(data) {
    if (!data || data.schema_version !== 'or-brief@1') {
      throw new Error('不支持的简报格式');
    }
    statusEl.textContent = '';
    statusEl.hidden = true;

    var meta = document.getElementById('meta');
    if (meta) {
      var lastJudge = data.judge && (data.judge.generated_at || data.judge.modified_at);
      meta.replaceChildren(
        el('strong', '', '最近评审：' + shortDate(lastJudge)),
        el('span', '', '更新：' + localTime(data.generated_at))
      );
    }

    // Build newest-first weekly editions list from judge_history (falling back to data.judge)
    var editions = Array.isArray(data.judge_history) && data.judge_history.length
      ? data.judge_history.slice().reverse()
      : (data.judge ? [data.judge] : []);

    renderHealth(data.health, data.generated_at);
    renderFigures(data);
    var selectByPath = renderWeekNav(editions, function (edition, isLatest) {
      renderJudgeEdition(edition, isLatest);
    });
    renderJudgeEdition(editions[0] || data.judge, true);
    renderTrends(data, editions, selectByPath);
    renderGaps(data.coverage_gaps);
    renderResearch(data.new_research, data.counts, Boolean(data.judge));
  }

  fetch('./data/brief.json', { cache: 'no-store' })
    .then(function (response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    })
    .then(show)
    .catch(function (error) {
      statusEl.hidden = false;
      statusEl.textContent = '本期简报暂不可用（' + error.message + '），其他区块仍可查看。';
    });
})();
