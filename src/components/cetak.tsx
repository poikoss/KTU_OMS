"use client";
import { kelasTombol } from "./ui";
export function TombolCetak({ label = "Cetak" }: { label?: string }) {
  return <button type="button" onClick={() => window.print()} className={kelasTombol("garis")}><i className="ri-printer-line" aria-hidden /> {label}</button>;
}
