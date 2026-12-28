import Image from "next/image";
import { PRODUCT_PLACEHOLDER, productImageUrl } from "../images";

type ProductImageProps = {
  path: string | null;
  /** What the picture shows, usually the product or variant name. */
  alt: string;
  /** Side of the square, in pixels. */
  size?: number;
  className?: string;
};

export function ProductImage({ path, alt, size = 48, className = "" }: ProductImageProps) {
  return (
    <Image
      src={path ? productImageUrl(path) : PRODUCT_PLACEHOLDER}
      alt={path ? alt : `${alt} (sin imagen)`}
      width={size}
      height={size}
      // The optimizer does not process SVG.
      unoptimized={!path}
      // The placeholder is one small cached file that is often the largest paint.
      loading={path ? "lazy" : "eager"}
      // Without `max-w-none` a narrow table column squeezes it.
      className={`max-w-none shrink-0 rounded-md border bg-muted object-cover ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
