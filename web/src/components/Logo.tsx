/** The Pitcom mark: a P drawn as a circuit loop, with a car on it. Source artwork is in assets/. */
export default function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg viewBox="6 6 54 52" width={size} height={size} aria-hidden>
      <g transform="translate(0.6 0) skewX(-7)">
        <path d="M15.5 53V15a4.5 4.5 0 0 1 4.5-4.5h17a17.5 17.5 0 0 1 0 35v-9a8.5 8.5 0 0 0 0-17H24.5V53z" fill="#fff" />
      </g>
      <circle cx="26.77" cy="41" r="4.3" fill="#ff2a1c" />
    </svg>
  );
}
