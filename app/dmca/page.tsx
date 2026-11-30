import type { Metadata } from "next";
import { DmcaView } from "@/components/legal/dmca-view";

export const metadata: Metadata = {
  title: "Авторски права (DMCA)",
  description: "Как притежателите на авторски права могат да поискат премахване на заглавие от AuroraFlix.",
  alternates: { canonical: "/dmca" },
};

export default function DmcaPage() {
  return <DmcaView />;
}
