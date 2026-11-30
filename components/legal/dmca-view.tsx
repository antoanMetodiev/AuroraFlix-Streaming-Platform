"use client";

import { useLocale } from "@/lib/i18n/locale-context";
import type { Locale } from "@/lib/i18n/dictionary";

/**
 * /dmca — copyright notice and how rights holders ask for a title to be
 * taken down (the admin's "Remove (DMCA)" button on a details page does it).
 * Only true statements: no ads or paid plans while payments are off, and
 * the subtitle files ARE ours (stored in our database), so they're covered.
 */

const CONTACT_EMAIL = "antoan.0418@gmail.com";
const TAKEDOWN_HOURS = 48;

type Copy = {
  title: string;
  updated: string;
  intro: string;
  sections: { heading: string; body?: string; list?: string[] }[];
  contactBefore: string;
  contactAfter: string;
};

const COPY: Record<Locale, Copy> = {
  bg: {
    title: "Авторски права (DMCA)",
    updated: "Последна актуализация: 30 ноември 2026",
    intro:
      "AuroraFlix е личен, некомерсиален проект: сайтът не носи приходи — няма платени абонаменти и не показваме собствени реклами. Уважаваме авторските права и премахваме съдържание при основателно искане.",
    sections: [
      {
        heading: "1. Видео съдържание",
        body: "Не качваме и не съхраняваме видео файлове на наши сървъри. Видеата се зареждат от плейъри на трети страни, а информацията за заглавията (описания, постери, актьори) идва от The Movie Database (TMDB).",
      },
      {
        heading: "2. Субтитри",
        body: "Българските субтитри се съхраняват в нашата база данни. Ако сте автор на субтитри и не желаете те да бъдат показвани тук, пишете ни по същия начин и ще ги премахнем.",
      },
      {
        heading: "3. Как да поискате премахване",
        body: "Ако сте притежател на авторски права или упълномощен негов представител и смятате, че заглавие в нашия каталог нарушава правата ви, изпратете имейл със следното:",
        list: [
          "кое произведение е засегнато (заглавие, година);",
          "линк(ове) към страницата му в AuroraFlix;",
          "вашето име / наименование и данни за връзка;",
          "декларация, че сте притежател на правата или упълномощен да действате от негово име;",
          "декларация, че информацията в искането е вярна.",
        ],
      },
      {
        heading: "4. Срок",
        body: `Премахваме посоченото заглавие от каталога до ${TAKEDOWN_HOURS} часа след получаване на пълно искане и не го добавяме отново.`,
      },
    ],
    contactBefore: "Искания и въпроси за авторски права изпращайте на ",
    contactAfter: ".",
  },
  en: {
    title: "Copyright (DMCA)",
    updated: "Last updated: November 30, 2026",
    intro:
      "AuroraFlix is a personal, non-commercial project: the site makes no money — there are no paid plans and we show no ads of our own. We respect copyright and remove content when asked with good reason.",
    sections: [
      {
        heading: "1. Video content",
        body: "We don't upload or store any video files on our servers. Videos are loaded from third-party players, and title information (plots, posters, cast) comes from The Movie Database (TMDB).",
      },
      {
        heading: "2. Subtitles",
        body: "The Bulgarian subtitles are stored in our own database. If you are the author of subtitles and don't want them shown here, write to us the same way and we'll remove them.",
      },
      {
        heading: "3. How to request a removal",
        body: "If you own the copyright, or are authorized to act for the owner, and believe a title in our catalog infringes it, email us with:",
        list: [
          "the work concerned (title, year);",
          "the link(s) to its page on AuroraFlix;",
          "your name / company and contact details;",
          "a statement that you own the rights or are authorized to act on the owner's behalf;",
          "a statement that the information in your request is accurate.",
        ],
      },
      {
        heading: "4. Time frame",
        body: `We remove the title from the catalog within ${TAKEDOWN_HOURS} hours of receiving a complete request, and don't add it back.`,
      },
    ],
    contactBefore: "Send copyright requests and questions to ",
    contactAfter: ".",
  },
  el: {
    title: "Πνευματικά δικαιώματα (DMCA)",
    updated: "Τελευταία ενημέρωση: 30 Νοεμβρίου 2026",
    intro:
      "Το AuroraFlix είναι ένα προσωπικό, μη εμπορικό έργο: ο ιστότοπος δεν έχει έσοδα — δεν υπάρχουν συνδρομές επί πληρωμή και δεν προβάλλουμε δικές μας διαφημίσεις. Σεβόμαστε τα πνευματικά δικαιώματα και αφαιρούμε περιεχόμενο όταν μας ζητηθεί βάσιμα.",
    sections: [
      {
        heading: "1. Περιεχόμενο βίντεο",
        body: "Δεν ανεβάζουμε ούτε αποθηκεύουμε αρχεία βίντεο στους διακομιστές μας. Τα βίντεο φορτώνονται από players τρίτων, και οι πληροφορίες των τίτλων (περιγραφές, αφίσες, ηθοποιοί) προέρχονται από το The Movie Database (TMDB).",
      },
      {
        heading: "2. Υπότιτλοι",
        body: "Οι βουλγαρικοί υπότιτλοι αποθηκεύονται στη δική μας βάση δεδομένων. Αν είστε δημιουργός υποτίτλων και δεν θέλετε να εμφανίζονται εδώ, γράψτε μας με τον ίδιο τρόπο και θα τους αφαιρέσουμε.",
      },
      {
        heading: "3. Πώς να ζητήσετε αφαίρεση",
        body: "Αν είστε κάτοχος των δικαιωμάτων ή εξουσιοδοτημένος εκπρόσωπός του και θεωρείτε ότι ένας τίτλος στον κατάλογό μας τα παραβιάζει, στείλτε email με:",
        list: [
          "το έργο που αφορά (τίτλος, έτος)·",
          "τον σύνδεσμο ή τους συνδέσμους της σελίδας του στο AuroraFlix·",
          "το όνομά σας / την επωνυμία και στοιχεία επικοινωνίας·",
          "δήλωση ότι είστε κάτοχος των δικαιωμάτων ή εξουσιοδοτημένος να ενεργείτε για λογαριασμό του·",
          "δήλωση ότι οι πληροφορίες του αιτήματος είναι ακριβείς.",
        ],
      },
      {
        heading: "4. Προθεσμία",
        body: `Αφαιρούμε τον τίτλο από τον κατάλογο μέσα σε ${TAKEDOWN_HOURS} ώρες από τη λήψη πλήρους αιτήματος και δεν τον προσθέτουμε ξανά.`,
      },
    ],
    contactBefore: "Στείλτε αιτήματα και ερωτήσεις για πνευματικά δικαιώματα στο ",
    contactAfter: ".",
  },
  es: {
    title: "Derechos de autor (DMCA)",
    updated: "Última actualización: 30 de noviembre de 2026",
    intro:
      "AuroraFlix es un proyecto personal y sin ánimo de lucro: el sitio no genera ingresos — no hay planes de pago y no mostramos publicidad propia. Respetamos los derechos de autor y retiramos contenido cuando se nos pide con motivo.",
    sections: [
      {
        heading: "1. Contenido de vídeo",
        body: "No subimos ni almacenamos archivos de vídeo en nuestros servidores. Los vídeos se cargan desde reproductores de terceros, y la información de los títulos (sinopsis, pósteres, reparto) procede de The Movie Database (TMDB).",
      },
      {
        heading: "2. Subtítulos",
        body: "Los subtítulos en búlgaro se guardan en nuestra propia base de datos. Si eres autor de subtítulos y no quieres que se muestren aquí, escríbenos del mismo modo y los retiraremos.",
      },
      {
        heading: "3. Cómo solicitar una retirada",
        body: "Si eres titular de los derechos, o estás autorizado a actuar en su nombre, y crees que un título de nuestro catálogo los infringe, envíanos un correo con:",
        list: [
          "la obra afectada (título, año);",
          "el enlace o enlaces a su página en AuroraFlix;",
          "tu nombre / empresa y datos de contacto;",
          "una declaración de que eres el titular de los derechos o estás autorizado a actuar en su nombre;",
          "una declaración de que la información de la solicitud es exacta.",
        ],
      },
      {
        heading: "4. Plazo",
        body: `Retiramos el título del catálogo en un plazo de ${TAKEDOWN_HOURS} horas desde que recibimos una solicitud completa, y no lo volvemos a añadir.`,
      },
    ],
    contactBefore: "Envía las solicitudes y preguntas sobre derechos de autor a ",
    contactAfter: ".",
  },
};

export function DmcaView() {
  const { locale } = useLocale();
  const copy = COPY[locale];

  return (
    <div className="relative w-full flex-1">
      <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{copy.title}</h1>
        <p className="mt-2 text-sm text-foreground/50">{copy.updated}</p>

        <div className="mt-8 flex flex-col gap-6 text-sm leading-relaxed text-foreground/80">
          <p>{copy.intro}</p>

          {copy.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="mb-2 text-base font-semibold text-foreground">{section.heading}</h2>
              {section.body && <p>{section.body}</p>}
              {section.list && (
                <ul className="mt-2 list-disc space-y-1.5 pl-5">
                  {section.list.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          <section>
            <h2 className="mb-2 text-base font-semibold text-foreground">5. {contactHeading(locale)}</h2>
            <p>
              {copy.contactBefore}
              <a href={`mailto:${CONTACT_EMAIL}`} className="text-foreground underline underline-offset-2 hover:text-foreground/70">
                {CONTACT_EMAIL}
              </a>
              {copy.contactAfter}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

function contactHeading(locale: Locale) {
  return { bg: "Контакт", en: "Contact", el: "Επικοινωνία", es: "Contacto" }[locale];
}
