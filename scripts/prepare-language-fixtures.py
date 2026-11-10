"""Prepare public CC-BY-SA-4.0 acceptance audio; no AI calls or credentials.
Requires ffmpeg, pyarrow, numpy, soundfile. Run from repository root.
Large files remain in ignored .local-test/. Dataset revision is pinned.
"""
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import tarfile
import urllib.request
import numpy as np
import pyarrow.parquet as pq
import soundfile as sf

ROOT = Path('.local-test/language-audio')
ROOT.mkdir(parents=True, exist_ok=True)
REVISION = '737e9800ae31be9932ba8464c80366559bd28424'
ALI_URL = 'https://speech-lab-share-data.oss-cn-shanghai.aliyuncs.com/AliMeeting/openlr/Eval_Ali.tar.gz'
ALI_MEMBER = 'Eval_Ali/Eval_Ali_far/audio_dir/R8001_M8004_MS801.wav'


def download(url, target, sha256):
    if not target.exists():
        temporary = target.with_suffix(target.suffix + '.partial')
        with urllib.request.urlopen(url, timeout=90) as response, temporary.open('wb') as out:
            while chunk := response.read(1024 * 1024):
                out.write(chunk)
        temporary.rename(target)
    digest = hashlib.file_digest(target.open('rb'), 'sha256').hexdigest()
    if digest != sha256:
        raise ValueError(f'Unexpected source hash: {target.name}')


prefix = ROOT / 'alimeeting-prefix.wav'
if not prefix.exists():
    # The selected file is first in this archive. Stop after the needed prefix;
    # do not download or unpack the 3.42-GiB evaluation corpus.
    with urllib.request.urlopen(ALI_URL, timeout=90) as response:
        with tarfile.open(fileobj=response, mode='r|gz') as archive:
            for member in archive:
                if member.name == ALI_MEMBER:
                    source = archive.extractfile(member)
                    remaining = 256000 * 245 + 65536  # 8ch, 16kHz, 16bit + header margin
                    with prefix.open('wb') as out:
                        while remaining:
                            chunk = source.read(min(1024 * 1024, remaining))
                            if not chunk:
                                break
                            out.write(chunk)
                            remaining -= len(chunk)
                    break
            else:
                raise ValueError('AliMeeting source file not found')
ali = ROOT / 'alimeeting-zh-240s.wav'
if not ali.exists():
    subprocess.run(['ffmpeg', '-v', 'warning', '-y', '-i', str(prefix), '-t', '240', '-af', 'pan=mono|c0=c0', '-ar', '16000', '-c:a', 'pcm_s16le', str(ali)], check=True)

sources = [
    ('main/test-00000-of-00001.parquet', 'ascend-test.parquet', 'a4c81d2b5ed6124f052089a695972808c16e0ce0c365ec9773c5d1a8fcf043a7', 17),
    ('main/train-00001-of-00003.parquet', 'ascend-train-1.parquet', '569f84f771c3637ca8535bd35e10e62feed2c240833534711909a9c04f51e589', 18),
]
reference = []
output = np.zeros(240 * 16000, dtype=np.float64)
for remote, filename, digest, speaker in sources:
    target = ROOT / filename
    download(f'https://huggingface.co/datasets/CAiRE/ASCEND/resolve/{REVISION}/{remote}', target, digest)
    rows = pq.read_table(target, filters=[('original_speaker_id', '=', speaker), ('session_id', '=', 2)]).to_pylist()
    for row in rows:
        basename = os.path.basename(row['path'])
        start = float(basename.rsplit('_', 2)[1])
        if start < 0 or start + row['duration'] > 240:
            continue
        samples, rate = sf.read(io.BytesIO(row['audio']['bytes']), dtype='float64')
        assert rate == 16000 and samples.ndim == 1
        offset = round(start * rate)
        length = min(len(samples), len(output) - offset)
        output[offset:offset + length] += samples[:length] * 0.5
        reference.append({'id': row['id'], 'filename': basename, 'speaker': speaker, 'start': start, 'end': start + len(samples) / rate, 'text': row['transcription'], 'language': row['language']})
reference.sort(key=lambda row: row['start'])
assert len(reference) == 90 and {row['speaker'] for row in reference} == {17, 18}
mixed = ROOT / 'ascend-17-18-sports-240s.wav'
sf.write(mixed, output, 16000, subtype='PCM_16')
(ROOT / 'ascend-mixed-reference.json').write_text(json.dumps(reference, ensure_ascii=False, indent=2))

# ffmpeg container metadata may differ by version. Record the exact local bytes
# in the checked-in manifest; resumed runs also verify their original fingerprint.
manifest_path = Path('docs/fixtures/language-cases.json')
manifest = json.loads(manifest_path.read_text())
for case in manifest:
    target = ROOT / case['file']
    case['sha256'] = hashlib.file_digest(target.open('rb'), 'sha256').hexdigest()
manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
print('Prepared two public recordings and 90 reference utterances. Updated exact audio hashes in docs/fixtures/language-cases.json. No model calls.')
