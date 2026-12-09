interface ImageSkeletonProps {
  /** The image's own class, so the placeholder occupies the exact same box. */
  className?: string;
}

/**
 * The loading twin of an image: a shimmer block that fills the same space the
 * image will once its (async) bytes arrive. Used by the signed-URL image
 * components (`ProductImage`, `CustomArticleImage`) so a still-loading image
 * reads as "space reserved" instead of a blank gap.
 *
 * It renders the caller's `className` alongside `.imageSkeleton`, so it inherits
 * the image's geometry (aspect-ratio, width/height, border-radius) and matches
 * it exactly — no separate sizing to keep in step. Purely decorative
 * (`aria-hidden`); the surrounding status region / alt text owns the meaning.
 */
export default function ImageSkeleton({ className }: ImageSkeletonProps) {
  const classes = ['imageSkeleton', className].filter(Boolean).join(' ');
  // A <span>, not a <div>: images render inside media wrappers and (in the
  // suggested-products carousel) inside a real <button>, which only allows
  // phrasing content. `display: block` in the CSS does the sizing.
  return <span className={classes} aria-hidden="true" />;
}
