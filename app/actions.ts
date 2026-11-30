"use server";

import { redirect } from "next/navigation";
import { configured, session } from "../lib/supabase";

export async function authenticate(form: FormData) {
  const mode = form.get("mode") === "signup" ? "signup" : "login";
  if (!configured()) redirect("/?view=" + mode + "&status=setup");
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const { auth } = await session(true);
  if (mode === "signup") {
    if (password.length < 8) redirect("/?view=signup&status=password");
    const { data, error } = await auth.signUp({ email, password });
    if (error) redirect("/?view=signup&status=failed");
    if (!data.session) redirect("/?view=login&status=confirm");
  } else {
    const { error } = await auth.signInWithPassword({ email, password });
    if (error) redirect("/?view=login&status=failed");
  }
  redirect("/?view=app");
}

export async function logout() {
  if (configured()) await (await session(true)).auth.signOut();
  redirect("/");
}

export async function resetPassword(form: FormData) {
  if (!configured()) redirect("/?view=reset&status=setup");
  await (await session(true)).auth.resetPasswordForEmail(String(form.get("email") ?? "").trim());
  redirect("/?view=login&status=reset");
}

export async function updatePassword(form: FormData) {
  if (!configured()) redirect("/?view=login");
  const { auth } = await session(true);
  const { data: { user } } = await auth.getUser();
  if (!user) redirect("/?view=login");
  const password = String(form.get("password") ?? "");
  if (password.length < 8) redirect("/?view=password&status=password");
  const { error } = await auth.updateUser({ password });
  if (error) redirect("/?view=password&status=failed");
  redirect("/?view=app");
}
