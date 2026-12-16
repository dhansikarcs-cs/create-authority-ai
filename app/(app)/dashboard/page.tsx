import { redirect } from "next/navigation";

/** Backwards-compatible route: the command centre now lives at /overview. */
export default function DashboardPage() {
  redirect("/overview");
}
