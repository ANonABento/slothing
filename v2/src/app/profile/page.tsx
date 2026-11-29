import { getProfile, listProfiles, profileId } from "@/lib/db";
import { ProfileEditor } from "@/components/profile-editor";

export const dynamic = "force-dynamic";

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const profiles = listProfiles();
  const id = profileId((await searchParams).id);
  // Keyed by profile, so switching starts the editor fresh on the other one.
  return <ProfileEditor key={id} id={id} name={profiles.find((p) => p.id === id)!.name} profiles={profiles} initial={getProfile(id)} />;
}
