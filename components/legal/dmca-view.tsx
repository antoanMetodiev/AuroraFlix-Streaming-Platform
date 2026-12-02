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
  return { bg: "Контакт", en: "Contact" }[locale];
}
