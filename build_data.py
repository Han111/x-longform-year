#!/usr/bin/env python3
"""将 data/articles.json 拆分为轻量索引 data/index.json 与按篇正文 data/articles/<id>.json。
Split data/articles.json into lightweight index data/index.json and per-article body data/articles/<id>.json.

用法 / Usage:
  python3 build_data.py                         # 使用 data/articles.json / Use data/articles.json
  python3 build_data.py /path/to/articles.json  # 先复制到 data/articles.json，再拆分生成 / Copy then split
"""
import json, os, re, shutil, sys


def calc_reading_minutes(text):
    """估算阅读分钟数（与前端一致）/ Estimate reading minutes (matches frontend logic)."""
    t = text or ''
    cjk = len(re.findall(r'[\u3400-\u9fff]', t))
    words = len(re.findall(r'[A-Za-z0-9]+', re.sub(r'[\u3400-\u9fff]', ' ', t)))
    return max(1, round(cjk / 400 + words / 220))


def clean_title(title):
    """移除标题中的“最近五年”后缀 / Strip '最近五年' suffix from site title."""
    s = re.sub(r'\s*[｜|]\s*最近五年\s*$', '', str(title or '')).strip()
    return s or 'X 长文精选'


def write_if_changed(path, text):
    """仅内容变更时写入文件，便于增量部署 / Write file only when content changes for incremental deploys."""
    if os.path.exists(path):
        with open(path, encoding='utf-8') as f:
            if f.read() == text:
                return False
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)
    return True


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    data_dir = os.path.join(here, 'data')
    dst = os.path.join(data_dir, 'articles.json')
    if len(sys.argv) > 1:
        src = os.path.abspath(sys.argv[1])
        if src != dst:
            shutil.copyfile(src, dst)

    with open(dst, encoding='utf-8') as f:
        d = json.load(f)
    assert isinstance(d, dict) and 'articles' in d, 'articles.json 应包含 articles 数组'

    articles_dir = os.path.join(data_dir, 'articles')
    os.makedirs(articles_dir, exist_ok=True)

    meta_in = d.get('meta') or {}
    index_meta = {
        'title': clean_title(meta_in.get('title', '')),
        'article_count': len(d['articles']),
    }

    index_articles = []
    valid_files = set()
    written = 0
    articles_normalized = False

    for a in d['articles']:
        aid = str(a.get('id', '')).strip()
        assert re.fullmatch(r'[A-Za-z0-9_-]+', aid), f'非法的文章 ID / Invalid article ID: {aid!r}'
        # 强制将 id 统一为字符串，避免 19 位推文 ID 在前端 JS JSON.parse 时丢失精度
        # Normalize id to string to prevent IEEE-754 precision loss on 19-digit tweet IDs in JS
        if a.get('id') != aid:
            a['id'] = aid
            articles_normalized = True
        content_zh = a.get('content_zh') or ''
        content_orig = a.get('content_original') or ''

        # 构建单篇索引元数据（不含正文）/ Build per-article index metadata (without body text)
        item = {k: v for k, v in a.items() if k not in ('content_zh', 'content_original')}
        item['id'] = aid
        item['chars_zh'] = len(re.sub(r'\s+', '', content_zh))
        item['reading_minutes'] = calc_reading_minutes(content_zh)
        item['has_original'] = bool(str(content_orig).strip())
        index_articles.append(item)

        # 构建单篇正文 JSON / Build per-article body JSON
        body_obj = {
            'id': aid,
            'content_zh': content_zh,
            'content_original': content_orig,
            'full_text_available': a.get('full_text_available', True),
        }
        fname = f'{aid}.json'
        valid_files.add(fname)
        body_text = json.dumps(body_obj, ensure_ascii=False, separators=(',', ':'))
        if write_if_changed(os.path.join(articles_dir, fname), body_text):
            written += 1

    # 若原始 articles.json 中存在非字符串 id，同步写回规范化结果（保留原缩进格式）
    # Write back normalized data/articles.json if any non-string id was fixed (preserve indentation)
    if articles_normalized:
        write_if_changed(dst, json.dumps(d, ensure_ascii=False, indent=1))

    # 清理已移除文章对应的旧正文文件 / Remove stale body JSON files for deleted articles
    removed = 0
    for name in os.listdir(articles_dir):
        if name.endswith('.json') and name not in valid_files:
            os.remove(os.path.join(articles_dir, name))
            removed += 1

    index_obj = {
        'meta': index_meta,
        'categories': d.get('categories') or [],
        'articles': index_articles,
    }
    index_path = os.path.join(data_dir, 'index.json')
    index_text = json.dumps(index_obj, ensure_ascii=False, separators=(',', ':'))
    write_if_changed(index_path, index_text)

    index_kb = os.path.getsize(index_path) / 1024
    print(
        f'已生成 data/index.json（{index_kb:.1f} KB，{len(index_articles)} 篇）'
        f'与 data/articles/*.json（更新 {written} 篇，清理 {removed} 篇），标题「{index_meta["title"]}」'
    )


if __name__ == '__main__':
    main()
