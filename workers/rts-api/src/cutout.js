// CORS-safe proxy to CDS hips2fits with parameter validation and mirror fallback.

const ALLOWED_SURVEYS = new Set([
  "CDS/P/DSS2/red",
  "CDS/P/DSS2/blue",
  "CDS/P/DSS2/NIR",
  "CDS/P/PanSTARRS/DR1/g",
  "CDS/P/PanSTARRS/DR1/r",
  "CDS/P/PanSTARRS/DR1/i",
  "CDS/P/PanSTARRS/DR1/z",
  "CDS/P/SDSS9/g",
  "CDS/P/SDSS9/r",
  "CDS/P/SDSS9/i",
  "CDS/P/Finkbeiner",
]);

export function parseCutoutParams(searchParams) {
  const ra = Number(searchParams.get("ra"));
  const dec = Number(searchParams.get("dec"));
  const fov = Number(searchParams.get("fov") || 0.25);
  const width = Math.max(64, Math.min(1024, Math.round(Number(searchParams.get("width") || 256))));
  const height = Math.max(64, Math.min(1024, Math.round(Number(searchParams.get("height") || 256))));
  const survey = searchParams.get("survey") || "CDS/P/DSS2/red";

  if (!Number.isFinite(ra) || ra < 0 || ra >= 360) return { error: "Invalid ra" };
  if (!Number.isFinite(dec) || dec < -90 || dec > 90) return { error: "Invalid dec" };
  if (!Number.isFinite(fov) || fov <= 0 || fov > 5) return { error: "Invalid fov" };
  if (!ALLOWED_SURVEYS.has(survey)) return { error: "Survey not in allowlist" };
  return { ra, dec, fov, width, height, survey };
}

export async function proxyCutout(params, fetchImpl = globalThis.fetch) {
  const qs = new URLSearchParams({
    hips: params.survey,
    ra: String(params.ra),
    dec: String(params.dec),
    fov: String(params.fov),
    width: String(params.width),
    height: String(params.height),
    projection: "TAN",
    coordsys: "icrs",
    format: "fits",
  });
  const endpoints = [
    `https://alasky.cds.unistra.fr/hips-image-services/hips2fits?${qs}`,
    `https://alaskybis.cds.unistra.fr/hips-image-services/hips2fits?${qs}`,
  ];
  for (const url of endpoints) {
    try {
      const res = await fetchImpl(url);
      if (res.ok) return res;
    } catch {
      // try mirror
    }
  }
  return null;
}
