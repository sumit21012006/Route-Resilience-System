"""Build the Colab handoff with checked, restart-safe Python cells."""
import ast
import json
from pathlib import Path


def build():
    cells = []
    def code(source):
        ast.parse(source)
        cells.append(dict(cell_type="code", execution_count=None, metadata={}, outputs=[], source=source.splitlines(True)))
    cells.append(dict(cell_type="markdown", metadata={}, source=[
        "# Native SpaceNet SegFormer training\n",
        "Select a GPU runtime, then Run all. Authorize Drive when asked. The fixed split stays seed 42; model training uses seed 7. Setup preserves existing data. Each run gets its own timestamped Drive output. A failed dependency or preflight check stops execution. Colab interruption can lose the current epoch: best weights are saved to Drive after validation; exact optimizer resume is not implemented. Different library versions from Windows mean these runs are environment comparisons as well as seed comparisons.\n"]))
    code('''from google.colab import drive
drive.mount('/content/drive')
from pathlib import Path
import os, sys, subprocess, json, shutil, zipfile, hashlib
from datetime import datetime, timezone
DRIVE = Path('/content/drive/MyDrive/RouteResilience')
REPO = Path('/content/Route-Resilience-System')
BACKEND = REPO / 'backend'
SEED, EPOCHS, BATCH_SIZE, WORKERS = 7, 80, 8, 2
RUN_NAME = f'native_seed{SEED}_colab_' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S')
def run(command, **kwargs):
    subprocess.run(command, check=True, **kwargs)
def stream(command, **kwargs):
    process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                               text=True, bufsize=1, **kwargs)
    assert process.stdout is not None
    for line in process.stdout:
        print(line, end='', flush=True)
    if process.wait():
        raise subprocess.CalledProcessError(process.returncode, command)
assert DRIVE.is_dir(), DRIVE
''')
    code('''# No checkout deletion or Git clone; the snapshot contains the complete training package.
archive = DRIVE / 'repo/route_resilience_colab_source.zip'
assert archive.is_file(), archive
REPO.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(archive) as z:
    for member in z.infolist():
        relative = Path(member.filename.replace('\\\\', '/'))
        assert not relative.is_absolute() and '..' not in relative.parts
        destination = REPO / relative
        if member.is_dir():
            destination.mkdir(parents=True, exist_ok=True)
        else:
            destination.parent.mkdir(parents=True, exist_ok=True)
            with z.open(member) as src, destination.open('wb') as dst:
                shutil.copyfileobj(src, dst)
assert (BACKEND / 'scripts/run_native_baseline.py').is_file()
os.chdir(BACKEND)
''')
    code('''# Keep the provided CUDA torch/torchvision pair. Check pip exit status.
run([sys.executable, '-m', 'pip', 'install', '--only-binary=:all:',
     'pillow>=11,<13', 'numpy>=2,<2.5', 'scipy', 'scikit-image',
     'opencv-python-headless', 'albumentations>=2,<3',
     'transformers', 'segmentation-models-pytorch', 'timm', 'six'])
run([sys.executable, '-c', 'import torch, torchvision; assert torch.cuda.is_available(); print(torch.__version__, torch.cuda.get_device_name(0))'])
''')
    code('''def join_parts(folder, pattern, destination, expected_count):
    parts = sorted(folder.glob(pattern))
    assert len(parts) == expected_count, (folder, len(parts), expected_count)
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists() and destination.stat().st_size == sum(p.stat().st_size for p in parts):
        return
    temporary = destination.with_suffix(destination.suffix + '.partial')
    with temporary.open('wb') as dst:
        for part in parts:
            with part.open('rb') as src:
                shutil.copyfileobj(src, dst)
    temporary.replace(destination)

native = BACKEND / 'data/spacenet_roads/native'
joined = Path('/content/spacenet_native.zip')
if not (native / 'manifest.json').is_file():
    join_parts(DRIVE / 'data/spacenet_roads/native_archive_parts', '*.part*', joined, 29)
    with zipfile.ZipFile(joined) as z:
        for member in z.infolist():
            relative = Path(member.filename.replace('\\\\', '/'))
            assert not relative.is_absolute() and '..' not in relative.parts
            destination = native / relative
            if member.is_dir():
                destination.mkdir(parents=True, exist_ok=True)
            else:
                destination.parent.mkdir(parents=True, exist_ok=True)
                with z.open(member) as src, destination.open('wb') as dst:
                    shutil.copyfileobj(src, dst)
protected = BACKEND / 'data/checkpoints_protected/stratified_segformer_mit_b2.pth'
join_parts(DRIVE / 'checkpoints_protected/checkpoint_parts', '*.part*', protected, 2)
assert hashlib.sha256(protected.read_bytes()).hexdigest() == '567ffbfeec4a36acf113348fb524ef68b872941523436722c4cef3d3679ff71f'
manifest = json.loads((native / 'manifest.json').read_text())
groups = {}
for split, records in manifest['samples'].items():
    groups[split] = {r['parent_scene'] for r in records}
    for record in records:
        for key in ('image', 'mask'):
            assert (native / record[key]).is_file(), record[key]
    print(split, len(records), 'chips;', len(groups[split]), 'parent scenes')
assert not (groups['train'] & groups['val'] or groups['train'] & groups['test'] or groups['val'] & groups['test'])
print('All files and split integrity verified; fixed split seed:', manifest['seed'])
''')
    code('''# Save best checkpoints directly to Drive, including if the runtime later disconnects.
experiments = BACKEND / 'data/experiments'
experiments.mkdir(parents=True, exist_ok=True)
drive_results = DRIVE / 'results'
drive_results.mkdir(exist_ok=True)
output = experiments / RUN_NAME
assert not output.exists(), 'Run already exists; choose a new RUN_NAME.'
env = os.environ.copy()
env['PYTHONPATH'] = str(BACKEND)
env.pop('HF_HUB_OFFLINE', None)
env.pop('TRANSFORMERS_OFFLINE', None)
# Validate imports, paired augmentations, native paths, and GPU forward/backward before training.
smoke = ''' + repr('''import warnings, torch, json, importlib.metadata as m
from app.ml.train import build_parser, prepare_datasets, DiceBCELoss
from app.ml.model import build_model
a = build_parser().parse_args(['--split-mode','stratified','--split-manifest','data/spacenet_roads/native/manifest.json','--seed','7','--strong-aug'])
with warnings.catch_warnings():
 warnings.simplefilter('error', UserWarning)
 datasets, _ = prepare_datasets(a)
x,y = datasets['train'][0]
assert x.shape == (3,256,256) and y.shape == (1,256,256)
assert set(y.unique().tolist()) <= {0.,1.}
model = build_model('segformer','mit-b2').cuda().train()
loss = DiceBCELoss(pos_weight=2).cuda()(model(x[None].cuda()), y[None].cuda())
assert torch.isfinite(loss)
loss.backward()
print('GPU forward/backward preflight passed', float(loss.detach()))
''') + '''
run([sys.executable, '-c', smoke], cwd=BACKEND, env=env)
versions = subprocess.check_output([sys.executable, '-m', 'pip', 'freeze'], text=True)
(drive_results / (RUN_NAME + '_environment.txt')).write_text(versions)
print('Preflight passed. Outputs:', drive_results / RUN_NAME)
''')
    code('''stream([sys.executable, '-u', '-m', 'scripts.run_native_baseline',
     '--seed', str(SEED), '--epochs', str(EPOCHS), '--batch-size', str(BATCH_SIZE),
     '--num-workers', str(WORKERS), '--online-pretrained', '--run-name', RUN_NAME,
     '--output-root', str(drive_results)],
    cwd=BACKEND, env=env)
print((drive_results / RUN_NAME / 'metrics.json').read_text())
''')
    notebook = dict(cells=cells, metadata=dict(accelerator="GPU", kernelspec=dict(display_name="Python 3", name="python3")), nbformat=4, nbformat_minor=0)
    target = Path(__file__).resolve().parents[2] / 'notebooks/route_resilience_native_training_colab.ipynb'
    target.write_text(json.dumps(notebook, indent=2) + '\n', encoding='utf-8')
    print('Built notebook; all Python cells compile:', target)


if __name__ == '__main__':
    build()
