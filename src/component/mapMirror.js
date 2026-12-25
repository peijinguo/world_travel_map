import mirror from "../data/mapMirror.json";

// The light copy of an official map drawing if we keep one (scripts/sync-map-images.py).
export const mapImage = (url) => (mirror[url] ? `${import.meta.env.BASE_URL}${mirror[url]}` : url);
