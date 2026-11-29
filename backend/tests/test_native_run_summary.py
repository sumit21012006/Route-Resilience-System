"""Contract for the shared experiment summary appended by the native baseline run.

`append_summary` must accumulate runs in one CSV instead of rewriting it, add new
columns when a row carries fields the file does not have yet (old rows keep empty
cells rather than invented values), and refuse to reuse an existing run name.
"""
import csv
import io

import pytest

from scripts.run_native_baseline import append_summary

OLD_FIELDS = ["name", "variant", "encoder", "pos_weight", "strong_aug", "tta"]
NEW_FIELDS = ["dataset_mix", "input_scale", "loss", "seed"]


def read_rows(path):
    reader = csv.DictReader(io.StringIO(path.read_text(encoding="utf-8")))
    return list(reader), reader.fieldnames


def write_seed(path):
    path.write_text(
        ",".join(OLD_FIELDS) + "\n"
        "stratified_unet_pw2,unet,resnet34,2.0,False,False\n"
        "stratified_segformer_mitb2,segformer,mit-b2,2.0,True,False\n",
        encoding="utf-8",
    )


def test_append_keeps_old_rows_and_extends_columns_without_filling_them(tmp_path):
    path = tmp_path / "summary.csv"
    write_seed(path)

    append_summary(path, {
        "name": "native_baseline_seed42", "variant": "segformer", "encoder": "mit-b2",
        "pos_weight": 2.0, "strong_aug": True, "tta": False,
        "dataset_mix": "spacenet3", "input_scale": 1.0, "loss": "bce_dice", "seed": 42,
    })

    rows, header = read_rows(path)
    assert header[:len(OLD_FIELDS)] == OLD_FIELDS
    assert set(header) == set(OLD_FIELDS + NEW_FIELDS)

    old = rows[:2]
    assert [r["name"] for r in old] == ["stratified_unet_pw2", "stratified_segformer_mitb2"]
    assert old[0]["pos_weight"] == "2.0" and old[1]["strong_aug"] == "True"
    for row in old:
        assert [row[f] for f in NEW_FIELDS] == [""] * len(NEW_FIELDS)

    new = rows[2]
    assert new["name"] == "native_baseline_seed42"
    assert new["dataset_mix"] == "spacenet3"
    assert new["loss"] == "bce_dice"
    assert new["input_scale"] == "1.0"
    assert new["seed"] == "42"

    # A second distinct run reuses the extended header instead of duplicating it,
    # and duplicate detection is on name alone, not on the whole row.
    append_summary(path, {
        "name": "native_baseline_seed7", "variant": "segformer", "encoder": "mit-b2",
        "pos_weight": 2.0, "strong_aug": True, "tta": False,
        "dataset_mix": "spacenet3", "input_scale": 1.0, "loss": "bce_dice", "seed": 7,
    })

    rows, header = read_rows(path)
    assert header[:len(OLD_FIELDS)] == OLD_FIELDS
    assert len(rows) == 4
    assert [r["name"] for r in rows] == [
        "stratified_unet_pw2", "stratified_segformer_mitb2",
        "native_baseline_seed42", "native_baseline_seed7",
    ]
    assert rows[3]["seed"] == "7"


def test_duplicate_name_is_refused_and_previous_run_is_not_overwritten(tmp_path):
    path = tmp_path / "summary.csv"
    write_seed(path)
    row = {
        "name": "native_baseline_seed42", "variant": "segformer", "encoder": "mit-b2",
        "pos_weight": 2.0, "strong_aug": True, "tta": False,
        "dataset_mix": "spacenet3", "input_scale": 1.0, "loss": "bce_dice", "seed": 42,
    }
    append_summary(path, row)

    # Exception type is not pinned; the guarantee under test is that a repeat
    # name cannot silently replace the earlier row.
    with pytest.raises((ValueError, RuntimeError, FileExistsError)):
        append_summary(path, {**row, "loss": "focal"})

    rows, _ = read_rows(path)
    assert len(rows) == 3
    assert [r["name"] for r in rows] == [
        "stratified_unet_pw2", "stratified_segformer_mitb2", "native_baseline_seed42",
    ]
    assert rows[2]["loss"] == "bce_dice"
