# /// script
# requires-python = ">=3.11"
# dependencies = ["shapely==2.2.0"]
# ///
"""Create a larger Boston snapshot without replacing the v006 assets or cache."""

import shapely as geo
import v006_map as survey


def build():
    survey.BOUNDS.update(top=-7200, right=3200, bottom=1800)
    b = survey.BOUNDS
    survey.EXTENT = geo.box(b["left"], b["top"], b["right"], b["bottom"])
    survey.CACHE = survey.ROOT / ".cache/v007/gis"
    survey.DEST = survey.ROOT / ".cache/v007/boston.json"
    survey.generate()


if __name__ == "__main__":
    build()
