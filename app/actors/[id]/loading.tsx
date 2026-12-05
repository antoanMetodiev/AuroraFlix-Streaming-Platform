import { DetailsLoading } from "@/components/ui/loader";

// Same as movies / series details (app/movies/[slug]/loading.tsx): the
// full-screen loader shows at once on navigation instead of the old page
// sitting there until the actor's page is ready.
export default function Loading() {
  return <DetailsLoading />;
}
