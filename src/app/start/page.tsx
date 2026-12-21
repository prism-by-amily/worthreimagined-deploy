import { redirect } from "next/navigation";
import { connection } from "next/server";
import { accountState } from "@/lib/accounts/profile";

// After any sign-in, verification or Google return: send the account where its
// saved type belongs. The client never chooses this.
export default async function Start() {
  await connection();
  const { home } = await accountState();
  redirect(home);
}
