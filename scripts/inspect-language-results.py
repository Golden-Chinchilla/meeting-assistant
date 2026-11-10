"""Read-only diagnostic against ASCEND's released annotations; not official WER/DER.
No model calls. Run after prepare-language-fixtures.py and the local paid tests.
"""
import json
from pathlib import Path
import re

root = Path('.local-test/language-audio')
reference = json.loads((root / 'ascend-mixed-reference.json').read_text())


def tokens(text):
    return re.findall(r"[\u3400-\u9fff]|[a-z]+(?:'[a-z]+)?|\d+", text.lower().replace('’', "'").replace('[unk]', ''))


def distance(first, second):
    previous = list(range(len(second) + 1))
    for index, left in enumerate(first, 1):
        current = [index]
        for offset, right in enumerate(second, 1):
            current.append(min(current[-1] + 1, previous[offset] + 1, previous[offset - 1] + (left != right)))
        previous = current
    return previous[-1]


expected = tokens(' '.join(row['text'] for row in reference))
results = []
for case in ['ascend-mixed', 'ascend-mixed-two-speakers']:
    path = root / f'{case}-local-result.json'
    if not path.exists():
        continue
    run = json.loads(path.read_text())
    actual = tokens(' '.join(segment['text'] for segment in run['transcript']['segments']))
    edits = distance(expected, actual)
    result = {'case': case, 'referenceTokens': len(expected), 'hypothesisTokens': len(actual), 'tokenEdits': edits, 'editRatio': edits / len(expected), 'referenceSpeakers': 2, 'detectedSpeakers': len({s['speaker'] for s in run['transcript']['segments']})}
    results.append(result)
    print(json.dumps(result))
(root / 'reference-diagnostic.json').write_text(json.dumps(results, indent=2))
print('Diagnostic only: Chinese character + English word tokens; punctuation/case ignored. Overlap ordering, fillers, numbers, annotation errors and word splitting affect this ratio. Not official WER, cpWER or DER.')
