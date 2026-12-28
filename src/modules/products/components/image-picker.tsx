"use client";

import { ImagePlus, X } from "lucide-react";
import Image from "next/image";
import { useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/shared/ui/button";
import { FieldError } from "@/shared/ui/field";
import { IMAGE_EXTENSIONS, imageProblem, MAX_IMAGES } from "../images";
import type { ImageItem } from "../types";
import { ProductImage } from "./product-image";

type ImagePickerProps = {
  /** Names the file input, for example "Imágenes del producto". */
  label: string;
  /** What the pictures show. */
  alt: string;
  images: ImageItem[];
  onChange: (images: ImageItem[]) => void;
  error?: string;
  size?: number;
};

export function ImagePicker({ label, alt, images, onChange, error, size = 96 }: ImagePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    // Lets the same file be chosen again after removing it.
    event.target.value = "";
    const room = MAX_IMAGES - images.length;
    const valid = files.filter((file) => !imageProblem(file));
    setProblem(
      files.map(imageProblem).find(Boolean) ?? (valid.length > room ? `Máximo ${MAX_IMAGES} imágenes.` : null),
    );
    const added = valid.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) }));
    if (added.length) onChange([...images, ...added]);
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-3">
        {images.map((image, index) => (
          <div key={"path" in image ? image.path : image.url} className="relative">
            {"path" in image ? (
              <ProductImage path={image.path} alt={`${alt}, imagen ${index + 1}`} size={size} />
            ) : (
              <Image
                src={image.url}
                alt={`${alt}, imagen ${index + 1}`}
                width={size}
                height={size}
                unoptimized
                className="rounded-md border object-cover"
                style={{ width: size, height: size }}
              />
            )}
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              className="absolute -top-2 -right-2 rounded-full bg-background"
              aria-label={`Quitar imagen ${index + 1}`}
              onClick={() => onChange(images.filter((_, other) => other !== index))}
            >
              <X />
            </Button>
          </div>
        ))}
        {images.length === 0 && <ProductImage path={null} alt={alt} size={size} />}
        {images.length < MAX_IMAGES && (
          <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
            <ImagePlus /> Agregar imagen
          </Button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={Object.keys(IMAGE_EXTENSIONS).join(",")}
        aria-label={label}
        className="sr-only"
        tabIndex={-1}
        onChange={handleFiles}
      />
      {(problem ?? error) && <FieldError>{problem ?? error}</FieldError>}
    </div>
  );
}
