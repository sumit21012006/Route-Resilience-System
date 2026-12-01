from pathlib import Path


def test_pune_study_area_selects_pune_dem(monkeypatch):
    from app import provenance

    monkeypatch.setenv("STUDY_AREA", "pune")
    assert provenance.selected_dem_relative_path() == "rasters/dem_pune.tif"


def test_other_study_areas_select_default_dem(monkeypatch):
    from app import provenance

    for study_area in ("bengaluru", "custom"):
        monkeypatch.setenv("STUDY_AREA", study_area)
        assert provenance.selected_dem_relative_path() == "rasters/dem.tif"


def test_bundled_pune_dem_covers_named_pune_aoi():
    import rasterio

    from app.provenance import data_path

    path = Path(data_path("rasters", "dem_pune.tif"))
    assert path.is_file()
    with rasterio.open(path) as src:
        assert src.crs is not None
        assert src.bounds.left <= 73.815 < 73.885 <= src.bounds.right
        assert src.bounds.bottom <= 18.485 < 18.545 <= src.bounds.top
