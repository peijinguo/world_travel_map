// The still snow lying on top of the 行前準備 notebook, in a 400 × 30 box
// stretched to its width.
const CAP_PATH =
  "M5 17C4 9 13 6 22 7C40 2 60 4 78 6C100 1 130 2 150 5C175 1 205 2 228 5C255 0 290 2 312 5C340 1 365 3 380 6C391 6 397 11 395 17C390 20 380 19 372 19C366 19 365 27 358 27C351 27 352 19 344 19L300 19C291 19 289 24 282 24C275 24 276 19 268 19L200 19C192 19 191 29 183 29C175 29 176 19 168 19L110 19C102 19 101 25 94 25C87 25 88 19 80 19L30 19C20 19 9 22 5 17Z";

export default function PrepSnowCap() {
  return (
    <svg className="prep-snowcap" viewBox="0 0 400 30" preserveAspectRatio="none" aria-hidden="true">
      <path d={CAP_PATH} />
    </svg>
  );
}
