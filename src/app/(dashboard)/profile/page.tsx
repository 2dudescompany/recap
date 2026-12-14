import { redirect } from "next/navigation";
import { getCachedProfile, getCachedUser } from "@/lib/request-cache";
import { ProfileSettingsView } from "@/modules/profile/ui/profile-settings-view";

export default async function ProfilePage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/login");
  }

  const profile = await getCachedProfile(user.id);

  const initialName =
    profile?.full_name ||
    (user.user_metadata?.full_name as string | undefined) ||
    (user.user_metadata?.name as string | undefined) ||
    user.email?.split("@")[0] ||
    "User";
  const userEmail = profile?.email || user.email || "";
  const initialAvatarUrl = profile
    ? profile.avatar_url ?? null
    : (user.user_metadata?.avatar_url as string | undefined) ||
      (user.user_metadata?.picture as string | undefined) ||
      null;

  return (
    <ProfileSettingsView
      initialName={initialName}
      userEmail={userEmail}
      initialAvatarUrl={initialAvatarUrl}
    />
  );
}
