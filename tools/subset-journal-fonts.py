from pathlib import Path
from sys import argv

from fontTools import subset
from fontTools.ttLib import TTFont


root = Path(__file__).resolve().parents[1]
output = root / 'assets/journal/fonts'
patterns = ['_posts/????-??-??-*.md', '_notes/*.md', '_tabs/about.md',
            'assets/journal/language.js']
characters = set(range(32, 127))
for pattern in patterns:
    for path in root.glob(pattern):
        characters.update(map(ord, path.read_text(encoding='utf-8')))

serif, sans = argv[1:]
for style, source in [('Serif', serif), ('Sans', sans)]:
    font = TTFont(source)
    options = subset.Options()
    options.name_IDs = ['*']
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=characters)
    subsetter.subset(font)
    for record in font['name'].names:
        if record.nameID in (1, 3, 4, 6, 16, 25) or record.nameID > 255:
            name = record.toUnicode().replace('Source Han', 'Kiwi Hops').replace('SourceHan', 'KiwiHops')
            record.string = name.encode(record.getEncoding())
    font.flavor = 'woff2'
    font.save(output / f'kiwi-hops-{style.lower()}.woff2')
