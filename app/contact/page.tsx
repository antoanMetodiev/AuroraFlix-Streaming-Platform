import type { Metadata } from "next";
import { ContactView } from "@/components/contact/contact-view";

export const metadata: Metadata = {
  title: "Връзка със създателя",
  description: "Нещо не работи, имаш оплакване или идея? Пиши на създателя на AuroraFlix — поверително, без акаунт.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return <ContactView />;
}
