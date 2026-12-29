// Detailed map for placing the plot precisely: satellite or street tiles, with
// the simulation's real 48 × 48 m plot drawn at the map centre.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const PLOT_M = 48;

export class MapPicker {
  constructor(el, { onMove } = {}) {
    this.onMove = onMove;
    this.map = L.map(el, { zoomControl: false, attributionControl: true, worldCopyJump: true, minZoom: 3, maxZoom: 19 }).setView([20, 0], 4);
    L.control.zoom({ position: 'bottomright' }).addTo(this.map);
    const esriAttr = 'Imagery © Esri, Maxar, Earthstar Geographics';
    this.layers = {
      satellite: L.layerGroup([
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, maxNativeZoom: 17, attribution: esriAttr }),
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, opacity: 0.9 })
      ]),
      street: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' })
    };
    this.mode = 'satellite';
    this.layers.satellite.addTo(this.map);
    const style = { color: '#c4ec6c', weight: 2.5, fillColor: '#c4ec6c', fillOpacity: 0.22, dashArray: '6 5', interactive: false };
    this.halo = L.rectangle(this.bounds(this.map.getCenter()), { color: '#06110a', weight: 5, opacity: 0.6, fill: false, interactive: false }).addTo(this.map);
    this.plot = L.rectangle(this.bounds(this.map.getCenter()), style).addTo(this.map);
    this.map.on('move', () => { const b = this.bounds(this.map.getCenter()); this.plot.setBounds(b); this.halo.setBounds(b); });
    this.map.on('moveend', () => this.onMove?.(this.center()));
  }
  bounds(c) {
    const dLat = PLOT_M / 2 / 111320, dLon = PLOT_M / 2 / (111320 * Math.cos(c.lat * Math.PI / 180));
    return [[c.lat - dLat, c.lng - dLon], [c.lat + dLat, c.lng + dLon]];
  }
  center() {
    const c = this.map.getCenter().wrap();
    return { lat: c.lat, lon: c.lng };
  }
  setMode(m) {
    if (m === this.mode) return;
    this.map.removeLayer(this.layers[this.mode]);
    this.layers[m].addTo(this.map);
    this.mode = m;
  }
  flyTo(lat, lon, zoom = 15) {
    this.map.invalidateSize();
    this.map.flyTo([lat, lon], zoom, { duration: 1.6 });
  }
  invalidate() { this.map.invalidateSize(); }
}
