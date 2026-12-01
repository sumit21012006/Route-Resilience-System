"""Build the Kaggle notebook and a small portable source/checkpoint bundle."""
import ast
import hashlib
import json
from pathlib import Path
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[2]


def build():
    cells = []
    def md(text):
        cells.append({"cell_type": "markdown", "metadata": {}, "source": text.splitlines(True)})
    def code(text):
        ast.parse(text)
        cells.append({"cell_type": "code", "execution_count": None, "metadata": {}, "outputs": [], "source": text.splitlines(True)})

    md("""# Route Resilience: native SegFormer fine-tuning on Kaggle

Upload three files to a **private Kaggle Dataset** and attach it with Add Input:
`route_resilience_kaggle_source.zip`, `native_seed42_best.pth`, and the existing
`spacenet_native.zip` (about 2.7 GB; SpaceNet attribution/licence still applies).
Select a GPU and enable Internet for Python dependencies and MIT-B2 pretraining.
This notebook uses one GPU even when two T4s are allocated.

The local run completed 26 epochs; best validation was epoch 11 (0.485281).
This experiment starts from those **best weights**, with a fresh optimizer and
a lower learning rate. It is not an exact epoch-27 continuation. Keep loss,
split, augmentation and batch size fixed. Compare validation only. Test is
disabled until a final candidate is selected. Runtime/library differences are
an additional confound and are recorded in environment.txt.

Outputs go to `/kaggle/working/results`, data/code extraction to `/kaggle/temp`.
Save a notebook version with outputs; ephemeral interactive files can disappear.
Run the GPU smoke-test cell before starting the full experiment.
""")
    code('''from pathlib import Path
import sys, os, json, zipfile, shutil, subprocess, hashlib
INPUT = Path('/kaggle/input')
WORK = Path('/kaggle/temp/route-resilience')
BACKEND = WORK / 'backend'
OUTPUT = Path('/kaggle/working/results')
SEED, EPOCHS, BATCH_SIZE, WORKERS, LR = 42, 10, 8, 2, 2e-5
def find_one(name):
    matches = list(INPUT.rglob(name))
    assert len(matches) == 1, f'Attach exactly one {name}; found {matches}'
    return matches[0]
def stream(command):
    print('Running:', ' '.join(map(str, command)), flush=True)
    process = subprocess.Popen(list(map(str, command)), cwd=BACKEND, env=env,
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    for line in process.stdout:
        print(line, end='', flush=True)
    if process.wait():
        raise RuntimeError(f'Command failed: {process.returncode}')
def extract(archive, target):
    target.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(archive) as z:
        for entry in z.infolist():
            relative = Path(entry.filename.replace(chr(92), '/'))
            assert not relative.is_absolute() and '..' not in relative.parts
            destination = target / relative
            if entry.is_dir():
                destination.mkdir(parents=True, exist_ok=True)
            else:
                destination.parent.mkdir(parents=True, exist_ok=True)
                with z.open(entry) as source, destination.open('wb') as output:
                    shutil.copyfileobj(source, output)
extract(find_one('route_resilience_kaggle_source.zip'), WORK)
NATIVE = BACKEND / 'data/spacenet_roads/native'
if not (NATIVE / 'manifest.json').exists():
    extract(find_one('spacenet_native.zip'), NATIVE)
INITIAL = find_one('native_seed42_best.pth')
env = os.environ.copy()
env['PYTHONPATH'] = str(BACKEND)
env.pop('HF_HUB_OFFLINE', None)
env.pop('TRANSFORMERS_OFFLINE', None)
OUTPUT.mkdir(parents=True, exist_ok=True)
print('Source and native data extracted to fast local storage.')
''')
    code('''# Preserve Kaggle CUDA PyTorch; install only the ML dependencies we use.
stream([sys.executable, '-m', 'pip', 'install', '--only-binary=:all:',
        'numpy<2.5', 'pillow<13', 'scipy', 'scikit-image', 'opencv-python-headless',
        'albumentations>=2,<3', 'transformers>=4.41,<5', 'timm', 'six',
        'segmentation-models-pytorch'])
import torch
assert torch.cuda.is_available(), 'Enable a GPU accelerator before running.'
print(torch.__version__, torch.cuda.get_device_name(0), flush=True)
sys.path.insert(0, str(BACKEND))
(OUTPUT / 'environment.txt').write_text(subprocess.check_output([sys.executable, '-m', 'pip', 'freeze'], text=True))
manifest = json.loads((NATIVE / 'manifest.json').read_text())
groups = {split: {r['parent_scene'] for r in rows} for split, rows in manifest['samples'].items()}
assert not (groups['train'] & groups['val'] or groups['train'] & groups['test'] or groups['val'] & groups['test'])
for split, records in manifest['samples'].items():
    for record in records:
        assert (NATIVE / record['image']).is_file() and (NATIVE / record['mask']).is_file()
    print(split, len(records), 'crops', len(groups[split]), 'scenes', flush=True)
spec = json.loads((WORK / 'kaggle_bundle.json').read_text())
assert hashlib.sha256(INITIAL.read_bytes()).hexdigest() == spec['initial_sha256'], 'Wrong initial checkpoint'
assert hashlib.sha256((NATIVE / 'manifest.json').read_bytes()).hexdigest() == spec['manifest_sha256'], 'Wrong split'
''')
    code('''# Both smoke and full training use the same manifest and initialization.
common = [sys.executable, '-u', '-m', 'app.ml.train', '--split-mode', 'stratified',
          '--split-manifest', str(NATIVE / 'manifest.json'), '--variant', 'segformer',
          '--encoder', 'mit-b2', '--tile-size', '256', '--pos-weight', '2', '--strong-aug',
          '--init-checkpoint', str(INITIAL), '--seed', str(SEED), '--lr', str(LR),
          '--weight-decay', '0.0001', '--batch-size', str(BATCH_SIZE),
          '--num-workers', str(WORKERS), '--skip-test']
stream(common + ['--epochs', '1', '--max-train-batches', '1', '--max-eval-batches', '2',
                 '--diagnostic-images', '0', '--checkpoint', str(OUTPUT / 'smoke/best.pth')])
print('GPU training and validation smoke passed. Smoke weights will not initialize the real run.')
''')
    code('''# Baseline on THIS environment and native validation split, before fine-tuning.
from app.ml.train import build_parser, prepare_datasets, _loader, evaluate
from app.ml.model import build_model
state = torch.load(INITIAL, map_location='cpu', weights_only=True)
a = build_parser().parse_args(['--split-mode', 'stratified', '--split-manifest', str(NATIVE / 'manifest.json')])
a.device = 'cuda'
a.num_workers = WORKERS
datasets, _ = prepare_datasets(a)
model = build_model('segformer', 'mit-b2').cuda()
model.load_state_dict(state['model_state_dict'])
baseline, _, _, _ = evaluate(model, _loader(datasets['val'], a), a)
(OUTPUT / 'baseline_validation.json').write_text(json.dumps(baseline, indent=2))
print('Baseline validation:', baseline['road_present_mean_iou'], 'threshold', baseline['threshold'], flush=True)
del model, datasets
torch.cuda.empty_cache()
''')
    code('''# Short learning-rate trial. No test evaluation and no deployed checkpoint overwrite.
candidate = OUTPUT / f'native_lr{LR:g}_seed{SEED}'
assert not (candidate / 'best.pth').exists(), 'Existing result: change output name for another experiment.'
candidate.mkdir(parents=True, exist_ok=True)
spec.update(seed=SEED, epochs=EPOCHS, batch_size=BATCH_SIZE, learning_rate=LR,
            initialization='epoch-11 native best weights; fresh optimizer and cosine schedule',
            test_evaluated=False)
(candidate / 'experiment.json').write_text(json.dumps(spec, indent=2))
# Stream every log line live and retain a copy with the saved notebook output.
with (candidate / 'training.log').open('w') as log:
    command = common + ['--epochs', str(EPOCHS), '--early-stopping-patience', '5',
                        '--checkpoint', str(candidate / 'best.pth'),
                        '--metrics-output', str(candidate / 'metrics.json'),
                        '--diagnostics-dir', str(candidate / 'diagnostics')]
    process = subprocess.Popen(command, cwd=BACKEND, env=env, stdout=subprocess.PIPE,
                               stderr=subprocess.STDOUT, text=True, bufsize=1)
    for line in process.stdout:
        print(line, end='', flush=True)
        log.write(line); log.flush()
    assert process.wait() == 0, 'Training failed; inspect training.log'
result = json.loads((candidate / 'metrics.json').read_text())
from scripts.run_native_baseline import append_summary
summary = OUTPUT / 'summary.csv'
original_summary = BACKEND / 'data/experiments/road_ablation/summary.csv'
if not summary.exists() and original_summary.exists():
    shutil.copy2(original_summary, summary)
row = dict(name=candidate.name, split_mode='stratified', variant='segformer', encoder='mit-b2',
           pos_weight=2.0, strong_aug=True, tta=False, seed=SEED, learning_rate=LR,
           best_epoch=result['best_epoch'], dataset_mix='SpaceNet3 native',
           input_scale='native 1x 256px', loss='0.5 weighted BCE + 0.5 soft Dice',
           initialization='native epoch11 weights', test_evaluated=False)
for key, value in result['validation'].items():
    if not isinstance(value, (list, dict)):
        row['val_' + key] = value
append_summary(summary, row)
print('Baseline val IoU:', baseline['road_present_mean_iou'])
print('Candidate val IoU:', result['validation']['road_present_mean_iou'])
print('Compare precision, recall, empty FPR and diagnostics before selecting. Test remains untouched.')
''')
    target = ROOT / 'notebooks/route_resilience_kaggle.ipynb'
    target.write_text(json.dumps({"cells": cells, "metadata": {"kernelspec": {"display_name": "Python 3", "name": "python3"}},
                                  "nbformat": 4, "nbformat_minor": 5}, indent=2), encoding='utf-8')
    transfer = ROOT / 'backend/data/kaggle_transfer'
    transfer.mkdir(parents=True, exist_ok=True)
    checkpoint = ROOT / 'backend/data/experiments/native_baseline_seed42/best.pth'
    manifest = ROOT / 'backend/data/spacenet_roads/native/manifest.json'
    spec = {"initial_sha256": hashlib.sha256(checkpoint.read_bytes()).hexdigest(),
            "manifest_sha256": hashlib.sha256(manifest.read_bytes()).hexdigest(),
            "best_local_epoch": 11, "local_validation_iou": .4852810098118375}
    source_zip = transfer / 'route_resilience_kaggle_source.zip'
    with zipfile.ZipFile(source_zip, 'w', zipfile.ZIP_DEFLATED) as archive:
        for folder in ('backend/app', 'backend/scripts'):
            for path in sorted((ROOT / folder).rglob('*.py')):
                archive.write(path, path.relative_to(ROOT).as_posix())
        summary = ROOT / 'backend/data/experiments/road_ablation/summary.csv'
        if summary.exists():
            archive.write(summary, summary.relative_to(ROOT).as_posix())
        archive.writestr('kaggle_bundle.json', json.dumps(spec, indent=2))
    shutil.copy2(checkpoint, transfer / 'native_seed42_best.pth')
    print('Notebook:', target)
    print('Upload:', source_zip)
    print('Upload:', transfer / 'native_seed42_best.pth')
    print('Also upload existing:', ROOT / 'backend/data/colab_transfer/spacenet_native.zip')


if __name__ == '__main__':
    build()
