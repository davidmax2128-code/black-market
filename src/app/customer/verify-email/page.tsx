import { redirect } from "next/navigation";

export default function CustomerVerifyEmailPage() {
  redirect("/customer/login?reason=verify_email");
}
