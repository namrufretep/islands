"""Capture the eight remaining registry islands from physical shorelines.

Large islands use GSHHG full-resolution land, while the three small freshwater
islands use captured OSM water boundaries. No administrative borders are used.
"""
import argparse, csv, gzip, hashlib, io, json, zipfile
from pathlib import Path
import xml.etree.ElementTree as ET
import geopandas as gpd
from pyproj import Geod
from shapely.geometry import Point, Polygon, LineString, mapping
from shapely.ops import polygonize, unary_union

p = argparse.ArgumentParser()
p.add_argument('--gshhg-dir', type=Path, required=True)
p.add_argument('--cities', type=Path, required=True)
p.add_argument('--osm-dir', type=Path, required=True)
p.add_argument('--source', type=Path, default=Path('data/collections/gaps-000309-000316'))
a = p.parse_args()
configs = json.loads((a.source / 'collection-config.json').read_text())
world_by_id = {r['sourceId']: r for r in json.loads(Path('public/data/world-islands.json').read_text())}
geod = Geod(ellps='WGS84')
area = lambda g: abs(geod.geometry_area_perimeter(g)[0]) / 1e6
captured = a.source / 'captured-osm'
captured.mkdir(exist_ok=True)
cities = []
with zipfile.ZipFile(a.cities) as archive:
    with archive.open('cities500.txt') as data:
        for row in csv.reader(io.TextIOWrapper(data, encoding='utf8'), delimiter='\t'):
            cities.append(dict(name=row[1], country=row[8], lon=float(row[5]), lat=float(row[4]),
                               population=int(row[14] or 0), source='https://www.geonames.org/' + row[0]))

def osm_island(c):
    slug = {'ile-de-la-cite': 'cite'}.get(c['slug'], c['slug'])
    raw = (a.osm_dir / (slug + '.osm')).read_bytes()
    root = ET.fromstring(raw)
    nodes = {n.attrib['id']: (float(n.attrib['lon']), float(n.attrib['lat'])) for n in root.findall('node')}
    water_members = set()
    for relation in root.findall('relation'):
        tags = {t.attrib['k']: t.attrib['v'] for t in relation.findall('tag')}
        if tags.get('natural') == 'water' or tags.get('waterway') == 'riverbank':
            water_members.update(m.attrib['ref'] for m in relation.findall('member') if m.attrib.get('type') == 'way')
    lines, way_ids = [], []
    for way in root.findall('way'):
        tags = {t.attrib['k']: t.attrib['v'] for t in way.findall('tag')}
        if way.attrib['id'] not in water_members and tags.get('natural') not in ['water', 'coastline'] and tags.get('place') not in ['island', 'islet'] and tags.get('waterway') != 'riverbank':
            continue
        points = [nodes.get(n.attrib['ref']) for n in way.findall('nd')]
        if len(points) > 1 and all(pt is not None for pt in points):
            lines.append(LineString(points)); way_ids.append(way.attrib['id'])
    low, high = c['expected_area_range_km2']
    matches = [Polygon(g.exterior) for g in polygonize(unary_union(lines))
               if g.covers(Point(*c['reference'])) and low < area(Polygon(g.exterior)) < high]
    assert len(matches) == 1, (c['name'], len(matches))
    geometry = matches[0]
    target = captured / (c['id'] + '.osm.gz')
    target.write_bytes(gzip.compress(raw, mtime=0))
    return geometry, dict(coastline_source='https://api.openstreetmap.org/api/0.6/map',
        coastline_feature_type='OpenStreetMap physical water edges and island polygons',
        coastline_capture_sha256=hashlib.sha256(raw).hexdigest(), coastline_capture=str(target),
        coastline_way_ids=way_ids, area_source='OpenStreetMap captured physical shoreline; geodesic polygon area; approximate')

results = []
for c in configs:
    lon, lat = c['reference']
    ref = Point(lon, lat)
    low, high = c['expected_area_range_km2']
    if c['island_type'] in ['Lake Island', 'River Island']:
        chosen, provenance = osm_island(c)
        waters = []
    else:
        land = gpd.read_file(a.gshhg_dir / 'GSHHS_shp/f/GSHHS_f_L1.shp',
                             bbox=(lon-.01, lat-.01, lon+.01, lat+.01))
        matches = [g for g in land.geometry if g.is_valid and g.covers(ref) and low < area(g) < high]
        assert len(matches) == 1, (c['name'], len(matches))
        chosen = matches[0]
        water = gpd.read_file(a.gshhg_dir / 'GSHHS_shp/f/GSHHS_f_L2.shp', bbox=chosen.bounds)
        waters = [g.intersection(chosen) for g in water.geometry if g.is_valid and chosen.covers(g.representative_point())]
        provenance = dict(coastline_source='https://www.soest.hawaii.edu/wessel/gshhg/',
            coastline_feature_type='GSHHG 2.3.7 full-resolution L1',
            gshhg_area_km2=area(chosen), gshhg_overlap_fraction=1.0,
            area_source='GSHHG 2.3.7 physical shoreline; geodesic polygon area; approximate')
    assert chosen.is_valid and chosen.covers(ref) and low < area(chosen) < high
    c['source_alias_evidence'] = []
    for alias in c.get('source_aliases', []):
        record = world_by_id[alias]
        assert chosen.covers(Point(record['longitude'], record['latitude'])), alias
        c['source_alias_evidence'].append(dict(source_id=alias, longitude=record['longitude'], latitude=record['latitude'], inside_physical_shoreline=True))
    settlement_codes = c.get('settlement_country_codes', [c['country_code']])
    settlements = [s for s in cities if s['country'] in settlement_codes and chosen.covers(Point(s['lon'], s['lat']))]
    settlement = max(settlements, key=lambda s: s['population']) if settlements else None
    display_area_source = c.get('area_source')
    c.update(provenance, area_km2=area(chosen), shoreline_polygon_area_km2=area(chosen), coastline_points=len(chosen.exterior.coords),
        reference_checked=True, political_boundaries=False,
        water_count=len(waters), water_sources=['GSHHG 2.3.7 full-resolution L2'] if waters else [],
        water_note='Mapped inland waters are not exhaustive; zero means no mapped water in this source.',
        largest_settlement=settlement['name'] if settlement else None,
        largest_settlement_evidence=settlement,
        settlement_note='Highest-population GeoNames cities500 point inside the physical shoreline; not independently exhaustive.')
    if c.get('reported_area_km2'):
        c['area_km2'] = c['reported_area_km2']
        c['area_source'] = display_area_source
    if c.get('settlement_override_geoname'):
        settlement = next(s for s in cities if s['source'].endswith('/' + c['settlement_override_geoname']))
        c.update(largest_settlement=settlement['name'], largest_settlement_evidence=settlement,
            settlement_note='Named island settlement; Gazetteer representative point lies close to the mapped fjord shore and is not a settlement boundary.')
    c['attribution'] = ('© OpenStreetMap contributors, ODbL' if c['island_type'] in ['Lake Island', 'River Island'] else
                        'GSHHG 2.3.7 / Wessel and Smith, LGPL-3.0-or-later') + '; GeoNames CC BY 4.0; Mapzen elevation tiles'
    c['geography_note'] = 'Physical shoreline captured from ' + c['coastline_feature_type'] + '. Area and scale are approximate; mapped inland waters are not exhaustive; the relief and colour fields are artistic interpretations.'
    prefix = c['id'] + '-' + c['slug']
    for suffix, geometry in [('coastline', chosen), ('water', unary_union(waters))]:
        (a.source / (prefix + '-' + suffix + '.geojson')).write_text(json.dumps(mapping(geometry), separators=(',', ':')) + '\n')
    (a.source / (prefix + '.json')).write_text(json.dumps(c, ensure_ascii=False, indent=2) + '\n')
    results.append(c)
    print(c['id'], c['name'], round(c['area_km2'], 3), 'km²;', c['coastline_points'], 'shoreline points;', c['water_count'], 'mapped waters;', c['largest_settlement'], flush=True)
(a.source / 'geography-validation.json').write_text(json.dumps(results, ensure_ascii=False, indent=2) + '\n')
