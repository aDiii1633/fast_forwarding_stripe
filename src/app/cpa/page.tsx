import type { Metadata } from "next";
import CpaClient from "./cpa-client";

export const metadata: Metadata = { title: "Copy Paste Anything · US plans (demo clone)" };

export default function CpaPage() {
  return <CpaClient />;
}
