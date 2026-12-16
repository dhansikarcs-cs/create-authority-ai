"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AuthState } from "@/lib/auth/state";

const emailRule = z
  .string()
  .trim()
  .min(3, "Enter your email address.")
  .max(320, "That email address is too long.")
  .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, "Enter a valid email address.");

const passwordRule = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(72, "Password must be at most 72 characters.");

const loginSchema = z.object({
  email: emailRule,
  password: z.string().min(1, "Enter your password."),
});

const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your name.").max(120),
  email: emailRule,
  password: passwordRule,
});

export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email.toLowerCase(),
    password: parsed.data.password,
  });

  if (error) {
    return { error: "Incorrect email or password." };
  }

  const requested = String(formData.get("next") ?? "");
  const destination = requested.startsWith("/") && !requested.startsWith("//") ? requested : "/overview";
  redirect(destination);
}

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = registerSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  if (parsed.data.password !== confirmPassword) {
    return { error: "Passwords do not match." };
  }

  const email = parsed.data.email.toLowerCase();
  const admin = createAdminClient();
  const { data: allowed, error: allowError } = await admin
    .from("beta_allowlist")
    .select("email")
    .ilike("email", email)
    .maybeSingle();

  if (allowError) {
    return { error: "Unable to verify beta access right now. Please try again." };
  }
  if (!allowed) {
    return { error: "This email is not on the beta allowlist. Ask the team to add you." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password: parsed.data.password,
    options: { data: { full_name: parsed.data.fullName } },
  });

  if (error) {
    if (/already|exists|registered/i.test(error.message)) {
      return { error: "An account with this email already exists. Try signing in." };
    }
    if (/rate limit|too many/i.test(error.message)) {
      return { error: "Too many sign-up attempts right now. Wait a minute and try again." };
    }
    if (/invalid.*email|email.*invalid/i.test(error.message)) {
      return { error: "That email address was rejected by the auth provider. Use a real work email." };
    }
    if (/signups? not allowed|signup.*disabled/i.test(error.message)) {
      return { error: "Registration is currently closed. Contact the team for access." };
    }
    return { error: "Could not create your account. Please try again." };
  }

  if (!data.session) {
    return { message: "Check your email to confirm your account, then sign in." };
  }

  redirect("/onboarding");
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
