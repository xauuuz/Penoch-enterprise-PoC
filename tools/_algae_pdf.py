from pypdf import PdfReader
from pathlib import Path
r = PdfReader(r'D:/Orsyn_POC/DATA_TEST3/Readme.pdf')
parts = []
for i, p in enumerate(r.pages):
    t = p.extract_text() or ''
    parts.append(f'---PAGE {i+1}---\n{t}')
Path(r'D:/Orsyn_POC/artifacts/_algae_readme_text.txt').write_text('\n'.join(parts), encoding='utf-8')
print('pages', len(r.pages), 'chars', sum(len(x) for x in parts))
