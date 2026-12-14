import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { isVectorAvatarValue } from "@/lib/vector-avatars";

const AVATAR_BUCKET = "avatars";
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function isOwnedAvatarPublicUrl(url: string, userId: string): boolean {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!supabaseUrl) return false;
  const expectedPrefix = `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${AVATAR_BUCKET}/${userId}/`;
  return url.startsWith(expectedPrefix);
}

function extractOwnedStoragePath(url: string, userId: string): string | null {
  const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/${userId}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  const rawPath = url.slice(idx + `/storage/v1/object/public/${AVATAR_BUCKET}/`.length);
  const cleanPath = rawPath.split("?")[0]?.trim();
  return cleanPath && cleanPath.startsWith(`${userId}/`) ? cleanPath : null;
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ profile });
}

interface PatchProfileBody {
  fullName?: string;
  avatarUrl?: string | null;
}

export async function PATCH(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: PatchProfileBody = {};
  try {
    body = (await request.json()) as PatchProfileBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { data: existingProfile } = await supabase
    .from("profiles")
    .select("id, email, full_name, avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  const updates: {
    id: string;
    email: string | null;
    full_name?: string | null;
    avatar_url?: string | null;
  } = {
    id: user.id,
    email: user.email ?? null,
    full_name: existingProfile?.full_name ?? null,
    avatar_url: existingProfile?.avatar_url ?? null,
  };

  if (typeof body.fullName === "string") {
    const trimmed = body.fullName.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      return NextResponse.json(
        { error: "Display name must be between 2 and 80 characters." },
        { status: 400 }
      );
    }
    updates.full_name = trimmed;
  }

  if (body.avatarUrl !== undefined) {
    if (body.avatarUrl === null || body.avatarUrl === "") {
      updates.avatar_url = null;
    } else if (
      typeof body.avatarUrl === "string" &&
      (isOwnedAvatarPublicUrl(body.avatarUrl.trim(), user.id) ||
        isVectorAvatarValue(body.avatarUrl.trim()))
    ) {
      updates.avatar_url = body.avatarUrl.trim();
    } else {
      return NextResponse.json(
        { error: "Invalid avatar selection or URL for the signed-in user." },
        { status: 400 }
      );
    }
  }

  const previousAvatarUrl = existingProfile?.avatar_url ?? null;

  const { data: updatedProfile, error: dbError } = await supabase
    .from("profiles")
    .upsert(updates, { onConflict: "id" })
    .select("id, email, full_name, avatar_url")
    .single();

  if (dbError) {
    return NextResponse.json({ error: dbError.message }, { status: 500 });
  }

  // Delete superseded avatar file if replaced by a different path in this user's folder
  if (
    previousAvatarUrl &&
    updates.avatar_url &&
    previousAvatarUrl !== updates.avatar_url
  ) {
    const oldPath = extractOwnedStoragePath(previousAvatarUrl, user.id);
    const nextPath = extractOwnedStoragePath(updates.avatar_url, user.id);
    if (oldPath && oldPath !== nextPath) {
      await supabase.storage.from(AVATAR_BUCKET).remove([oldPath]);
    }
  }

  revalidatePath("/", "layout");
  revalidatePath("/profile");
  revalidatePath("/meetings");

  return NextResponse.json({ profile: updatedProfile });
}

/**
 * Fallback multipart server upload for environments where Storage upload
 * is submitted via FormData (still uses authenticated user session + RLS client, never service-role).
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart form data" }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No image file provided." }, { status: 400 });
  }

  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return NextResponse.json(
      { error: "Only JPEG, PNG, and WebP images are allowed." },
      { status: 400 }
    );
  }

  if (file.size <= 0 || file.size > MAX_AVATAR_BYTES) {
    return NextResponse.json(
      { error: "Image size must be 5 MB or less." },
      { status: 400 }
    );
  }

  const ext =
    file.type === "image/png"
      ? "png"
      : file.type === "image/webp"
      ? "webp"
      : "jpg";
  const objectPath = `${user.id}/avatar-${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(objectPath, file, {
      contentType: file.type,
      upsert: true,
    });

  if (uploadError) {
    return NextResponse.json({ error: uploadError.message }, { status: 500 });
  }

  const {
    data: { publicUrl },
  } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(objectPath);

  const { data: existingProfile } = await supabase
    .from("profiles")
    .select("avatar_url, full_name")
    .eq("id", user.id)
    .maybeSingle();

  const oldPath = existingProfile?.avatar_url
    ? extractOwnedStoragePath(existingProfile.avatar_url, user.id)
    : null;

  const { data: updatedProfile, error: dbError } = await supabase
    .from("profiles")
    .upsert(
      {
        id: user.id,
        email: user.email ?? null,
        full_name: existingProfile?.full_name ?? null,
        avatar_url: publicUrl,
      },
      { onConflict: "id" }
    )
    .select("id, email, full_name, avatar_url")
    .single();

  if (dbError) {
    return NextResponse.json({ error: dbError.message }, { status: 500 });
  }

  if (oldPath && oldPath !== objectPath) {
    await supabase.storage.from(AVATAR_BUCKET).remove([oldPath]);
  }

  revalidatePath("/", "layout");
  revalidatePath("/profile");
  revalidatePath("/meetings");

  return NextResponse.json({ avatarUrl: publicUrl, profile: updatedProfile });
}

export async function DELETE() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: existingProfile } = await supabase
    .from("profiles")
    .select("avatar_url, full_name")
    .eq("id", user.id)
    .maybeSingle();

  const { data: folderFiles } = await supabase.storage
    .from(AVATAR_BUCKET)
    .list(user.id, { limit: 100 });

  const pathsToDelete = new Set<string>();
  for (const item of folderFiles ?? []) {
    if (item.name) {
      pathsToDelete.add(`${user.id}/${item.name}`);
    }
  }
  if (existingProfile?.avatar_url) {
    const currentPath = extractOwnedStoragePath(
      existingProfile.avatar_url,
      user.id
    );
    if (currentPath) {
      pathsToDelete.add(currentPath);
    }
  }

  if (pathsToDelete.size > 0) {
    const { error: removeError } = await supabase.storage
      .from(AVATAR_BUCKET)
      .remove(Array.from(pathsToDelete));

    if (removeError) {
      return NextResponse.json({ error: removeError.message }, { status: 500 });
    }
  }

  const { data: updatedProfile, error: dbError } = await supabase
    .from("profiles")
    .upsert(
      {
        id: user.id,
        email: user.email ?? null,
        full_name: existingProfile?.full_name ?? null,
        avatar_url: null,
      },
      { onConflict: "id" }
    )
    .select("id, email, full_name, avatar_url")
    .single();

  if (dbError) {
    return NextResponse.json({ error: dbError.message }, { status: 500 });
  }

  revalidatePath("/", "layout");
  revalidatePath("/profile");
  revalidatePath("/meetings");

  return NextResponse.json({ profile: updatedProfile });
}
