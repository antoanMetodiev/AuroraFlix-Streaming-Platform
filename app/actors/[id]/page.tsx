import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActorDetailsView } from "@/components/actor/actor-details-view";
import { getActor, getActorLatestWorks } from "@/lib/api";
import { actorMetadata } from "@/lib/seo";

// Two kinds of actor URL:
//  - /actors/{imdbId} ("nm4151189") — rendered here on the server from the
//    gateway's GET /actor/{imdbId} + /actor/latest-works/{imdbId}, so it works
//    on a direct visit. Cast cards link here whenever the actor has an IMDb
//    id. Never indexed (owner's decision 2026-12-05: people search us by
//    name or by film, never by actor; robots.txt keeps crawlers off /actors/).
//  - /actors/{id} (our internal uuid) — for cast members without an IMDb id:
//    there is nothing to look them up by, so the page stays client-only (the
//    actor is handed over through sessionStorage, lib/actor-session.ts), works
//    only when opened from a cast list.
const IMDB_ID = /^nm\d+$/;

// cache(): generateMetadata and the page below both need the actor — one
// backend call each per request instead of two.
const loadActor = cache(async (imdbId: string) => {
  const [actor, works] = await Promise.all([getActor(imdbId), getActorLatestWorks(imdbId)]);
  return actor?.nameInRealLife ? { actor, works } : null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!IMDB_ID.test(id)) return { title: "Actor", robots: { index: false, follow: false } };

  const data = await loadActor(id);
  if (!data) return { title: "Актьорът не е намерен", robots: { index: false } };
  return actorMetadata(data.actor, data.works);
}

export default async function ActorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!IMDB_ID.test(id)) return <ActorDetailsView id={id} />;

  const data = await loadActor(id);
  if (!data) notFound();

  return <ActorDetailsView id={id} initialActor={data.actor} initialWorks={data.works} />;
}
