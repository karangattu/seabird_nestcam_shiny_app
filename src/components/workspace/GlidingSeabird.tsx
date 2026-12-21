/** Decorative albatross that crosses the viewer once when a batch is finished. */
export function GlidingSeabird() {
  return (
    <span className="gliding-seabird" aria-hidden="true">
      <svg viewBox="0 0 120 48" width="120" height="48">
        <path
          className="seabird-wing"
          d="M56 25C44 12 27 7 3 11c20 1 33 8 44 19z"
        />
        <path
          className="seabird-wing"
          d="M62 25C72 10 90 3 117 5 97 9 83 17 72 30z"
        />
        <path className="seabird-body" d="M36 31c10-7 27-9 40-5 5-3 11-2 13 2l9 3-10 1c-6 6-28 8-41 2l-14 2z" />
        <path className="seabird-bill" d="M89 28l11 3.500-11 .5z" />
        <circle className="seabird-eye" cx="85" cy="28" r="1.200" />
      </svg>
    </span>
  );
}
