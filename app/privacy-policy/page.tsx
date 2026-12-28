import type { Metadata } from "next";
import PrivacyPolicyClient from "./PrivacyPolicyClient";
import { buildPageMetadata } from "@/lib/seo";

const pageMetadata = buildPageMetadata({
  title: "Privacy Policy",
  description: "Learn how SV Tour and Travels collects, uses, shares, and retains enquiry, booking, payment, and WhatsApp information.",
  path: "/privacy-policy",
});

export const metadata: Metadata = {
  ...pageMetadata,
  title: { absolute: "Privacy Policy | SV Tour and Travels" },
};

export default function PrivacyPolicyPage() {
  return <PrivacyPolicyClient />;
}
