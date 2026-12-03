"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";

interface SmoothBrandTitleProps {
  className?: string;
}

export default function SmoothBrandTitle({ className = "" }: SmoothBrandTitleProps) {
  const containerRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const chars = containerRef.current.querySelectorAll(".char-item");

    gsap.set(chars, {
      opacity: 0,
      y: 45,
      filter: "blur(8px)",
      scale: 0.95,
    });

    gsap.to(chars, {
      opacity: 1,
      y: 0,
      filter: "blur(0px)",
      scale: 1,
      duration: 1.4,
      stagger: 0.04,
      ease: "power3.out",
      delay: 0.2,
    });
  }, []);

  const line1 = "MONOKROM".split("");
  const line2 = "HAIR STUDIO".split("");

  return (
    <h1
      ref={containerRef}
      className={`${className} select-none overflow-hidden flex flex-col gap-1.5 sm:gap-2.5 tracking-[0.05em] sm:tracking-[0.03em]`}
    >
      {/* Line 1: MONOKROM */}
      <span className="block leading-[0.9] overflow-hidden py-0.5">
        {line1.map((char, index) => (
          <span
            key={`l1-${index}`}
            className="char-item inline-block will-change-transform mx-[0.04em] sm:mx-[0.025em]"
          >
            {char}
          </span>
        ))}
      </span>

      {/* Line 2: HAIR STUDIO */}
      <span className="block leading-[0.9] overflow-hidden py-0.5">
        {line2.map((char, index) => (
          <span
            key={`l2-${index}`}
            className={`char-item inline-block will-change-transform ${
              char === " " ? "w-[0.45em]" : "mx-[0.04em] sm:mx-[0.025em]"
            }`}
          >
            {char === " " ? "\u00A0" : char}
          </span>
        ))}
      </span>
    </h1>
  );
}
