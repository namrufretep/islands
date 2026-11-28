# Eight completed registry islands · 000309–000316

Eight existing geographic entries now have 16 independent North-Up/South-Up artwork editions, each 2048×2048 pixels at 300 dpi. Prepared total: 316 islands / 632 editions. Existing IDs and images are preserved; no NFT is minted by this registration.

Soft Stone surface follows the original Bouvet-inspired model, with seven-colour continuous palettes, independent spatial colour fields and eight light directions. No lettering or political boundaries appear in the images.

Five large sea/coastal islands use GSHHG 2.3.7 full-resolution physical coastlines and mapped L2 waters. The three small river/lake islands use captured OpenStreetMap water boundaries and island polygons. Terrain uses public Mapzen elevation tiles; full land raster coverage is recorded in each original metadata file. Gazetteer settlement evidence comes from GeoNames cities500 and can represent a municipality rather than a comparable urban population.

## Area evidence and uncertainty

Areas, shoreline positions and relief are approximate. Peter I Island displays the 156 km² reported by Norway’s postal service. Herreninsel displays approximately 2.4 km² from the Bavarian Palace Administration. The captured OSM Herreninsel physical-island outline estimates 3.235 km² and differs from the published area; that unmodified polygon estimate and the discrepancy are retained explicitly in source and artwork metadata. Administrative boundary segments were excluded rather than used to force an area match. The outline remains a source approximation, not a surveyed boundary.

Mapped inland waters are not exhaustive. The city location for Longyearbyen lies near the coarse fjord shoreline; its named island settlement identity is retained independently of point-in-polygon classification.

## Reproduction

Run scripts/prepare_gap_collection.py with the documented GSHHG directory, cities500 ZIP and captured OSM inputs. Render with rendering/render_african_collection.py, --source this directory, --edition-dir chromatic-gaps-20261128 --style bouvet-original --variable-lighting. The renderer permits coarser terrain tile levels for very large islands while preserving the full-resolution geographic silhouette.

Attribution: GSHHG / Wessel and Smith, LGPL-3.0-or-later; © OpenStreetMap contributors, ODbL; GeoNames, CC BY 4.0; Mapzen elevation tiles.
