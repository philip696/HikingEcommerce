"use client";

import { useState } from "react";

import { ProductImage } from "./product-image";

type Props = { images: string[]; name: string; id: string; category: string };

export function Gallery({ images, name, id, category }: Props) {
  const [active, setActive] = useState(0);
  return (
    <div className="flex flex-col gap-3">
      <ProductImage
        src={images[active]}
        alt={images.length ? `${name}, image ${active + 1} of ${images.length}` : name}
        id={id}
        category={category}
        className="aspect-square w-full"
      />
      {images.length > 1 && (
        <ul className="grid grid-cols-5 gap-2" aria-label="Product images">
          {images.map((src, index) => (
            <li key={src}>
              <button
                type="button"
                onClick={() => setActive(index)}
                aria-label={`Show image ${index + 1}`}
                aria-pressed={index === active}
                className={`block w-full rounded-tile border-2 ${index === active ? "border-pine" : "border-transparent hover:border-hairline"}`}
              >
                <ProductImage src={src} alt="" id={id} className="aspect-square w-full" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
