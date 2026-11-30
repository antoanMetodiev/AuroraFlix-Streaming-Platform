"use client";

import { useState } from "react";
import Image from "next/image";

/**
 * The blurred page background's image, faded in once it has actually
 * loaded instead of popping in half-decoded. Only the opacity animates — no
 * zoom: scaling a full-screen blurred image re-blurs it every frame, which
 * made the first scroll after opening a page stutter.
 */
export function BackdropImage({ src }: { src: string }) {
  const [isLoaded, setIsLoaded] = useState(false);

  return (
    <Image
      src={src}
      alt=""
      fill
      unoptimized
      sizes="100vw"
      onLoad={() => setIsLoaded(true)}
      // scale-110 (the resting state) pushes the blur's soft, see-through edges off-screen.
      className={`scale-110 object-cover blur-md transition-opacity duration-700 ease-out ${isLoaded ? "opacity-100" : "opacity-0"}`}
    />
  );
}
