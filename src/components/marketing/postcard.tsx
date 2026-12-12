"use client";

import { useState } from "react";
import Image from "next/image";
import { RotateCw, Send } from "lucide-react";
import { Postmark } from "@/components/brand/postmark";
import { SampleBrief } from "./sample-brief";

export function Postcard() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mailpiece">
      <div className="mailer" data-open={open}>
        <div className="mail-face" inert={open}>
          <Image
            src="/flight.webp"
            alt="A folded letter flying over olive terraces in the Palestinian hills"
            width={1536}
            height={1024}
            priority
            unoptimized
          />
          <div className="mail-caption">
            <span>Palestine, by air</span>
            <span lang="ar" dir="rtl">
              فلسطين
            </span>
          </div>
          <Postmark />
        </div>
        <div className="mail-back" inert={!open}>
          <SampleBrief />
        </div>
      </div>
      <button
        className="turn"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        {open ? <RotateCw size={17} /> : <Send size={17} />}
        {open ? "Turn postcard over" : "Open a sample shortlist"}
      </button>
    </div>
  );
}
