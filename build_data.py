#!/usr/bin/env python3
"""把 articles.json 生成 data/articles.js，方便直接双击 index.html（file://）打开。
用法：
  python3 build_data.py                      # 用 data/articles.json
  python3 build_data.py /path/to/articles.json  # 先复制该文件到 data/articles.json，再生成 data/articles.js
"""
import json, shutil, sys, os
here = os.path.dirname(os.path.abspath(__file__))
dst = os.path.join(here, 'data', 'articles.json')
if len(sys.argv) > 1:
    src = os.path.abspath(sys.argv[1])
    if src != dst:
        shutil.copyfile(src, dst)
d = json.load(open(dst, encoding='utf-8'))
assert isinstance(d, dict) and 'articles' in d, 'articles.json 应包含 articles 数组'
js = '/* 由 data/articles.json 生成（build_data.py），内容未改动。内嵌为 JS 以便 file:// 直接打开。 */\nwindow.XLONGFORM_DATA = ' + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + ';\n'
open(os.path.join(here, 'data', 'articles.js'), 'w', encoding='utf-8').write(js)
m = d.get('meta', {})
print('已生成 data/articles.js：%s 篇，标题「%s」，时间范围「%s」' % (len(d['articles']), m.get('title', ''), m.get('time_range', '')))
