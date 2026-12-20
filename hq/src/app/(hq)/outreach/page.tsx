import type { Metadata } from "next";
import { OutreachView } from "@/app/_views/OutreachView";

export const metadata: Metadata = { title: "Outreach" };

export default function Page() {
  return <OutreachView />;
}
