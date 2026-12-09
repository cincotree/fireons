import type { Metadata } from "next";
import { ProfessionalDirectory } from "@/components/ProfessionalDirectory";
import { RequireAuth } from "@/components/RequireAuth";

export const metadata: Metadata = {
  title: "Find a registered financial professional",
  description:
    "Search registered financial professionals by name, registration number or city, and see their contact details.",
};

export default function ProfessionalsPage() {
  return (
    <RequireAuth>
      <ProfessionalDirectory />
    </RequireAuth>
  );
}
