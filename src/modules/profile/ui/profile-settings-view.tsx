"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  Check,
  CheckCircle2,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  User as UserIcon,
  X,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import {
  VECTOR_AVATAR_PRESETS,
  renderVectorAvatarDataUri,
} from "@/lib/vector-avatars";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const AVATAR_BUCKET = "avatars";
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

interface ProfileSettingsViewProps {
  initialName: string;
  userEmail: string;
  initialAvatarUrl: string | null;
}

function getExtensionFromMime(mime: string): string {
  switch (mime) {
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    default:
      return "jpg";
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ProfileSettingsView({
  initialName,
  userEmail,
  initialAvatarUrl,
}: ProfileSettingsViewProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [displayName, setDisplayName] = useState(initialName);
  const [savedAvatarUrl, setSavedAvatarUrl] = useState<string | null>(
    initialAvatarUrl
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [selectingVectorId, setSelectingVectorId] = useState<string | null>(
    null
  );
  const [removing, setRemoving] = useState(false);
  const [savingName, setSavingName] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(initialName);
    setSavedAvatarUrl(initialAvatarUrl);
  }, [initialName, initialAvatarUrl]);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  function clearPendingFile() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    setSuccessMessage(null);

    const file = event.target.files?.[0];
    if (!file) return;

    if (
      !ALLOWED_MIME_TYPES.includes(
        file.type as (typeof ALLOWED_MIME_TYPES)[number]
      )
    ) {
      setError("Unsupported file format. Please choose a JPEG, PNG, or WebP image.");
      event.target.value = "";
      return;
    }

    if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
      setError(
        `File is too large (${formatFileSize(file.size)}). Maximum allowed size is 5 MB.`
      );
      event.target.value = "";
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function uploadWithProgress(
    supabaseUrl: string,
    anonKey: string,
    accessToken: string,
    objectPath: string,
    file: File
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const encodedPath = objectPath
        .split("/")
        .map((segment) => encodeURIComponent(segment))
        .join("/");
      const endpoint = `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/${AVATAR_BUCKET}/${encodedPath}`;

      xhr.open("POST", endpoint, true);
      xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);
      xhr.setRequestHeader("apikey", anonKey);
      xhr.setRequestHeader("Content-Type", file.type);
      xhr.setRequestHeader("x-upsert", "true");

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          const pct = Math.min(95, Math.round((evt.loaded / evt.total) * 95));
          setUploadProgress(pct);
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          setUploadProgress(96);
          resolve();
          return;
        }

        let errMsg = `Upload failed (HTTP ${xhr.status}).`;
        try {
          const parsed = JSON.parse(xhr.responseText) as {
            message?: string;
            error?: string;
          };
          if (parsed.message || parsed.error) {
            errMsg = parsed.message || parsed.error || errMsg;
          }
        } catch {
          // Keep HTTP fallback message
        }

        if (
          errMsg.toLowerCase().includes("row-level security") ||
          xhr.status === 403
        ) {
          errMsg =
            "Storage upload blocked by RLS policy. Run supabase/migrations/0002_avatars_storage.sql in your Supabase SQL Editor.";
        }
        reject(new Error(errMsg));
      };

      xhr.onerror = () => {
        reject(new Error("Network error while uploading avatar to Supabase Storage."));
      };

      xhr.send(file);
    });
  }

  async function handleUploadAvatar() {
    if (!selectedFile) return;

    setUploading(true);
    setUploadProgress(5);
    setError(null);
    setSuccessMessage(null);

    try {
      const supabase = createClient();
      const [
        {
          data: { user },
          error: userErr,
        },
        {
          data: { session },
        },
      ] = await Promise.all([
        supabase.auth.getUser(),
        supabase.auth.getSession(),
      ]);

      if (userErr || !user || !session?.access_token) {
        throw new Error("Your session expired. Please sign in again.");
      }

      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

      if (!supabaseUrl || !anonKey) {
        throw new Error("Supabase environment variables are not configured.");
      }

      const ext = getExtensionFromMime(selectedFile.type);
      const objectPath = `${user.id}/avatar-${Date.now()}.${ext}`;

      await uploadWithProgress(
        supabaseUrl,
        anonKey,
        session.access_token,
        objectPath,
        selectedFile
      );

      const {
        data: { publicUrl },
      } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(objectPath);

      const persistRes = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarUrl: publicUrl }),
      });

      const persistJson = (await persistRes.json()) as {
        profile?: { avatar_url?: string | null };
        error?: string;
      };

      if (!persistRes.ok) {
        throw new Error(
          persistJson.error ?? "Uploaded image, but failed to save avatar URL."
        );
      }

      const finalUrl = persistJson.profile?.avatar_url ?? publicUrl;
      setUploadProgress(100);
      setSavedAvatarUrl(finalUrl);
      clearPendingFile();
      setSuccessMessage("Profile avatar updated successfully.");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to upload avatar."
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleRemoveAvatar() {
    setRemoving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await fetch("/api/profile", {
        method: "DELETE",
      });
      const json = (await res.json()) as { error?: string };

      if (!res.ok) {
        throw new Error(json.error ?? "Failed to remove avatar.");
      }

      clearPendingFile();
      setSavedAvatarUrl(null);
      setSuccessMessage("Avatar removed. Displaying your initials fallback.");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to remove avatar."
      );
    } finally {
      setRemoving(false);
    }
  }

  async function handleSelectVectorAvatar(presetId: string) {
    if (uploading || removing || selectingVectorId) return;

    setSelectingVectorId(presetId);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarUrl: presetId }),
      });
      const json = (await res.json()) as {
        profile?: { avatar_url?: string | null };
        error?: string;
      };

      if (!res.ok) {
        throw new Error(json.error ?? "Failed to select vector avatar.");
      }

      clearPendingFile();
      setSavedAvatarUrl(json.profile?.avatar_url ?? presetId);
      setSuccessMessage("Vector avatar saved to your profile.");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save vector avatar."
      );
    } finally {
      setSelectingVectorId(null);
    }
  }

  async function handleSaveDisplayName(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = displayName.trim();
    if (trimmed.length < 2) {
      setError("Display name must be at least 2 characters.");
      return;
    }

    setSavingName(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: trimmed }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error ?? "Failed to update display name.");
      }
      setSuccessMessage("Profile display name updated.");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update display name."
      );
    } finally {
      setSavingName(false);
    }
  }

  const displayedAvatarUrl = previewUrl ?? savedAvatarUrl;

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Profile Settings</h1>
        <p className="text-sm text-muted-foreground">
          Manage your Recap AI avatar and account identity across sessions and
          meetings.
        </p>
      </div>

      {error && (
        <div className="rounded-xl bg-destructive/10 border border-destructive/25 p-3.5 text-sm text-destructive">
          {error}
        </div>
      )}

      {successMessage && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3.5 text-sm text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Camera className="h-4 w-4 text-primary" />
            Profile Avatar
          </CardTitle>
          <CardDescription>
            Upload a JPEG, PNG, or WebP image (up to 5 MB). Stored securely under
            your user folder in Supabase Storage.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="relative w-fit">
              <UserAvatar
                name={displayName || initialName}
                avatarUrl={displayedAvatarUrl}
                className="h-24 w-24 shadow-md"
                textClassName="text-2xl"
              />
              {previewUrl && (
                <Badge className="absolute -bottom-1 left-1/2 -translate-x-1/2 text-[10px] px-2 py-0.5">
                  Preview
                </Badge>
              )}
            </div>

            <div className="flex-1 space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />

              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  disabled={uploading || removing}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-4 w-4" />
                  {savedAvatarUrl ? "Change Avatar" : "Choose Image"}
                </Button>

                {selectedFile && (
                  <>
                    <Button
                      type="button"
                      disabled={uploading || removing}
                      onClick={handleUploadAvatar}
                    >
                      {uploading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Uploading...
                        </>
                      ) : (
                        "Upload & Save"
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={uploading}
                      onClick={clearPendingFile}
                    >
                      <X className="h-4 w-4" />
                      Cancel
                    </Button>
                  </>
                )}

                {savedAvatarUrl && !selectedFile && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                    disabled={uploading || removing}
                    onClick={handleRemoveAvatar}
                  >
                    {removing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Removing...
                      </>
                    ) : (
                      <>
                        <Trash2 className="h-4 w-4" />
                        Remove Avatar
                      </>
                    )}
                  </Button>
                )}
              </div>

              {selectedFile && (
                <p className="text-xs text-muted-foreground">
                  Selected:{" "}
                  <span className="font-medium text-foreground">
                    {selectedFile.name}
                  </span>{" "}
                  ({formatFileSize(selectedFile.size)})
                </p>
              )}

              {!selectedFile && (
                <p className="text-xs text-muted-foreground">
                  Allowed formats: JPEG, PNG, WebP • Maximum size: 5 MB
                </p>
              )}
            </div>
          </div>

          {uploading && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Uploading to Supabase Storage...</span>
                <span className="tabular-nums font-medium">
                  {uploadProgress}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-200"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          <div className="pt-4 border-t space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-sm font-medium">
                <Sparkles className="h-4 w-4 text-primary" />
                <span>Or Choose a Vector Avatar</span>
              </div>
              <span className="text-xs text-muted-foreground">
                Instant sync across devices
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {VECTOR_AVATAR_PRESETS.map((preset) => {
                const svgUri = renderVectorAvatarDataUri(preset.id);
                const isSelected = savedAvatarUrl === preset.id && !previewUrl;
                const isBusy = selectingVectorId === preset.id;

                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={
                      uploading || removing || selectingVectorId !== null
                    }
                    onClick={() => handleSelectVectorAvatar(preset.id)}
                    className={`group relative flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all cursor-pointer disabled:opacity-60 ${
                      isSelected
                        ? "border-primary bg-accent/80 ring-2 ring-primary/30 shadow-xs"
                        : "border-border/70 bg-muted/35 hover:bg-muted/70 hover:border-primary/40"
                    }`}
                  >
                    <div className="relative h-10 w-10 shrink-0 rounded-full overflow-hidden border border-white/60 dark:border-white/15 bg-background">
                      {svgUri && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={svgUri}
                          alt={preset.label}
                          className="h-full w-full object-cover"
                        />
                      )}
                      {isBusy && (
                        <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                          <Loader2 className="h-4 w-4 animate-spin text-white" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold truncate">
                        {preset.label}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {preset.styleLabel}
                      </p>
                    </div>
                    {isSelected && (
                      <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <UserIcon className="h-4 w-4 text-primary" />
            Account Details
          </CardTitle>
          <CardDescription>
            Update how your name appears in navigation, dashboards, and meeting
            transcripts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveDisplayName} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="displayName">Display Name</Label>
              <Input
                id="displayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Priya Nair"
                maxLength={80}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="accountEmail">Email</Label>
              <Input
                id="accountEmail"
                value={userEmail}
                disabled
                className="opacity-75"
              />
            </div>

            <Button type="submit" disabled={savingName}>
              {savingName ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save Profile Details"
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
