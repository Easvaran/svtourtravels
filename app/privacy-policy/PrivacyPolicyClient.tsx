"use client";

import type { ReactNode } from "react";
import { useEffect } from "react";
import { Mail, Phone, ShieldCheck } from "lucide-react";
import { useSettings } from "@/lib/SettingsContext";

const sections = [
  { id: "information", label: "Information we collect" },
  { id: "use", label: "How we use it" },
  { id: "sharing", label: "When information is shared" },
  { id: "payments-whatsapp", label: "Payments and WhatsApp" },
  { id: "analytics", label: "Analytics" },
  { id: "security", label: "Security" },
  { id: "retention-rights", label: "Retention and your choices" },
  { id: "contact", label: "Contact us" },
];

function PolicySection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-b border-slate-200 py-9 last:border-0 md:py-11">
      <h2 className="mb-4 text-2xl font-black text-[#0f172a]">{title}</h2>
      <div className="space-y-4 text-[15px] leading-7 text-slate-600 [&_li]:pl-1 [&_li]:leading-7 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 [&_strong]:font-bold [&_strong]:text-slate-800">
        {children}
      </div>
    </section>
  );
}

export default function PrivacyPolicyClient() {
  const { settings } = useSettings();
  const phone = settings.contactPhone || "+91 90877 37114";
  const whatsapp = settings.whatsappNumber || phone;
  const email = settings.contactEmail || "info@svtourtravels.com";
  const phoneHref = phone.replace(/[^\d+]/g, "");
  const whatsappDigits = whatsapp.replace(/\D/g, "");
  const whatsappHref = whatsappDigits.length === 10 ? `91${whatsappDigits}` : whatsappDigits;

  useEffect(() => {
    document.title = `Privacy Policy | ${settings.websiteName || "SV Tour and Travels"}`;
  }, [settings.websiteName]);

  return (
    <main className="font-poppins">
      <header className="border-b-4 border-[#00bcd4] bg-[#0f172a] px-4 py-14 md:py-20">
        <div className="mx-auto max-w-7xl">
          <p className="mb-4 text-xs font-black uppercase tracking-[0.18em] text-[#00bcd4]">
            SV Tour &amp; Travels · Privacy
          </p>
          <h1 className="mb-5 text-4xl font-black text-white md:text-6xl">Privacy Policy</h1>
          <p className="max-w-3xl text-base font-medium leading-7 text-slate-300 md:text-lg">
            What information the site handles when you browse, ask about a trip, make a booking, or pay.
          </p>
          <p className="mt-6 text-sm font-medium text-slate-400">Last updated December 28, 2026</p>
        </div>
      </header>

      <div className="bg-white px-4">
        <div className="mx-auto grid max-w-7xl gap-10 py-8 md:py-12 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-16">
          <aside className="min-w-0 self-start lg:sticky lg:top-24">
            <p className="mb-3 text-xs font-black uppercase tracking-[0.16em] text-slate-500">On this page</p>
            <nav aria-label="Privacy policy sections" className="flex min-w-0 max-w-full gap-2 overflow-x-auto pb-2 lg:block lg:space-y-1 lg:overflow-visible">
              {sections.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className="block shrink-0 border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 transition-colors hover:border-[#00bcd4] hover:text-[#0870b8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0870b8] lg:border-0 lg:border-l-2 lg:px-3"
                >
                  {section.label}
                </a>
              ))}
            </nav>
          </aside>

          <article className="min-w-0 max-w-4xl">
            <p className="border-l-4 border-[#00bcd4] bg-slate-50 px-5 py-4 text-[15px] leading-7 text-slate-700">
              This policy describes the information handled by the SV Tour &amp; Travels website and its booking, payment, and notification flows. Some services below are provided by third parties under their own privacy terms.
            </p>

            <PolicySection id="information" title="Information we collect">
              <p>When you submit an enquiry or taxi booking, the site may collect your name, phone number, email address, WhatsApp number, and the details you enter about your trip.</p>
              <ul>
                <li><strong>Enquiries:</strong> destination, travel date and time, trip type, return date, trip duration, passenger count, selected vehicle, package type, and any message or instructions.</li>
                <li><strong>Taxi bookings:</strong> pickup and drop-off details (including place identifiers or coordinates used for routing), travel date and time, trip type, passenger count, vehicle, fare and payment choice. The booking also records whether you consented to WhatsApp notifications and, when consent is given, the consent time.</li>
                <li><strong>Payment records:</strong> booking reference, amount, currency, payment type and status, and Razorpay order/payment identifiers used to reconcile the transaction.</li>
                <li><strong>WhatsApp delivery records:</strong> recipient number, consent status for customer notifications, template message ID, delivery status, and attempt information.</li>
              </ul>
              <p>If you use location search or route calculation, the location text or selected coordinates are processed to find places and calculate a route. The site also loads analytics and advertising page-view scripts, as described below.</p>
            </PolicySection>

            <PolicySection id="use" title="How we use information">
              <ul>
                <li>To respond to travel enquiries, prepare fare quotes, create and manage bookings, and provide booking support.</li>
                <li>To create payment orders and verify payment status against the relevant booking.</li>
                <li>To send payment-status WhatsApp notifications. Customer messages are sent only when the booking records your WhatsApp consent; owner notifications are also sent for payment events.</li>
                <li>To send enquiry details to the business inbox, calculate routes, maintain the booking administration system, and protect the payment and booking flows from invalid requests.</li>
                <li>To measure site visits through the Google Analytics and Meta Pixel page-view scripts.</li>
              </ul>
            </PolicySection>

            <PolicySection id="sharing" title="When information is shared">
              <p>The website uses the following services for specific parts of its operation:</p>
              <ul>
                <li><strong>Razorpay</strong> processes payment checkout and returns transaction identifiers and status information used by the site.</li>
                <li><strong>Meta / WhatsApp</strong> receives the recipient phone number and template parameters when a WhatsApp message is sent. The legacy enquiry form can also open WhatsApp with a prefilled message; you choose whether to send that message.</li>
                <li><strong>Email delivery service</strong> sends enquiry notifications to the configured business inbox. The enquiry email includes the customer name, phone number, and destination.</li>
                <li><strong>LocationIQ and the configured OSRM routing service</strong> process location searches, addresses, or coordinates needed for place lookup and route calculation.</li>
                <li><strong>Google Analytics and Meta Pixel</strong> receive page-view activity through scripts loaded on the site.</li>
              </ul>
              <p>Booking, enquiry, and payment records are stored in the application database. The site does not use its own forms to collect card numbers, security codes, UPI PINs, or bank login credentials; payment entry is handled through Razorpay Checkout.</p>
            </PolicySection>

            <PolicySection id="payments-whatsapp" title="Payments and WhatsApp notifications">
              <p>For a successful payment, the payment template uses your name, payment amount, booking reference, and payment ID. For a failed payment, it uses your name, amount, and booking reference. Razorpay order and payment identifiers and the payment status are retained with the booking/payment record.</p>
              <p>When you opt in to customer WhatsApp notifications, the site stores the WhatsApp number (or uses the booking phone number when no separate number is provided) and consent status. The current notification flow sends the payment template to the business owner and, with your consent, to you.</p>
              <p>The site also contains an admin-triggered booking-confirmation message for paid bookings. If sent, it requires recorded WhatsApp consent and includes booking details such as pickup, drop-off, travel date, vehicle, amount paid, and payment reference.</p>
              <p>You can leave WhatsApp consent unchecked when making a taxi booking. To stop future customer WhatsApp notifications, contact us using the details below.</p>
            </PolicySection>

            <PolicySection id="analytics" title="Analytics and page views">
              <p>Google Analytics and Meta Pixel page-view scripts are included sitewide and load after the page becomes interactive. These services may use cookies or similar browser identifiers and receive information about visits to the site under their own terms. The current site code does not show an in-site analytics consent prompt.</p>
              <p>The admin area also uses a 24-hour, httpOnly authentication cookie to maintain an administrator session.</p>
            </PolicySection>

            <PolicySection id="security" title="Security">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-1 shrink-0 text-[#0870b8]" size={20} aria-hidden="true" />
                <p>The application uses controls including authenticated admin routes, hashed booking-access tokens, Razorpay signature checks, and signed webhook verification. These measures help protect the flows, but no online service can guarantee absolute security. The site does not publish a specific encryption-at-rest or security certification claim.</p>
              </div>
            </PolicySection>

            <PolicySection id="retention-rights" title="Retention and your privacy choices">
              <p>Records are stored in the application database with record timestamps. The current application does not define an automatic deletion schedule or provide a customer-facing privacy-request tool.</p>
              <p>You may contact us to request access to or correction/deletion of your information, or to withdraw consent for future customer WhatsApp notifications. We will review the request; information connected to an active booking or payment may need to remain available to manage that transaction. The site does not promise a fixed retention period.</p>
            </PolicySection>

            <PolicySection id="contact" title="Contact SV Tour & Travels">
              <p>For questions about this policy or to make a privacy request, contact the business using the details currently configured on the website:</p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <a
                  href={`tel:${phoneHref}`}
                  className="flex min-w-0 items-center gap-3 border border-slate-200 p-4 text-slate-800 transition-colors hover:border-[#00bcd4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0870b8]"
                >
                  <Phone className="shrink-0 text-[#0870b8]" size={19} aria-hidden="true" />
                  <span className="min-w-0 break-words text-sm font-bold">{phone}</span>
                </a>
                <a
                  href={`mailto:${email}`}
                  className="flex min-w-0 items-center gap-3 border border-slate-200 p-4 text-slate-800 transition-colors hover:border-[#00bcd4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0870b8]"
                >
                  <Mail className="shrink-0 text-[#0870b8]" size={19} aria-hidden="true" />
                  <span className="min-w-0 break-all text-sm font-bold">{email}</span>
                </a>
                {whatsappHref && (
                  <a
                    href={`https://wa.me/${whatsappHref}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm font-bold text-[#0870b8] underline decoration-[#00bcd4] underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0870b8] sm:col-span-2 sm:justify-self-start"
                  >
                    Contact us on WhatsApp
                  </a>
                )}
              </div>
            </PolicySection>
          </article>
        </div>
      </div>
    </main>
  );
}
