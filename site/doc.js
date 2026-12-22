(function () {
  'use strict';
  var REPO_ROOT = 'https://github.com/zhiweiofli/opportunity-runtime-market-sensor/blob/main/';
  var SAFE_PATH = /^drive-mirror\/files\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+$/;

  var L = window.OR_LABELS || { label: function (t, c) { return c || '未标明'; } };
  function zh(type, code) { return L.label(type, code); }

  var statusEl = document.getElementById('doc-status');
  var articleEl = document.getElementById('doc-article');
  var earMetaEl = document.getElementById('doc-ear-meta');

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function cleanMd(text) {
    return String(text || '').replace(/\*\*/g, '').replace(/__/g, '');
  }

  function isSafePath(path) {
    return typeof path === 'string' && !path.split('/').includes('..') && SAFE_PATH.test(path);
  }

  function githubHref(path) {
    return REPO_ROOT + path.split('/').map(encodeURIComponent).join('/');
  }

  function localDocHref(path) {
    return './data/docs/' + path.split('/').map(encodeURIComponent).join('/');
  }

  function statusClass(status) {
    if (status === 'HYPOTHESIS_READY') return 'vtag v-ready';
    if (status === 'KILL') return 'vtag v-drop';
    if (status === 'WATCH') return 'vtag v-watch';
    return 'vtag v-none';
  }

  function shortDate(iso) {
    return iso ? String(iso).slice(0, 10) : '未知';
  }

  var META_KEY_RE = /^(?:Signal ID|Observation Key|Source Sensor|Source Signal IDs?|Source Signal References?|Generated At|Underwritten At|Source File URL|Source File Modified At|Source Task Version|Task Version|Role Spec Status|Research Level|Stage Result|Final Status|Final Verdict|Stop Status|Underwriting Verdict|判定結果|判定结果|觀察鍵|研究時間)\s*[:：]\s*(.+)$/i;

  var SECTION_RE = /^(?:R[123]\s+.+|Gate Checks.*|Evidence.*|Counter Evidence.*|Unknown Ledger.*|Stop Reason.*|What became more likely.*|反证与未知账本.*|反證與未知帳本.*|Opportunity Hypothesis.*|单位经济性占位.*|單位經濟性占位.*|[A-GＡ-Ｇ][.、．]\s*.+)$/i;

  var GATE_RE = /^(?:(\d+)\.\s*)?(Money|Mechanism|Persistence|Capture)\s*[（(]([^）)]+)[）)]\s*[:：]?\s*(.*)$/i;

  function gateInfo(label) {
    var s = String(label || '');
    if (/未通过|未通過|FAIL|反证|反證/i.test(s)) return { cls: 'is-fail', tag: 'vtag v-drop', text: s };
    if (/条件|條件|CONDITIONAL|Plausible/i.test(s)) return { cls: 'is-cond', tag: 'vtag v-next', text: s };
    if (/通过|通過|PASS|Structural/i.test(s)) return { cls: 'is-pass', tag: 'vtag v-ready', text: s };
    return { cls: '', tag: 'vtag v-watch', text: s };
  }

  function isLikelyHeading(rawLine, nextLine) {
    var s = cleanMd(rawLine).trim();
    if (!s || s.length > 72) return false;
    if (/^#{1,4}\s+/.test(s)) return true;
    if (SECTION_RE.test(s)) return true;
    if (/^[一二三四五六七八九十]+[、.．]\s*/.test(s) && s.length <= 36) return true;
    if (/^[\u4e00-\u9fffA-Za-z0-9 ()（）：:—–-]{2,36}$/.test(s) &&
        !/[。；.!?;]$/.test(s) &&
        !/[:：]\s*\S/.test(s) &&
        nextLine && /^\s*[*•\-]\s+/.test(nextLine)) {
      return true;
    }
    return false;
  }

  function parseDocument(rawText) {
    var lines = String(rawText || '').replace(/\r\n?/g, '\n').split('\n');
    // Skip optional leading ID line if it looks like a bare filename/signal ID
    var idx = 0;
    while (idx < lines.length && !lines[idx].trim()) idx += 1;
    var docIdLine = '';
    if (idx < lines.length && /^(?:Research-)?(?:IBF|UW|Business|Friction)-\S+$/i.test(lines[idx].trim())) {
      docIdLine = lines[idx].trim();
      idx += 1;
    }

    var meta = [];
    while (idx < lines.length) {
      var line = lines[idx];
      var trimmed = line.trim();
      if (!trimmed) { idx += 1; break; }
      var stripped = trimmed.replace(/^[-*•]\s+/, '');
      var m = META_KEY_RE.exec(stripped);
      if (m) {
        var key = stripped.split(/[:：]/)[0].trim();
        meta.push([key, m[1].trim()]);
        idx += 1;
      } else {
        break;
      }
    }

    return {
      docIdLine: docIdLine,
      meta: meta,
      bodyLines: lines.slice(idx)
    };
  }

  function renderBody(container, bodyLines) {
    var listStack = []; // [{ indent: number, ul: HTMLElement }]
    function closeLists() { listStack = []; }

    var i = 0;
    while (i < bodyLines.length) {
      var raw = bodyLines[i];
      var trimmed = raw.trim();
      if (!trimmed) {
        closeLists();
        i += 1;
        continue;
      }

      // Skip markdown horizontal dividers
      if (/^[-*_]{3,}$/.test(trimmed)) {
        closeLists();
        i += 1;
        continue;
      }

      // Pipe tables (basic clean rendering)
      if (/^\|.+\|$/.test(trimmed)) {
        closeLists();
        var rows = [];
        while (i < bodyLines.length && /^\|.+\|$/.test(bodyLines[i].trim())) {
          var rowText = bodyLines[i].trim();
          if (!/^\|[\s:|\-]+\|$/.test(rowText)) {
            rows.push(rowText.slice(1, -1).split('|').map(function (c) { return cleanMd(c.trim()); }));
          }
          i += 1;
        }
        if (rows.length) {
          var wrap = el('div', 'doc-table-wrap');
          var table = el('table', 'ed-table');
          var thead = el('thead');
          var thr = el('tr');
          rows[0].forEach(function (cell) { thr.append(el('th', '', cell)); });
          thead.append(thr);
          var tbody = el('tbody');
          rows.slice(1).forEach(function (r) {
            var tr = el('tr');
            r.forEach(function (cell) { tr.append(el('td', '', cell)); });
            tbody.append(tr);
          });
          table.append(thead, tbody);
          wrap.append(table);
          container.append(wrap);
        }
        continue;
      }

      // Gate check highlight line: e.g. "1. Money（通过）："
      var gm = GATE_RE.exec(cleanMd(trimmed));
      if (gm) {
        closeLists();
        var info = gateInfo(gm[3]);
        var gateBox = el('div', 'doc-gate ' + info.cls);
        gateBox.append(
          el('span', 'doc-gate-title', (gm[1] ? gm[1] + '. ' : '') + gm[2]),
          el('span', info.tag, info.text)
        );
        if (gm[4]) gateBox.append(el('span', 'doc-gate-note', gm[4]));
        container.append(gateBox);
        i += 1;
        continue;
      }

      // Bullet list items (supports nested indentation)
      var bm = /^(\s*)[*•\-]\s+(.*)$/.exec(raw);
      if (bm) {
        var indent = bm[1].replace(/\t/g, '  ').length;
        var text = cleanMd(bm[2]).trim();
        while (listStack.length && indent < listStack[listStack.length - 1].indent) {
          listStack.pop();
        }
        if (!listStack.length || indent > listStack[listStack.length - 1].indent) {
          var newUl = el('ul', 'doc-list');
          if (listStack.length) {
            var parentUl = listStack[listStack.length - 1].ul;
            var lastLi = parentUl.lastElementChild || el('li', '');
            if (!parentUl.lastElementChild) parentUl.append(lastLi);
            lastLi.append(newUl);
          } else {
            container.append(newUl);
          }
          listStack.push({ indent: indent, ul: newUl });
        }
        listStack[listStack.length - 1].ul.append(el('li', '', text));
        i += 1;
        continue;
      }

      // Numbered list item (non-Gate)
      var nm = /^(\d+)[.、．]\s+(.*)$/.exec(trimmed);
      if (nm && !SECTION_RE.test(trimmed)) {
        closeLists();
        var ol = el('ol', 'doc-list');
        while (i < bodyLines.length) {
          var nMatch = /^(\d+)[.、．]\s+(.*)$/.exec(bodyLines[i].trim());
          if (!nMatch || GATE_RE.test(cleanMd(bodyLines[i].trim()))) break;
          ol.append(el('li', '', cleanMd(nMatch[2]).trim()));
          i += 1;
        }
        container.append(ol);
        continue;
      }

      // Section headings
      var nextLine = i + 1 < bodyLines.length ? bodyLines[i + 1] : '';
      if (isLikelyHeading(trimmed, nextLine)) {
        closeLists();
        container.append(el('h2', 'doc-section-h', cleanMd(trimmed.replace(/^#{1,4}\s+/, '')).trim()));
        i += 1;
        continue;
      }

      // Regular paragraph
      closeLists();
      container.append(el('p', '', cleanMd(trimmed)));
      i += 1;
    }
  }

  function renderMetaBox(container, meta, docIdLine) {
    if (!meta.length && !docIdLine) return;
    var det = el('details', 'doc-meta-box');
    det.append(el('summary', '', '报告元数据（' + (meta.length || 1) + ' 项）'));
    var dl = el('dl', 'doc-meta-list');
    if (docIdLine) {
      dl.append(el('dt', '', '文档标识'), el('dd', '', docIdLine));
    }
    meta.forEach(function (pair) {
      dl.append(el('dt', '', pair[0]), el('dd', '', pair[1]));
    });
    det.append(dl);
    container.append(det);
  }

  function showError(msg, path) {
    statusEl.hidden = false;
    statusEl.textContent = msg;
    if (path && isSafePath(path)) {
      var p = el('p', '');
      var a = el('a', '', '改为在 GitHub 查看原始文件 ↗');
      a.href = githubHref(path);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      p.append(a);
      statusEl.append(p);
    }
  }

  var params = new URLSearchParams(window.location.search);
  var docPath = params.get('path') || '';

  if (!isSafePath(docPath)) {
    showError('无效的文档路径，请从需求洞察首页进入。', null);
    return;
  }

  Promise.all([
    fetch('./data/archive.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
    fetch(localDocHref(docPath), { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    })
  ]).then(function (results) {
    var archive = results[0];
    var rawText = results[1];
    var entry = archive && Array.isArray(archive.entries)
      ? archive.entries.find(function (e) { return e && e.path === docPath; })
      : null;

    var parsed = parseDocument(rawText);
    var title = (entry && entry.title) || parsed.docIdLine || docPath.split('/').pop();
    document.title = title + ' · 需求洞察';

    var kindLabel = entry ? zh('kind', entry.kind) : '文档';
    var srcLabel = entry && Array.isArray(entry.tags) && entry.tags.length
      ? entry.tags.map(function (t) { return zh('source', t); }).join('、')
      : '';

    if (earMetaEl) {
      earMetaEl.replaceChildren(
        el('strong', '', kindLabel + (srcLabel ? ' · ' + srcLabel : '')),
        el('span', '', '更新：' + shortDate(entry && entry.modified))
      );
    }

    statusEl.hidden = true;
    articleEl.hidden = false;
    articleEl.replaceChildren();
    if (entry && entry.kind === 'judge') articleEl.classList.add('is-judge');

    var metaRow = el('div', 'meta-row');
    if (entry && entry.status) metaRow.append(el('span', statusClass(entry.status), zh('status', entry.status)));
    metaRow.append(el('span', 'small', [kindLabel, srcLabel, shortDate(entry && entry.modified)].filter(Boolean).join(' · ')));
    articleEl.append(metaRow);

    articleEl.append(el('h1', 'doc-title', title));

    if (entry && entry.summary) {
      var sf = el('div', 'doc-standfirst', cleanMd(entry.summary));
      sf.append(el('span', 'doc-standfirst-note', '导语来自编辑润色摘要，下方保留完整原文供核对。'));
      articleEl.append(sf);
    }

    renderMetaBox(articleEl, parsed.meta, parsed.docIdLine);

    var body = el('div', 'doc-body');
    renderBody(body, parsed.bodyLines);
    articleEl.append(body);

    var foot = el('div', 'doc-source-foot');
    var back = el('a', '', '← 返回需求洞察首页');
    back.href = './index.html';
    var gh = el('a', '', '在 GitHub 查看原始 .txt ↗');
    gh.href = githubHref(docPath);
    gh.target = '_blank';
    gh.rel = 'noopener noreferrer';
    foot.append(back, gh);
    articleEl.append(foot);
  }).catch(function (err) {
    showError('暂时无法读取该报告全文（' + err.message + '）。', docPath);
  });
})();
