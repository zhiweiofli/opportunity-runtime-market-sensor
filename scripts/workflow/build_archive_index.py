#!/usr/bin/env python3
"""Build a browsable index from the repository's mirrored documents."""
import json
import re
import shutil
from pathlib import Path
from drive_mirror import safe_existing

ROOT = Path(__file__).resolve().parents[2]

_BOILERPLATE_RE = re.compile(
    r'^(?:'
    r'觀察鍵|Observation\s+Key|Source\s+Signal\s+(?:References?|IDs?)|Source\s+Sensor|'
    r'Signal\s+ID|Underwritten\s+At|Stop\s+Status|判定結果|團隊與交付限制|研究時間|'
    r'\|---\|?|Batch\s+(?:Processing\s+)?Status|Queue\s+Status|'
    r'Friction-\d|IBF-\d|UW-\d|Business-\d|Research-'
    r')',
    re.I,
)


def clean(value):
    value = re.sub(r'\*\*|__', '', value)
    value = re.sub(r'^[\s#*\-|]+', '', value)
    return re.sub(r'\s+', ' ', value).strip()


def readable_filename(value):
    value = value.removesuffix('.md')
    value = re.sub(r'^(?:Research-)?(?:IBF|UW|Business|Friction)-\d{4}-?\d{2}-?\d{2}-?', '', value, flags=re.I)
    value = re.sub(r'(?<=[a-z])(?=[A-Z])', ' ', value)
    value = re.sub(r'([A-Z]+)([A-Z][a-z])', r'\1 \2', value)
    return value.replace('-', ' ').strip()


def _is_boilerplate(line):
    return not line or bool(_BOILERPLATE_RE.match(line))


def _trim_summary(text, limit=180):
    text = clean(text)
    if len(text) <= limit:
        return text
    # Prefer cutting at sentence punctuation rather than mid-word.
    window = text[:limit]
    for sep in ('。', '；', '. ', '; '):
        idx = window.rfind(sep)
        if idx >= limit // 2:
            return window[:idx + (1 if sep in ('。', '；') else 0)].rstrip() + '…'
    sp = window.rfind(' ')
    if sp >= limit - 30:
        return window[:sp].rstrip() + '…'
    return window.rstrip() + '…'


def extract(text, fallback, kind):
    text = re.sub(r'<!--.*?-->', '', text, flags=re.S)
    title_patterns = [r'(?im)^\s*(?:\*\s*)?Opportunity Hypothesis\s*[:：]\s*(\S[^\n]*)',
                      r'(?im)^\s*(?:\*\s*)?Opportunity Hypothesis\s*\n+\s*(?:Title\s*[:：]\s*)?(\S[^\n]*)',
                      r'(?im)^\s*(?:\*\s*)?Title\s*[:：]\s*(\S[^\n]*)',
                      r'(?im)^\s*Primary Domain\s*\n+\s*(\S[^\n]*)',
                      r'(?m)^#\s+(.+)']
    if kind == 'judge':
        title_patterns.insert(0, r'(?m)^\s*(Opportunity Runtime\s*[—–-]\s*Weekly Judge[^\n]*)')
    title = readable_filename(fallback)
    for pattern in title_patterns:
        match = re.search(pattern, text)
        if match:
            candidate = clean(match.group(1))
            if candidate.lower() not in ('opportunity runtime research record', 'opportunity hypothesis'):
                title = candidate
                break
    summary_patterns = ([r'(?m)^\s*[AＡ][.、．]\s*本周结论\s*\n+\s*(\S[^\n]*)'] if kind == 'judge' else []) + [
        r'(?im)^\s*(?:一、\s*)?(?:信號摘要|信号摘要|R1\s*快速結構[^\n]*|R1\s*快速结构[^\n]*)\s*\n+\s*(\S[^\n]*)',
        r'(?im)^\s*(?:[-*]\s*)?Known\s*[:：]\s*(\S[^\n]*)',
        r'(?im)^\s*Known\s*\n+\s*(\S[^\n]*)',
        r'(?im)^\s*\d+[.、]\s*(?:Problem & Friction Analysis|Signal Context & Overview)\s*\n+\s*(\S[^\n]*)',
        r'(?im)^\s*(?:\*\s*)?Decision.Critical Unknown\s*[:：]\s*(\S[^\n]*)']
    summary = ''
    for pattern in summary_patterns:
        match = re.search(pattern, text)
        if match:
            candidate = clean(match.group(1))
            if not _is_boilerplate(candidate):
                summary = candidate
                break
    if not summary:
        paragraphs = [clean(line) for line in text.splitlines()]
        summary = next(
            (
                line for line in paragraphs
                if len(line) >= 50
                and not _is_boilerplate(line)
                and (re.search(r'[\u4e00-\u9fff]', line) or re.search(r'\b(the|this|these|because|would)\b', line, re.I))
            ),
            '',
        )
    return title, _trim_summary(summary)


def receipt_summary(text):
    batch = re.search(r'(?im)^\W*Batch (?:Processing )?Status\W*[:：]\s*([A-Z_]+)', text)
    queue = re.search(r'(?im)^\W*Queue Status\W*[:：]\s*([A-Z_]+)', text)
    records = len(set(re.findall(r'(?:Research-)?(?:IBF|UW|Business|Friction)-[\w.-]+?\.md', text)))
    parts = ['Researcher 批次回执']
    if batch: parts.append('批次 ' + batch.group(1))
    if queue: parts.append('队列 ' + queue.group(1))
    parts.append('本批产出研究 %d 份' % records)
    return ' · '.join(parts)


def judge_title(fallback):
    m = re.match(r'^(\d{4})-(\d{2})-(\d{2})(?:-(\d{2})(\d{2}))?', fallback or '')
    if not m:
        return None
    return '%s-%s-%s 评审' % m.group(1, 2, 3) + (' %s:%s' % m.group(4, 5) if m.group(4) else '')


def card(text, title, path, kind, modified, doc_id=None, source_status='present'):
    heading, summary = extract(text, title, kind)
    if kind == 'judge':
        heading = judge_title(title) or heading
    if kind == 'receipt':
        summary = receipt_summary(text)
    status = re.search(
        r'(?im)^[ \t]*(?:[-*][ \t]*)*(?:Stage\s*&\s*)?(?:Final (?:Status|Verdict)|Underwriting Verdict|Stop Status|判定結果|判定结果|判定)[*]*[ \t]*[:：]?[ \t\r\n]*(HYPOTHESIS_READY|KILL|WATCH|BLOCKED)\b',
        text,
    )
    source = re.match(r'(?i)^(?:Research-)?(IBF|UW|Business|Friction)-', title)
    tags = [source.group(1).upper() if source.group(1).lower() in ('ibf', 'uw') else source.group(1).title()] if source else []
    return {'id': doc_id, 'title': heading, 'summary': summary, 'status': status.group(1).upper() if status else None,
            'tags': tags, 'path': path, 'kind': kind, 'modified': modified, 'source_status': source_status}


def mirror_kind(entry):
    parts = entry.get('folder_path') or []
    first = parts[0].lower() if parts else ''
    title = entry.get('title', '')
    if first == 'research':
        return 'receipt' if re.match(r'(?i)^execution[-_ ]receipt', title) else 'research'
    return {'judge': 'judge', 'signals': 'signals', 'archive': 'archive'}.get(first, 'other')


def _polish_summary_text(text):
    """Apply conservative, non-fabricating cleanup for readable summaries."""
    s = (text or '').strip()
    s = re.sub(r'^\d+[.、]\s*', '', s)
    s = re.sub(r'^(?:Money|Mechanism|Persistence|Capture)(?:（[^）]*）)?\s*[:：]\s*(?:CONDITIONAL\s+PASS|PASS|FAIL|CONDITIONAL)\s*[—–-]+\s*', '', s, flags=re.I)
    s = re.sub(r'^(?:原始信号称|原始信號稱)\s*[:：]\s*', '', s)
    return s.strip()


def _load_research_polish(root):
    polish_file = Path(root) / 'scripts/workflow/editorial_polish.json'
    if not polish_file.is_file():
        return {}
    try:
        data = json.loads(polish_file.read_text(encoding='utf-8'))
        by_path = data.get('research_by_path')
        return by_path if isinstance(by_path, dict) else {}
    except Exception:
        return {}


def build(root):
    manifest = json.loads((root / 'or-archive/manifest.json').read_text(encoding='utf-8'))
    research_polish = _load_research_polish(root)
    entries = []
    for entry in manifest['entries']:
        path = entry.get('path', '')
        match = re.fullmatch(r'or-archive/(research|judge)/[^/]+\.md', path)
        if not match or entry.get('sync_status') != 'mirrored':
            continue
        file = root / path
        if file.is_symlink() or not file.is_file() or not file.resolve().is_relative_to(root.resolve()):
            raise ValueError('archive file is missing or unsafe: ' + path)
        c = card(file.read_text(encoding='utf-8'), entry.get('title', path), path, match.group(1), entry.get('modified_at'), entry.get('doc_id'))
        c['summary'] = _polish_summary_text(c['summary'])
        entries.append(c)
    mirror_file = root / 'drive-mirror/manifest.json'
    mirror = json.loads(mirror_file.read_text(encoding='utf-8')) if mirror_file.is_file() else None
    if mirror:
        if mirror.get('schema_version') != 'drive-mirror@1' or not isinstance(mirror.get('entries'), list):
            raise ValueError('invalid Drive mirror manifest')
        mirrored_ids = set()
        mirror_cards = []
        for item in mirror['entries']:
            path = item['path']
            file = safe_existing(root, path)
            if not file:
                raise ValueError('missing or unsafe Drive mirror file: ' + path)
            if item['id'] in mirrored_ids:
                raise ValueError('duplicate Drive mirror ID')
            mirrored_ids.add(item['id'])
            mime = item.get('export_mime_type') or item.get('mime_type', '')
            text = file.read_text(encoding='utf-8', errors='replace') if mime.startswith('text/') else ''
            c = card(text, item['title'], path, mirror_kind(item), item.get('modified_at'), item['id'], item.get('source_status', 'present'))
            patch = research_polish.get(path)
            if isinstance(patch, dict):
                if patch.get('title'):
                    c['title'] = patch['title']
                if patch.get('summary'):
                    c['summary'] = patch['summary']
            else:
                c['summary'] = _polish_summary_text(c['summary'])
            mirror_cards.append(c)
        entries = [entry for entry in entries if entry.get('id') not in mirrored_ids] + mirror_cards
    return {'inventory_at': manifest.get('inventory_at'), 'mirror_last_changed_at': mirror.get('last_changed_at') if mirror else None, 'entries': entries}


def export_docs(root, entries, docs_dir):
    """Copy allowlisted research/judge text files for the static reader page."""
    if docs_dir.exists():
        shutil.rmtree(docs_dir)
    copied = 0
    for entry in entries:
        if entry.get('kind') not in ('research', 'judge'):
            continue
        path = entry.get('path', '')
        if not path.startswith('drive-mirror/files/'):
            continue
        src = safe_existing(root, path)
        if not src:
            continue
        dest = docs_dir / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dest)
        copied += 1
    return copied


if __name__ == '__main__':
    data = build(ROOT)
    output = ROOT / 'site/data/archive.json'
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    export_docs(ROOT, data['entries'], ROOT / 'site/data/docs')
