/**
 * The VoidStar mark, taken from the platform's own favicon
 * (voidstar-platform/frontend/admin/public/favicon.svg) — the same silhouette,
 * flattened to a single fill so it stays legible at 16px in a toolbar. The full
 * gradient version ships as client/public/favicon.svg for the browser tab.
 */
export function Mark({ size = 20 }) {
  return (
    <svg
      width={size}
      height={size * (46 / 48)}
      viewBox="0 0 48 46"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="currentColor"
        d="M25.946 44.938c-.664.845-2.021.375-2.021-.698V33.937a2.26 2.26 0 0 0-2.262-2.262H10.287c-.92 0-1.456-1.04-.92-1.788l7.48-10.471c1.07-1.497 0-3.578-1.842-3.578H1.237c-.92 0-1.456-1.04-.92-1.788L10.013.474c.214-.297.556-.474.92-.474h28.894c.92 0 1.456 1.04.92 1.788l-7.48 10.471c-1.07 1.498 0 3.579 1.842 3.579h11.377c.943 0 1.473 1.088.89 1.83L25.947 44.94z"
      />
    </svg>
  );
}

/**
 * Mark plus wordmark. The company name stays fixed; the product name sits
 * beside it, so it reads as one VoidStar tool among others rather than as a
 * standalone app.
 */
export function Brand({ product = 'Room Rotation' }) {
  return (
    <span className="brand">
      <span className="brand-mark"><Mark size={19} /></span>
      <span className="brand-name">
        Void<span className="brand-name-star">Star</span>
      </span>
      {product && <span className="brand-product">{product}</span>}
    </span>
  );
}
