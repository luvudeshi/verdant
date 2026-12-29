// Solar position from the NOAA General Solar Position algorithm
// (Spencer 1971 Fourier series for declination and equation of time).
// Returns elevation and azimuth (degrees, azimuth clockwise from north).

const RAD = Math.PI / 180;

export function solarDeclination(dayOfYear, hour = 12) {
  const g = (2 * Math.PI / 365) * (dayOfYear - 1 + (hour - 12) / 24);
  return 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g)
    - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g)
    - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
}

function equationOfTime(dayOfYear, hour = 12) {
  const g = (2 * Math.PI / 365) * (dayOfYear - 1 + (hour - 12) / 24);
  return 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
}

/**
 * @param lat latitude (deg)
 * @param dayOfYear 1..365
 * @param solarHour local apparent solar time in hours (12 = solar noon)
 */
export function sunPosition(lat, dayOfYear, solarHour) {
  const decl = solarDeclination(dayOfYear, solarHour);
  const ha = (solarHour - 12) * 15 * RAD;
  const phi = lat * RAD;
  const cosZ = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha);
  const zen = Math.acos(Math.max(-1, Math.min(1, cosZ)));
  const elevation = 90 - zen / RAD;
  let az;
  const sinZ = Math.sin(zen);
  if (sinZ < 1e-6) az = 180;
  else {
    const cosAz = (Math.sin(decl) - Math.sin(phi) * cosZ) / (Math.cos(phi) * sinZ);
    az = Math.acos(Math.max(-1, Math.min(1, cosAz))) / RAD; // from north
    if (ha > 0) az = 360 - az;
  }
  return { elevation, azimuth: az, declination: decl / RAD };
}

/** Convert clock time (local standard time from UTC offset) to apparent solar time. */
export function clockToSolar(lon, utcOffsetHours, dayOfYear, clockHour) {
  const eot = equationOfTime(dayOfYear, clockHour);
  const offsetMin = eot + 4 * lon - 60 * utcOffsetHours;
  return clockHour + offsetMin / 60;
}

/** Unit vector toward the sun in world space: +x east, +y up, -z north. */
export function sunVector(elevation, azimuth) {
  const e = elevation * RAD, a = azimuth * RAD;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}

/**
 * Light-weighted mean sun direction over the growing season, integrated hour by hour.
 * Used by the simulation to skew the shadow-propagation cone toward the real sun path,
 * so at high latitudes trees cast long shadows poleward and shade their neighbours there.
 */
export function meanGrowingSeasonSun(lat) {
  let sx = 0, sy = 0, sz = 0, w = 0;
  const northern = lat >= 0;
  const days = northern ? [100, 130, 160, 190, 220, 250] : [283, 313, 343, 8, 38, 68];
  for (const d of days) {
    for (let h = 5; h <= 19; h += 0.5) {
      const p = sunPosition(lat, d, h);
      if (p.elevation <= 2) continue;
      const v = sunVector(p.elevation, p.azimuth);
      const weight = Math.sin(p.elevation * RAD); // irradiance on a horizontal surface
      sx += v[0] * weight; sy += v[1] * weight; sz += v[2] * weight; w += weight;
    }
  }
  const n = Math.hypot(sx, sy, sz) || 1;
  return [sx / n, sy / n, sz / n];
}

/** Hours of daylight (sun above horizon) for a given day. */
export function dayLength(lat, dayOfYear) {
  const decl = solarDeclination(dayOfYear);
  const x = -Math.tan(lat * RAD) * Math.tan(decl);
  if (x <= -1) return 24;
  if (x >= 1) return 0;
  return (2 * Math.acos(x) / RAD) / 15;
}
