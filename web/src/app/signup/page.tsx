import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Create your account · thrifty-camel" };

export default function SignupPage() {
  return <AuthForm mode="signup" />;
}
